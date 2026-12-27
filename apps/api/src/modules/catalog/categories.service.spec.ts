import type { PrismaClient } from '@repo/db';
import { ValidationError } from '../../common/errors/domain-errors';
import type { CatalogCacheService } from './catalog-cache.service';
import {
  buildCategoryTree,
  CategoriesService,
  type CategoryRow,
} from './categories.service';

const rows: CategoryRow[] = [
  {
    id: 'w',
    name: 'Western Wear',
    slug: 'western-wear',
    parentId: null,
    sortOrder: 1,
  },
  {
    id: 'e',
    name: 'Ethnic Wear',
    slug: 'ethnic-wear',
    parentId: null,
    sortOrder: 0,
  },
  { id: 'e2', name: 'Sarees', slug: 'sarees', parentId: 'e', sortOrder: 1 },
  { id: 'e1', name: 'Suits', slug: 'suits', parentId: 'e', sortOrder: 0 },
  { id: 'w1', name: 'Dresses', slug: 'dresses', parentId: 'w', sortOrder: 0 },
  {
    id: 'orphan',
    name: 'Orphan',
    slug: 'orphan',
    parentId: 'missing',
    sortOrder: 0,
  },
];

function setup() {
  const prisma = {
    category: {
      findMany: jest.fn().mockResolvedValue(rows),
      findUnique: jest.fn(),
    },
  };
  const cache = {
    tree: jest.fn((loader: () => unknown) => loader()),
    invalidate: jest.fn(),
  };
  const service = new CategoriesService(
    prisma as unknown as PrismaClient,
    cache as unknown as CatalogCacheService,
  );
  return { service, prisma };
}

describe('buildCategoryTree', () => {
  it('builds two levels sorted by sortOrder and drops orphans', () => {
    const tree = buildCategoryTree(rows);
    expect(tree.map((n) => n.slug)).toEqual(['ethnic-wear', 'western-wear']);
    expect(tree[0].children.map((c) => c.slug)).toEqual(['suits', 'sarees']);
    expect(JSON.stringify(tree)).not.toContain('orphan');
  });
});

describe('CategoriesService', () => {
  it('returns the parent plus its children for a parent slug', async () => {
    const { service } = setup();
    expect((await service.findIdsForSlug('ethnic-wear'))?.sort()).toEqual([
      'e',
      'e1',
      'e2',
    ]);
  });

  it('returns only itself for a child slug, and null for unknown', async () => {
    const { service } = setup();
    expect(await service.findIdsForSlug('suits')).toEqual(['e1']);
    expect(await service.findIdsForSlug('nope')).toBeNull();
  });

  it('rejects a third level', async () => {
    const { service, prisma } = setup();
    prisma.category.findUnique.mockResolvedValue({ id: 'e1', parentId: 'e' });
    await expect(
      service.create({
        name: 'Deep',
        slug: 'deep',
        parentId: 'e1',
        sortOrder: 0,
        isActive: true,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
