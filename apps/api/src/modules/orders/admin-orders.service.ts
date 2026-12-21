import { Inject, Injectable } from "@nestjs/common";
import { Prisma, PrismaClient } from "@repo/db";
import type { OrderStatus, PaymentStatus, ShipmentStatus } from "@repo/shared";
import { NotFoundError } from "../../common/errors/domain-errors";

export interface AdminOrderListQuery {
  page: number;
  limit: number;
  status?: OrderStatus;
  payment?: PaymentStatus;
  shipment?: ShipmentStatus;
  q?: string;
}

export interface AdminOrderSummary {
  id: string;
  orderNumber: string;
  createdAt: string;
  status: OrderStatus;
  total: number;
  customer: { email: string; name: string | null };
  paymentStatus: PaymentStatus | null;
  shipmentStatus: ShipmentStatus | null;
}

export interface AdminOrderDetail {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  createdAt: string;
  paidAt: string | null;
  subtotal: number;
  shippingFee: number;
  discount: number;
  total: number;
  addressSnapshot: Record<string, unknown>;
  customer: { id: string; email: string; name: string | null; phone: string | null };
  items: {
    id: string;
    productName: string;
    sku: string;
    size: string;
    qty: number;
    unitPrice: number;
    lineTotal: number;
    fulfillmentType: "READY_STOCK" | "MADE_TO_ORDER";
    isReturnable: boolean;
    customizationId: string | null;
    returnRequested: boolean;
    refundedAmount: number;
  }[];
  payments: {
    id: string;
    rpOrderId: string;
    rpPaymentId: string | null;
    amount: number;
    status: PaymentStatus;
    method: string | null;
    errorCode: string | null;
    errorReason: string | null;
    capturedAt: string | null;
    createdAt: string;
    refunds: { id: string; amount: number; status: "PENDING" | "PROCESSED" | "FAILED"; reason: string | null; createdAt: string }[];
  }[];
  shipments: {
    id: string;
    isReturn: boolean;
    status: ShipmentStatus;
    awb: string | null;
    courier: string | null;
    trackingUrl: string | null;
    edd: string | null;
    attempts: number;
    lastError: string | null;
    bookedAtCourier: boolean;
    createdAt: string;
    events: { status: ShipmentStatus; rawStatus: string; location: string | null; occurredAt: string }[];
  }[];
}

export interface AdminPage<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

const detailInclude = {
  user: true,
  items: { orderBy: { createdAt: "asc" } },
  payments: { orderBy: { createdAt: "asc" }, include: { refunds: { orderBy: { createdAt: "asc" } } } },
  shipments: { orderBy: { createdAt: "asc" }, include: { events: { orderBy: { occurredAt: "desc" } } } },
} satisfies Prisma.OrderInclude;

const iso = (d: Date | null): string | null => d?.toISOString() ?? null;

@Injectable()
export class AdminOrdersService {
  constructor(@Inject(PrismaClient) private readonly prisma: PrismaClient) {}

  async list(query: AdminOrderListQuery): Promise<AdminPage<AdminOrderSummary>> {
    const and: Prisma.OrderWhereInput[] = [];
    if (query.status) and.push({ status: query.status });
    if (query.payment) and.push({ payments: { some: { status: query.payment } } });
    if (query.shipment) and.push({ shipments: { some: { status: query.shipment, isReturn: false } } });
    if (query.q) {
      and.push({
        OR: [
          { orderNumber: { contains: query.q, mode: "insensitive" } },
          { user: { email: { contains: query.q, mode: "insensitive" } } },
        ],
      });
    }
    const where: Prisma.OrderWhereInput = and.length ? { AND: and } : {};

    const [total, rows] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        select: {
          id: true,
          orderNumber: true,
          createdAt: true,
          status: true,
          total: true,
          user: { select: { email: true, name: true } },
          payments: { select: { status: true }, orderBy: { createdAt: "desc" }, take: 1 },
          shipments: { where: { isReturn: false }, select: { status: true }, orderBy: { createdAt: "desc" }, take: 1 },
        },
      }),
    ]);

    return {
      items: rows.map((r) => ({
        id: r.id,
        orderNumber: r.orderNumber,
        createdAt: r.createdAt.toISOString(),
        status: r.status,
        total: r.total,
        customer: r.user,
        paymentStatus: r.payments[0]?.status ?? null,
        shipmentStatus: r.shipments[0]?.status ?? null,
      })),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
    };
  }

  async get(id: string): Promise<AdminOrderDetail> {
    const o = await this.prisma.order.findUnique({ where: { id }, include: detailInclude });
    if (!o) throw new NotFoundError("Order", id);

    return {
      id: o.id,
      orderNumber: o.orderNumber,
      status: o.status,
      createdAt: o.createdAt.toISOString(),
      paidAt: iso(o.paidAt),
      subtotal: o.subtotal,
      shippingFee: o.shippingFee,
      discount: o.discount,
      total: o.total,
      addressSnapshot: (o.addressSnapshot ?? {}) as Record<string, unknown>,
      customer: { id: o.user.id, email: o.user.email, name: o.user.name, phone: o.user.phone },
      items: o.items.map((i) => ({
        id: i.id,
        productName: i.productName,
        sku: i.sku,
        size: i.size,
        qty: i.qty,
        unitPrice: i.unitPrice,
        lineTotal: i.lineTotal,
        fulfillmentType: i.fulfillmentType,
        isReturnable: i.isReturnable,
        customizationId: i.customizationId,
        returnRequested: i.returnRequestedAt !== null,
        refundedAmount: i.refundedAmount,
      })),
      payments: o.payments.map((p) => ({
        id: p.id,
        rpOrderId: p.rpOrderId,
        rpPaymentId: p.rpPaymentId,
        amount: p.amount,
        status: p.status,
        method: p.method,
        errorCode: p.errorCode,
        errorReason: p.errorReason,
        capturedAt: iso(p.capturedAt),
        createdAt: p.createdAt.toISOString(),
        refunds: p.refunds.map((r) => ({
          id: r.id,
          amount: r.amount,
          status: r.status,
          reason: r.reason,
          createdAt: r.createdAt.toISOString(),
        })),
      })),
      shipments: o.shipments.map((s) => ({
        id: s.id,
        isReturn: s.isReturn,
        status: s.status,
        awb: s.awb,
        courier: s.courier,
        trackingUrl: s.trackingUrl,
        edd: iso(s.edd),
        attempts: s.attempts,
        lastError: s.lastError,
        bookedAtCourier: s.srShipmentId !== null,
        createdAt: s.createdAt.toISOString(),
        events: s.events.map((e) => ({
          status: e.status,
          rawStatus: e.rawStatus,
          location: e.location,
          occurredAt: e.occurredAt.toISOString(),
        })),
      })),
    };
  }
}