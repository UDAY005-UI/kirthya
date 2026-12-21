import type { OrderStatus, PaymentStatus, ShipmentStatus } from "@repo/shared";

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

export interface PendingShipment {
  id: string;
  orderId: string;
  isReturn: boolean;
  status: ShipmentStatus;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  order: { orderNumber: string };
}