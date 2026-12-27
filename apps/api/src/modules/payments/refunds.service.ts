import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaClient, type Payment, type Refund } from '@repo/db';
import { addPaise, multiplyPaise } from '@repo/shared';
import {
  ConflictError,
  NotFoundError,
  PaymentError,
  ValidationError,
} from '../../common/errors/domain-errors';
import { AuditService } from '../audit/audit.service';
import {
  PAYMENT_GATEWAY,
  type GatewayRefund,
  type PaymentGateway,
} from './payment-gateway.interface';
import type { RefundRequest } from './payments.dto';
import { toGatewayRefund, type RazorpayRefundEntity } from './razorpay.gateway';

export interface RefundableOrder {
  shippingFee: number;
  items: { id: string; qty: number; unitPrice: number }[];
}

export function computeItemsRefund(
  order: RefundableOrder,
  selection: {
    items: { orderItemId: string; qty: number }[];
    includeShipping?: boolean;
  },
): number {
  const byId = new Map(order.items.map((i) => [i.id, i]));
  const seen = new Set<string>();
  const parts: number[] = [];

  for (const line of selection.items) {
    const item = byId.get(line.orderItemId);
    if (!item)
      throw new ValidationError(
        `Item ${line.orderItemId} is not part of this order`,
      );
    if (seen.has(item.id))
      throw new ValidationError(`Item ${item.id} is listed twice`);
    seen.add(item.id);
    if (line.qty > item.qty)
      throw new ValidationError(
        `Cannot refund ${line.qty} of an item that was bought ${item.qty} times`,
      );
    parts.push(multiplyPaise(item.unitPrice, line.qty));
  }

  if (selection.includeShipping) parts.push(order.shippingFee);
  return addPaise(...parts);
}

const REFUND_STATUS = {
  pending: 'PENDING',
  processed: 'PROCESSED',
  failed: 'FAILED',
} as const;

