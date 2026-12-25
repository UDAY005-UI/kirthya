export type TransitionMap<S extends string> = Readonly<Record<S, readonly S[]>>;

export const ORDER_STATUSES = [
  "PENDING_PAYMENT",
  "PAID",
  "IN_PRODUCTION",
  "READY_TO_SHIP",
  "SHIPPED",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
  "REFUNDED",
  "RTO",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_TRANSITIONS: TransitionMap<OrderStatus> = {
  PENDING_PAYMENT: ["PAID", "CANCELLED"],
  PAID: ["IN_PRODUCTION", "READY_TO_SHIP", "CANCELLED"],
  IN_PRODUCTION: ["READY_TO_SHIP", "CANCELLED"],
  READY_TO_SHIP: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["OUT_FOR_DELIVERY", "DELIVERED", "RTO"],
  OUT_FOR_DELIVERY: ["DELIVERED", "RTO"],
  DELIVERED: [],
  CANCELLED: ["REFUNDED"],
  RTO: ["REFUNDED"],
  REFUNDED: [],
};

export const PAYMENT_STATUSES = ["CREATED", "AUTHORIZED", "CAPTURED", "FAILED", "REFUNDED"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_TRANSITIONS: TransitionMap<PaymentStatus> = {
  CREATED: ["AUTHORIZED", "CAPTURED", "FAILED"],
  AUTHORIZED: ["CAPTURED", "FAILED"],
  FAILED: ["AUTHORIZED", "CAPTURED"],
  CAPTURED: ["REFUNDED"],
  REFUNDED: [],
};

export const SHIPMENT_STATUSES = [
  "PENDING_CREATION",
  "CREATED",
  "AWB_ASSIGNED",
  "PICKUP_SCHEDULED",
  "SHIPPED",
  "IN_TRANSIT",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "RTO",
  "CANCELLED",
] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

export const SHIPMENT_TRANSITIONS: TransitionMap<ShipmentStatus> = {
  PENDING_CREATION: ["CREATED", "CANCELLED"],
  CREATED: ["AWB_ASSIGNED", "CANCELLED"],
  AWB_ASSIGNED: ["PICKUP_SCHEDULED", "CANCELLED"],
  PICKUP_SCHEDULED: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED", "RTO"],
  IN_TRANSIT: ["OUT_FOR_DELIVERY", "DELIVERED", "RTO"],
  OUT_FOR_DELIVERY: ["DELIVERED", "RTO"],
  DELIVERED: [],
  RTO: [],
  CANCELLED: [],
};

export const CUSTOMIZATION_STATUSES = ["PENDING", "APPROVED", "REJECTED", "EXPIRED"] as const;
export type CustomizationStatus = (typeof CUSTOMIZATION_STATUSES)[number];

export const CUSTOMIZATION_TRANSITIONS: TransitionMap<CustomizationStatus> = {
  PENDING: ["APPROVED", "REJECTED", "EXPIRED"],
  APPROVED: ["EXPIRED"],
  REJECTED: [],
  EXPIRED: [],
};