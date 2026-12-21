import { Inject, Injectable } from "@nestjs/common";
import { Prisma, PrismaClient } from "@repo/db";
import {
  computeUnitPrice,
  IllegalTransitionError,
  ORDER_TRANSITIONS,
  PENDING_ORDER_EXPIRY_MINUTES,
  transition as assertTransition,
  type OrderResponse,
  type OrderStatus,
  type OrderStatusResponse,
  type OrderSummary,
  type PaymentStatus,
  type QuoteLine,
} from "@repo/shared";
import { ConflictError, NotFoundError } from "../../common/errors/domain-errors";
import { AuditService } from "../audit/audit.service";
import type { AddressSnapshot } from "../addresses/addresses.service";
import { InventoryService } from "./inventory.service";
import { OrderNumberService } from "./order-number.service";

export const orderInclude = {
  items: true,
  shipments: {
    include: { events: { orderBy: { occurredAt: "asc" } } },
    orderBy: { createdAt: "asc" },
  },
} satisfies Prisma.OrderInclude;

export type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

export interface OrderPage {
  items: OrderSummary[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CreatePendingOrderInput {
  orderId: string;
  userId: string;
  idempotencyKey: string;
  lines: QuoteLine[];
  totals: { subtotal: number; shippingFee: number; discount: number; total: number };
  address: AddressSnapshot;
}

export interface TransitionContext {
  actorId?: string | null;
  reason?: string;
}

export function toOrderResponse(o: OrderRow): OrderResponse {
  return {
    id: o.id,
    orderNumber: o.orderNumber,
    status: o.status,
    subtotal: o.subtotal,
    shippingFee: o.shippingFee,
    discount: o.discount,
    total: o.total,
    currency: "INR",
    addressSnapshot: (o.addressSnapshot ?? {}) as Record<string, unknown>,
    items: o.items.map((i) => ({
      id: i.id,
      variantId: i.variantId,
      productName: i.productName,
      sku: i.sku,
      size: i.size,
      qty: i.qty,
      unitPrice: i.unitPrice,
      lineTotal: i.lineTotal,
      fulfillmentType: i.fulfillmentType,
      isReturnable: i.isReturnable,
      isReplaceable: i.isReplaceable,
      returnWindowDays: i.returnWindowDays,
      customizationId: i.customizationId,
    })),
    shipments: o.shipments.map((s) => ({
      id: s.id,
      isReturn: s.isReturn,
      status: s.status,
      awb: s.awb,
      courier: s.courier,
      trackingUrl: s.trackingUrl,
      edd: s.edd?.toISOString() ?? null,
      events: s.events.map((e) => ({
        status: e.status,
        location: e.location,
        occurredAt: e.occurredAt.toISOString(),
      })),
    })),
    paidAt: o.paidAt?.toISOString() ?? null,
    createdAt: o.createdAt.toISOString(),
  };
}

@Injectable()
export class OrdersService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly inventory: InventoryService,
    private readonly orderNumbers: OrderNumberService,
  ) {}

