import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaClient } from '@repo/db';
import type { OrderStatus } from '@repo/shared';
import {
  ConflictError,
  NotFoundError,
} from '../../common/errors/domain-errors';
import { OutboxService } from '../outbox/outbox.service';
import { RefundsService } from '../payments/refunds.service';
import { shipmentRank } from '../shipping/shipment-status';
import { ShippingService } from '../shipping/shipping.service';
import { OrdersService } from './orders.service';

export interface CancelResult {
  orderId: string;
  orderStatus: 'CANCELLED' | 'REFUNDED';
  refund: 'none' | 'initiated' | 'failed';
}

interface Actor {
  admin: boolean;
  actorId: string;
  userId?: string;
  reason: string;
}

const ADMIN_CANCELLABLE: OrderStatus[] = [
  'PAID',
  'IN_PRODUCTION',
  'READY_TO_SHIP',
];
const CUSTOMER_CANCELLABLE: OrderStatus[] = ['PAID'];

@Injectable()
export class OrderCancelService {
  private readonly logger = new Logger(OrderCancelService.name);

  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly orders: OrdersService,
    private readonly shipping: ShippingService,
    private readonly refunds: RefundsService,
    private readonly outbox: OutboxService,
  ) {}

  cancelAsCustomer(userId: string, orderId: string): Promise<CancelResult> {
    return this.cancel(orderId, {
      admin: false,
      actorId: userId,
      userId,
      reason: 'customer_request',
    });
  }

  cancelAsAdmin(
    actorId: string,
    orderId: string,
    reason: string,
  ): Promise<CancelResult> {
    return this.cancel(orderId, { admin: true, actorId, reason });
  }

  private async cancel(orderId: string, actor: Actor): Promise<CancelResult> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: { select: { variantId: true, qty: true } },
        shipments: true,
        payments: {
          where: { status: 'CAPTURED' },
          orderBy: [{ capturedAt: 'asc' }, { id: 'asc' }],
        },
      },
    });
    if (!order || (!actor.admin && order.userId !== actor.userId))
      throw new NotFoundError('Order', orderId);

    if (order.status === 'PENDING_PAYMENT') {
      if (!(await this.orders.cancelPending(orderId, actor.reason))) {
        throw new ConflictError('This order can no longer be cancelled');
      }
      return { orderId, orderStatus: 'CANCELLED', refund: 'none' };
    }

    if (order.status === 'CANCELLED' && order.paidAt)
      return this.refundCancelled(order, actor);

    const allowed = actor.admin ? ADMIN_CANCELLABLE : CUSTOMER_CANCELLABLE;
    if (!allowed.includes(order.status))
      throw new ConflictError('This order can no longer be cancelled');

    const forward = order.shipments.find(
      (s) => !s.isReturn && s.status !== 'CANCELLED',
    );
    if (forward && shipmentRank(forward.status) >= shipmentRank('SHIPPED')) {
      throw new ConflictError(
        'This order has already been picked up by the courier',
      );
    }
    if (forward) await this.shipping.cancelShipment(forward.id);

    await this.prisma.$transaction(async (tx) => {
      await this.orders.transition(
        orderId,
        'CANCELLED',
        { actorId: actor.actorId, reason: actor.reason },
        tx,
      );
      for (const item of order.items) {
        const variant = await tx.productVariant.findUniqueOrThrow({
          where: { id: item.variantId },
          select: { productId: true },
        });
        await tx.productVariant.updateMany({
          where: { productId: variant.productId },
          data: { stock: { increment: item.qty } },
        });
      }
      await this.outbox.add(tx, 'order.cancelled', orderId, {
        orderId,
        orderNumber: order.orderNumber,
        byAdmin: actor.admin,
      });
    });

    return this.refundCancelled(order, actor);
  }

  private async refundCancelled(
    order: { id: string; payments: { id: string; errorCode: string | null }[] },
    actor: Actor,
  ): Promise<CancelResult> {
    const payment = order.payments.find(
      (p) => p.errorCode !== 'AMOUNT_MISMATCH',
    );
    if (!payment)
      return { orderId: order.id, orderStatus: 'CANCELLED', refund: 'none' };

    try {
      const refund = await this.refunds.createRefund({
        paymentId: payment.id,
        reason: `Order cancelled: ${actor.reason}`,
        reference: `cancel:${order.id}`,
        createdBy: actor.admin ? actor.actorId : null,
      });
      if (refund.status === 'FAILED')
        return {
          orderId: order.id,
          orderStatus: 'CANCELLED',
          refund: 'failed',
        };

      try {
        await this.orders.transition(order.id, 'REFUNDED', {
          actorId: actor.actorId,
          reason: 'cancellation_refund',
        });
      } catch (err) {
        this.logger.warn(
          `Order ${order.id} not moved to REFUNDED: ${(err as Error).message}`,
        );
      }
      return {
        orderId: order.id,
        orderStatus: 'REFUNDED',
        refund: 'initiated',
      };
    } catch (err) {
      this.logger.error(
        `Refund for cancelled order ${order.id} failed: ${(err as Error).message}`,
      );
      return { orderId: order.id, orderStatus: 'CANCELLED', refund: 'failed' };
    }
  }
}
