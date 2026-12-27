import { Inject, Injectable } from '@nestjs/common';
import { Prisma, PrismaClient } from '@repo/db';
import { computeUnitPrice, type ProductInput } from '@repo/shared';
import {
  ConflictError,
  DomainError,
  NotFoundError,
  ValidationError,
} from '../../common/errors/domain-errors';
import { isUniqueViolation } from '../../common/prisma/prisma-errors';
import { AuditService } from '../audit/audit.service';
import type { AdminProductListQuery, ProductListQuery } from './catalog.dto';
import { CatalogCacheService } from './catalog-cache.service';
import { CategoriesService } from './categories.service';

export const productInclude = {
  category: { select: { id: true, name: true, slug: true, parentId: true } },
  images: { orderBy: { sortOrder: 'asc' } },
  variants: { orderBy: { size: 'asc' } },
} satisfies Prisma.ProductInclude;

export type ProductRow = Prisma.ProductGetPayload<{
  include: typeof productInclude;
}>;
export type ProductStatusFilter = 'active' | 'inactive' | 'archived' | 'all';

export interface ProductVariantDto {
  id: string;
  size: string;
  sku?: string;
  stock?: number;
  inStock: boolean;
  priceDelta: number;
  unitPrice: number;
  isActive: boolean;
}

export interface ProductDto {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  category: { id: string; name: string; slug: string; parentId: string | null };
  basePrice: number;
  priceFrom: number;
  isActive: boolean;
  isArchived: boolean;
  isCustomizable: boolean;
  fulfillmentType: string;
  leadTimeDays: number;
  weightGrams: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  hsnCode: string | null;
  sizeChart: unknown;
  images: { publicId: string; alt: string | null; sortOrder: number }[];
  variants: ProductVariantDto[];
  createdAt: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export function toProductDto(p: ProductRow, admin: boolean): ProductDto {
  const variants: ProductVariantDto[] = p.variants
    .filter((v) => admin || v.isActive)
    .map((v) => ({
      id: v.id,
      size: v.size,
      ...(admin ? { sku: v.sku, stock: v.stock } : {}),
      inStock: v.stock > 0,
      priceDelta: v.priceDelta,
      unitPrice: computeUnitPrice({
        basePrice: p.basePrice,
        variantDelta: v.priceDelta,
      }),
      isActive: v.isActive,
    }));

  const activePrices = variants
    .filter((v) => v.isActive)
    .map((v) => v.unitPrice);

  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    description: p.description,
    category: p.category,
    basePrice: p.basePrice,
    priceFrom: activePrices.length ? Math.min(...activePrices) : p.basePrice,
    isActive: p.isActive,
    isArchived: p.isArchived,
    isCustomizable: p.isCustomizable,
    fulfillmentType: p.fulfillmentType,
    leadTimeDays: p.leadTimeDays,
    weightGrams: p.weightGrams,
    lengthCm: p.lengthCm,
    widthCm: p.widthCm,
    heightCm: p.heightCm,
    hsnCode: p.hsnCode,
    sizeChart: p.sizeChart,
    images: p.images.map((i) => ({
      publicId: i.publicId,
      alt: i.alt,
      sortOrder: i.sortOrder,
    })),
    variants,
    createdAt: p.createdAt.toISOString(),
  };
}

export function auditSnapshot(p: ProductRow): Record<string, unknown> {
  return {
    categoryId: p.categoryId,
    basePrice: p.basePrice,
    isCustomizable: p.isCustomizable,
    isActive: p.isActive,
    isArchived: p.isArchived,
    fulfillmentType: p.fulfillmentType,
    leadTimeDays: p.leadTimeDays,
    variants: p.variants.map((v) => ({
      size: v.size,
      sku: v.sku,
      stock: v.stock,
      priceDelta: v.priceDelta,
      isActive: v.isActive,
    })),
  };
}

const ORDER_BY: Record<
  ProductListQuery['sort'],
  Prisma.ProductOrderByWithRelationInput[]
> = {
  newest: [{ createdAt: 'desc' }, { id: 'desc' }],
  price_asc: [{ basePrice: 'asc' }, { id: 'asc' }],
  price_desc: [{ basePrice: 'desc' }, { id: 'desc' }],
};

export function buildProductWhere(
  q: ProductListQuery,
  categoryIds: string[] | undefined,
  status: ProductStatusFilter,
): Prisma.ProductWhereInput {
  const and: Prisma.ProductWhereInput[] = [];

  if (status === 'active') and.push({ isActive: true, isArchived: false });
  else if (status === 'inactive')
    and.push({ isActive: false, isArchived: false });
  else if (status === 'archived') and.push({ isArchived: true });

  if (categoryIds) and.push({ categoryId: { in: categoryIds } });
  if (q.q) {
    and.push({
      OR: [
        { name: { contains: q.q, mode: 'insensitive' } },
        { description: { contains: q.q, mode: 'insensitive' } },
      ],
    });
  }
  if (q.minPrice !== undefined || q.maxPrice !== undefined) {
    and.push({ basePrice: { gte: q.minPrice, lte: q.maxPrice } });
  }
  if (q.size)
    and.push({
      variants: { some: { size: q.size, isActive: true, stock: { gt: 0 } } },
    });
  if (q.customizable !== undefined)
    and.push({ isCustomizable: q.customizable });
  if (q.fulfillment) and.push({ fulfillmentType: q.fulfillment });

  return and.length ? { AND: and } : {};
}

