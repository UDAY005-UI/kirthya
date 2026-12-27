import type { PrismaClient } from '@repo/db';
import type { CartLineInput } from '@repo/shared';
import { QuoteService } from './quote.service';

function variant(
  over: Record<string, unknown> = {},
  productOver: Record<string, unknown> = {},
) {
  return {
    id: 'var_m',
    productId: 'prod_1',
    size: 'M',
    sku: 'SAR-M',
    stock: 5,
    priceDelta: 0,
    isActive: true,
    product: {
      id: 'prod_1',
      name: 'Test Saree',
      slug: 'test-saree',
      basePrice: 899900,
      isActive: true,
      isArchived: false,
      ...productOver,
    },
    ...over,
  };
}

function setup(variants: ReturnType<typeof variant>[]) {
  const prisma = {
    productVariant: { findMany: jest.fn().mockResolvedValue(variants) },
    customizationRequest: { findMany: jest.fn().mockResolvedValue([]) },
  };
  return {
    service: new QuoteService(prisma as unknown as PrismaClient),
    prisma,
  };
}

describe('QuoteService', () => {
  it('computes totals from database prices including the size delta', async () => {
    const { service } = setup([
      variant(),
      variant({ id: 'var_xl', size: 'XL', priceDelta: 270000 }),
    ]);

    const quote = await service.quote([
      { variantId: 'var_m', qty: 2 },
      { variantId: 'var_xl', qty: 1 },
    ]);

    expect(quote.lines.map((l) => [l.size, l.unitPrice, l.lineTotal])).toEqual([
      ['M', 899900, 1799800],
      ['XL', 1169900, 1169900],
    ]);
    expect(quote.subtotal).toBe(2969700);
    expect(quote.total).toBe(2969700);
    expect(quote.issues).toEqual([]);
    expect(quote.currency).toBe('INR');
  });

  it('drops a deleted variant and reports it', async () => {
    const { service } = setup([]);
    const quote = await service.quote([{ variantId: 'gone', qty: 1 }]);

    expect(quote.lines).toEqual([]);
    expect(quote.issues).toEqual([
      expect.objectContaining({ variantId: 'gone', code: 'NOT_FOUND' }),
    ]);
    expect(quote.total).toBe(0);
  });

  it('rejects inactive variants, inactive products and archived products', async () => {
    const { service } = setup([
      variant({ id: 'v1', isActive: false }),
      variant({ id: 'v2' }, { isActive: false }),
      variant({ id: 'v3' }, { isArchived: true }),
    ]);
    const quote = await service.quote([
      { variantId: 'v1', qty: 1 },
      { variantId: 'v2', qty: 1 },
      { variantId: 'v3', qty: 1 },
    ]);

    expect(quote.lines).toEqual([]);
    expect(quote.issues.map((i) => i.code)).toEqual([
      'INACTIVE',
      'INACTIVE',
      'INACTIVE',
    ]);
  });

  it('rejects out-of-stock items', async () => {
    const { service } = setup([variant({ stock: 0 })]);
    const quote = await service.quote([{ variantId: 'var_m', qty: 1 }]);

    expect(quote.lines).toEqual([]);
    expect(quote.issues[0]).toMatchObject({ code: 'OUT_OF_STOCK' });
  });

  it('reduces the quantity to the available stock and says so', async () => {
    const { service } = setup([variant({ stock: 2 })]);
    const quote = await service.quote([{ variantId: 'var_m', qty: 5 }]);

    expect(quote.lines[0]).toMatchObject({
      qty: 2,
      lineTotal: 1799800,
      availableStock: 2,
    });
    expect(quote.issues[0]).toMatchObject({ code: 'QTY_REDUCED' });
  });

  it('ignores tampered input: client prices and totals never reach the result', async () => {
    const { service } = setup([variant()]);
    const tampered = {
      variantId: 'var_m',
      qty: 1,
      unitPrice: 1,
      lineTotal: 1,
      price: 1,
      total: 1,
    } as unknown as CartLineInput;

    const quote = await service.quote([tampered]);

    expect(quote.lines[0].unitPrice).toBe(899900);
    expect(quote.total).toBe(899900);
  });

  it('merges duplicate lines and caps quantity at the per-line limit', async () => {
    const { service } = setup([variant({ stock: 50 })]);
    const quote = await service.quote([
      { variantId: 'var_m', qty: 8 },
      { variantId: 'var_m', qty: 8 },
    ]);

    expect(quote.lines).toHaveLength(1);
    expect(quote.lines[0].qty).toBe(10);
  });

  it('does not touch the database for an empty cart', async () => {
    const { service, prisma } = setup([]);
    const quote = await service.quote([]);

    expect(quote.total).toBe(0);
    expect(prisma.productVariant.findMany).not.toHaveBeenCalled();
  });
});
