import { Inject, Injectable, Logger } from '@nestjs/common';
import { Prisma, PrismaClient } from '@repo/db';
import {
  ConflictError,
  NotFoundError,
  OutOfStockError,
  PaymentError,
} from '../../common/errors/domain-errors';
import { AuditService } from '../audit/audit.service';
import { InventoryService, type StockLine } from '../orders/inventory.service';
import { OrdersService } from '../orders/orders.service';
import { upsertPaymentAttempt } from './payment-attempts';
import type { GatewayPayment } from './payment-gateway.interface';
import { RefundsService } from './refunds.service';

export type MarkPaidSource = 'verify' | 'webhook' | 'reconciliation';

export type MarkPaidResult =
  | 'paid'
  | 'revived'
  | 'already_processed'
  | 'pending'
  | 'refund_requested'
  | 'amount_mismatch';

export interface MarkPaidOutcome {
  result: MarkPaidResult;
  orderId: string;
  refundPaymentId?: string;
}

type SettleResult = MarkPaidOutcome & { lines?: StockLine[] };
type Tx = Prisma.TransactionClient;

const NOT_MISMATCH: Prisma.PaymentWhereInput = {
  OR: [{ errorCode: null }, { errorCode: { not: 'AMOUNT_MISMATCH' } }],
};

