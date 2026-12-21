import type { PrismaClient } from "@repo/db";
import { ConflictError, NotFoundError, ValidationError } from "../../common/errors/domain-errors";
import type { AuditService } from "../audit/audit.service";
import type { OutboxHandlerRegistry } from "../outbox/outbox-handler.registry";
import type { OutboxService } from "../outbox/outbox.service";
import type { OrdersService } from "../orders/orders.service";
import type { RefundsService } from "../payments/refunds.service";
import type { ShippingService } from "../shipping/shipping.service";
import { ReturnsService } from "./returns.service";

const DAY = 86_400_000;

const item = (over: Record<string, unknown> = {}) => ({
  id: "item_1",
  productName: "Test Saree",
  qty: 1,
  unitPrice: 500000,
  lineTotal: 500000,
  isReturnable: true,
  customizationId: null,
  returnWindowDays: 7,
  returnRequestedAt: null,
  ...over,
});

function setup(orderOver: Record<string, unknown> = {}, deliveredDaysAgo = 2) {
  const order: Record<string, any> = {
    id: "order_1",
    orderNumber: "KRT-1",
    userId: "user_1",
    status: "DELIVERED",
    shippingFee: 9900,
    updatedAt: new Date(),
    items: [item()],
    payments: [{ id: "pay_1", errorCode: null }],
    ...orderOver,
  };
  const tx = { orderItem: { updateMany: jest.fn() } };
  const prisma = {
    order: {
      findFirst: jest.fn(async ({ where }: { where: { userId?: string } }) => (where.userId && where.userId !== order.userId ? null : order)),
      findUnique: jest.fn(async () => order),
    },
    shipmentEvent: { findFirst: jest.fn(async () => ({ occurredAt: new Date(Date.now() - deliveredDaysAgo * DAY) })) },
    shipment: { findFirst: jest.fn().mockResolvedValue(null) },
    orderItem: { update: jest.fn() },
    $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const orders = {
    transition: jest.fn(async (_id: string, next: string) => {
      order.status = next;
    }),
  };
  const shipping = { createReturnShipment: jest.fn().mockResolvedValue({ id: "ret_ship_1", status: "PICKUP_SCHEDULED" }) };
  const refunds = { createRefund: jest.fn().mockResolvedValue({ id: "rf_1", status: "PROCESSED" }) };
  const audit = { record: jest.fn() };
  const outbox = { add: jest.fn() };
  const registry = { register: jest.fn() };

  const service = new ReturnsService(
    prisma as unknown as PrismaClient,
    orders as unknown as OrdersService,
    shipping as unknown as ShippingService,
    refunds as unknown as RefundsService,
    audit as unknown as AuditService,
    outbox as unknown as OutboxService,
    registry as unknown as OutboxHandlerRegistry,
  );
  return { service, order, prisma, tx, orders, shipping, refunds, audit, outbox, registry };
}

const request = { itemIds: ["item_1"], reason: "Does not fit" };

describe("ReturnsService.request", () => {
  it("accepts a returnable item inside its window and records everything", async () => {
    const { service, tx, orders, audit, outbox } = setup();

    await expect(service.request("user_1", "order_1", request)).resolves.toEqual({ orderId: "order_1", status: "RETURN_REQUESTED" });

    expect(tx.orderItem.updateMany).toHaveBeenCalledWith({ where: { id: { in: ["item_1"] } }, data: { returnRequestedAt: expect.any(Date) } });
    expect(orders.transition).toHaveBeenCalledWith("order_1", "RETURN_REQUESTED", { actorId: "user_1", reason: "return_requested" }, tx);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: "return.request", after: { itemIds: ["item_1"], reason: "Does not fit" } }), tx);
    expect(outbox.add).toHaveBeenCalledWith(tx, "return.requested", "order_1", expect.objectContaining({ itemIds: ["item_1"] }));
  });

  it("rejects a non-returnable item", async () => {
    const { service, orders } = setup({ items: [item({ isReturnable: false })] });

    await expect(service.request("user_1", "order_1", request)).rejects.toBeInstanceOf(ValidationError);
    expect(orders.transition).not.toHaveBeenCalled();
  });

  it("rejects a customized item even if its flag says returnable", async () => {
    const { service } = setup({ items: [item({ customizationId: "cust_1" })] });
    await expect(service.request("user_1", "order_1", request)).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejects an item whose return window has closed", async () => {
    const { service } = setup({}, 8);
    await expect(service.request("user_1", "order_1", request)).rejects.toThrow("return window");
  });

  it("rejects an item that is not on the order", async () => {
    const { service } = setup();
    await expect(service.request("user_1", "order_1", { ...request, itemIds: ["other"] })).rejects.toBeInstanceOf(ValidationError);
  });

  it.each(["PAID", "SHIPPED", "RETURN_REQUESTED", "REFUNDED"])("rejects an order that is %s", async (status) => {
    const { service } = setup({ status });
    await expect(service.request("user_1", "order_1", request)).rejects.toBeInstanceOf(ConflictError);
  });

  it("does not reveal another customer's order", async () => {
    const { service } = setup({ userId: "someone_else" });
    await expect(service.request("user_1", "order_1", request)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("ReturnsService approve and reject", () => {
  const requested = { status: "RETURN_REQUESTED", items: [item({ returnRequestedAt: new Date() }), item({ id: "item_2" })] };

  it("books the return pickup for the requested items only", async () => {
    const { service, shipping, outbox } = setup(requested);

    await service.approve("admin_1", "order_1");

    expect(shipping.createReturnShipment).toHaveBeenCalledWith("order_1", ["item_1"], "admin_1");
    expect(outbox.add).toHaveBeenCalledWith(expect.anything(), "return.approved", "order_1", expect.anything());
  });

  it("approving again after the pickup is booked does not announce it twice", async () => {
    const { service, prisma, outbox } = setup(requested);
    prisma.shipment.findFirst.mockResolvedValue({ id: "ret_ship_1", status: "PICKUP_SCHEDULED" });

    await service.approve("admin_1", "order_1");

    expect(outbox.add).not.toHaveBeenCalled();
  });

  it("rejecting puts the order back to DELIVERED and clears the request", async () => {
    const { service, tx, orders } = setup(requested);

    await expect(service.reject("admin_1", "order_1", "Worn item")).resolves.toEqual({ orderId: "order_1", status: "DELIVERED" });

    expect(tx.orderItem.updateMany).toHaveBeenCalledWith({ where: { id: { in: ["item_1"] } }, data: { returnRequestedAt: null } });
    expect(orders.transition).toHaveBeenCalledWith("order_1", "DELIVERED", { actorId: "admin_1", reason: "return_rejected" }, tx);
  });

  it("cannot reject once the pickup is booked", async () => {
    const { service, prisma } = setup(requested);
    prisma.shipment.findFirst.mockResolvedValue({ id: "ret_ship_1", status: "PICKUP_SCHEDULED" });

    await expect(service.reject("admin_1", "order_1", "Too late")).rejects.toBeInstanceOf(ConflictError);
  });

  it("refuses both when there is no pending request", async () => {
    const { service } = setup({ status: "DELIVERED" });
    await expect(service.approve("admin_1", "order_1")).rejects.toBeInstanceOf(ConflictError);
    await expect(service.reject("admin_1", "order_1", "x".repeat(5))).rejects.toBeInstanceOf(ConflictError);
  });
});

describe("ReturnsService.completeReturn", () => {
  const returned = { status: "RETURN_REQUESTED", items: [item({ returnRequestedAt: new Date() }), item({ id: "item_2", lineTotal: 120000 })] };

  it("refunds the returned items at their stored prices, without shipping, then marks the order REFUNDED", async () => {
    const { service, orders, refunds, prisma } = setup(returned);

    await service.completeReturn("order_1");

    expect(orders.transition).toHaveBeenNthCalledWith(1, "order_1", "RETURNED", { reason: "return_received" });
    expect(refunds.createRefund).toHaveBeenCalledWith({
      paymentId: "pay_1",
      amount: 500000, // item_2 was not part of the return
      reason: "Return received",
      reference: "ret:order_1",
      createdBy: null,
    });
    expect(prisma.orderItem.update).toHaveBeenCalledWith({ where: { id: "item_1" }, data: { refundedAmount: 500000 } });
    expect(orders.transition).toHaveBeenNthCalledWith(2, "order_1", "REFUNDED", { reason: "return_refund" });
  });

  it("leaves the order RETURNED when the refund failed", async () => {
    const { service, orders, refunds } = setup(returned);
    refunds.createRefund.mockResolvedValue({ id: "rf_1", status: "FAILED" });

    await service.completeReturn("order_1");

    expect(orders.transition).toHaveBeenCalledTimes(1);
  });

  it("a repeat after success refunds nothing new (same reference)", async () => {
    const { service, orders, refunds } = setup({ ...returned, status: "REFUNDED" });

    await service.completeReturn("order_1");

    expect(orders.transition).not.toHaveBeenCalled();
    expect(refunds.createRefund).toHaveBeenCalledWith(expect.objectContaining({ reference: "ret:order_1" }));
  });

  it("only reacts when the RETURN shipment is delivered", async () => {
    const { service, orders, refunds } = setup(returned);
    const message = (payload: Record<string, unknown>) =>
      ({ id: "ob", type: "shipment.updated", aggregateId: "s", payload, createdAt: new Date(), attempts: 0 }) as never;

    await service.handle(message({ orderId: "order_1", isReturn: false, status: "DELIVERED" }));
    await service.handle(message({ orderId: "order_1", isReturn: true, status: "IN_TRANSIT" }));
    expect(refunds.createRefund).not.toHaveBeenCalled();

    await service.handle(message({ orderId: "order_1", isReturn: true, status: "DELIVERED" }));
    expect(orders.transition).toHaveBeenCalled();
    expect(refunds.createRefund).toHaveBeenCalledTimes(1);
  });
});