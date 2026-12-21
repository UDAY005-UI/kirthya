import { z } from "zod";
import { MAX_CART_LINES, MAX_QTY_PER_LINE } from "../constants.js";
import { paiseSchema, sizeSchema } from "./product.schema.js";

export const cartLineSchema = z.object({
  variantId: z.string().min(1),
  qty: z.number().int().min(1).max(MAX_QTY_PER_LINE),
  customizationId: z.string().min(1).optional(),
});
export type CartLineInput = z.infer<typeof cartLineSchema>;

export const cartQuoteRequestSchema = z.object({
  items: z.array(cartLineSchema).min(1).max(MAX_CART_LINES),
});
export type CartQuoteRequest = z.infer<typeof cartQuoteRequestSchema>;

export const cartUpdateSchema = z.object({
  items: z.array(cartLineSchema).max(MAX_CART_LINES),
});
export type CartUpdateInput = z.infer<typeof cartUpdateSchema>;

export const cartMergeSchema = cartUpdateSchema;

export const quoteIssueSchema = z.object({
  variantId: z.string(),
  code: z.enum([
    "NOT_FOUND",
    "INACTIVE",
    "OUT_OF_STOCK",
    "QTY_REDUCED",
    "CUSTOMIZATION_PENDING",
    "CUSTOMIZATION_EXPIRED",
    "CUSTOMIZATION_REJECTED",
  ]),
  message: z.string(),
});
export type QuoteIssue = z.infer<typeof quoteIssueSchema>;

export const quoteLineSchema = z.object({
  variantId: z.string(),
  productId: z.string(),
  productName: z.string(),
  slug: z.string(),
  size: sizeSchema,
  qty: z.number().int(),
  unitPrice: paiseSchema,
  lineTotal: paiseSchema,
  customizationId: z.string().optional(),
  availableStock: z.number().int(),
});
export type QuoteLine = z.infer<typeof quoteLineSchema>;

export const cartQuoteResponseSchema = z.object({
  lines: z.array(quoteLineSchema),
  issues: z.array(quoteIssueSchema),
  subtotal: paiseSchema,
  shippingFee: paiseSchema,
  discount: paiseSchema,
  total: paiseSchema,
  currency: z.literal("INR"),
});
export type CartQuoteResponse = z.infer<typeof cartQuoteResponseSchema>;

export const checkoutRequestSchema = z.object({
  addressId: z.string().min(1),
});
export type CheckoutRequest = z.infer<typeof checkoutRequestSchema>;

export const checkoutResponseSchema = z.object({
  orderId: z.string(),
  orderNumber: z.string(),
  razorpayOrderId: z.string(),
  razorpayKeyId: z.string(),
  amount: paiseSchema,
  currency: z.literal("INR"),
});
export type CheckoutResponse = z.infer<typeof checkoutResponseSchema>;

export const paymentVerifySchema = z.object({
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});
export type PaymentVerifyInput = z.infer<typeof paymentVerifySchema>;