@Injectable()
export class ProductsService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly categories: CategoriesService,
    private readonly cache: CatalogCacheService,
    private readonly audit: AuditService,
  ) {}

  listPublic(query: ProductListQuery): Promise<Paginated<ProductDto>> {
    return this.cache.list(query, () => this.queryList(query, 'active', false));
  }

  getPublicBySlug(slug: string): Promise<ProductDto> {
    return this.cache.detail(slug, async () => {
      const row = await this.prisma.product.findFirst({
        where: { slug, isActive: true, isArchived: false },
        include: productInclude,
      });
      if (!row) throw new NotFoundError('Product', slug);
      return toProductDto(row, false);
    });
  }

  adminList(query: AdminProductListQuery): Promise<Paginated<ProductDto>> {
    return this.queryList(query, query.status, true);
  }

  async adminGet(id: string): Promise<ProductDto> {
    const row = await this.prisma.product.findUnique({
      where: { id },
      include: productInclude,
    });
    if (!row) throw new NotFoundError('Product', id);
    return toProductDto(row, true);
  }

  async create(actorId: string, input: ProductInput): Promise<ProductDto> {
    const { variants, imagePublicIds, ...scalars } = input;

    try {
      const row = await this.prisma.$transaction(async (tx) => {
        await this.assertCategory(tx, input.categoryId);

        const created = await tx.product.create({
          data: {
            ...scalars,
            variants: { create: variants },
            images: {
              create: imagePublicIds.map((publicId, sortOrder) => ({
                publicId,
                sortOrder,
              })),
            },
          },
          include: productInclude,
        });

        await this.audit.record(
          {
            actorId,
            action: 'product.create',
            entityType: 'Product',
            entityId: created.id,
            after: auditSnapshot(created),
          },
          tx,
        );
        return created;
      });

      await this.cache.invalidate();
      return toProductDto(row, true);
    } catch (err) {
      this.rethrow(err);
    }
  }

  async update(
    actorId: string,
    id: string,
    input: ProductInput,
  ): Promise<ProductDto> {
    const { variants, imagePublicIds, ...scalars } = input;

    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const before = await tx.product.findUnique({
          where: { id },
          include: productInclude,
        });
        if (!before) throw new NotFoundError('Product', id);
        await this.assertCategory(tx, input.categoryId);

        await tx.product.update({
          where: { id },
          data: {
            ...scalars,
            description: scalars.description ?? null,
            hsnCode: scalars.hsnCode ?? null,
          },
        });

        await tx.productVariant.updateMany({
          where: {
            productId: id,
            size: { notIn: variants.map((v) => v.size) },
          },
          data: { isActive: false },
        });
        for (const v of variants) {
          await tx.productVariant.upsert({
            where: { productId_size: { productId: id, size: v.size } },
            create: { productId: id, ...v },
            update: {
              sku: v.sku,
              stock: v.stock,
              priceDelta: v.priceDelta,
              isActive: v.isActive,
            },
          });
        }

        await tx.productImage.deleteMany({ where: { productId: id } });
        if (imagePublicIds.length) {
          await tx.productImage.createMany({
            data: imagePublicIds.map((publicId, sortOrder) => ({
              productId: id,
              publicId,
              sortOrder,
            })),
          });
        }

        const after = await tx.product.findUniqueOrThrow({
          where: { id },
          include: productInclude,
        });

        await this.audit.record(
          {
            actorId,
            action: 'product.update',
            entityType: 'Product',
            entityId: id,
            before: auditSnapshot(before),
            after: auditSnapshot(after),
          },
          tx,
        );
        return after;
      });

      await this.cache.invalidate();
      return toProductDto(row, true);
    } catch (err) {
      this.rethrow(err);
    }
  }

  async archive(actorId: string, id: string): Promise<ProductDto> {
    const row = await this.prisma.$transaction(async (tx) => {
      const before = await tx.product.findUnique({
        where: { id },
        include: productInclude,
      });
      if (!before) throw new NotFoundError('Product', id);

      const after = await tx.product.update({
        where: { id },
        data: { isArchived: true, isActive: false },
        include: productInclude,
      });

      await this.audit.record(
        {
          actorId,
          action: 'product.archive',
          entityType: 'Product',
          entityId: id,
          before: auditSnapshot(before),
          after: auditSnapshot(after),
        },
        tx,
      );
      return after;
    });

    await this.cache.invalidate();
    return toProductDto(row, true);
  }

  private async queryList(
    q: ProductListQuery,
    status: ProductStatusFilter,
    admin: boolean,
  ): Promise<Paginated<ProductDto>> {
    let categoryIds: string[] | undefined;
    if (q.category) {
      const ids = await this.categories.findIdsForSlug(q.category);
      if (!ids)
        return {
          items: [],
          total: 0,
          page: q.page,
          limit: q.limit,
          totalPages: 0,
        };
      categoryIds = ids;
    }

    const where = buildProductWhere(q, categoryIds, status);
    const [total, rows] = await Promise.all([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        include: productInclude,
        orderBy: ORDER_BY[q.sort],
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
    ]);

    return {
      items: rows.map((r) => toProductDto(r, admin)),
      total,
      page: q.page,
      limit: q.limit,
      totalPages: Math.ceil(total / q.limit),
    };
  }

  private async assertCategory(
    db: Pick<PrismaClient, 'category'>,
    id: string,
  ): Promise<void> {
    const found = await db.category.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!found) throw new ValidationError('Category does not exist');
  }

  private rethrow(err: unknown): never {
    if (err instanceof DomainError) throw err;
    if (isUniqueViolation(err))
      throw new ConflictError('Slug or SKU already exists');
    throw err;
  }
}
