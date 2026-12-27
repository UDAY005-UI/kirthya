import type { PrismaClient } from '@repo/db';
import { ConflictError } from '../../common/errors/domain-errors';
import type { AuditService } from '../audit/audit.service';
import type { CatalogCacheService } from './catalog-cache.service';
import type { CategoriesService } from './categories.service';
import { productInput, productRow } from './catalog.test-utils';
import { ProductsService } from './products.service';

type MockGroup = Record<string, jest.Mock>;

function setup() {
  const tx: Record<string, MockGroup> = {
    category: { findUnique: jest.fn().mockResolvedValue({ id: 'cat_1' }) },
    product: {
      create: jest.fn(),
      update: jest.fn(),
      findUnique: jest.fn().mockResolvedValue(productRow()),
      findUniqueOrThrow: jest.fn().mockResolvedValue(productRow()),
    },
    productVariant: { updateMany: jest.fn(), upsert: jest.fn() },
    productImage: { deleteMany: jest.fn(), createMany: jest.fn() },
  };
  const prisma = {
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) =>
      Promise.resolve(fn(tx)),
    ),
    product: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
    },
  };
  const audit = { record: jest.fn() };
  const cache = {
    invalidate: jest.fn(),
    list: jest.fn((_q: unknown, loader: () => unknown) => loader()),
    detail: jest.fn((_s: string, loader: () => unknown) => loader()),
  };
  const categories = { findIdsForSlug: jest.fn() };

  const service = new ProductsService(
    prisma as unknown as PrismaClient,
    categories as unknown as CategoriesService,
    cache as unknown as CatalogCacheService,
    audit as unknown as AuditService,
  );
  return { service, tx, prisma, audit, cache, categories };
}

describe('ProductsService', () => {
  it('saves price delta and flags and returns them', async () => {
    const { service, tx, audit, cache } = setup();
    const flags = { isCustomizable: true };
    tx.product.create.mockResolvedValue(productRow(flags));

    const dto = await service.create('admin_1', productInput(flags));

    const [{ data }] = tx.product.create.mock.calls[0] as [
      { data: { variants: { create: unknown[] } } },
    ];
    expect(data).toMatchObject(flags);
    expect(data.variants.create).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ size: 'XL', priceDelta: 270000 }),
      ]),
    );
    expect(dto).toMatchObject(flags);
    expect(dto.variants.find((v) => v.size === 'XL')?.unitPrice).toBe(
      899900 + 270000,
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ actorId: 'admin_1', action: 'product.create' }),
      tx,
    );
    expect(cache.invalidate).toHaveBeenCalledTimes(1);
  });

  it('hides sku and stock from the public but shows them to admins', async () => {
    const { service, prisma } = setup();
    prisma.product.findFirst.mockResolvedValue(productRow());

    const pub = await service.getPublicBySlug('test-saree');
    expect(pub.variants[0]).not.toHaveProperty('sku');
    expect(pub.variants[0]).not.toHaveProperty('stock');
    expect(pub.variants[1]).toMatchObject({
      inStock: false,
      unitPrice: 1169900,
    });
    expect(pub.priceFrom).toBe(899900);
  });

  it('includes child category ids when filtering by a parent slug', async () => {
    const { service, prisma, categories } = setup();
    categories.findIdsForSlug.mockResolvedValue([
      'parent',
      'child_1',
      'child_2',
    ]);

    await service.listPublic({
      category: 'ethnic-wear',
      sort: 'newest',
      page: 1,
      limit: 12,
      size: undefined,
      fulfillment: undefined,
    });

    const [{ where }] = prisma.product.findMany.mock.calls[0] as [
      { where: { AND: unknown[] } },
    ];
    expect(where.AND).toContainEqual({
      categoryId: { in: ['parent', 'child_1', 'child_2'] },
    });
  });

  it('deactivates variants removed on update instead of deleting them', async () => {
    const { service, tx, audit } = setup();

    await service.update(
      'admin_1',
      'prod_1',
      productInput({
        variants: [
          { size: 'M', sku: 'SAR-M', stock: 9, priceDelta: 0, isActive: true },
        ],
      }),
    );

    expect(tx.productVariant.updateMany).toHaveBeenCalledWith({
      where: { productId: 'prod_1', size: { notIn: ['M'] } },
      data: { isActive: false },
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'product.update' }),
      tx,
    );
  });

  it('maps a unique violation to ConflictError', async () => {
    const { service, tx } = setup();
    tx.product.create.mockRejectedValue({ code: 'P2002' });
    await expect(
      service.create('admin_1', productInput()),
    ).rejects.toBeInstanceOf(ConflictError);
  });
});
