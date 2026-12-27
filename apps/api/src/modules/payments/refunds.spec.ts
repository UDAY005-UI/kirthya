/* eslint-disable @typescript-eslint/require-await */
import type { PrismaClient } from '@repo/db';
import {
  ExternalServiceError,
  PaymentError,
  ValidationError,
} from '../../common/errors/domain-errors';
import type { AuditService } from '../audit/audit.service';
import { FakePaymentGateway } from './fake-payment.gateway';
import { computeItemsRefund, RefundsService } from './refunds.service';

interface Row {
  id: string;
  paymentId: string;
  reference: string;
  amount: number;
  status: string;
  rpRefundId: string | null;
}

function setup(paymentAmount = 100000) {
  const payment = {
    id: 'pay_1',
    orderId: 'order_1',
    rpPaymentId: 'pay_rp_1',
    amount: paymentAmount,
    status: 'CAPTURED',
  };
  const rows: Row[] = [];
  const gateway = new FakePaymentGateway();

  const refundDb = {
    findUnique: jest.fn(
      async ({ where }: { where: { reference: string } }) =>
        rows.find((r) => r.reference === where.reference) ?? null,
    ),
    create: jest.fn(
      async ({ data }: { data: Omit<Row, 'id' | 'rpRefundId'> }) => {
        const row: Row = {
          id: `rf_${rows.length + 1}`,
          rpRefundId: null,
          ...data,
        };
        rows.push(row);
        return row;
      },
    ),
    aggregate: jest.fn(
      async ({
        where,
      }: {
        where: { paymentId: string; status: string | { in: string[] } };
      }) => {
        const allowed =
          typeof where.status === 'string' ? [where.status] : where.status.in;
        const sum = rows
          .filter(
            (r) =>
              r.paymentId === where.paymentId && allowed.includes(r.status),
          )
          .reduce((s, r) => s + r.amount, 0);
        return { _sum: { amount: sum } };
      },
    ),
    update: jest.fn(
      async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<Row>;
      }) => {
        const row = rows.find((r) => r.id === where.id) as Row;
        return Object.assign(row, data);
      },
    ),
  };
  const paymentDb = {
    findUnique: jest.fn(async () => payment),
    updateMany: jest.fn(
      async ({
        where,
        data,
      }: {
        where: { status: string };
        data: { status: string };
      }) => {
        if (payment.status === where.status) Object.assign(payment, data);
        return { count: 1 };
      },
    ),
  };
  const tx = { $queryRaw: jest.fn(), payment: paymentDb, refund: refundDb };
  const prisma = {
    $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    payment: paymentDb,
    refund: refundDb,
  };
  const service = new RefundsService(
    prisma as unknown as PrismaClient,
    gateway,
    { record: jest.fn() } as unknown as AuditService,
  );

  const refund = (amount: number | undefined, reference: string) =>
    service.createRefund({
      paymentId: 'pay_1',
      amount,
      reason: 'test',
      reference,
      createdBy: 'admin_1',
    });

  return { service, refund, rows, gateway, payment, refundDb };
}

