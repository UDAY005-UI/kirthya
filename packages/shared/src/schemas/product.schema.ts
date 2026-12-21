import { z } from "zod";
import { FULFILLMENT_TYPES, MAX_PRODUCT_IMAGES, SIZES } from "../constants.js";

export const paiseSchema = z.number().int().nonnegative();
export const sizeSchema = z.enum(SIZES);
export const fulfillmentTypeSchema = z.enum(FULFILLMENT_TYPES);

export const variantSchema = z.object({
  size: sizeSchema,
  sku: z.string().trim().min(1).max(64),
  stock: z.number().int().nonnegative(),
  priceDelta: z.number().int(),
  isActive: z.boolean().default(true),
});
export type VariantInput = z.infer<typeof variantSchema>;

export const productFlagsSchema = z.object({
  isCustomizable: z.boolean().default(false),
  customizationFee: paiseSchema.default(0),
  isReturnable: z.boolean().default(true),
  isReplaceable: z.boolean().default(true),
  returnWindowDays: z.number().int().min(0).max(60).default(7),
});

export const productSchema = productFlagsSchema
  .extend({
    categoryId: z.string().min(1),
    name: z.string().trim().min(2).max(200),
    slug: z
      .string()
      .trim()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be lowercase words separated by hyphens"),
    description: z.string().max(5000).optional(),
    basePrice: paiseSchema.positive(),
    isActive: z.boolean().default(true),
    fulfillmentType: fulfillmentTypeSchema.default("READY_STOCK"),
    leadTimeDays: z.number().int().min(0).max(365).default(0),
    weightGrams: z.number().int().positive(),
    lengthCm: z.number().int().positive(),
    widthCm: z.number().int().positive(),
    heightCm: z.number().int().positive(),
    hsnCode: z.string().regex(/^[0-9]{4,8}$/).optional(),
    imagePublicIds: z.array(z.string().min(1)).max(MAX_PRODUCT_IMAGES).default([]),
    variants: z.array(variantSchema).min(1),
  })
  .superRefine((p, ctx) => {
    const sizes = p.variants.map((v) => v.size);
    if (new Set(sizes).size !== sizes.length) {
      ctx.addIssue({ code: "custom", path: ["variants"], message: "Each size can appear only once" });
    }
    const skus = p.variants.map((v) => v.sku);
    if (new Set(skus).size !== skus.length) {
      ctx.addIssue({ code: "custom", path: ["variants"], message: "SKUs must be unique" });
    }
    if (p.fulfillmentType === "MADE_TO_ORDER" && p.leadTimeDays < 1) {
      ctx.addIssue({ code: "custom", path: ["leadTimeDays"], message: "Made-to-order needs a lead time" });
    }
    if (!p.isReturnable && p.returnWindowDays > 0) {
      ctx.addIssue({ code: "custom", path: ["returnWindowDays"], message: "Non-returnable items have no window" });
    }
    p.variants.forEach((v, i) => {
      if (p.basePrice + v.priceDelta < 0) {
        ctx.addIssue({ code: "custom", path: ["variants", i, "priceDelta"], message: "Price would be negative" });
      }
    });
  });
export type ProductInput = z.infer<typeof productSchema>;