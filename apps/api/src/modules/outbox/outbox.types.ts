export interface OrderPaidPayload {
  orderId: string;
  orderNumber: string;
  paymentId: string;
  source: "verify" | "webhook" | "reconciliation";
}

export interface ShipmentCreatedPayload {
  shipmentId: string;
  orderId: string;
  orderNumber: string;
  awb: string | null;
  courier: string | null;
  isReturn: boolean;
}

export interface ShipmentUpdatedPayload {
  shipmentId: string;
  orderId: string;
  status: string;
  isReturn: boolean;
  awb: string | null;
}

export interface OrderCancelledPayload {
  orderId: string;
  orderNumber: string;
  byAdmin: boolean;
}

export interface ReturnEventPayload {
  orderId: string;
  orderNumber: string;
  itemIds: string[];
  reason?: string;
}

export interface CustomizationDecisionPayload {
  customizationId: string;
  userId: string;
  productId: string;
  status: "APPROVED" | "REJECTED";
  finalPrice: number | null;
  leadTime: number | null;
  expiresAt: string | null;
}

export interface OutboxEventMap {
  "order.paid": OrderPaidPayload;
  "shipment.created": ShipmentCreatedPayload;
  "shipment.updated": ShipmentUpdatedPayload;
  "order.cancelled": OrderCancelledPayload;
  "return.requested": ReturnEventPayload;
  "return.approved": ReturnEventPayload;
  "return.rejected": ReturnEventPayload;
  "customization.approved": CustomizationDecisionPayload;
  "customization.rejected": CustomizationDecisionPayload;
}

export type OutboxEventType = keyof OutboxEventMap;

export interface OutboxMessage<T = unknown> {
  id: string;
  type: string;
  aggregateId: string;
  payload: T;
  createdAt: Date;
  attempts: number;
}

export interface OutboxHandler {
  handle(message: OutboxMessage): Promise<void>;
}