@Injectable()
export class RefundsService {
  private readonly logger = new Logger(RefundsService.name);

  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    private readonly audit: AuditService,
  ) {}

  async refundOrder(
    actorId: string,
    orderId: string,
    request: RefundRequest,
    idempotencyKey: string,
  ): Promise<Refund> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: { select: { id: true, qty: true, unitPrice: true } },
        payments: {
          where: { status: 'CAPTURED' },
          orderBy: [{ capturedAt: 'asc' }, { id: 'asc' }],
        },
      },
    });
    if (!order) throw new NotFoundError('Order', orderId);

    const payment = order.payments.find(
      (p) => p.errorCode !== 'AMOUNT_MISMATCH',
    );
    if (!payment)
      throw new ValidationError('This order has no captured payment to refund');

    const amount = request.items
      ? computeItemsRefund(order, {
          items: request.items,
          includeShipping: request.includeShipping,
        })
      : undefined;

    return this.createRefund({
      paymentId: payment.id,
      amount,
      reason: request.reason,
      reference: `adm:${orderId}:${idempotencyKey}`,
      createdBy: actorId,
    });
  }

  refundUnaccepted(paymentId: string, reason: string): Promise<Refund> {
    return this.createRefund({
      paymentId,
      reason,
      reference: `auto:${paymentId}`,
      createdBy: null,
    });
  }

  async createRefund(input: {
    paymentId: string;
    amount?: number;
    reason: string;
    reference: string;
    createdBy: string | null;
  }): Promise<Refund> {
    const { row, payment } = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${input.paymentId} FOR UPDATE`;
      const payment = await tx.payment.findUnique({
        where: { id: input.paymentId },
      });
      if (!payment) throw new NotFoundError('Payment', input.paymentId);

      const existing = await tx.refund.findUnique({
        where: { reference: input.reference },
      });
      if (existing) {
        if (existing.paymentId !== payment.id)
          throw new ConflictError(
            'This refund reference belongs to another payment',
          );
        return { row: existing, payment };
      }

      if (!payment.rpPaymentId || payment.status !== 'CAPTURED') {
        throw new ValidationError('Only captured payments can be refunded');
      }

      const reserved =
        (
          await tx.refund.aggregate({
            where: {
              paymentId: payment.id,
              status: { in: ['PENDING', 'PROCESSED'] },
            },
            _sum: { amount: true },
          })
        )._sum.amount ?? 0;
      const remaining = payment.amount - reserved;
      const amount = input.amount ?? remaining;

      if (!Number.isSafeInteger(amount) || amount <= 0)
        throw new ValidationError('There is nothing left to refund');
      if (amount > remaining) {
        throw new ValidationError(
          `Refund exceeds what is left on this payment (${remaining} paise)`,
        );
      }

      const created = await tx.refund.create({
        data: {
          paymentId: payment.id,
          reference: input.reference,
          amount,
          reason: input.reason,
          createdBy: input.createdBy,
          status: 'PENDING',
        },
      });
      await this.audit.record(
        {
          actorId: input.createdBy,
          action: 'refund.create',
          entityType: 'Refund',
          entityId: created.id,
          after: { paymentId: payment.id, amount, reason: input.reason },
        },
        tx,
      );
      return { row: created, payment };
    });

    return this.execute(row, payment);
  }

  async syncFromGateway(entity: RazorpayRefundEntity): Promise<void> {
    const remote = toGatewayRefund(entity);
    const payment = await this.prisma.payment.findUnique({
      where: { rpPaymentId: remote.paymentId },
    });
    if (!payment) {
      this.logger.warn(
        `Refund ${remote.id} is for an unknown payment ${remote.paymentId}`,
      );
      return;
    }

    const status = REFUND_STATUS[remote.status];
    const row = await this.prisma.refund.findFirst({
      where: {
        OR: [
          { rpRefundId: remote.id },
          ...(remote.receipt ? [{ id: remote.receipt }] : []),
        ],
      },
    });

    if (row) {
      const next =
        row.status === 'PROCESSED' ||
        (row.status === 'FAILED' && status === 'PENDING')
          ? row.status
          : status;
      await this.prisma.refund.update({
        where: { id: row.id },
        data: { rpRefundId: remote.id, status: next },
      });
    } else {
      await this.prisma.refund.create({
        data: {
          paymentId: payment.id,
          reference: `rzp:${remote.id}`,
          rpRefundId: remote.id,
          amount: remote.amount,
          status,
          reason: 'Created outside the app',
        },
      });
    }

    if (status === 'PROCESSED') await this.refreshPaymentState(payment.id);
  }

  private async execute(row: Refund, payment: Payment): Promise<Refund> {
    if (row.status === 'PROCESSED' || row.status === 'FAILED' || row.rpRefundId)
      return row;

    let remote: GatewayRefund;
    try {
      const known = (
        await this.gateway.fetchPaymentRefunds(payment.rpPaymentId as string)
      ).find((r) => r.receipt === row.id);
      remote =
        known ??
        (await this.gateway.refund({
          paymentId: payment.rpPaymentId as string,
          amount: row.amount,
          receipt: row.id,
          notes: { reference: row.reference },
        }));
    } catch (err) {
      if (err instanceof PaymentError) {
        await this.prisma.refund.update({
          where: { id: row.id },
          data: { status: 'FAILED' },
        });
      }
      throw err;
    }

    const updated = await this.prisma.refund.update({
      where: { id: row.id },
      data: { rpRefundId: remote.id, status: REFUND_STATUS[remote.status] },
    });
    if (updated.status === 'PROCESSED')
      await this.refreshPaymentState(payment.id);
    return updated;
  }

  private async refreshPaymentState(paymentId: string): Promise<void> {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
    });
    if (!payment) return;
    const refunded =
      (
        await this.prisma.refund.aggregate({
          where: { paymentId, status: 'PROCESSED' },
          _sum: { amount: true },
        })
      )._sum.amount ?? 0;
    if (refunded >= payment.amount) {
      await this.prisma.payment.updateMany({
        where: { id: paymentId, status: 'CAPTURED' },
        data: { status: 'REFUNDED' },
      });
    }
  }
}
