import type { PrismaClient } from '@repo/db';
import type { AppConfigService } from '../../common/config/config.module';
import {
  ConflictError,
  NotFoundError,
} from '../../common/errors/domain-errors';
import { InvoicesService } from './invoices.service';

const orderRow = (over: Record<string, unknown> = {}) => ({
  id: 'order_1',
  orderNumber: 'KRT-261212-ABC234',
  userId: 'user_1',
  status: 'DELIVERED',
  paidAt: new Date('2026-12-12T04:00:00Z'),
  shippingFee: 0,
  discount: 0,
  total: 1_799_800,
  addressSnapshot: {
    receiverName: 'Riya Sen',
    house: '12B',
    city: 'Kolkata',
    state: 'West Bengal',
    pincode: '700016',
  },
  items: [
    {
      productName: 'Test Saree',
      sku: 'SAR-M',
      hsnCode: '6204',
      qty: 2,
      unitPrice: 899_900,
      lineTotal: 1_799_800,
    },
  ],
  ...over,
});

function setup(
  order: unknown = orderRow(),
  gstin: string | undefined = '19ABCDE1234F1Z5',
) {
  const invoices = new Map<string, Record<string, unknown>>();
  let counter = 0;

  const tx = {
    invoiceCounter: {
      upsert: jest.fn(() => Promise.resolve({ last: ++counter })),
    },
    invoice: {
      create: jest.fn(
        ({
          data,
        }: {
          data: Record<string, unknown> & { orderId: string; number: string };
        }) => {
          const row = { id: `inv_${data.number}`, ...data };
          invoices.set(data.orderId, row);
          return Promise.resolve(row);
        },
      ),
    },
  };
  const prisma = {
    order: { findFirst: jest.fn().mockResolvedValue(order) },
    invoice: {
      findUnique: jest.fn(({ where }: { where: { orderId: string } }) =>
        Promise.resolve(invoices.get(where.orderId) ?? null),
      ),
    },
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) =>
      Promise.resolve(fn(tx)),
    ),
  };
  const values: Record<string, string | undefined> = {
    SELLER_NAME: 'Kirthya',
    SELLER_ADDRESS: '1 Park St, Kolkata',
    SELLER_STATE: 'West Bengal',
    SELLER_GSTIN: gstin,
  };
  const config = {
    get: (k: string) => values[k],
    getOrThrow: (k: string) => {
      if (!values[k]) throw new Error(`Missing config: ${k}`);
      return values[k];
    },
  };
  const service = new InvoicesService(
    prisma as unknown as PrismaClient,
    config as unknown as AppConfigService,
  );
  return { service, prisma, tx, invoices };
}

describe('InvoicesService', () => {
  it('issues invoice number 000001 the first time and returns a real PDF', async () => {
    const { service, tx } = setup();

    const file = await service.getForUser('user_1', 'order_1');

    expect(file.number).toBe('INV/2627/000001');
    expect(file.pdf.subarray(0, 4).toString()).toBe('%PDF');
    expect(tx.invoiceCounter.upsert).toHaveBeenCalledWith({
      where: { fy: '2627' },
      create: { fy: '2627', last: 1 },
      update: { last: { increment: 1 } },
    });
  });

  it('returns the same number and creates nothing new on the next request', async () => {
    const { service, tx } = setup();

    const first = await service.getForUser('user_1', 'order_1');
    const second = await service.getForAdmin('order_1');

    expect(second.number).toBe(first.number);
    expect(tx.invoice.create).toHaveBeenCalledTimes(1);
  });

  it('stores the tax figures with the invoice so they never change afterwards', async () => {
    const { service, invoices } = setup();

    await service.getForUser('user_1', 'order_1');

    const stored = invoices.get('order_1')?.data as {
      totals: unknown;
      seller: { gstin: string };
    };
    expect(stored.totals).toMatchObject({ total: 1_799_800 });
    expect(stored.seller.gstin).toBe('19ABCDE1234F1Z5');
  });

  it('works without a GSTIN, as a plain invoice', async () => {
    const { service, invoices } = setup(orderRow(), undefined);

    const file = await service.getForUser('user_1', 'order_1');

    expect(file.pdf.subarray(0, 4).toString()).toBe('%PDF');
    expect(invoices.get('order_1')?.data).toMatchObject({
      gstRegistered: false,
    });
  });

  it.each([
    ['PENDING_PAYMENT', { status: 'PENDING_PAYMENT', paidAt: null }],
    ['CANCELLED', { status: 'CANCELLED' }],
    ['REFUNDED', { status: 'REFUNDED' }],
  ])('does not invoice an order that is %s', async (_name, over) => {
    const { service, tx } = setup(orderRow(over));

    await expect(
      service.getForUser('user_1', 'order_1'),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(tx.invoiceCounter.upsert).not.toHaveBeenCalled();
  });

  it('only gives a customer their own order, and cannot tell another exists', async () => {
    const { service, prisma } = setup(null);

    await expect(
      service.getForUser('user_1', 'order_of_user_2'),
    ).rejects.toBeInstanceOf(NotFoundError);
    const [{ where }] = prisma.order.findFirst.mock.calls[0] as [
      { where: unknown },
    ];
    expect(where).toEqual({
      id: 'order_of_user_2',
      userId: 'user_1',
    });
  });

  it('returns the invoice the other request created when two ask at once', async () => {
    const { service, prisma, tx, invoices } = setup();
    tx.invoice.create.mockImplementationOnce(() => {
      invoices.set('order_1', {
        id: 'inv_winner',
        orderId: 'order_1',
        number: 'INV/2627/000007',
        data: JSON.parse(JSON.stringify(buildStored())) as unknown,
      });
      return Promise.reject(
        Object.assign(new Error('unique violation'), { code: 'P2002' }),
      );
    });
    prisma.invoice.findUnique.mockResolvedValueOnce(null);

    const file = await service.getForUser('user_1', 'order_1');

    expect(file.number).toBe('INV/2627/000007');
  });

  it('refuses to issue when seller details are missing', async () => {
    const { service } = setup();
    // @ts-expect-error reaching into the test config to remove a required value
    service.config.getOrThrow = () => {
      throw new Error('Missing config: SELLER_NAME');
    };

    await expect(service.getForUser('user_1', 'order_1')).rejects.toThrow(
      'SELLER_NAME',
    );
  });
});

function buildStored() {
  return {
    number: 'INV/2627/000007',
    date: '2026-12-12T04:00:00.000Z',
    orderNumber: 'KRT-261212-ABC234',
    gstRegistered: true,
    seller: {
      name: 'Kirthya',
      address: '1 Park St, Kolkata',
      state: 'West Bengal',
      gstin: '19ABCDE1234F1Z5',
    },
    buyer: {
      name: 'Riya Sen',
      address: '12B, Kolkata',
      state: 'West Bengal',
      pincode: '700016',
    },
    placeOfSupply: 'West Bengal',
    interState: false,
    lines: [
      {
        name: 'Test Saree',
        hsn: '6204',
        qty: 2,
        unitPrice: 899_900,
        ratePercent: 18,
        taxable: 1_525_254,
        cgst: 137_273,
        sgst: 137_273,
        igst: 0,
        total: 1_799_800,
      },
    ],
    shipping: null,
    discount: 0,
    totals: {
      taxable: 1_525_254,
      cgst: 137_273,
      sgst: 137_273,
      igst: 0,
      tax: 274_546,
      total: 1_799_800,
    },
  };
}
