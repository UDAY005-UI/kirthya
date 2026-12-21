import { z } from "zod";
import { MAX_CUSTOMIZATION_IMAGES, MAX_QUOTE_VALIDITY_HOURS, QUOTE_VALIDITY_HOURS } from "../constants.js";
import { CUSTOMIZATION_STATUSES } from "../statuses.js";
import { paiseSchema } from "./product.schema.js";

export const customizationStatusSchema = z.enum(CUSTOMIZATION_STATUSES);

export const customizationRequestSchema = z.object({
  productId: z.string().min(1),
  notes: z.string().trim().min(10).max(2000),
  images: z.array(z.string().min(1)).max(MAX_CUSTOMIZATION_IMAGES).default([]),
});
export type CustomizationRequestInput = z.infer<typeof customizationRequestSchema>;

export const customizationApprovalSchema = z.object({
  finalPrice: paiseSchema.positive(),
  leadTime: z.number().int().min(1).max(365),
  validityHours: z.number().int().min(1).max(MAX_QUOTE_VALIDITY_HOURS).default(QUOTE_VALIDITY_HOURS),
  adminNotes: z.string().trim().max(2000).optional(),
});
export type CustomizationApprovalInput = z.infer<typeof customizationApprovalSchema>;

export const customizationRejectionSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});
export type CustomizationRejectionInput = z.infer<typeof customizationRejectionSchema>;

export const customizationResponseSchema = z.object({
  id: z.string(),
  productId: z.string(),
  status: customizationStatusSchema,
  notes: z.string(),
  images: z.array(z.string()),
  adminNotes: z.string().nullable(),
  finalPrice: paiseSchema.nullable(),
  leadTime: z.number().int().nullable(),
  expiresAt: z.string().nullable(),
  createdAt: z.string(),
});
export type CustomizationResponse = z.infer<typeof customizationResponseSchema>;