import { z } from "zod";
import { ORDER_STATUSES, PAYMENT_STATUSES, SHIPMENT_STATUSES } from "../statuses.js";
import { fulfillmentTypeSchema, paiseSchema, sizeSchema } from "./product.schema.js";

export const orderStatusSchema = z.enum(ORDER_STATUSES);
export const paymentStatusSchema = z.enum(PAYMENT_STATUSES);
export const shipmentStatusSchema = z.enum(SHIPMENT_STATUSES);

export const orderItemResponseSchema = z.object({
  id: z.string(),
  variantId: z.string(),
  productName: z.string(),
  sku: z.string(),
  size: sizeSchema,
  qty: z.number().int(),
  unitPrice: paiseSchema,
  lineTotal: paiseSchema,
  fulfillmentType: fulfillmentTypeSchema,
  isReturnable: z.boolean(),
  isReplaceable: z.boolean(),
  returnWindowDays: z.number().int(),
  customizationId: z.string().nullable(),
});
export type OrderItemResponse = z.infer<typeof orderItemResponseSchema>;

export const shipmentEventResponseSchema = z.object({
  status: shipmentStatusSchema,
  location: z.string().nullable(),
  occurredAt: z.string(),
});

export const shipmentResponseSchema = z.object({
  id: z.string(),
  /** true for the pickup that brings a returned item back to us */
  isReturn: z.boolean(),
  status: shipmentStatusSchema,
  awb: z.string().nullable(),
  courier: z.string().nullable(),
  trackingUrl: z.string().nullable(),
  edd: z.string().nullable(),
  events: z.array(shipmentEventResponseSchema),
});
export type ShipmentResponse = z.infer<typeof shipmentResponseSchema>;

export const orderResponseSchema = z.object({
  id: z.string(),
  orderNumber: z.string(),
  status: orderStatusSchema,
  subtotal: paiseSchema,
  shippingFee: paiseSchema,
  discount: paiseSchema,
  total: paiseSchema,
  currency: z.literal("INR"),
  addressSnapshot: z.record(z.string(), z.unknown()),
  items: z.array(orderItemResponseSchema),
  shipments: z.array(shipmentResponseSchema),
  paidAt: z.string().nullable(),
  createdAt: z.string(),
});
export type OrderResponse = z.infer<typeof orderResponseSchema>;

export const orderSummarySchema = orderResponseSchema.pick({
  id: true,
  orderNumber: true,
  status: true,
  total: true,
  createdAt: true,
});
export type OrderSummary = z.infer<typeof orderSummarySchema>;

export const orderStatusResponseSchema = z.object({
  id: z.string(),
  orderNumber: z.string(),
  status: orderStatusSchema,
  paymentStatus: paymentStatusSchema.nullable(),
});
export type OrderStatusResponse = z.infer<typeof orderStatusResponseSchema>;