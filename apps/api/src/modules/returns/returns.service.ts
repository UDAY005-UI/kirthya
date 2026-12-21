import { Inject, Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { PrismaClient, type Shipment } from "@repo/db";
import type { OrderStatus, ShipmentStatus } from "@repo/shared";
import { ConflictError, NotFoundError, ValidationError } from "../../common/errors/domain-errors";
import { AuditService } from "../audit/audit.service";
import { OutboxHandlerRegistry } from "../outbox/outbox-handler.registry";
import { OutboxService } from "../outbox/outbox.service";
import type { OutboxHandler, OutboxMessage, ShipmentUpdatedPayload } from "../outbox/outbox.types";
import { OrdersService } from "../orders/orders.service";
import { computeItemsRefund, RefundsService } from "../payments/refunds.service";
import { shipmentRank } from "../shipping/shipment-status";
import { ShippingService } from "../shipping/shipping.service";
import type { ReturnRequestInput } from "./returns.dto";

const DAY_MS = 86_400_000;

@Injectable()
export class ReturnsService implements OutboxHandler, OnModuleInit {
  private readonly logger = new Logger(ReturnsService.name);

  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly orders: OrdersService,
    private readonly shipping: ShippingService,
    private readonly refunds: RefundsService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly registry: OutboxHandlerRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register("shipment.updated", this);
  }

  async request(userId: string, orderId: string, dto: ReturnRequestInput): Promise<{ orderId: string; status: OrderStatus }> {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, userId }, include: { items: true } });
    if (!order) throw new NotFoundError("Order", orderId);
    if (order.status !== "DELIVERED") throw new ConflictError("Only delivered orders can be returned");

    const deliveredAt = await this.deliveredAt(order.id, order.updatedAt);
    const now = Date.now();

    const selected = [...new Set(dto.itemIds)].map((id) => {
      const item = order.items.find((i) => i.id === id);
      if (!item) throw new ValidationError(`Item ${id} is not part of this order`);
      if (!item.isReturnable || item.customizationId) throw new ValidationError(`${item.productName} cannot be returned`);
      if (now > deliveredAt.getTime() + item.returnWindowDays * DAY_MS) {
        throw new ValidationError(`The return window for ${item.productName} has closed`);
      }
      return item;
    });
    const itemIds = selected.map((i) => i.id);

    await this.prisma.$transaction(async (tx) => {
      await tx.orderItem.updateMany({ where: { id: { in: itemIds } }, data: { returnRequestedAt: new Date() } });
      await this.orders.transition(orderId, "RETURN_REQUESTED", { actorId: userId, reason: "return_requested" }, tx);
      await this.audit.record(
        { actorId: userId, action: "return.request", entityType: "Order", entityId: orderId, after: { itemIds, reason: dto.reason } },
        tx,
      );
      await this.outbox.add(tx, "return.requested", orderId, {
        orderId,
        orderNumber: order.orderNumber,
        itemIds,
        reason: dto.reason,
      });
    });

    return { orderId, status: "RETURN_REQUESTED" };
  }

  async approve(actorId: string, orderId: string): Promise<Shipment> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { orderNumber: true, status: true, items: { select: { id: true, returnRequestedAt: true } } },
    });
    if (!order) throw new NotFoundError("Order", orderId);
    if (order.status !== "RETURN_REQUESTED") throw new ConflictError("This order has no pending return request");

    const itemIds = order.items.filter((i) => i.returnRequestedAt).map((i) => i.id);
    if (itemIds.length === 0) throw new ConflictError("No items are marked for return");

    const before = await this.prisma.shipment.findFirst({ where: { orderId, isReturn: true, status: { not: "CANCELLED" } } });
    const shipment = await this.shipping.createReturnShipment(orderId, itemIds, actorId);

    if (!before || shipmentRank(before.status as ShipmentStatus) < shipmentRank("PICKUP_SCHEDULED")) {
      await this.prisma.$transaction(async (tx) => {
        await this.audit.record(
          { actorId, action: "return.approve", entityType: "Order", entityId: orderId, after: { itemIds, shipmentId: shipment.id } },
          tx,
        );
        await this.outbox.add(tx, "return.approved", orderId, { orderId, orderNumber: order.orderNumber, itemIds });
      });
    }
    return shipment;
  }

  async reject(actorId: string, orderId: string, reason: string): Promise<{ orderId: string; status: OrderStatus }> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { orderNumber: true, status: true, items: { select: { id: true, returnRequestedAt: true } } },
    });
    if (!order) throw new NotFoundError("Order", orderId);
    if (order.status !== "RETURN_REQUESTED") throw new ConflictError("This order has no pending return request");

    const active = await this.prisma.shipment.findFirst({ where: { orderId, isReturn: true, status: { not: "CANCELLED" } } });
    if (active) throw new ConflictError("A return pickup is already booked for this order");

    const itemIds = order.items.filter((i) => i.returnRequestedAt).map((i) => i.id);
    await this.prisma.$transaction(async (tx) => {
      await tx.orderItem.updateMany({ where: { id: { in: itemIds } }, data: { returnRequestedAt: null } });
      await this.orders.transition(orderId, "DELIVERED", { actorId, reason: "return_rejected" }, tx);
      await this.audit.record({ actorId, action: "return.reject", entityType: "Order", entityId: orderId, after: { itemIds, reason } }, tx);
      await this.outbox.add(tx, "return.rejected", orderId, { orderId, orderNumber: order.orderNumber, itemIds, reason });
    });
    return { orderId, status: "DELIVERED" };
  }

  async handle(message: OutboxMessage): Promise<void> {
    const p = message.payload as ShipmentUpdatedPayload;
    if (p.isReturn && p.status === "DELIVERED") await this.completeReturn(p.orderId);
  }

  async completeReturn(orderId: string): Promise<void> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: true,
        payments: { where: { status: "CAPTURED" }, orderBy: [{ capturedAt: "asc" }, { id: "asc" }] },
      },
    });
    if (!order) throw new NotFoundError("Order", orderId);

    let status = order.status as OrderStatus;
    if (status === "RETURN_REQUESTED") {
      await this.orders.transition(orderId, "RETURNED", { reason: "return_received" });
      status = "RETURNED";
    }
    if (status !== "RETURNED" && status !== "REFUNDED") return;

    const returned = order.items.filter((i) => i.returnRequestedAt);
    if (returned.length === 0) return;

    const payment = order.payments.find((p) => p.errorCode !== "AMOUNT_MISMATCH");
    if (!payment) throw new ValidationError("This order has no captured payment to refund");

    const amount = computeItemsRefund(order, {
      items: returned.map((i) => ({ orderItemId: i.id, qty: i.qty })),
      includeShipping: false,
    });
    const refund = await this.refunds.createRefund({
      paymentId: payment.id,
      amount,
      reason: "Return received",
      reference: `ret:${orderId}`,
      createdBy: null,
    });
    if (refund.status === "FAILED") {
      this.logger.error(`Return refund for order ${orderId} failed; retry from the admin refund screen`);
      return;
    }

    for (const item of returned) {
      await this.prisma.orderItem.update({ where: { id: item.id }, data: { refundedAmount: item.lineTotal } });
    }
    if (status === "RETURNED") await this.orders.transition(orderId, "REFUNDED", { reason: "return_refund" });
  }

  private async deliveredAt(orderId: string, fallback: Date): Promise<Date> {
    const event = await this.prisma.shipmentEvent.findFirst({
      where: { status: "DELIVERED", shipment: { orderId, isReturn: false } },
      orderBy: { occurredAt: "desc" },
      select: { occurredAt: true },
    });
    return event?.occurredAt ?? fallback;
  }
}