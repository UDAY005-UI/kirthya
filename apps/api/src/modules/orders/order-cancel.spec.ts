import type { PrismaClient } from '@repo/db';
import {
  ConflictError,
  ExternalServiceError,
  NotFoundError,
} from '../../common/errors/domain-errors';
import type { OutboxService } from '../outbox/outbox.service';
import type { RefundsService } from '../payments/refunds.service';
import type { ShippingService } from '../shipping/shipping.service';
import { OrderCancelService } from './order-cancel.service';
import type { OrdersService } from './orders.service';

function setup(
  over: Record<string, unknown> = {},
  shipments: Record<string, unknown>[] = [],
) {
  const order: Record<string, unknown> = {
    id: 'order_1',
    orderNumber: 'KRT-1',
    userId: 'user_1',
    status: 'PAID',
    paidAt: new Date(),
    items: [{ variantId: 'var_1', qty: 2 }],
    shipments,
    payments: [{ id: 'pay_1', errorCode: null }],
    ...over,
  };
  const tx = { productVariant: { update: jest.fn() } };
  const prisma = {
    order: { findUnique: jest.fn(() => Promise.resolve(order)) },
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) =>
      Promise.resolve(fn(tx)),
    ),
  };
  const orders = {
    cancelPending: jest.fn().mockResolvedValue(true),
    transition: jest.fn((_id: string, next: string) => {
      order.status = next;
      return Promise.resolve();
    }),
  };
  const shipping = { cancelShipment: jest.fn() };
  const refunds = {
    createRefund: jest
      .fn()
      .mockResolvedValue({ id: 'rf_1', status: 'PROCESSED' }),
  };
  const outbox = { add: jest.fn() };

  const service = new OrderCancelService(
    prisma as unknown as PrismaClient,
    orders as unknown as OrdersService,
    shipping as unknown as ShippingService,
    refunds as unknown as RefundsService,
    outbox as unknown as OutboxService,
  );
  return { service, order, tx, orders, shipping, refunds, outbox };
}

