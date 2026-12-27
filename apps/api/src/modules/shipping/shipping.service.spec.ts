/* eslint-disable @typescript-eslint/require-await */
import type { PrismaClient } from '@repo/db';
import type { Queue } from 'bullmq';
import type { AppConfigService } from '../../common/config/config.module';
import {
  ConflictError,
  IllegalStateTransitionError,
} from '../../common/errors/domain-errors';
import type { RedisService } from '../../common/redis/redis.service';
import type { OrdersService } from '../orders/orders.service';
import type { OutboxService } from '../outbox/outbox.service';
import { FakeShipmentGateway } from './fake-shipment.gateway';
import type { ShipmentOrderInput } from './shipment-gateway';
import { computeParcel, ShippingService } from './shipping.service';

function setup(orderOver: Record<string, unknown> = {}) {
  const order: Record<string, unknown> & { status: string } = {
    id: 'order_1',
    orderNumber: 'KRT-261212-ABC234',
    userId: 'user_1',
    status: 'PAID',
    shippingFee: 9900,
    paidAt: new Date('2026-12-12T04:00:00Z'),
    createdAt: new Date('2026-12-12T03:00:00Z'),
    addressSnapshot: {
      receiverName: 'Riya Sen',
      receiverPhone: '9876543210',
      house: '12B',
      street: 'Park Street',
      area: null,
      landmark: 'Near the post office',
      city: 'Kolkata',
      state: 'West Bengal',
      pincode: '700016',
    },
    user: { email: 'riya@example.com' },
    items: [
      {
        id: 'item_1',
        productName: 'Test Saree',
        sku: 'SAR-M',
        qty: 2,
        unitPrice: 899900,
        lineTotal: 1799800,
        hsnCode: '6204',
        variant: {
          product: { weightGrams: 800, lengthCm: 30, widthCm: 25, heightCm: 5 },
        },
      },
    ],
    ...orderOver,
  };

  let shipment: Record<string, any> | null = null;
  const tx = {
    $queryRaw: jest.fn(),
    shipment: {
      findFirst: jest.fn(async () => shipment),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        shipment = {
          id: 'ship_1',
          srOrderId: null,
          srShipmentId: null,
          awb: null,
          courier: null,
          trackingUrl: null,
          labelUrl: null,
          status: 'PENDING_CREATION',
          attempts: 0,
          lastError: null,
          isReturn: false,
          ...data,
        };
        return shipment;
      }),
    },
  };
  const prisma = {
    order: { findUnique: jest.fn(async () => order) },
    shipment: {
      update: jest.fn(
        async ({
          data,
        }: {
          data: Record<string, unknown> & {
            attempts?: { increment: number };
          };
        }) => {
          const { attempts, ...rest } = data;
          if (attempts?.increment && shipment)
            shipment.attempts += attempts.increment;
          return Object.assign(shipment as object, rest);
        },
      ),
    },
    $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const orders = {
    transition: jest.fn(async (_id: string, next: string) => {
      order.status = next;
    }),
  };
  const outbox = { add: jest.fn() };
  const redis = {
    key: (...p: (string | number)[]) => p.join(':'),
    client: {
      set: jest.fn().mockResolvedValue('OK'),
      get: jest.fn().mockResolvedValue(null),
      del: jest.fn(),
    },
  };
  const queue = { add: jest.fn() };
  const config = {
    get: (k: string) =>
      k === 'SHIPROCKET_PICKUP_LOCATION' ? 'Primary' : undefined,
  };
  const gateway = new FakeShipmentGateway();

  const service = new ShippingService(
    prisma as unknown as PrismaClient,
    gateway,
    orders as unknown as OrdersService,
    outbox as unknown as OutboxService,
    redis as unknown as RedisService,
    queue as unknown as Queue,
    config as unknown as AppConfigService,
  );
  return {
    service,
    gateway,
    order,
    getShipment: () => shipment,
    orders,
    outbox,
    redis,
    queue,
    tx,
  };
}

