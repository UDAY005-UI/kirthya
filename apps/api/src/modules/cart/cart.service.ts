import { Inject, Injectable } from "@nestjs/common";
import { PrismaClient } from "@repo/db";
import { MAX_CART_LINES, MAX_QTY_PER_LINE, type CartLineInput, type CartQuoteResponse } from "@repo/shared";
import { ValidationError } from "../../common/errors/domain-errors";
import { normalizeLines, QuoteService } from "./quote.service";

@Injectable()
export class CartService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly quotes: QuoteService,
  ) {}

  async get(userId: string): Promise<CartQuoteResponse> {
    return this.quotes.quote(await this.loadItems(userId), userId);
  }

  async replace(userId: string, items: CartLineInput[]): Promise<CartQuoteResponse> {
    const lines = normalizeLines(items);
    await this.persist(userId, lines);
    return this.quotes.quote(lines, userId);
  }

  async merge(userId: string, guestItems: CartLineInput[]): Promise<CartQuoteResponse> {
    const existing = await this.loadItems(userId);

    const known = await this.existingVariantIds(guestItems.map((i) => i.variantId));
    const guest = guestItems
      .filter((i) => known.has(i.variantId))
      .map(({ variantId, qty }) => ({ variantId, qty }));

    const combined = normalizeLines([...existing, ...guest]).slice(0, MAX_CART_LINES);
    await this.persist(userId, combined);
    return this.quotes.quote(combined, userId);
  }

  private async loadItems(userId: string): Promise<CartLineInput[]> {
    const rows = await this.prisma.cartItem.findMany({
      where: { cart: { userId } },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => ({
      variantId: r.variantId,
      qty: Math.min(r.qty, MAX_QTY_PER_LINE),
      ...(r.customizationId ? { customizationId: r.customizationId } : {}),
    }));
  }

  private async existingVariantIds(ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows = await this.prisma.productVariant.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true },
    });
    return new Set(rows.map((r) => r.id));
  }

  private async persist(userId: string, lines: CartLineInput[]): Promise<void> {
    if (lines.length > MAX_CART_LINES) throw new ValidationError(`A cart can hold at most ${MAX_CART_LINES} items`);

    const known = await this.existingVariantIds(lines.map((l) => l.variantId));
    if (lines.some((l) => !known.has(l.variantId))) {
      throw new ValidationError("Some items in your cart no longer exist");
    }

    const customizationIds = lines.flatMap((l) => (l.customizationId ? [l.customizationId] : []));
    if (new Set(customizationIds).size !== customizationIds.length) {
      throw new ValidationError("A customization can only be attached to one cart line");
    }
    if (customizationIds.length > 0) {
      const owned = await this.prisma.customizationRequest.count({ where: { id: { in: customizationIds }, userId } });
      if (owned !== customizationIds.length) throw new ValidationError("Invalid customization request");
    }

    await this.prisma.$transaction(async (tx) => {
      const cart = await tx.cart.upsert({ where: { userId }, create: { userId }, update: {} });
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      if (lines.length > 0) {
        await tx.cartItem.createMany({
          data: lines.map((l) => ({
            cartId: cart.id,
            variantId: l.variantId,
            qty: l.qty,
            customizationId: l.customizationId,
          })),
        });
      }
    });
  }
}