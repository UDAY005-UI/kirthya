import { Inject, Injectable } from '@nestjs/common';
import { PrismaClient, type Category } from '@repo/db';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../common/errors/domain-errors';
import { isUniqueViolation } from '../../common/prisma/prisma-errors';
import type { CategoryCreateInput, CategoryUpdateInput } from './catalog.dto';
import { CatalogCacheService } from './catalog-cache.service';

export interface CategoryRow {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  sortOrder: number;
}

export interface CategoryNode {
  id: string;
  name: string;
  slug: string;
  sortOrder: number;
  children: CategoryNode[];
}

const bySort = (a: CategoryNode, b: CategoryNode): number =>
  a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);

export function buildCategoryTree(rows: CategoryRow[]): CategoryNode[] {
  const nodes = new Map<string, CategoryNode>();
  for (const r of rows) {
    nodes.set(r.id, {
      id: r.id,
      name: r.name,
      slug: r.slug,
      sortOrder: r.sortOrder,
      children: [],
    });
  }

  const roots: CategoryNode[] = [];
  for (const r of rows) {
    const node = nodes.get(r.id);
    if (!node) continue;
    if (r.parentId === null) roots.push(node);
    else nodes.get(r.parentId)?.children.push(node);
  }

  roots.sort(bySort);
  roots.forEach((root) => root.children.sort(bySort));
  return roots;
}

export function collectCategoryIds(node: CategoryNode): string[] {
  return [node.id, ...node.children.map((c) => c.id)];
}

export function findCategoryBySlug(
  tree: CategoryNode[],
  slug: string,
): CategoryNode | undefined {
  for (const root of tree) {
    if (root.slug === slug) return root;
    const child = root.children.find((c) => c.slug === slug);
    if (child) return child;
  }
  return undefined;
}

@Injectable()
export class CategoriesService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly cache: CatalogCacheService,
  ) {}

  getTree(): Promise<CategoryNode[]> {
    return this.cache.tree(async () =>
      buildCategoryTree(
        await this.prisma.category.findMany({
          where: { isActive: true },
          select: {
            id: true,
            name: true,
            slug: true,
            parentId: true,
            sortOrder: true,
          },
        }),
      ),
    );
  }

  async findIdsForSlug(slug: string): Promise<string[] | null> {
    const node = findCategoryBySlug(await this.getTree(), slug);
    return node ? collectCategoryIds(node) : null;
  }

  listAll(): Promise<Category[]> {
    return this.prisma.category.findMany({
      orderBy: [{ parentId: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async create(input: CategoryCreateInput): Promise<Category> {
    if (input.parentId) await this.assertTopLevel(input.parentId);

    try {
      const created = await this.prisma.category.create({
        data: {
          name: input.name,
          slug: input.slug,
          parentId: input.parentId ?? null,
          sortOrder: input.sortOrder,
          isActive: input.isActive,
        },
      });
      await this.cache.invalidate();
      return created;
    } catch (err) {
      if (isUniqueViolation(err))
        throw new ConflictError(`Slug "${input.slug}" is already used`);
      throw err;
    }
  }

  async update(id: string, input: CategoryUpdateInput): Promise<Category> {
    const existing = await this.prisma.category.findUnique({
      where: { id },
      include: { _count: { select: { children: true } } },
    });
    if (!existing) throw new NotFoundError('Category', id);

    if (input.parentId) {
      if (input.parentId === id)
        throw new ValidationError('A category cannot be its own parent');
      if (existing._count.children > 0)
        throw new ValidationError('Move or remove its subcategories first');
      await this.assertTopLevel(input.parentId);
    }

    try {
      const updated = await this.prisma.category.update({
        where: { id },
        data: input,
      });
      await this.cache.invalidate();
      return updated;
    } catch (err) {
      if (isUniqueViolation(err))
        throw new ConflictError('Slug is already used');
      throw err;
    }
  }

  private async assertTopLevel(parentId: string): Promise<void> {
    const parent = await this.prisma.category.findUnique({
      where: { id: parentId },
      select: { id: true, parentId: true },
    });
    if (!parent) throw new NotFoundError('Parent category', parentId);
    if (parent.parentId !== null)
      throw new ValidationError('Only two category levels are allowed');
  }
}
