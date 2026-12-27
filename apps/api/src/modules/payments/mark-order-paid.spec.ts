import type { PrismaClient } from '@repo/db';
import {
  OutOfStockError,
  PaymentError,
} from '../../common/errors/domain-errors';
import type { AuditService } from '../audit/audit.service';
import type { InventoryService } from '../orders/inventory.service';
import type { OrdersService } from '../orders/orders.service';
import { MarkOrderPaidService } from './mark-order-paid.service';
import { upsertPaymentAttempt } from './payment-attempts';
import type { GatewayPayment } from './payment-gateway.interface';
import type { RefundsService } from './refunds.service';

jest.mock('./payment-attempts', () => ({ upsertPaymentAttempt: jest.fn() }));
const upsert = upsertPaymentAttempt as jest.Mock;

const items = [{ variantId: 'var_xl', qty: 2 }];

const orderRow = (over: Record<string, unknown> = {}) => ({
  id: 'order_1',
  orderNumber: 'KRT-261212-ABC234',
  userId: 'user_1',
  status: 'PENDING_PAYMENT',
  total: 2339800,
  paidAt: null,
  items,
  ...over,
});
const rpPayment = (over: Partial<GatewayPayment> = {}): GatewayPayment => ({
  id: 'pay_rp_1',
  orderId: 'order_rp_1',
  amount: 2339800,
  currency: 'INR',
  status: 'captured',
  method: 'upi',
  errorCode: null,
  ...over,
});
const paymentRow = (over: Record<string, unknown> = {}) => ({
  id: 'row_1',
  errorCode: null,
  status: 'CAPTURED',
  ...over,
});

