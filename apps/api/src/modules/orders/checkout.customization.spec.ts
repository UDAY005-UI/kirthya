import type { PrismaClient } from "@repo/db";
import type { CartQuoteResponse } from "@repo/shared";
import { ConflictError } from "../../common/errors/domain-errors";
import type { AddressesService } from "../addresses/addresses.service";
import type { QuoteService } from "../cart/quote.service";
import { FakePaymentGateway } from "../payments/fake-payment.gateway";
import { CheckoutService } from "./checkout.service";
import type { InventoryService } from "./inventory.service";
import type { OrdersService } from "./orders.service";

const cartLine = { variantId: "var_1", qty: 1, customizationId: "cust_1" };

const blocked = (code: string): CartQuoteResponse => ({
  lines: [],
  issues: [{ variantId: "var_1", code: code as never, message: "blocked" }],
  subtotal: 0,
  shippingFee: 0,
  discount: 0,
  total: 0,
  currency: "INR",
});

const approved: CartQuoteResponse = {
  lines: [
    {
      variantId: "var_1",
      productId: "prod_1",
      productName: "Test Lehenga",
      slug: "test-lehenga",
      size: "M",
      qty: 1,
      unitPrice: 3500000,
      lineTotal: 3500000,
      availableStock: 3,
      customizationId: "cust_1",
    },
  ],
  issues: [],
  subtotal: 3500000,
  shippingFee: 0,
  discount: 0,
  total: 3500000,
  currency: "INR",
};

function setup(quote: CartQuoteResponse) {
  const gateway = new FakePaymentGateway();
  const prisma = {
    order: { findUnique: jest.fn().mockResolvedValue(null), count: jest.fn().mockResolvedValue(0) },
    cartItem: { findMany: jest.fn().mockResolvedValue([cartLine]) },
    payment: { create: jest.fn() },
  };
  const quotes = { quote: jest.fn().mockResolvedValue(quote) };
  const addresses = { getSnapshotForCheckout: jest.fn().mockResolvedValue({ addressId: "addr_1", pincode: "700016" }) };
  const orders = {
    createPending: jest.fn().mockResolvedValue({ id: "order_1", orderNumber: "KRT-1", total: quote.total }),
    cancelPending: jest.fn(),
  };
  const inventory = { reserve: jest.fn(), release: jest.fn() };

  const service = new CheckoutService(
    prisma as unknown as PrismaClient,
    quotes as unknown as QuoteService,
    addresses as unknown as AddressesService,
    orders as unknown as OrdersService,
    inventory as unknown as InventoryService,
    gateway,
  );
  return { service, gateway, prisma, quotes, orders, inventory };
}

describe("checkout with customized items", () => {
  it.each(["CUSTOMIZATION_PENDING", "CUSTOMIZATION_EXPIRED", "CUSTOMIZATION_REJECTED", "NOT_FOUND"])(
    "an item with an unusable customization (%s) cannot be paid for",
    async (code) => {
      const { service, gateway, orders, inventory, prisma } = setup(blocked(code));

      await expect(service.checkout("user_1", { addressId: "addr_1" }, "key-12345678")).rejects.toBeInstanceOf(ConflictError);

      expect(inventory.reserve).not.toHaveBeenCalled();
      expect(orders.createPending).not.toHaveBeenCalled();
      expect(gateway.orders.size).toBe(0);
      expect(prisma.payment.create).not.toHaveBeenCalled();
    },
  );

  it("quotes the server cart for this user, so customizations are checked against their own requests", async () => {
    const { service, quotes } = setup(approved);

    await service.checkout("user_1", { addressId: "addr_1" }, "key-12345678");

    expect(quotes.quote).toHaveBeenCalledWith([cartLine], "user_1");
  });

  it("an approved customization checks out at the approved price", async () => {
    const { service, gateway, orders } = setup(approved);

    const result = await service.checkout("user_1", { addressId: "addr_1" }, "key-12345678");

    expect(result.amount).toBe(3500000);
    expect([...gateway.orders.values()][0].amount).toBe(3500000);
    expect(orders.createPending.mock.calls[0][0].lines[0]).toMatchObject({ customizationId: "cust_1", unitPrice: 3500000 });
  });
});