@Injectable()
export class MarkOrderPaidService {
  private readonly logger = new Logger(MarkOrderPaidService.name);

  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly orders: OrdersService,
    private readonly inventory: InventoryService,
    private readonly refunds: RefundsService,
    private readonly audit: AuditService,
  ) {}

  async markOrderPaid(
    orderId: string,
    payment: GatewayPayment,
    source: MarkPaidSource,
  ): Promise<MarkPaidOutcome> {
    let settled: SettleResult;
    try {
      settled = await this.prisma.$transaction((tx) =>
        this.settle(tx, orderId, payment, source),
      );
    } catch (err) {
      if (!(err instanceof OutOfStockError)) throw err;
      settled = await this.prisma.$transaction((tx) =>
        this.settleUnfulfillable(tx, orderId, payment),
      );
    }
    return this.afterCommit(settled);
  }

  private async settle(
    tx: Tx,
    orderId: string,
    payment: GatewayPayment,
    source: MarkPaidSource,
  ): Promise<SettleResult> {
    const order = await this.lockOrder(tx, orderId);
    const existing = await tx.payment.findUnique({
      where: { rpPaymentId: payment.id },
    });
    const row = await upsertPaymentAttempt(tx, orderId, payment);

    if (payment.status !== 'captured') return { result: 'pending', orderId };

    if (
      existing &&
      (existing.status === 'CAPTURED' || existing.status === 'REFUNDED')
    ) {
      return this.settleReplay(tx, order, row);
    }

    if (payment.amount !== order.total || payment.currency !== 'INR') {
      return this.flagMismatch(tx, order, row, payment);
    }

    const other = await tx.payment.findFirst({
      where: {
        orderId,
        id: { not: row.id },
        status: { in: ['CAPTURED', 'REFUNDED'] },
        capturedAt: { not: null },
        ...NOT_MISMATCH,
      },
    });
    if (other)
      return { result: 'refund_requested', orderId, refundPaymentId: row.id };

    let revived = false;
    if (order.status === 'PENDING_PAYMENT') {
      await this.inventory.decrementStock(tx, order.items);
      await this.orders.transition(orderId, 'PAID', { reason: source }, tx);
    } else if (order.status === 'CANCELLED' && order.paidAt === null) {
      await this.inventory.decrementStock(tx, order.items);
      const result = await tx.order.updateMany({
        where: { id: orderId, status: 'CANCELLED', paidAt: null },
        data: { status: 'PAID', paidAt: new Date(), cancelledAt: null },
      });
      if (result.count === 0)
        throw new ConflictError('Order changed, please retry');
      await this.audit.record(
        {
          actorId: null,
          action: 'order.revive',
          entityType: 'Order',
          entityId: orderId,
          before: { status: 'CANCELLED' },
          after: { status: 'PAID', reason: `late payment via ${source}` },
        },
        tx,
      );
      revived = true;
    } else {
      return { result: 'refund_requested', orderId, refundPaymentId: row.id };
    }

    await tx.outboxEvent.create({
      data: {
        type: 'order.paid',
        aggregateId: orderId,
        payload: {
          orderId,
          orderNumber: order.orderNumber,
          paymentId: row.id,
          source,
        },
      },
    });
    await tx.cartItem.deleteMany({
      where: {
        cart: { userId: order.userId },
        variantId: { in: order.items.map((i) => i.variantId) },
      },
    });

    return {
      result: revived ? 'revived' : 'paid',
      orderId,
      lines: order.items,
    };
  }

  /** Same payment arriving again. Normally a no-op, but retries a refund that never completed. */
  private async settleReplay(
    tx: Tx,
    order: LockedOrder,
    row: { id: string; errorCode: string | null },
  ): Promise<SettleResult> {
    if (row.errorCode === 'AMOUNT_MISMATCH')
      return { result: 'amount_mismatch', orderId: order.id };

    const accepted = await tx.payment.findFirst({
      where: {
        orderId: order.id,
        status: { in: ['CAPTURED', 'REFUNDED'] },
        capturedAt: { not: null },
        ...NOT_MISMATCH,
      },
      orderBy: [{ capturedAt: 'asc' }, { id: 'asc' }],
    });
    if (order.paidAt !== null && accepted?.id === row.id)
      return { result: 'already_processed', orderId: order.id };

    const settledRefunds = await tx.refund.count({
      where: {
        paymentId: row.id,
        OR: [{ status: 'PROCESSED' }, { rpRefundId: { not: null } }],
      },
    });
    return settledRefunds > 0
      ? { result: 'already_processed', orderId: order.id }
      : {
          result: 'refund_requested',
          orderId: order.id,
          refundPaymentId: row.id,
        };
  }

  private async flagMismatch(
    tx: Tx,
    order: LockedOrder,
    row: { id: string },
    payment: GatewayPayment,
  ): Promise<SettleResult> {
    const reason = `expected ${order.total} INR paise, captured ${payment.amount} ${payment.currency}`;
    await tx.payment.update({
      where: { id: row.id },
      data: { errorCode: 'AMOUNT_MISMATCH', errorReason: reason },
    });
    this.logger.error(
      `Amount mismatch on order ${order.orderNumber} (payment ${payment.id}): ${reason}`,
    );
    return { result: 'amount_mismatch', orderId: order.id };
  }

  private async settleUnfulfillable(
    tx: Tx,
    orderId: string,
    payment: GatewayPayment,
  ): Promise<SettleResult> {
    const order = await this.lockOrder(tx, orderId);
    const row = await upsertPaymentAttempt(tx, orderId, payment);

    if (order.status === 'PENDING_PAYMENT') {
      await this.orders.transition(
        orderId,
        'CANCELLED',
        { reason: 'out_of_stock_after_payment' },
        tx,
      );
    }
    return {
      result: 'refund_requested',
      orderId,
      refundPaymentId: row.id,
      lines: order.items,
    };
  }

  private async afterCommit(settled: SettleResult): Promise<MarkPaidOutcome> {
    const { lines, ...outcome } = settled;

    if (lines) await this.inventory.release(outcome.orderId, lines);

    if (outcome.result === 'refund_requested' && outcome.refundPaymentId) {
      this.logger.warn(
        `Refunding payment ${outcome.refundPaymentId} on order ${outcome.orderId}`,
      );
      try {
        await this.refunds.refundUnaccepted(
          outcome.refundPaymentId,
          'duplicate_or_unfulfillable_payment',
        );
      } catch (err) {
        if (!(err instanceof PaymentError)) throw err;
        this.logger.error(
          `Refund rejected for payment ${outcome.refundPaymentId}: ${err.message}`,
        );
      }
    }
    return outcome;
  }

  private async lockOrder(tx: Tx, orderId: string): Promise<LockedOrder> {
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: { select: { variantId: true, qty: true } } },
    });
    if (!order) throw new NotFoundError('Order', orderId);
    return order;
  }
}

type LockedOrder = Prisma.OrderGetPayload<{
  include: { items: { select: { variantId: true; qty: true } } };
}>;
