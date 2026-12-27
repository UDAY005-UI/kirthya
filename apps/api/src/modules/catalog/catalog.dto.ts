import { fulfillmentTypeSchema, productSchema, sizeSchema } from '@repo/shared';
import { z } from 'zod';
import { createZodDto } from '../../common/validation/zod-dto';

const boolFlag = z.enum(['true', 'false']).transform((v) => v === 'true');

const productListBase = z.object({
  category: z.string().trim().min(1).optional(),
  q: z.string().trim().min(1).max(100).optional(),
  size: sizeSchema.optional(),
  minPrice: z.coerce.number().int().nonnegative().optional(),
  maxPrice: z.coerce.number().int().nonnegative().optional(),
  customizable: boolFlag.optional(),
  fulfillment: fulfillmentTypeSchema.optional(),
  sort: z.enum(['newest', 'price_asc', 'price_desc']).default('newest'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(48).default(12),
});

const priceRangeOk = (q: { minPrice?: number; maxPrice?: number }): boolean =>
  q.minPrice === undefined ||
  q.maxPrice === undefined ||
  q.minPrice <= q.maxPrice;
const priceRangeIssue = {
  message: 'minPrice cannot exceed maxPrice',
  path: ['minPrice'],
};

export const productListQuerySchema = productListBase.refine(
  priceRangeOk,
  priceRangeIssue,
);
export const adminProductListQuerySchema = productListBase
  .extend({
    status: z.enum(['active', 'inactive', 'archived', 'all']).default('all'),
  })
  .refine(priceRangeOk, priceRangeIssue);

const slugSchema = z
  .string()
  .trim()
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Slug must be lowercase words separated by hyphens',
  );

export const categoryCreateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: slugSchema,
  parentId: z.string().min(1).nullish(),
  sortOrder: z.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
});

export const categoryUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    slug: slugSchema.optional(),
    parentId: z.string().min(1).nullable().optional(),
    sortOrder: z.number().int().min(0).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: 'Provide at least one field to update',
  });

export type ProductListQuery = z.infer<typeof productListQuerySchema>;
export type AdminProductListQuery = z.infer<typeof adminProductListQuerySchema>;
export type CategoryCreateInput = z.infer<typeof categoryCreateSchema>;
export type CategoryUpdateInput = z.infer<typeof categoryUpdateSchema>;

export class ProductListQueryDto extends createZodDto(productListQuerySchema) {}
export class AdminProductListQueryDto extends createZodDto(
  adminProductListQuerySchema,
) {}
export class ProductBodyDto extends createZodDto(productSchema) {}
export class CategoryCreateDto extends createZodDto(categoryCreateSchema) {}
export class CategoryUpdateDto extends createZodDto(categoryUpdateSchema) {}
