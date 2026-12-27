/* eslint-disable @typescript-eslint/require-await */
import { createPrismaClient, type PrismaClient } from '@repo/db';
import type { Queue } from 'bullmq';
import type { AppConfigService } from '../../common/config/config.module';
import { RedisService } from '../../common/redis/redis.service';
import { AuditService } from '../audit/audit.service';
import { InventoryService } from '../orders/inventory.service';
import type { OrderNumberService } from '../orders/order-number.service';
import { OrdersService } from '../orders/orders.service';
import { OutboxService } from '../outbox/outbox.service';
import { FakeShipmentGateway } from './fake-shipment.gateway';
import { ShippingService } from './shipping.service';
import { TrackingService } from './tracking.service';

const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgresql://ecom:ecom@localhost:5432/ecom';

type OrderStatusValue =
  | 'PAID'
  | 'READY_TO_SHIP'
  | 'SHIPPED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'RTO';
type ShipmentStatusValue =
  | 'PENDING_CREATION'
  | 'CREATED'
  | 'AWB_ASSIGNED'
  | 'PICKUP_SCHEDULED'
  | 'SHIPPED'
  | 'IN_TRANSIT'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED';

export async function createShippingHarness() {
  const suffix = `${Date.now()}`;
  const values: Record<string, unknown> = {
    REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379',
    REDIS_KEY_PREFIX: `test-${suffix}`,
    SHIPROCKET_PICKUP_LOCATION: 'Primary',
    AUTO_SHIP_ENABLED: false,
  };
  const config = {
    get: (k: string) => values[k],
  } as unknown as AppConfigService;

  const prisma: PrismaClient = createPrismaClient(DATABASE_URL);
  const redis = new RedisService(config);
  const gateway = new FakeShipmentGateway();
  const queue = { add: jest.fn() };
  const audit = new AuditService(prisma);
  const inventory = new InventoryService(redis);
  const orders = new OrdersService(prisma, audit, inventory, {
    next: async () => 'unused',
  } as unknown as OrderNumberService);
  const outbox = new OutboxService(prisma, queue as unknown as Queue, redis);
  const tracking = new TrackingService(prisma, orders, outbox);
  const shipping = new ShippingService(
    prisma,
    gateway,
    orders,
    outbox,
    redis,
    queue as unknown as Queue,
    config,
  );

  const ids = {
    categories: [] as string[],
    products: [] as string[],
    users: [] as string[],
    orders: [] as string[],
    shipments: [] as string[],
  };
  let counter = 0;

  async function seed(
    opts: {
      orderStatus?: OrderStatusValue;
      shipmentStatus?: ShipmentStatusValue;
      awb?: string | null;
    } = {},
  ) {
    const n = ++counter;
    const orderStatus = opts.orderStatus ?? 'READY_TO_SHIP';
    const awb = opts.awb === undefined ? `AWB-${suffix}-${n}` : opts.awb;

    const category = await prisma.category.create({
      data: { name: `Ship ${n}`, slug: `ship-cat-${suffix}-${n}` },
    });
    const product = await prisma.product.create({
      data: {
        categoryId: category.id,
        name: `Ship product ${n}`,
        slug: `ship-prod-${suffix}-${n}`,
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
        sku: `SHIP-${suffix}-${n}`,
        stock: 5,
      },
    });
    const user = await prisma.user.create({
      data: {
        clerkId: `clerk_ship_${suffix}_${n}`,
        email: `ship${suffix}${n}@test.dev`,
      },
    });
    const order = await prisma.order.create({
      data: {
        orderNumber: `S-${suffix}-${n}`,
        userId: user.id,
        status: orderStatus,
        paidAt: new Date(),
        subtotal: 100000,
        total: 100000,
        addressSnapshot: {},
        items: {
          create: [
            {
              variantId: variant.id,
              productName: 'Ship product',
              sku: variant.sku,
              size: 'M',
              qty: 1,
              unitPrice: 100000,
              basePrice: 100000,
              priceDelta: 0,
              lineTotal: 100000,
              fulfillmentType: 'READY_STOCK',
            },
          ],
        },
      },
    });
    const shipment = await prisma.shipment.create({
      data: {
        orderId: order.id,
        srOrderId: `sr-${suffix}-${n}`,
        srShipmentId: `sh-${suffix}-${n}`,
        awb,
        courier: 'Delhivery',
        status: opts.shipmentStatus ?? 'PICKUP_SCHEDULED',
      },
    });

    ids.categories.push(category.id);
    ids.products.push(product.id);
    ids.users.push(user.id);
    ids.orders.push(order.id);
    ids.shipments.push(shipment.id);
    return { order, shipment, awb: awb as string };
  }

  const orderStatus = async (id: string) =>
    (await prisma.order.findUniqueOrThrow({ where: { id } })).status;
  const shipmentOf = (id: string) =>
    prisma.shipment.findUniqueOrThrow({ where: { id } });
  const eventCount = (shipmentId: string) =>
    prisma.shipmentEvent.count({ where: { shipmentId } });
  const outboxCount = (shipmentId: string) =>
    prisma.outboxEvent.count({
      where: { aggregateId: shipmentId, type: 'shipment.updated' },
    });

  async function cleanup(): Promise<void> {
    await prisma.shipmentEvent.deleteMany({
      where: { shipmentId: { in: ids.shipments } },
    });
    await prisma.outboxEvent.deleteMany({
      where: { aggregateId: { in: [...ids.shipments, ...ids.orders] } },
    });
    await prisma.auditLog.deleteMany({
      where: { entityId: { in: ids.orders } },
    });
    await prisma.shipment.deleteMany({ where: { id: { in: ids.shipments } } });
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
    queue,
    orders,
    outbox,
    tracking,
    shipping,
    seed,
    orderStatus,
    shipmentOf,
    eventCount,
    outboxCount,
    cleanup,
  };
}

export type ShippingHarness = Awaited<ReturnType<typeof createShippingHarness>>;
