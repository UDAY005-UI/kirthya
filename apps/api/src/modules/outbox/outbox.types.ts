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



export interface OutboxEventMap {
  "order.paid": OrderPaidPayload;
  "shipment.created": ShipmentCreatedPayload;
  "shipment.updated": ShipmentUpdatedPayload;
  "order.cancelled": OrderCancelledPayload;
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