describe('OrderCancelService (admin)', () => {
  it.each(['PAID', 'IN_PRODUCTION', 'READY_TO_SHIP'])(
    'cancels a %s order, restores stock and refunds in full',
    async (status) => {
      const { service, tx, orders, refunds, outbox } = setup({ status });

      const result = await service.cancelAsAdmin(
        'admin_1',
        'order_1',
        'client request',
      );

      expect(result).toEqual({
        orderId: 'order_1',
        orderStatus: 'REFUNDED',
        refund: 'initiated',
      });
      expect(orders.transition).toHaveBeenNthCalledWith(
        1,
        'order_1',
        'CANCELLED',
        { actorId: 'admin_1', reason: 'client request' },
        tx,
      );
      expect(tx.productVariant.update).toHaveBeenCalledWith({
        where: { id: 'var_1' },
        data: { stock: { increment: 2 } },
      });
      expect(outbox.add).toHaveBeenCalledWith(
        tx,
        'order.cancelled',
        'order_1',
        expect.objectContaining({ byAdmin: true }),
      );
      expect(refunds.createRefund).toHaveBeenCalledWith(
        expect.objectContaining({
          paymentId: 'pay_1',
          reference: 'cancel:order_1',
          createdBy: 'admin_1',
        }),
      );
      expect(orders.transition).toHaveBeenLastCalledWith(
        'order_1',
        'REFUNDED',
        expect.anything(),
      );
    },
  );

  it('cancels the unshipped Shiprocket order first', async () => {
    const { service, shipping } = setup({ status: 'READY_TO_SHIP' }, [
      { id: 'ship_1', isReturn: false, status: 'PICKUP_SCHEDULED' },
    ]);

    await service.cancelAsAdmin('admin_1', 'order_1', 'reason');

    expect(shipping.cancelShipment).toHaveBeenCalledWith('ship_1');
  });

  it.each([
    'SHIPPED',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'RTO',
    'RETURN_REQUESTED',
    'REFUNDED',
  ])('refuses a %s order', async (status) => {
    const { service, orders, refunds } = setup({ status });

    await expect(
      service.cancelAsAdmin('admin_1', 'order_1', 'reason'),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(orders.transition).not.toHaveBeenCalled();
    expect(refunds.createRefund).not.toHaveBeenCalled();
  });

  it('refuses when the courier already picked up, even if the order status has not caught up', async () => {
    const { service, shipping, orders } = setup({ status: 'READY_TO_SHIP' }, [
      { id: 'ship_1', isReturn: false, status: 'SHIPPED' },
    ]);

    await expect(
      service.cancelAsAdmin('admin_1', 'order_1', 'reason'),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(shipping.cancelShipment).not.toHaveBeenCalled();
    expect(orders.transition).not.toHaveBeenCalled();
  });

  it('changes nothing if Shiprocket refuses the cancellation', async () => {
    const { service, shipping, orders, tx, refunds } = setup(
      { status: 'READY_TO_SHIP' },
      [{ id: 'ship_1', isReturn: false, status: 'PICKUP_SCHEDULED' }],
    );
    shipping.cancelShipment.mockRejectedValue(
      new ExternalServiceError('Shiprocket', 'already picked up'),
    );

    await expect(
      service.cancelAsAdmin('admin_1', 'order_1', 'reason'),
    ).rejects.toBeInstanceOf(ExternalServiceError);
    expect(orders.transition).not.toHaveBeenCalled();
    expect(tx.productVariant.update).not.toHaveBeenCalled();
    expect(refunds.createRefund).not.toHaveBeenCalled();
  });

  it('cancels an unpaid order without touching stock or refunds', async () => {
    const { service, orders, tx, refunds } = setup({
      status: 'PENDING_PAYMENT',
      paidAt: null,
      payments: [],
    });

    const result = await service.cancelAsAdmin(
      'admin_1',
      'order_1',
      'abandoned',
    );

    expect(result).toEqual({
      orderId: 'order_1',
      orderStatus: 'CANCELLED',
      refund: 'none',
    });
    expect(orders.cancelPending).toHaveBeenCalledWith('order_1', 'abandoned');
    expect(tx.productVariant.update).not.toHaveBeenCalled();
    expect(refunds.createRefund).not.toHaveBeenCalled();
  });

  it('keeps the order CANCELLED and reports a failed refund instead of throwing', async () => {
    const { service, refunds } = setup({ status: 'PAID' });
    refunds.createRefund.mockRejectedValue(
      new ExternalServiceError('Razorpay', 'timeout'),
    );

    await expect(
      service.cancelAsAdmin('admin_1', 'order_1', 'reason'),
    ).resolves.toEqual({
      orderId: 'order_1',
      orderStatus: 'CANCELLED',
      refund: 'failed',
    });
  });

  it('cancelling again after a failed refund retries only the refund', async () => {
    const { service, tx, orders, refunds } = setup({ status: 'CANCELLED' });

    const result = await service.cancelAsAdmin('admin_1', 'order_1', 'reason');

    expect(result.orderStatus).toBe('REFUNDED');
    expect(tx.productVariant.update).not.toHaveBeenCalled(); // stock is restored only once
    expect(refunds.createRefund).toHaveBeenCalledWith(
      expect.objectContaining({ reference: 'cancel:order_1' }),
    );
    expect(orders.transition).toHaveBeenCalledTimes(1);
  });
});

describe('OrderCancelService (customer)', () => {
  it('can cancel their own PAID order', async () => {
    const { service, outbox } = setup({ status: 'PAID' });

    const result = await service.cancelAsCustomer('user_1', 'order_1');

    expect(result.orderStatus).toBe('REFUNDED');
    expect(outbox.add).toHaveBeenCalledWith(
      expect.anything(),
      'order.cancelled',
      'order_1',
      expect.objectContaining({ byAdmin: false }),
    );
  });

  it.each(['IN_PRODUCTION', 'READY_TO_SHIP', 'SHIPPED'])(
    'cannot cancel a %s order',
    async (status) => {
      const { service } = setup({ status });
      await expect(
        service.cancelAsCustomer('user_1', 'order_1'),
      ).rejects.toBeInstanceOf(ConflictError);
    },
  );

  it("cannot cancel someone else's order, and cannot tell it exists", async () => {
    const { service, orders } = setup({
      status: 'PAID',
      userId: 'someone_else',
    });

    await expect(
      service.cancelAsCustomer('user_1', 'order_1'),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(orders.transition).not.toHaveBeenCalled();
  });
});
