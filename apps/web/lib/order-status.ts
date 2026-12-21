import type { OrderStatus, PaymentStatus, ShipmentStatus } from "@repo/shared";

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "Awaiting payment",
  PAID: "Order confirmed",
  IN_PRODUCTION: "Being made",
  READY_TO_SHIP: "Ready to ship",
  SHIPPED: "Shipped",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  RETURN_REQUESTED: "Return requested",
  RETURNED: "Returned",
  REFUNDED: "Refunded",
  RTO: "Returned to seller",
};

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  CREATED: "Not paid",
  AUTHORIZED: "Authorized",
  CAPTURED: "Paid",
  FAILED: "Failed",
  REFUNDED: "Refunded",
};

export const SHIPMENT_STATUS_LABEL: Record<ShipmentStatus, string> = {
  PENDING_CREATION: "Not booked yet",
  CREATED: "Booked",
  AWB_ASSIGNED: "Courier assigned",
  PICKUP_SCHEDULED: "Pickup scheduled",
  SHIPPED: "Picked up",
  IN_TRANSIT: "In transit",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  RTO: "Returning to seller",
  CANCELLED: "Cancelled",
};

export type StatusTone = "good" | "progress" | "warn" | "bad";

export function statusTone(status: OrderStatus): StatusTone {
  switch (status) {
    case "DELIVERED":
    case "PAID":
      return "good";
    case "IN_PRODUCTION":
    case "READY_TO_SHIP":
    case "SHIPPED":
    case "OUT_FOR_DELIVERY":
      return "progress";
    case "PENDING_PAYMENT":
    case "RETURN_REQUESTED":
    case "RETURNED":
      return "warn";
    default:
      return "bad";
  }
}

export const STATUS_MESSAGE: Partial<Record<OrderStatus, string>> = {
  PAID: "Thank you! We have received your payment and your order is confirmed.",
  IN_PRODUCTION: "Your order is being made. We will ship it as soon as it is ready.",
  READY_TO_SHIP: "Your order is packed and waiting for the courier.",
  SHIPPED: "Your order is on its way.",
  OUT_FOR_DELIVERY: "Your order is out for delivery today.",
  DELIVERED: "Your order has been delivered.",
  CANCELLED: "This order was cancelled. If you paid, the money is refunded to you.",
  RETURN_REQUESTED: "We have your return request. We will arrange the pickup and email you.",
  RETURNED: "We have received your return and are processing your refund.",
  REFUNDED: "This order has been refunded.",
  RTO: "The courier could not deliver this order and it is coming back to us.",
};

const dateFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const dayFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

export const formatOrderDate = (iso: string): string => dateFormat.format(new Date(iso));
export const formatDay = (date: Date | string): string => dayFormat.format(typeof date === "string" ? new Date(date) : date);

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** The address saved on the order, as lines to show. It is a snapshot, so it never changes after the order. */
export function snapshotAddressLines(snapshot: Record<string, unknown>): string[] {
  const person = [text(snapshot.receiverName), text(snapshot.receiverPhone)].filter(Boolean).join(" · ");
  const street = [snapshot.house, snapshot.street, snapshot.area, snapshot.landmark].map(text).filter(Boolean).join(", ");
  const place = [text(snapshot.city), `${text(snapshot.state)} ${text(snapshot.pincode)}`.trim()].filter(Boolean).join(", ");
  return [person, street, place].filter(Boolean);
}