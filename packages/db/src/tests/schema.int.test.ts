import { execSync } from 'node:child_process';
import path from 'node:path';
import 'dotenv/config';
import { Client } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '../generated/prisma/client';

const baseUrl = process.env.DATABASE_URL;
if (!baseUrl) throw new Error('DATABASE_URL is required for integration tests');

const testDbName = `ecom_test_${Date.now()}`;

function withDb(url: string, db: string): string {
  const u = new URL(url);
  u.pathname = `/${db}`;
  return u.toString();
}

const adminUrl = withDb(baseUrl, 'postgres');
const testUrl = withDb(baseUrl, testDbName);
const pkgRoot = path.resolve(__dirname, '../..');

let prisma: PrismaClient;

async function admin(sql: string): Promise<void> {
  const client = new Client({ connectionString: adminUrl });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

async function seedProduct() {
  const category = await prisma.category.create({
    data: { name: 'Sarees', slug: `sarees-${Date.now()}-${Math.random()}` },
  });
  return prisma.product.create({
    data: {
      categoryId: category.id,
      name: 'Test Saree',
      slug: `test-saree-${Date.now()}-${Math.random()}`,
      basePrice: 250000,
      weightGrams: 800,
      lengthCm: 30,
      widthCm: 25,
      heightCm: 5,
    },
  });
}

async function seedUser(suffix: string) {
  return prisma.user.create({
    data: { clerkId: `clerk_${suffix}`, email: `${suffix}@test.dev` },
  });
}

beforeAll(async () => {
  await admin(`CREATE DATABASE "${testDbName}"`);

  execSync('npx prisma migrate deploy', {
    cwd: pkgRoot,
    env: { ...process.env, DATABASE_URL: testUrl },
    stdio: 'pipe',
  });

  prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: testUrl, max: 5 }),
  });
}, 120_000);

afterAll(async () => {
  await prisma?.$disconnect();
  await admin(`DROP DATABASE IF EXISTS "${testDbName}" WITH (FORCE)`);
}, 60_000);

describe('migrations', () => {
  it('apply cleanly on a fresh database', async () => {
    const rows = await prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*)::bigint AS count FROM "_prisma_migrations" WHERE finished_at IS NOT NULL
    `;
    expect(Number(rows[0].count)).toBeGreaterThan(0);
  });

  it('creates every expected table', async () => {
    const rows = await prisma.$queryRaw<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'
    `;
    const tables = rows.map((r: { table_name: string }) => r.table_name);
    for (const t of [
      'User', 'Address', 'Category', 'Product', 'ProductImage', 'ProductVariant',
      'Cart', 'CartItem', 'CustomizationRequest', 'Order', 'OrderItem',
      'Payment', 'PaymentWebhookEvent', 'Refund', 'Shipment', 'ShipmentEvent',
      'OutboxEvent', 'NotificationLog', 'AuditLog',
    ]) {
      expect(tables).toContain(t);
    }
  });
});

describe('unique constraints', () => {
  it('rejects duplicate User.clerkId', async () => {
    await seedUser('dup1');
    await expect(
      prisma.user.create({ data: { clerkId: 'clerk_dup1', email: 'other@test.dev' } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('rejects duplicate User.email', async () => {
    await seedUser('dup2');
    await expect(
      prisma.user.create({ data: { clerkId: 'clerk_other2', email: 'dup2@test.dev' } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('rejects duplicate size on the same product', async () => {
    const product = await seedProduct();
    await prisma.productVariant.create({
      data: { productId: product.id, size: 'M', sku: `SKU-M-${product.id}` },
    });
    await expect(
      prisma.productVariant.create({
        data: { productId: product.id, size: 'M', sku: `SKU-M2-${product.id}` },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('rejects duplicate SKU', async () => {
    const product = await seedProduct();
    await prisma.productVariant.create({
      data: { productId: product.id, size: 'S', sku: 'SKU-UNIQUE-1' },
    });
    await expect(
      prisma.productVariant.create({
        data: { productId: product.id, size: 'L', sku: 'SKU-UNIQUE-1' },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('rejects duplicate Order.orderNumber', async () => {
    const user = await seedUser('order');
    const data = {
      orderNumber: 'ORD-0001',
      userId: user.id,
      subtotal: 250000,
      total: 250000,
      addressSnapshot: { pincode: '700001' },
    };
    await prisma.order.create({ data });
    await expect(prisma.order.create({ data })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('rejects duplicate PaymentWebhookEvent.eventId', async () => {
    const data = { eventId: 'evt_123', type: 'payment.captured', payload: {} };
    await prisma.paymentWebhookEvent.create({ data });
    await expect(prisma.paymentWebhookEvent.create({ data })).rejects.toMatchObject({
      code: 'P2002',
    });
  });

  it('rejects duplicate ShipmentEvent.eventKey', async () => {
    const user = await seedUser('ship');
    const order = await prisma.order.create({
      data: {
        orderNumber: 'ORD-0002',
        userId: user.id,
        subtotal: 100000,
        total: 100000,
        addressSnapshot: {},
      },
    });
    const shipment = await prisma.shipment.create({ data: { orderId: order.id } });
    const data = {
      shipmentId: shipment.id,
      eventKey: 'AWB1-SHIPPED-1700000000',
      status: 'SHIPPED' as const,
      rawStatus: 'SHIPPED',
      occurredAt: new Date(),
      payload: {},
    };
    await prisma.shipmentEvent.create({ data });
    await expect(prisma.shipmentEvent.create({ data })).rejects.toMatchObject({
      code: 'P2002',
    });
  });

  it('rejects duplicate Refund.reference', async () => {
    const user = await seedUser('refund');
    const order = await prisma.order.create({
      data: {
        orderNumber: 'ORD-0003',
        userId: user.id,
        subtotal: 100000,
        total: 100000,
        addressSnapshot: {},
      },
    });
    const payment = await prisma.payment.create({
      data: { orderId: order.id, rpOrderId: 'order_rp_1', amount: 100000 },
    });
    const data = { paymentId: payment.id, reference: 'RF-0001', amount: 50000 };
    await prisma.refund.create({ data });
    await expect(prisma.refund.create({ data })).rejects.toMatchObject({ code: 'P2002' });
  });
});