describe('RefundsService limits', () => {
  it('rejects a refund above the captured amount and never calls Razorpay', async () => {
    const { refund, gateway, refundDb } = setup(100000);

    await expect(refund(100001, 'adm:a')).rejects.toBeInstanceOf(
      ValidationError,
    );

    expect(refundDb.create).not.toHaveBeenCalled();
    expect(gateway.refunds).toHaveLength(0);
  });

  it('counts earlier refunds: partial refunds can never add up to more than was paid', async () => {
    const { refund, gateway } = setup(100000);

    await refund(60000, 'adm:a');
    await expect(refund(50000, 'adm:b')).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(refund(40000, 'adm:c')).resolves.toMatchObject({
      amount: 40000,
    });

    expect(gateway.refunds.map((r) => r.amount)).toEqual([60000, 40000]);
  });

  it('a second click with the same reference returns the first refund and refunds once', async () => {
    const { refund, gateway, refundDb } = setup(100000);

    const first = await refund(30000, 'adm:order_1:key-1');
    const second = await refund(30000, 'adm:order_1:key-1');

    expect(second.id).toBe(first.id);
    expect(refundDb.create).toHaveBeenCalledTimes(1);
    expect(gateway.refunds).toHaveLength(1);
  });

  it('two simultaneous clicks with the same reference still refund once', async () => {
    const { refund, gateway } = setup(100000);
    await refund(30000, 'adm:k');
    await Promise.all([refund(30000, 'adm:k'), refund(30000, 'adm:k')]);
    expect(gateway.refunds).toHaveLength(1);
  });

  it('refunds everything left when no amount is given, then marks the payment refunded', async () => {
    const { refund, gateway, payment } = setup(100000);

    await refund(25000, 'adm:a');
    const full = await refund(undefined, 'adm:b');

    expect(full.amount).toBe(75000);
    expect(gateway.refunds.reduce((s, r) => s + r.amount, 0)).toBe(100000);
    expect(payment.status).toBe('REFUNDED');
    await expect(refund(1, 'adm:c')).rejects.toBeInstanceOf(ValidationError);
  });

  it('frees the reserved amount when Razorpay definitively rejects the refund', async () => {
    const { refund, gateway, rows } = setup(100000);
    gateway.refundError = new PaymentError('Refund not allowed');

    await expect(refund(60000, 'adm:a')).rejects.toBeInstanceOf(PaymentError);
    expect(rows[0].status).toBe('FAILED');

    gateway.refundError = null;
    await expect(refund(100000, 'adm:b')).resolves.toMatchObject({
      amount: 100000,
    });
  });

  it('keeps the refund pending after an unclear failure, and the retry completes it exactly once', async () => {
    const { refund, gateway, rows } = setup(100000);
    gateway.refundError = new ExternalServiceError('Razorpay', 'timeout');

    await expect(refund(40000, 'adm:a')).rejects.toBeInstanceOf(
      ExternalServiceError,
    );
    expect(rows[0].status).toBe('PENDING');
    await expect(refund(70000, 'adm:b')).rejects.toBeInstanceOf(
      ValidationError,
    );

    gateway.refundError = null;
    const retried = await refund(40000, 'adm:a');

    expect(retried.status).toBe('PROCESSED');
    expect(gateway.refunds).toHaveLength(1);
  });

  it('adopts a refund that actually went through before the timeout instead of sending another', async () => {
    const { refund, gateway, rows } = setup(100000);
    gateway.refundError = new ExternalServiceError('Razorpay', 'timeout');
    await expect(refund(40000, 'adm:a')).rejects.toBeInstanceOf(
      ExternalServiceError,
    );

    gateway.refundError = null;
    gateway.refunds.push({
      id: 'rfnd_real',
      paymentId: 'pay_rp_1',
      amount: 40000,
      status: 'processed',
      receipt: rows[0].id,
    });

    const retried = await refund(40000, 'adm:a');

    expect(retried.rpRefundId).toBe('rfnd_real');
    expect(gateway.refunds).toHaveLength(1);
  });

  it('only refunds captured payments', async () => {
    const { refund, payment } = setup(100000);
    payment.status = 'AUTHORIZED';
    await expect(refund(100, 'adm:a')).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('computeItemsRefund', () => {
  const order = {
    shippingFee: 9900,
    items: [
      { id: 'i1', qty: 2, unitPrice: 500000 },
      { id: 'i2', qty: 1, unitPrice: 120000 },
    ],
  };

  it('adds up the prices stored on the order', () => {
    expect(
      computeItemsRefund(order, { items: [{ orderItemId: 'i1', qty: 1 }] }),
    ).toBe(500000);
    expect(
      computeItemsRefund(order, {
        items: [
          { orderItemId: 'i1', qty: 2 },
          { orderItemId: 'i2', qty: 1 },
        ],
      }),
    ).toBe(1120000);
  });

  it('adds shipping only when asked', () => {
    expect(
      computeItemsRefund(order, {
        items: [{ orderItemId: 'i2', qty: 1 }],
        includeShipping: true,
      }),
    ).toBe(129900);
  });

  it('rejects unknown items, extra quantity and repeated items', () => {
    expect(() =>
      computeItemsRefund(order, { items: [{ orderItemId: 'nope', qty: 1 }] }),
    ).toThrow(ValidationError);
    expect(() =>
      computeItemsRefund(order, { items: [{ orderItemId: 'i2', qty: 2 }] }),
    ).toThrow(ValidationError);
    expect(() =>
      computeItemsRefund(order, {
        items: [
          { orderItemId: 'i1', qty: 1 },
          { orderItemId: 'i1', qty: 1 },
        ],
      }),
    ).toThrow(ValidationError);
  });
});
