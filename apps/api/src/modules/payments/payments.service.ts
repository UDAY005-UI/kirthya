import { Inject, Injectable } from '@nestjs/common';
import { PrismaClient } from '@repo/db';
import type { CheckoutResponse, OrderStatusResponse } from '@repo/shared';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../common/errors/domain-errors';
import { OrdersService } from '../orders/orders.service';
import { MarkOrderPaidService } from './mark-order-paid.service';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from './payment-gateway.interface';
import type { PaymentVerifyDto } from './payments.dto';

@Injectable()
export class PaymentsService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    private readonly markPaid: MarkOrderPaidService,
    private readonly orders: OrdersService,
  ) {}

  async verifyCheckout(
    userId: string,
    dto: PaymentVerifyDto,
  ): Promise<OrderStatusResponse> {
    const attempt = await this.prisma.payment.findFirst({
      where: { rpOrderId: dto.razorpay_order_id, order: { userId } },
      select: { orderId: true },
    });
    if (!attempt) throw new NotFoundError('Payment');

    if (
      !this.gateway.verifyCheckoutSignature(
        dto.razorpay_order_id,
        dto.razorpay_payment_id,
        dto.razorpay_signature,
      )
    ) {
      throw new ValidationError('Payment signature is invalid');
    }

    const payments = await this.gateway.fetchOrderPayments(
      dto.razorpay_order_id,
    );
    const payment = payments.find((p) => p.id === dto.razorpay_payment_id);
    if (payment)
      await this.markPaid.markOrderPaid(attempt.orderId, payment, 'verify');

    return this.orders.getStatusForUser(userId, attempt.orderId);
  }

  async getRetryInit(
    userId: string,
    orderId: string,
  ): Promise<CheckoutResponse> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
      include: { payments: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });
    if (!order) throw new NotFoundError('Order', orderId);
    if (order.status !== 'PENDING_PAYMENT')
      throw new ConflictError('This order is not waiting for payment');

    const payment = order.payments[0];
    if (!payment)
      throw new ConflictError(
        'Payment for this order is still being set up. Try again shortly.',
      );

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      razorpayOrderId: payment.rpOrderId,
      razorpayKeyId: this.gateway.keyId,
      amount: order.total,
      currency: 'INR',
    };
  }
}
