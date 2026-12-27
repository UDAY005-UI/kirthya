import type { PrismaClient } from '@repo/db';
import { QuoteService } from './quote.service';

const product = {
  id: 'prod_1',
  name: 'Test Saree',
  slug: 'test-saree',
  basePrice: 899900,
  isActive: true,
  isArchived: false,
};
const variant = (id: string, size: string, stock: number) => ({
  id,
  productId: 'prod_1',
  size,
  sku: `S-${size}`,
  stock,
  priceDelta: 0,
  isActive: true,
  product,
});

function setup(total: number) {
  const prisma = {
    productVariant: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          variant('v_m', 'M', total),
          variant('v_l', 'L', total),
        ]),
    },
    customizationRequest: { findMany: jest.fn().mockResolvedValue([]) },
    orderItem: { findMany: jest.fn().mockResolvedValue([]) },
  };
  return new QuoteService(prisma as unknown as PrismaClient);
}

describe('QuoteService with one stock total for all sizes', () => {
  it('lets different sizes share the total and lowers the last line to what is left', async () => {
    const quote = await setup(3).quote([
      { variantId: 'v_m', qty: 2 },
      { variantId: 'v_l', qty: 2 },
    ]);

    expect(quote.lines.map((l) => [l.size, l.qty])).toEqual([
      ['M', 2],
      ['L', 1],
    ]);
    expect(quote.issues).toEqual([
      expect.objectContaining({ code: 'QTY_REDUCED', variantId: 'v_l' }),
    ]);
  });

  it('sells nothing more once the total is used up by another size', async () => {
    const quote = await setup(1).quote([
      { variantId: 'v_m', qty: 1 },
      { variantId: 'v_l', qty: 1 },
    ]);

    expect(quote.lines.map((l) => l.size)).toEqual(['M']);
    expect(quote.issues).toEqual([
      expect.objectContaining({ code: 'OUT_OF_STOCK', variantId: 'v_l' }),
    ]);
    expect(quote.total).toBe(899900);
  });

  it('allows the whole total in one size', async () => {
    const quote = await setup(3).quote([{ variantId: 'v_l', qty: 3 }]);

    expect(quote.lines[0]).toMatchObject({ size: 'L', qty: 3 });
    expect(quote.issues).toEqual([]);
  });
});