function setup() {
  const tx = {
    $queryRaw: jest.fn(),
    order: {
      findUnique: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    payment: {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn(),
    },
    refund: { count: jest.fn().mockResolvedValue(0) },
    cartItem: { deleteMany: jest.fn() },
    outboxEvent: { create: jest.fn() },
  };
  const prisma = {
    // eslint-disable-next-line @typescript-eslint/require-await
    $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const orders = { transition: jest.fn() };
  const inventory = { decrementStock: jest.fn(), release: jest.fn() };
  const refunds = { refundUnaccepted: jest.fn() };
  const audit = { record: jest.fn() };

  tx.order.findUnique.mockResolvedValue(orderRow());
  upsert.mockReset();
  upsert.mockResolvedValue(paymentRow());

  const service = new MarkOrderPaidService(
    prisma as unknown as PrismaClient,
    orders as unknown as OrdersService,
    inventory as unknown as InventoryService,
    refunds as unknown as RefundsService,
    audit as unknown as AuditService,
  );
  return { service, tx, orders, inventory, refunds, audit };
}

describe('MarkOrderPaidService', () => {
  it('pays a pending order: decrements stock, moves to PAID, writes the outbox event, clears the cart', async () => {
    const { service, tx, orders, inventory } = setup();

    const outcome = await service.markOrderPaid(
      'order_1',
      rpPayment(),
      'webhook',
    );

    expect(outcome).toEqual({ result: 'paid', orderId: 'order_1' });
    expect(inventory.decrementStock).toHaveBeenCalledWith(tx, items);
    expect(orders.transition).toHaveBeenCalledWith(
      'order_1',
      'PAID',
      { reason: 'webhook' },
      tx,
    );
    expect(tx.outboxEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: 'order.paid',
        aggregateId: 'order_1',
      }) as unknown,
    });
    expect(tx.cartItem.deleteMany).toHaveBeenCalledWith({
      where: { cart: { userId: 'user_1' }, variantId: { in: ['var_xl'] } },
    });
    expect(inventory.release).toHaveBeenCalledWith('order_1', items);
  });

  it('is idempotent: the same payment again changes nothing', async () => {
    const { service, tx, orders, inventory, refunds } = setup();
    tx.order.findUnique.mockResolvedValue(
      orderRow({ status: 'PAID', paidAt: new Date() }),
    );
    tx.payment.findUnique.mockResolvedValue(paymentRow());
    tx.payment.findFirst.mockResolvedValue({ id: 'row_1' }); // it is the accepted payment

    const outcome = await service.markOrderPaid(
      'order_1',
      rpPayment(),
      'reconciliation',
    );

    expect(outcome.result).toBe('already_processed');
    expect(inventory.decrementStock).not.toHaveBeenCalled();
    expect(orders.transition).not.toHaveBeenCalled();
    expect(tx.outboxEvent.create).not.toHaveBeenCalled();
    expect(refunds.refundUnaccepted).not.toHaveBeenCalled();
  });

  it('does nothing for a payment that is only authorized or failed', async () => {
    const { service, inventory, orders } = setup();

    await expect(
      service.markOrderPaid(
        'order_1',
        rpPayment({ status: 'authorized' }),
        'webhook',
      ),
    ).resolves.toMatchObject({
      result: 'pending',
    });
    await expect(
      service.markOrderPaid(
        'order_1',
        rpPayment({ status: 'failed' }),
        'webhook',
      ),
    ).resolves.toMatchObject({
      result: 'pending',
    });
    expect(inventory.decrementStock).not.toHaveBeenCalled();
    expect(orders.transition).not.toHaveBeenCalled();
  });

  it('refuses an amount mismatch: records it, does not pay, does not refund', async () => {
    const { service, tx, orders, inventory, refunds } = setup();

    const outcome = await service.markOrderPaid(
      'order_1',
      rpPayment({ amount: 100 }),
      'webhook',
    );

    expect(outcome.result).toBe('amount_mismatch');
    expect(tx.payment.update).toHaveBeenCalledWith({
      where: { id: 'row_1' },
      data: expect.objectContaining({
        errorCode: 'AMOUNT_MISMATCH',
      }) as unknown,
    });
    expect(inventory.decrementStock).not.toHaveBeenCalled();
    expect(orders.transition).not.toHaveBeenCalled();
    expect(refunds.refundUnaccepted).not.toHaveBeenCalled();
  });

  it('refuses a wrong currency', async () => {
    const { service } = setup();
    const outcome = await service.markOrderPaid(
      'order_1',
      rpPayment({ currency: 'USD' }),
      'webhook',
    );
    expect(outcome.result).toBe('amount_mismatch');
  });

  it('refunds a second payment on an order that is already paid', async () => {
    const { service, tx, orders, inventory, refunds } = setup();
    tx.order.findUnique.mockResolvedValue(
      orderRow({ status: 'PAID', paidAt: new Date() }),
    );
    upsert.mockResolvedValue(paymentRow({ id: 'row_2' }));
    tx.payment.findFirst.mockResolvedValue({ id: 'row_1' });

    const outcome = await service.markOrderPaid(
      'order_1',
      rpPayment({ id: 'pay_rp_2' }),
      'webhook',
    );

    expect(outcome).toEqual({
      result: 'refund_requested',
      orderId: 'order_1',
      refundPaymentId: 'row_2',
    });
    expect(refunds.refundUnaccepted).toHaveBeenCalledWith(
      'row_2',
      expect.any(String),
    );
    expect(inventory.decrementStock).not.toHaveBeenCalled();
    expect(orders.transition).not.toHaveBeenCalled();
  });

  it('revives a cancelled order when payment arrives late and stock remains', async () => {
    const { service, tx, orders, inventory, audit } = setup();
    tx.order.findUnique.mockResolvedValue(
      orderRow({ status: 'CANCELLED', paidAt: null }),
    );

    const outcome = await service.markOrderPaid(
      'order_1',
      rpPayment(),
      'reconciliation',
    );

    expect(outcome.result).toBe('revived');
    expect(inventory.decrementStock).toHaveBeenCalledWith(tx, items);
    expect(tx.order.updateMany).toHaveBeenCalledWith({
      where: { id: 'order_1', status: 'CANCELLED', paidAt: null },
      data: expect.objectContaining({
        status: 'PAID',
        cancelledAt: null,
      }) as unknown,
    });
    expect(orders.transition).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'order.revive' }),
      tx,
    );
    expect(tx.outboxEvent.create).toHaveBeenCalled();
  });

  it('refunds a late payment on a cancelled order when the stock is gone', async () => {
    const { service, tx, orders, inventory, refunds } = setup();
    tx.order.findUnique.mockResolvedValue(
      orderRow({ status: 'CANCELLED', paidAt: null }),
    );
    inventory.decrementStock.mockRejectedValue(
      new OutOfStockError('var_xl', 2, 0),
    );

    const outcome = await service.markOrderPaid(
      'order_1',
      rpPayment(),
      'webhook',
    );

    expect(outcome).toEqual({
      result: 'refund_requested',
      orderId: 'order_1',
      refundPaymentId: 'row_1',
    });
    expect(refunds.refundUnaccepted).toHaveBeenCalledWith(
      'row_1',
      expect.any(String),
    );
    expect(tx.order.updateMany).not.toHaveBeenCalled();
    expect(orders.transition).not.toHaveBeenCalled();
    expect(tx.outboxEvent.create).not.toHaveBeenCalled();
  });

  it('cancels a pending order and refunds when stock ran out before payment confirmed', async () => {
    const { service, orders, inventory, refunds } = setup();
    inventory.decrementStock.mockRejectedValue(
      new OutOfStockError('var_xl', 2, 1),
    );

    const outcome = await service.markOrderPaid(
      'order_1',
      rpPayment(),
      'webhook',
    );

    expect(outcome.result).toBe('refund_requested');
    expect(orders.transition).toHaveBeenCalledWith(
      'order_1',
      'CANCELLED',
      { reason: 'out_of_stock_after_payment' },
      expect.anything(),
    );
    expect(refunds.refundUnaccepted).toHaveBeenCalledWith(
      'row_1',
      expect.any(String),
    );
  });

  it('retries a refund that never completed when the same payment arrives again', async () => {
    const { service, tx, refunds } = setup();
    tx.order.findUnique.mockResolvedValue(
      orderRow({ status: 'CANCELLED', paidAt: null }),
    );
    tx.payment.findUnique.mockResolvedValue(paymentRow()); // seen before
    tx.payment.findFirst.mockResolvedValue({ id: 'row_1' });
    tx.refund.count.mockResolvedValue(0); // no refund went through

    const outcome = await service.markOrderPaid(
      'order_1',
      rpPayment(),
      'webhook',
    );

    expect(outcome.result).toBe('refund_requested');
    expect(refunds.refundUnaccepted).toHaveBeenCalledWith(
      'row_1',
      expect.any(String),
    );
  });

  it('lets a retryable refund failure surface, but only logs a definitive rejection', async () => {
    const first = setup();
    first.tx.order.findUnique.mockResolvedValue(
      orderRow({ status: 'PAID', paidAt: new Date() }),
    );
    first.tx.payment.findFirst.mockResolvedValue({ id: 'other' });
    first.refunds.refundUnaccepted.mockRejectedValue(new Error('network down'));
    await expect(
      first.service.markOrderPaid(
        'order_1',
        rpPayment({ id: 'pay_rp_2' }),
        'webhook',
      ),
    ).rejects.toThrow('network down');

    const second = setup();
    second.tx.order.findUnique.mockResolvedValue(
      orderRow({ status: 'PAID', paidAt: new Date() }),
    );
    second.tx.payment.findFirst.mockResolvedValue({ id: 'other' });
    second.refunds.refundUnaccepted.mockRejectedValue(
      new PaymentError('rejected'),
    );
    await expect(
      second.service.markOrderPaid(
        'order_1',
        rpPayment({ id: 'pay_rp_2' }),
        'webhook',
      ),
    ).resolves.toMatchObject({
      result: 'refund_requested',
    });
  });
});