  async createPending(input: CreatePendingOrderInput): Promise<OrderRow> {
    const orderNumber = await this.orderNumbers.next();

    return this.prisma.$transaction(async (tx) => {
      const variants = await tx.productVariant.findMany({
        where: { id: { in: [...new Set(input.lines.map((l) => l.variantId))] } },
        include: { product: true },
      });
      const byId = new Map(variants.map((v) => [v.id, v]));

      const items = input.lines.map((line) => {
        const variant = byId.get(line.variantId);
        if (!variant) throw new ConflictError("An item in your cart is no longer available");
        const { product } = variant;
        const customized = Boolean(line.customizationId);

        if (!customized) {
          const expected = computeUnitPrice({ basePrice: product.basePrice, variantDelta: variant.priceDelta });
          if (expected !== line.unitPrice) {
            throw new ConflictError("Prices changed while you were checking out. Please review your cart.");
          }
        }

        return {
          variantId: variant.id,
          customizationId: line.customizationId ?? null,
          productName: product.name,
          sku: variant.sku,
          size: variant.size,
          qty: line.qty,
          unitPrice: line.unitPrice,
          basePrice: product.basePrice,
          priceDelta: variant.priceDelta,
          customizationFee: customized ? line.unitPrice - product.basePrice - variant.priceDelta : 0,
          lineTotal: line.lineTotal,
          hsnCode: product.hsnCode,
          fulfillmentType: product.fulfillmentType,
          isReturnable: product.isReturnable && !customized,
          isReplaceable: product.isReplaceable && !customized,
          returnWindowDays: customized ? 0 : product.returnWindowDays,
        };
      });

      const order = await tx.order.create({
        data: {
          id: input.orderId,
          orderNumber,
          userId: input.userId,
          subtotal: input.totals.subtotal,
          shippingFee: input.totals.shippingFee,
          discount: input.totals.discount,
          total: input.totals.total,
          addressSnapshot: input.address as unknown as Prisma.InputJsonValue,
          idempotencyKey: input.idempotencyKey,
          expiresAt: new Date(Date.now() + PENDING_ORDER_EXPIRY_MINUTES * 60_000),
          items: { create: items },
        },
        include: orderInclude,
      });

      await this.audit.record(
        {
          actorId: input.userId,
          action: "order.create",
          entityType: "Order",
          entityId: order.id,
          after: { status: order.status, total: order.total },
        },
        tx,
      );
      return order;
    });
  }

  async transition(
    orderId: string,
    next: OrderStatus,
    ctx: TransitionContext = {},
    db?: Prisma.TransactionClient,
  ): Promise<{ from: OrderStatus; to: OrderStatus }> {
    const run = async (tx: Prisma.TransactionClient) => {
      const current = await tx.order.findUnique({ where: { id: orderId }, select: { status: true } });
      if (!current) throw new NotFoundError("Order", orderId);

      const from = current.status as OrderStatus;
      const to = assertTransition(from, next, ORDER_TRANSITIONS);

      const result = await tx.order.updateMany({
        where: { id: orderId, status: current.status },
        data: {
          status: to,
          ...(to === "PAID" ? { paidAt: new Date() } : {}),
          ...(to === "CANCELLED" ? { cancelledAt: new Date() } : {}),
        },
      });
      if (result.count === 0) throw new ConflictError("Order status changed, please retry");

      await this.audit.record(
        {
          actorId: ctx.actorId ?? null,
          action: "order.status",
          entityType: "Order",
          entityId: orderId,
          before: { status: from },
          after: { status: to, ...(ctx.reason ? { reason: ctx.reason } : {}) },
        },
        tx,
      );
      return { from, to };
    };

    return db ? run(db) : this.prisma.$transaction(run);
  }

  async cancelPending(orderId: string, reason: string): Promise<boolean> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { status: true, items: { select: { variantId: true, qty: true } } },
    });
    if (!order || order.status !== "PENDING_PAYMENT") return false;

    try {
      await this.transition(orderId, "CANCELLED", { actorId: null, reason });
    } catch (err) {
      if (err instanceof ConflictError || err instanceof IllegalTransitionError) return false;
      throw err;
    }

    await this.inventory.release(orderId, order.items);
    return true;
  }

  async listForUser(userId: string, page: number, limit: number): Promise<OrderPage> {
    const where = { userId };
    const [total, rows] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * limit,
        take: limit,
        select: { id: true, orderNumber: true, status: true, total: true, createdAt: true },
      }),
    ]);

    return {
      items: rows.map((r) => ({
        id: r.id,
        orderNumber: r.orderNumber,
        status: r.status,
        total: r.total,
        createdAt: r.createdAt.toISOString(),
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getForUser(userId: string, id: string): Promise<OrderResponse> {
    const order = await this.prisma.order.findFirst({ where: { id, userId }, include: orderInclude });
    if (!order) throw new NotFoundError("Order", id);
    return toOrderResponse(order);
  }

  async getStatusForUser(userId: string, id: string): Promise<OrderStatusResponse> {
    const order = await this.prisma.order.findFirst({
      where: { id, userId },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        payments: { select: { status: true }, orderBy: { createdAt: "desc" }, take: 1 },
      },
    });
    if (!order) throw new NotFoundError("Order", id);

    return {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      paymentStatus: (order.payments[0]?.status as PaymentStatus | undefined) ?? null,
    };
  }
}