describe('ShippingService.createShipment', () => {
  it('books Shiprocket, schedules pickup, saves every id and moves the order to READY_TO_SHIP', async () => {
    const { service, gateway, getShipment, orders, outbox, tx } = setup();

    const shipment = await service.createShipment('order_1', {
      actorId: 'admin_1',
    });

    expect(gateway.calls.map((c) => c.step)).toEqual([
      'createOrder',
      'assignAwb',
      'schedulePickup',
      'generateLabel',
    ]);
    expect(shipment).toMatchObject({
      status: 'PICKUP_SCHEDULED',
      awb: 'AWB00000001',
      courier: 'Fake Courier',
      lastError: null,
    });
    expect(getShipment()?.labelUrl).toContain('labels.test');

    const input = gateway.calls[0].arg as ShipmentOrderInput;
    expect(input).toMatchObject({
      channelOrderId: 'KRT-261212-ABC234',
      pickupLocation: 'Primary',
      subTotalInr: 17998,
      shippingChargesInr: 99,
      customer: {
        name: 'Riya Sen',
        email: 'riya@example.com',
        pincode: '700016',
        address: '12B, Park Street',
        address2: 'Near the post office',
      },
      parcel: { lengthCm: 30, breadthCm: 25, heightCm: 10, weightKg: 1.6 },
    });
    expect(input.items[0]).toMatchObject({
      units: 2,
      sellingPriceInr: 8999,
      hsn: '6204',
    });

    expect(orders.transition).toHaveBeenCalledWith(
      'order_1',
      'READY_TO_SHIP',
      { actorId: 'admin_1', reason: 'shipment_created' },
      tx,
    );
    expect(outbox.add).toHaveBeenCalledWith(
      tx,
      'shipment.created',
      'ship_1',
      expect.objectContaining({ orderId: 'order_1' }),
    );
  });

  it('is idempotent: a second call books nothing and emits nothing', async () => {
    const { service, gateway, orders, outbox } = setup();

    await service.createShipment('order_1');
    const callsAfterFirst = gateway.calls.length;
    const second = await service.createShipment('order_1');

    expect(gateway.calls).toHaveLength(callsAfterFirst);
    expect(second.status).toBe('PICKUP_SCHEDULED');
    expect(orders.transition).toHaveBeenCalledTimes(1);
    expect(outbox.add).toHaveBeenCalledTimes(1);
  });

  it('keeps the order PAID and the shipment PENDING_CREATION when Shiprocket is down, and queues a retry', async () => {
    const { service, gateway, getShipment, order, orders, queue } = setup();
    gateway.failures.set('createOrder', new Error('Shiprocket timeout'));

    await expect(service.createShipment('order_1')).rejects.toThrow(
      'Shiprocket timeout',
    );

    expect(order.status).toBe('PAID');
    expect(orders.transition).not.toHaveBeenCalled();
    expect(getShipment()).toMatchObject({
      status: 'PENDING_CREATION',
      attempts: 1,
      lastError: 'Shiprocket timeout',
    });
    expect(queue.add).toHaveBeenCalledWith(
      'create',
      { orderId: 'order_1' },
      expect.objectContaining({
        attempts: 8,
        backoff: { type: 'exponential', delay: 30_000 },
      }),
    );
  });

  it('resumes after a partial failure without creating a second Shiprocket order', async () => {
    const { service, gateway, getShipment, order } = setup();
    gateway.failures.set('assignAwb', new Error('Insufficient wallet balance'));

    await expect(service.createShipment('order_1')).rejects.toThrow();
    expect(getShipment()).toMatchObject({
      status: 'CREATED',
      srOrderId: 'sr_order_1',
      lastError: 'Insufficient wallet balance',
    });

    gateway.failures.delete('assignAwb');
    await service.createShipment('order_1');

    expect(gateway.count('createOrder')).toBe(1);
    expect(getShipment()).toMatchObject({
      status: 'PICKUP_SCHEDULED',
      awb: 'AWB00000001',
    });
    expect(order.status).toBe('READY_TO_SHIP');
  });

  it('does not queue another retry when the retry worker itself fails', async () => {
    const { service, gateway, queue } = setup();
    gateway.failures.set('createOrder', new Error('down'));

    await expect(
      service.createShipment('order_1', { enqueueRetry: false }),
    ).rejects.toThrow('down');
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('a label failure does not fail the booking', async () => {
    const { service, gateway, getShipment } = setup();
    gateway.failures.set('generateLabel', new Error('label service down'));

    await expect(service.createShipment('order_1')).resolves.toMatchObject({
      status: 'PICKUP_SCHEDULED',
    });
    expect(getShipment()?.labelUrl).toBeNull();
  });

  it.each(['PENDING_PAYMENT', 'CANCELLED', 'SHIPPED', 'DELIVERED'])(
    'refuses an order that is %s',
    async (status) => {
      const { service, gateway } = setup({ status });

      await expect(service.createShipment('order_1')).rejects.toBeInstanceOf(
        IllegalStateTransitionError,
      );
      expect(gateway.calls).toHaveLength(0);
    },
  );

  it('refuses to run twice at once for the same order', async () => {
    const { service, redis, gateway } = setup();
    redis.client.set.mockResolvedValue(null);

    await expect(service.createShipment('order_1')).rejects.toBeInstanceOf(
      ConflictError,
    );
    expect(gateway.calls).toHaveLength(0);
  });
});

describe('computeParcel', () => {
  it('stacks heights, takes the largest footprint and adds weights', () => {
    expect(
      computeParcel([
        { qty: 2, weightGrams: 800, lengthCm: 30, widthCm: 25, heightCm: 5 },
        { qty: 1, weightGrams: 300, lengthCm: 40, widthCm: 20, heightCm: 3 },
      ]),
    ).toEqual({ lengthCm: 40, breadthCm: 25, heightCm: 13, weightKg: 1.9 });
  });

  it('never reports less than 50 g or a zero dimension', () => {
    expect(
      computeParcel([
        { qty: 1, weightGrams: 10, lengthCm: 0, widthCm: 0, heightCm: 0 },
      ]),
    ).toEqual({
      lengthCm: 1,
      breadthCm: 1,
      heightCm: 1,
      weightKg: 0.05,
    });
  });
});
