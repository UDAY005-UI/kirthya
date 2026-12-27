import type { PrismaClient } from '@repo/db';
import { IllegalTransitionError, type QuoteLine } from '@repo/shared';
import {
  ConflictError,
  NotFoundError,
} from '../../common/errors/domain-errors';
import type { AddressSnapshot } from '../addresses/addresses.service';
import type { AuditService } from '../audit/audit.service';
import type { InventoryService } from './inventory.service';
import type { OrderNumberService } from './order-number.service';
import { OrdersService } from './orders.service';

const address: AddressSnapshot = {
  addressId: 'addr_1',
  receiverName: 'Riya Sen',
  receiverPhone: '9876543210',
  house: '12B',
  street: 'Park Street',
  area: null,
  landmark: null,
  city: 'Kolkata',
  state: 'West Bengal',
  pincode: '700016',
  formatted: null,
  lat: null,
  lng: null,
};

const variantXl = {
  id: 'var_xl',
  sku: 'SAR-XL',
  size: 'XL',
  priceDelta: 270000,
  product: {
    name: 'Test Saree',
    basePrice: 899900,
    hsnCode: '6204',
    fulfillmentType: 'READY_STOCK',
  },
};

const line = (over: Partial<QuoteLine> = {}): QuoteLine => ({
  variantId: 'var_xl',
  productId: 'prod_1',
  productName: 'Test Saree',
  slug: 'test-saree',
  size: 'XL',
  qty: 2,
  unitPrice: 1169900,
  lineTotal: 2339800,
  availableStock: 5,
  ...over,
});

const totals = {
  subtotal: 2339800,
  shippingFee: 0,
  discount: 0,
  total: 2339800,
};
const input = (lines: QuoteLine[] = [line()]) => ({
  orderId: 'order_1',
  userId: 'user_1',
  idempotencyKey: 'user_1:key-123456',
  lines,
  totals,
  address,
});

function setup() {
  const tx = {
    productVariant: { findMany: jest.fn().mockResolvedValue([variantXl]) },
    order: {
      create: jest.fn(
        ({
          data,
        }: {
          data: Record<string, unknown> & { items: { create: unknown[] } };
        }) =>
          Promise.resolve({
            ...data,
            status: 'PENDING_PAYMENT',
            items: data.items.create,
            shipments: [],
          }),
      ),
      findUnique: jest.fn().mockResolvedValue({ status: 'PENDING_PAYMENT' }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const prisma = {
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) =>
      Promise.resolve(fn(tx)),
    ),
    order: { findUnique: jest.fn() },
  };
  const audit = { record: jest.fn() };
  const inventory = { release: jest.fn() };
  const orderNumbers = {
    next: jest.fn().mockResolvedValue('KRT-261212-ABC234'),
  };

  const service = new OrdersService(
    prisma as unknown as PrismaClient,
    audit as unknown as AuditService,
    inventory as unknown as InventoryService,
    orderNumbers as unknown as OrderNumberService,
  );
  return { service, tx, prisma, audit, inventory };
}

describe('OrdersService.createPending snapshots', () => {
  it('copies prices, product policies and the address onto the order', async () => {
    const { service, tx, audit } = setup();

    await service.createPending(input());

    const data = tx.order.create.mock.calls[0][0].data as {
      expiresAt: Date;
      items: { create: Record<string, unknown>[] };
    } & Record<string, unknown>;

    expect(data).toMatchObject({
      id: 'order_1',
      orderNumber: 'KRT-261212-ABC234',
      userId: 'user_1',
      idempotencyKey: 'user_1:key-123456',
      subtotal: 2339800,
      total: 2339800,
      addressSnapshot: address,
    });
    expect(data.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(data.items.create[0]).toMatchObject({
      variantId: 'var_xl',
      productName: 'Test Saree',
      sku: 'SAR-XL',
      size: 'XL',
      qty: 2,
      unitPrice: 1169900,
      basePrice: 899900,
      priceDelta: 270000,
      lineTotal: 2339800,
      hsnCode: '6204',
      fulfillmentType: 'READY_STOCK',
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'order.create', entityId: 'order_1' }),
      tx,
    );
  });

  it('rejects when a variant no longer exists', async () => {
    const { service, tx } = setup();
    tx.productVariant.findMany.mockResolvedValue([]);

    await expect(service.createPending(input())).rejects.toThrow(ConflictError);
    expect(tx.order.create).not.toHaveBeenCalled();
  });

  it('rejects when the price changed after the quote', async () => {
    const { service, tx } = setup();

    await expect(
      service.createPending(input([line({ unitPrice: 100 })])),
    ).rejects.toThrow(ConflictError);
    expect(tx.order.create).not.toHaveBeenCalled();
  });
});

describe('OrdersService.transition', () => {
  it('moves a pending order to PAID and stamps paidAt', async () => {
    const { service, tx } = setup();

    await expect(service.transition('order_1', 'PAID')).resolves.toEqual({
      from: 'PENDING_PAYMENT',
      to: 'PAID',
    });
    expect(tx.order.updateMany).toHaveBeenCalledWith({
      where: { id: 'order_1', status: 'PENDING_PAYMENT' },
      data: { status: 'PAID', paidAt: expect.any(Date) as unknown },
    });
  });

  it('rejects an illegal transition', async () => {
    const { service, tx } = setup();
    tx.order.findUnique.mockResolvedValue({ status: 'CANCELLED' });

    await expect(service.transition('order_1', 'PAID')).rejects.toThrow(
      IllegalTransitionError,
    );
    expect(tx.order.updateMany).not.toHaveBeenCalled();
  });

  it('throws NotFoundError for an unknown order', async () => {
    const { service, tx } = setup();
    tx.order.findUnique.mockResolvedValue(null);

    await expect(service.transition('missing', 'PAID')).rejects.toThrow(
      NotFoundError,
    );
  });

  it('throws ConflictError when the status changes concurrently', async () => {
    const { service, tx, audit } = setup();
    tx.order.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.transition('order_1', 'PAID')).rejects.toThrow(
      ConflictError,
    );
    expect(audit.record).not.toHaveBeenCalled();
  });
});

describe('OrdersService.cancelPending', () => {
  const items = [{ variantId: 'var_xl', qty: 2 }];

  it('cancels the order and releases stock', async () => {
    const { service, prisma, inventory } = setup();
    prisma.order.findUnique.mockResolvedValue({
      status: 'PENDING_PAYMENT',
      items,
    });

    await expect(service.cancelPending('order_1', 'expired')).resolves.toBe(
      true,
    );
    expect(inventory.release).toHaveBeenCalledWith('order_1', items);
  });

  it('does nothing if the order is no longer pending', async () => {
    const { service, prisma, inventory } = setup();
    prisma.order.findUnique.mockResolvedValue({ status: 'PAID', items });

    await expect(service.cancelPending('order_1', 'expired')).resolves.toBe(
      false,
    );
    expect(inventory.release).not.toHaveBeenCalled();
  });

  it('does not release stock if it loses a race', async () => {
    const { service, prisma, tx, inventory } = setup();
    prisma.order.findUnique.mockResolvedValue({
      status: 'PENDING_PAYMENT',
      items,
    });
    tx.order.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.cancelPending('order_1', 'expired')).resolves.toBe(
      false,
    );
    expect(inventory.release).not.toHaveBeenCalled();
  });
});
