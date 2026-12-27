/* eslint-disable @typescript-eslint/require-await */
import { createPrismaClient, type PrismaClient } from '@repo/db';
import type { AppConfigService } from '../../common/config/config.module';
import { RedisService } from '../../common/redis/redis.service';
import { AuditService } from '../audit/audit.service';
import { InventoryService } from '../orders/inventory.service';
import type { OrderNumberService } from '../orders/order-number.service';
import { OrdersService } from '../orders/orders.service';
import { FakePaymentGateway } from './fake-payment.gateway';
import { MarkOrderPaidService } from './mark-order-paid.service';
import { RefundsService } from './refunds.service';

const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgresql://ecom:ecom@localhost:5432/ecom';

export const UNIT_PRICE = 100000;

export async function createHarness() {
  const suffix = `${Date.now()}`;
  const config = {
    get: (key: string) =>
      ({
        REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379',
        REDIS_KEY_PREFIX: `test-${suffix}`,
      })[key],
  } as unknown as AppConfigService;

  const prisma: PrismaClient = createPrismaClient(DATABASE_URL);
  const redis = new RedisService(config);
  const gateway = new FakePaymentGateway();
  const audit = new AuditService(prisma);
  const inventory = new InventoryService(redis);
  const orders = new OrdersService(prisma, audit, inventory, {
    next: async () => 'unused',
  } as unknown as OrderNumberService);
  const refunds = new RefundsService(prisma, gateway, audit);
  const markPaid = new MarkOrderPaidService(
    prisma,
    orders,
    inventory,
    refunds,
    audit,
  );

  const ids = {
    categories: [] as string[],
    products: [] as string[],
    users: [] as string[],
    orders: [] as string[],
  };
  let counter = 0;

  async function seedOrder(opts: { stock?: number; qty?: number } = {}) {
    const n = ++counter;
    const stock = opts.stock ?? 5;
    const qty = opts.qty ?? 1;
    const total = UNIT_PRICE * qty;

    const category = await prisma.category.create({
      data: { name: `Pay ${n}`, slug: `pay-cat-${suffix}-${n}` },
    });
    const product = await prisma.product.create({
      data: {
        categoryId: category.id,
        name: `Pay product ${n}`,
        slug: `pay-prod-${suffix}-${n}`,
        basePrice: UNIT_PRICE,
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
        sku: `PAY-${suffix}-${n}`,
        stock,
      },
    });
    const user = await prisma.user.create({
      data: {
        clerkId: `clerk_pay_${suffix}_${n}`,
        email: `pay${suffix}${n}@test.dev`,
      },
    });
    const order = await prisma.order.create({
      data: {
        orderNumber: `T-${suffix}-${n}`,
        userId: user.id,
        subtotal: total,
        total,
        addressSnapshot: {},
        items: {
          create: [
            {
              variantId: variant.id,
              productName: 'Pay product',
              sku: variant.sku,
              size: 'M',
              qty,
              unitPrice: UNIT_PRICE,
              basePrice: UNIT_PRICE,
              priceDelta: 0,
              lineTotal: total,
              fulfillmentType: 'READY_STOCK',
            },
          ],
        },
      },
    });
    const rp = await gateway.createOrder({
      amount: total,
      receipt: order.orderNumber,
    });
    await prisma.payment.create({
      data: { orderId: order.id, rpOrderId: rp.id, amount: total },
    });

    ids.categories.push(category.id);
    ids.products.push(product.id);
    ids.users.push(user.id);
    ids.orders.push(order.id);
    return { order, variant, rpOrderId: rp.id, total };
  }

  const stockOf = async (variantId: string) =>
    (
      await prisma.productVariant.findUniqueOrThrow({
        where: { id: variantId },
      })
    ).stock;
  const statusOf = async (orderId: string) =>
    (await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status;

  async function cleanup(): Promise<void> {
    const payments = await prisma.payment.findMany({
      where: { orderId: { in: ids.orders } },
      select: { id: true },
    });
    await prisma.refund.deleteMany({
      where: { paymentId: { in: payments.map((p) => p.id) } },
    });
    await prisma.payment.deleteMany({ where: { orderId: { in: ids.orders } } });
    await prisma.outboxEvent.deleteMany({
      where: { aggregateId: { in: ids.orders } },
    });
    await prisma.auditLog.deleteMany({
      where: { entityId: { in: ids.orders } },
    });
    await prisma.paymentWebhookEvent.deleteMany({
      where: { eventId: { startsWith: `evt-${suffix}` } },
    });
    await prisma.order.deleteMany({ where: { id: { in: ids.orders } } });
    await prisma.productVariant.deleteMany({
      where: { productId: { in: ids.products } },
    });
    await prisma.product.deleteMany({ where: { id: { in: ids.products } } });
    await prisma.category.deleteMany({ where: { id: { in: ids.categories } } });
    await prisma.user.deleteMany({ where: { id: { in: ids.users } } });
    await redis.delByPattern(redis.key('*'));
    await redis.onModuleDestroy();
    await prisma.$disconnect();
  }

  return {
    suffix,
    prisma,
    redis,
    gateway,
    inventory,
    orders,
    refunds,
    markPaid,
    seedOrder,
    stockOf,
    statusOf,
    cleanup,
  };
}

export type Harness = Awaited<ReturnType<typeof createHarness>>;
