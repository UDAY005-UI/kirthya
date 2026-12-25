import { Inject, Injectable } from "@nestjs/common";
import { PrismaClient, type CustomizationRequest } from "@repo/db";
import {
  computeLineTotal,
  computeSubtotal,
  computeUnitPrice,
  MAX_QTY_PER_LINE,
  type CartLineInput,
  type CartQuoteResponse,
  type CustomizationPricing,
  type QuoteIssue,
  type QuoteLine,
} from "@repo/shared";

type IssueCode = QuoteIssue["code"];

export function normalizeLines(items: CartLineInput[]): CartLineInput[] {
  const merged = new Map<string, CartLineInput>();
  for (const item of items) {
    const key = `${item.variantId}|${item.customizationId ?? ""}`;
    const existing = merged.get(key);
    if (existing) {
      existing.qty = Math.min(existing.qty + item.qty, MAX_QTY_PER_LINE);
    } else {
      merged.set(key, {
        variantId: item.variantId,
        qty: Math.min(item.qty, MAX_QTY_PER_LINE),
        ...(item.customizationId ? { customizationId: item.customizationId } : {}),
      });
    }
  }
  return [...merged.values()];
}

type CustomizationResult = { pricing: CustomizationPricing } | { code: IssueCode; message: string };

function resolveCustomization(
  c: CustomizationRequest | undefined,
  productId: string,
  usedByOrder: boolean,
  now: Date,
): CustomizationResult {
  if (!c || c.productId !== productId) {
    return { code: "NOT_FOUND", message: "This customization request was not found" };
  }
  if (usedByOrder) {
    return { code: "NOT_FOUND", message: "This customization is already part of an order" };
  }
  if (c.status === "REJECTED") {
    return { code: "CUSTOMIZATION_REJECTED", message: "This customization request was rejected" };
  }
  if (c.status === "EXPIRED" || (c.status === "APPROVED" && c.expiresAt !== null && c.expiresAt <= now)) {
    return { code: "CUSTOMIZATION_EXPIRED", message: "The approved quote has expired. Please request again" };
  }
  if (c.status === "PENDING") {
    return { code: "CUSTOMIZATION_PENDING", message: "Waiting for approval of your customization" };
  }
  if (c.finalPrice === null) {
    return { code: "NOT_FOUND", message: "This customization request has no approved price" };
  }
  return { pricing: { type: "quoted", finalPrice: c.finalPrice } };
}

const emptyQuote = (issues: QuoteIssue[] = []): CartQuoteResponse => ({
  lines: [],
  issues,
  subtotal: 0,
  shippingFee: 0,
  discount: 0,
  total: 0,
  currency: "INR",
});

@Injectable()
export class QuoteService {
  constructor(@Inject(PrismaClient) private readonly prisma: PrismaClient) {}

  async quote(items: CartLineInput[], userId?: string): Promise<CartQuoteResponse> {
    const lines = normalizeLines(items);
    if (lines.length === 0) return emptyQuote();

    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: [...new Set(lines.map((l) => l.variantId))] } },
      include: {
        product: { select: { id: true, name: true, slug: true, basePrice: true, isActive: true, isArchived: true } },
      },
    });
    const variantById = new Map(variants.map((v) => [v.id, v]));

    const customizationIds = [...new Set(lines.flatMap((l) => (l.customizationId ? [l.customizationId] : [])))];
    let customizationById = new Map<string, CustomizationRequest>();
    let usedIds = new Set<string>();

    if (customizationIds.length > 0 && userId) {
      const [customizations, usedRows] = await Promise.all([
        this.prisma.customizationRequest.findMany({ where: { id: { in: customizationIds }, userId } }),
        this.prisma.orderItem.findMany({
          where: { customizationId: { in: customizationIds }, order: { status: { not: "CANCELLED" } } },
          select: { customizationId: true },
        }),
      ]);
      customizationById = new Map(customizations.map((c) => [c.id, c]));
      usedIds = new Set(usedRows.flatMap((r) => (r.customizationId ? [r.customizationId] : [])));
    }

    const now = new Date();
    const issues: QuoteIssue[] = [];
    const quoted: QuoteLine[] = [];
    const claimed = new Map<string, number>();

    for (const line of lines) {
      const variant = variantById.get(line.variantId);
      const issue = (code: IssueCode, message: string): void => {
        issues.push({ variantId: line.variantId, code, message });
      };

      if (!variant) {
        issue("NOT_FOUND", "This item is no longer available");
        continue;
      }
      const { product } = variant;
      if (!variant.isActive || !product.isActive || product.isArchived) {
        issue("INACTIVE", `${product.name} is no longer available`);
        continue;
      }
      if (variant.stock <= 0) {
        issue("OUT_OF_STOCK", `${product.name} (${variant.size}) is out of stock`);
        continue;
      }

      let customization: CustomizationPricing = { type: "none" };
      if (line.customizationId) {
        const result = resolveCustomization(
          customizationById.get(line.customizationId),
          product.id,
          usedIds.has(line.customizationId),
          now,
        );
        if ("code" in result) {
          issue(result.code, result.message);
          continue;
        }
        customization = result.pricing;
      }

      const taken = claimed.get(product.id) ?? 0;
      const remaining = variant.stock - taken;
      if (remaining <= 0) {
        issue("OUT_OF_STOCK", `${product.name}: the other sizes in your cart already use every piece we have`);
        continue;
      }

      const cap = line.customizationId ? Math.min(1, remaining) : remaining;
      const qty = Math.min(line.qty, cap);
      claimed.set(product.id, taken + qty);
      if (qty < line.qty) {
        issue(
          "QTY_REDUCED",
          line.customizationId ? "A customization covers one piece. Request another for more." : `Only ${variant.stock} of ${product.name} left`,
        );
      }

      const unitPrice = computeUnitPrice({
        basePrice: product.basePrice,
        variantDelta: variant.priceDelta,
        customization,
      });

      quoted.push({
        variantId: variant.id,
        productId: product.id,
        productName: product.name,
        slug: product.slug,
        size: variant.size,
        qty,
        unitPrice,
        lineTotal: computeLineTotal(unitPrice, qty),
        availableStock: remaining,
        ...(line.customizationId ? { customizationId: line.customizationId } : {}),
      });
    }

    const subtotal = computeSubtotal(quoted.map((l) => l.lineTotal));
    const shippingFee = 0;
    const discount = 0;

    return {
      lines: quoted,
      issues,
      subtotal,
      shippingFee,
      discount,
      total: subtotal + shippingFee - discount,
      currency: "INR",
    };
  }
}