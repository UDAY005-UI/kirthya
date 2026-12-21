import type { PrismaClient } from "@repo/db";
import { ValidationError } from "../../common/errors/domain-errors";
import { CartService } from "./cart.service";
import type { QuoteService } from "./quote.service";

function setup(opts: { existing?: { variantId: string; qty: number; customizationId?: string | null }[]; knownVariants?: string[] } = {}) {
  const known = new Set(opts.knownVariants ?? ["var_a", "var_b", "var_c"]);

  const tx = {
    cart: { upsert: jest.fn().mockResolvedValue({ id: "cart_1" }) },
    cartItem: { deleteMany: jest.fn(), createMany: jest.fn() },
  };
  const prisma = {
    cartItem: {
      findMany: jest.fn().mockResolvedValue(
        (opts.existing ?? []).map((e) => ({ customizationId: null, ...e })),
      ),
    },
    productVariant: {
      findMany: jest.fn(async ({ where }: { where: { id: { in: string[] } } }) =>
        where.id.in.filter((id) => known.has(id)).map((id) => ({ id })),
      ),
    },
    customizationRequest: { count: jest.fn().mockResolvedValue(0) },
    $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const quotes = { quote: jest.fn().mockResolvedValue({ lines: [], issues: [], total: 0 }) };

  const service = new CartService(prisma as unknown as PrismaClient, quotes as unknown as QuoteService);
  return { service, prisma, tx, quotes };
}

const savedLines = (tx: { cartItem: { createMany: jest.Mock } }) =>
  tx.cartItem.createMany.mock.calls[0][0].data.map((d: { variantId: string; qty: number }) => [d.variantId, d.qty]);

describe("CartService.merge", () => {
  it("adds guest lines to the server cart and sums quantities for the same variant", async () => {
    const { service, tx } = setup({ existing: [{ variantId: "var_a", qty: 2 }] });

    await service.merge("user_1", [
      { variantId: "var_a", qty: 3 },
      { variantId: "var_b", qty: 1 },
    ]);

    expect(savedLines(tx)).toEqual([
      ["var_a", 5],
      ["var_b", 1],
    ]);
    expect(tx.cartItem.deleteMany).toHaveBeenCalledWith({ where: { cartId: "cart_1" } });
  });

  it("caps merged quantity at the per-line limit", async () => {
    const { service, tx } = setup({ existing: [{ variantId: "var_a", qty: 8 }] });
    await service.merge("user_1", [{ variantId: "var_a", qty: 8 }]);
    expect(savedLines(tx)).toEqual([["var_a", 10]]);
  });

  it("drops guest variants that no longer exist instead of failing", async () => {
    const { service, tx } = setup();
    await service.merge("user_1", [
      { variantId: "var_a", qty: 1 },
      { variantId: "deleted", qty: 1 },
    ]);
    expect(savedLines(tx)).toEqual([["var_a", 1]]);
  });

  it("ignores any customizationId sent by a guest", async () => {
    const { service, tx, prisma } = setup();
    await service.merge("user_1", [{ variantId: "var_a", qty: 1, customizationId: "someone_elses" }]);

    expect(tx.cartItem.createMany.mock.calls[0][0].data[0].customizationId).toBeUndefined();
    expect(prisma.customizationRequest.count).not.toHaveBeenCalled();
  });

  it("keeps existing lines when the merged cart would exceed the line cap", async () => {
    const existing = Array.from({ length: 20 }, (_, i) => ({ variantId: `v${i}`, qty: 1 }));
    const { service, tx } = setup({ existing, knownVariants: [...existing.map((e) => e.variantId), "var_new"] });

    await service.merge("user_1", [{ variantId: "var_new", qty: 1 }]);

    const saved = savedLines(tx);
    expect(saved).toHaveLength(20);
    expect(saved.map((s: [string, number]) => s[0])).not.toContain("var_new");
  });

  it("returns a fresh quote of the merged cart", async () => {
    const { service, quotes } = setup();
    await service.merge("user_1", [{ variantId: "var_a", qty: 1 }]);
    expect(quotes.quote).toHaveBeenCalledWith([{ variantId: "var_a", qty: 1 }], "user_1");
  });
});

describe("CartService.replace", () => {
  it("rejects a customization that does not belong to the user", async () => {
    const { service, prisma } = setup();
    prisma.customizationRequest.count.mockResolvedValue(0);

    await expect(
      service.replace("user_1", [{ variantId: "var_a", qty: 1, customizationId: "not_mine" }]),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejects unknown variants", async () => {
    const { service } = setup();
    await expect(service.replace("user_1", [{ variantId: "nope", qty: 1 }])).rejects.toBeInstanceOf(ValidationError);
  });

  it("saves an empty cart", async () => {
    const { service, tx } = setup();
    await service.replace("user_1", []);
    expect(tx.cartItem.deleteMany).toHaveBeenCalled();
    expect(tx.cartItem.createMany).not.toHaveBeenCalled();
  });
});