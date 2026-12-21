import type { PrismaClient } from "@repo/db";
import type { CartLineInput } from "@repo/shared";
import { QuoteService } from "./quote.service";

const HOUR = 3_600_000;

const variant = {
  id: "var_m",
  productId: "prod_1",
  size: "M",
  sku: "LEH-M",
  stock: 5,
  priceDelta: 0,
  isActive: true,
  product: { id: "prod_1", name: "Test Lehenga", slug: "test-lehenga", basePrice: 2499900, isActive: true, isArchived: false },
};

const customization = (over: Record<string, unknown> = {}) => ({
  id: "cust_1",
  userId: "user_1",
  productId: "prod_1",
  status: "APPROVED",
  finalPrice: 3500000,
  leadTime: 21,
  expiresAt: new Date(Date.now() + 24 * HOUR),
  ...over,
});

function setup(customizations: unknown[] = [customization()], usedIds: string[] = []) {
  const prisma = {
    productVariant: { findMany: jest.fn().mockResolvedValue([variant]) },
    customizationRequest: { findMany: jest.fn().mockResolvedValue(customizations) },
    orderItem: { findMany: jest.fn().mockResolvedValue(usedIds.map((customizationId) => ({ customizationId }))) },
  };
  return { service: new QuoteService(prisma as unknown as PrismaClient), prisma };
}

const line = (over: Partial<CartLineInput> = {}): CartLineInput => ({ variantId: "var_m", qty: 1, customizationId: "cust_1", ...over });

describe("QuoteService with customization", () => {
  it("uses the approved price as the unit price, not base price plus fees", async () => {
    const { service } = setup();

    const quote = await service.quote([line()], "user_1");

    expect(quote.issues).toEqual([]);
    expect(quote.lines[0]).toMatchObject({ unitPrice: 3500000, lineTotal: 3500000, customizationId: "cust_1" });
    expect(quote.total).toBe(3500000);
  });

  it("ignores any price the client sends with the line", async () => {
    const { service } = setup();
    const tampered = { ...line(), unitPrice: 1, finalPrice: 1, price: 1 } as unknown as CartLineInput;

    const quote = await service.quote([tampered], "user_1");

    expect(quote.lines[0].unitPrice).toBe(3500000);
  });

  it("rejects an expired quote, whether the cron marked it or only the clock says so", async () => {
    for (const expired of [
      customization({ status: "EXPIRED" }),
      customization({ status: "APPROVED", expiresAt: new Date(Date.now() - HOUR) }),
    ]) {
      const { service } = setup([expired]);
      const quote = await service.quote([line()], "user_1");

      expect(quote.lines).toEqual([]);
      expect(quote.issues).toEqual([expect.objectContaining({ code: "CUSTOMIZATION_EXPIRED" })]);
      expect(quote.total).toBe(0);
    }
  });

  it("rejects unapproved requests: pending and rejected", async () => {
    const pending = await setup([customization({ status: "PENDING", finalPrice: null, expiresAt: null })]).service.quote([line()], "user_1");
    const rejected = await setup([customization({ status: "REJECTED", finalPrice: null })]).service.quote([line()], "user_1");

    expect(pending.issues[0].code).toBe("CUSTOMIZATION_PENDING");
    expect(rejected.issues[0].code).toBe("CUSTOMIZATION_REJECTED");
    expect(pending.lines).toEqual([]);
    expect(rejected.lines).toEqual([]);
  });

  it("does not accept someone else's request, or one for a different product", async () => {
    const { service, prisma } = setup([]); // the query is scoped to the user, so another user's request is not found
    const foreign = await service.quote([line()], "user_1");
    expect(prisma.customizationRequest.findMany.mock.calls[0][0].where).toEqual({ id: { in: ["cust_1"] }, userId: "user_1" });
    expect(foreign.issues[0].code).toBe("NOT_FOUND");

    const other = await setup([customization({ productId: "prod_other" })]).service.quote([line()], "user_1");
    expect(other.issues[0].code).toBe("NOT_FOUND");
    expect(other.lines).toEqual([]);
  });

  it("a guest cannot use a customization at all", async () => {
    const { service, prisma } = setup();

    const quote = await service.quote([line()]);

    expect(prisma.customizationRequest.findMany).not.toHaveBeenCalled();
    expect(quote.lines).toEqual([]);
    expect(quote.issues[0].code).toBe("NOT_FOUND");
  });

  it("a quote already part of an order cannot be used again", async () => {
    const { service } = setup([customization()], ["cust_1"]);

    const quote = await service.quote([line()], "user_1");

    expect(quote.lines).toEqual([]);
    expect(quote.issues[0]).toMatchObject({ code: "NOT_FOUND", message: expect.stringContaining("already part of an order") });
  });

  it("limits a customized line to one piece", async () => {
    const { service } = setup();

    const quote = await service.quote([line({ qty: 3 })], "user_1");

    expect(quote.lines[0]).toMatchObject({ qty: 1, lineTotal: 3500000 });
    expect(quote.issues[0].code).toBe("QTY_REDUCED");
  });

  it("prices a normal line next to a customized one", async () => {
    const { service } = setup();

    const quote = await service.quote([line(), { variantId: "var_m", qty: 2 }], "user_1");

    expect(quote.lines.map((l) => [l.customizationId ?? null, l.unitPrice])).toEqual([
      ["cust_1", 3500000],
      [null, 2499900],
    ]);
    expect(quote.total).toBe(3500000 + 2 * 2499900);
  });
});