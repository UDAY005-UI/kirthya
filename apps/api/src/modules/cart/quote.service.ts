import { Inject, Injectable } from '@nestjs/common';
import { PrismaClient } from '@repo/db';
import {
  computeLineTotal,
  computeSubtotal,
  computeUnitPrice,
  MAX_QTY_PER_LINE,
  type CartLineInput,
  type CartQuoteResponse,
  type QuoteIssue,
  type QuoteLine,
} from '@repo/shared';

type IssueCode = QuoteIssue['code'];

export function normalizeLines(items: CartLineInput[]): CartLineInput[] {
  const merged = new Map<string, CartLineInput>();
  for (const item of items) {
    const existing = merged.get(item.variantId);
    if (existing) {
      existing.qty = Math.min(existing.qty + item.qty, MAX_QTY_PER_LINE);
    } else {
      merged.set(item.variantId, {
        variantId: item.variantId,
        qty: Math.min(item.qty, MAX_QTY_PER_LINE),
      });
    }
  }
  return [...merged.values()];
}

const emptyQuote = (): CartQuoteResponse => ({
  lines: [],
  issues: [],
  subtotal: 0,
  shippingFee: 0,
  discount: 0,
  total: 0,
  currency: 'INR',
});

@Injectable()
export class QuoteService {
  constructor(@Inject(PrismaClient) private readonly prisma: PrismaClient) {}

  async quote(items: CartLineInput[]): Promise<CartQuoteResponse> {
    const lines = normalizeLines(items);
    if (lines.length === 0) return emptyQuote();

    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: lines.map((l) => l.variantId) } },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            slug: true,
            basePrice: true,
            isActive: true,
            isArchived: true,
          },
        },
      },
    });
    const variantById = new Map(variants.map((v) => [v.id, v]));

    const issues: QuoteIssue[] = [];
    const quoted: QuoteLine[] = [];
    const claimed = new Map<string, number>();

    for (const line of lines) {
      const variant = variantById.get(line.variantId);
      const issue = (code: IssueCode, message: string): void => {
        issues.push({ variantId: line.variantId, code, message });
      };

      if (!variant) {
        issue('NOT_FOUND', 'This item is no longer available');
        continue;
      }
      const { product } = variant;
      if (!variant.isActive || !product.isActive || product.isArchived) {
        issue('INACTIVE', `${product.name} is no longer available`);
        continue;
      }
      if (variant.stock <= 0) {
        issue(
          'OUT_OF_STOCK',
          `${product.name} (${variant.size}) is out of stock`,
        );
        continue;
      }

      const taken = claimed.get(product.id) ?? 0;
      const remaining = variant.stock - taken;
      if (remaining <= 0) {
        issue(
          'OUT_OF_STOCK',
          `${product.name}: the other sizes in your cart already use every piece we have`,
        );
        continue;
      }

      const qty = Math.min(line.qty, remaining);
      claimed.set(product.id, taken + qty);
      if (qty < line.qty)
        issue('QTY_REDUCED', `Only ${variant.stock} of ${product.name} left`);

      const unitPrice = computeUnitPrice({
        basePrice: product.basePrice,
        variantDelta: variant.priceDelta,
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
      currency: 'INR',
    };
  }
}
