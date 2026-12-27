import { createPrismaClient, type PrismaClient } from '@repo/db';
import type { AppConfigService } from '../../common/config/config.module';
import { OutOfStockError } from '../../common/errors/domain-errors';
import { RedisService } from '../../common/redis/redis.service';
import { InventoryService } from './inventory.service';

const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgresql://ecom:ecom@localhost:5432/ecom';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('InventoryService (integration, real Postgres + Redis)', () => {
  const suffix = `${Date.now()}`;
  const config = {
    get: (key: string) =>
      ({
        REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379',
        REDIS_KEY_PREFIX: `test-${suffix}`,
      })[key],
  } as unknown as AppConfigService;

  let prisma: PrismaClient;
  let redis: RedisService;
  let inventory: InventoryService;
  let categoryId: string;
  let productId: string;
  let variantId: string;

  beforeAll(async () => {
    prisma = createPrismaClient(DATABASE_URL);
    redis = new RedisService(config);
    inventory = new InventoryService(redis);

    const category = await prisma.category.create({
      data: { name: 'Inventory Test', slug: `inv-cat-${suffix}` },
    });
    const product = await prisma.product.create({
      data: {
        categoryId: category.id,
        name: 'Inventory Test Product',
        slug: `inv-prod-${suffix}`,
        basePrice: 100000,
        weightGrams: 500,
        lengthCm: 10,
        widthCm: 10,
        heightCm: 10,
      },
    });
    const variant = await prisma.productVariant.create({
      data: {
        productId: product.id,
        size: 'M',
        sku: `INV-${suffix}`,
        stock: 1,
      },
    });
    categoryId = category.id;
    productId = product.id;
    variantId = variant.id;
  });

  beforeEach(async () => {
    await prisma.productVariant.update({
      where: { id: variantId },
      data: { stock: 1 },
    });
    await redis.delByPattern(redis.key('inv', '*'));
  });

  afterAll(async () => {
    await redis.delByPattern(redis.key('*'));
    await prisma.productVariant.deleteMany({ where: { productId } });
    await prisma.product.delete({ where: { id: productId } });
    await prisma.category.delete({ where: { id: categoryId } });
    await redis.onModuleDestroy();
    await prisma.$disconnect();
  });

  const reserve = (orderId: string, ttl = 60) =>
    inventory.reserve(orderId, [{ variantId, qty: 1, stock: 1 }], ttl);

  it('lets exactly one of two simultaneous reservations take the last item', async () => {
    const results = await Promise.allSettled([
      reserve('order_a'),
      reserve('order_b'),
    ]);

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find(
      (r): r is PromiseRejectedResult => r.status === 'rejected',
    );
    expect(rejected?.reason).toBeInstanceOf(OutOfStockError);
  });

  it('frees the stock when a reservation is released', async () => {
    await reserve('order_a');
    await expect(reserve('order_b')).rejects.toBeInstanceOf(OutOfStockError);

    await inventory.release('order_a', [{ variantId, qty: 1 }]);

    await expect(reserve('order_b')).resolves.toBeUndefined();
  });

  it('frees the stock when a reservation expires', async () => {
    await reserve('order_a', 1);
    await expect(reserve('order_b')).rejects.toBeInstanceOf(OutOfStockError);

    await sleep(1200);

    await expect(reserve('order_b')).resolves.toBeUndefined();
  });

  it('reserves nothing when any line in the order is short', async () => {
    const lines = [
      { variantId, qty: 1, stock: 1 },
      { variantId: 'does-not-matter', qty: 5, stock: 2 },
    ];
    await expect(
      inventory.reserve('order_a', lines, 60),
    ).rejects.toBeInstanceOf(OutOfStockError);

    await expect(reserve('order_b')).resolves.toBeUndefined();
  });

  it('lets exactly one of two simultaneous paid decrements take the last item', async () => {
    const buy = () =>
      prisma.$transaction((tx) =>
        inventory.decrementStock(tx, [{ variantId, qty: 1 }]),
      );

    const results = await Promise.allSettled([buy(), buy()]);

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find(
      (r): r is PromiseRejectedResult => r.status === 'rejected',
    );
    expect(rejected?.reason).toBeInstanceOf(OutOfStockError);

    const { stock } = await prisma.productVariant.findUniqueOrThrow({
      where: { id: variantId },
    });
    expect(stock).toBe(0);
  });
});
