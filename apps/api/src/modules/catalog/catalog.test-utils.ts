import type { ProductInput } from '@repo/shared';
import type { ProductRow } from './products.service';

const NOW = new Date('2026-12-01T00:00:00.000Z');

export function productRow(over: Record<string, unknown> = {}): ProductRow {
  return {
    id: 'prod_1',
    categoryId: 'cat_1',
    name: 'Test Saree',
    slug: 'test-saree',
    description: null,
    basePrice: 899900,
    isActive: true,
    isArchived: false,
    isCustomizable: false,
    fulfillmentType: 'READY_STOCK',
    leadTimeDays: 0,
    weightGrams: 800,
    lengthCm: 30,
    widthCm: 25,
    heightCm: 5,
    hsnCode: '6204',
    sizeChart: null,
    createdAt: NOW,
    updatedAt: NOW,
    category: {
      id: 'cat_1',
      name: 'Sarees',
      slug: 'sarees',
      parentId: 'cat_0',
    },
    images: [
      {
        id: 'img_1',
        productId: 'prod_1',
        publicId: 'products/saree-1',
        alt: null,
        sortOrder: 0,
        createdAt: NOW,
      },
    ],
    variants: [
      {
        id: 'var_m',
        productId: 'prod_1',
        size: 'M',
        sku: 'SAR-M',
        stock: 5,
        priceDelta: 0,
        isActive: true,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'var_xl',
        productId: 'prod_1',
        size: 'XL',
        sku: 'SAR-XL',
        stock: 0,
        priceDelta: 270000,
        isActive: true,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ],
    ...over,
  } as unknown as ProductRow;
}

export function productInput(over: Partial<ProductInput> = {}): ProductInput {
  return {
    categoryId: 'cat_1',
    name: 'Test Saree',
    slug: 'test-saree',
    basePrice: 899900,
    isActive: true,
    isCustomizable: false,
    fulfillmentType: 'READY_STOCK',
    leadTimeDays: 0,
    weightGrams: 800,
    lengthCm: 30,
    widthCm: 25,
    heightCm: 5,
    hsnCode: '6204',
    imagePublicIds: ['products/saree-1'],
    variants: [
      { size: 'M', sku: 'SAR-M', stock: 5, priceDelta: 0, isActive: true },
      {
        size: 'XL',
        sku: 'SAR-XL',
        stock: 0,
        priceDelta: 270000,
        isActive: true,
      },
    ],
    ...over,
  };
}
