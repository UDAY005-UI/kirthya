import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaClient } from '@repo/db';
import {
  MAX_PENDING_ORDERS_PER_USER,
  STOCK_RESERVATION_TTL_SECONDS,
  type CartLineInput,
  type CheckoutRequest,
  type CheckoutResponse,
} from '@repo/shared';
import {
  ConflictError,
  DomainError,
  ExternalServiceError,
  RateLimitedError,
  ValidationError,
} from '../../common/errors/domain-errors';
import { isUniqueViolation } from '../../common/prisma/prisma-errors';
import { AddressesService } from '../addresses/addresses.service';
import { QuoteService } from '../cart/quote.service';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from '../payments/payment-gateway.interface';
import { InventoryService } from './inventory.service';
import { OrdersService, type OrderRow } from './orders.service';

type PayableOrder = Pick<OrderRow, 'id' | 'orderNumber' | 'total'>;

@Injectable()
export class CheckoutService {
  private readonly logger = new Logger(CheckoutService.name);

  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly quotes: QuoteService,
    private readonly addresses: AddressesService,
    private readonly orders: OrdersService,
    private readonly inventory: InventoryService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  async checkout(
    userId: string,
    request: CheckoutRequest,
    idempotencyKey: string,
  ): Promise<CheckoutResponse> {
    const dbKey = `${userId}:${idempotencyKey}`;

    const replay = await this.findExisting(dbKey);
    if (replay) return replay;

    await this.assertPendingLimit(userId);

    const address = await this.addresses.getSnapshotForCheckout(
      userId,
      request.addressId,
    );

    const quote = await this.quotes.quote(await this.loadCart(userId));
    if (quote.lines.length === 0 && quote.issues.length === 0)
      throw new ValidationError('Your cart is empty');
    if (quote.issues.length > 0) {
      throw new ConflictError(
        'Some items in your cart changed. Please review your cart.',
        { issues: quote.issues },
      );
    }
    if (quote.total <= 0)
      throw new ValidationError('Order total must be greater than zero');

    const orderId = randomUUID();
    await this.inventory.reserve(
      orderId,
      quote.lines.map((l) => ({
        variantId: l.variantId,
        qty: l.qty,
        stock: l.availableStock,
      })),
      STOCK_RESERVATION_TTL_SECONDS,
    );

    let order: OrderRow;
    try {
      order = await this.orders.createPending({
        orderId,
        userId,
        idempotencyKey: dbKey,
        lines: quote.lines,
        totals: {
          subtotal: quote.subtotal,
          shippingFee: quote.shippingFee,
          discount: quote.discount,
          total: quote.total,
        },
        address,
      });
    } catch (err) {
      await this.inventory.release(orderId, quote.lines);
      if (isUniqueViolation(err)) {
        const winner = await this.findExisting(dbKey);
        if (winner) return winner;
        throw new ConflictError('This checkout is already being processed');
      }
      throw err;
    }

    return this.startPayment(order);
  }

  private async startPayment(order: PayableOrder): Promise<CheckoutResponse> {
    try {
      const rp = await this.gateway.createOrder({
        amount: order.total,
        receipt: order.orderNumber,
        notes: { orderId: order.id },
      });
      await this.prisma.payment.create({
        data: {
          orderId: order.id,
          rpOrderId: rp.id,
          amount: order.total,
          currency: 'INR',
        },
      });
      return this.toResponse(order, rp.id);
    } catch (err) {
      this.logger.error(
        `Payment init failed for order ${order.orderNumber}: ${(err as Error).message}`,
      );
      await this.orders.cancelPending(order.id, 'payment_init_failed');
      throw err instanceof DomainError
        ? err
        : new ExternalServiceError('Razorpay', err);
    }
  }

  private async findExisting(dbKey: string): Promise<CheckoutResponse | null> {
    const order = await this.prisma.order.findUnique({
      where: { idempotencyKey: dbKey },
      include: { payments: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });
    if (!order) return null;

    const payment = order.payments[0];
    if (order.status === 'PENDING_PAYMENT') {
      if (payment) return this.toResponse(order, payment.rpOrderId);
      throw new ConflictError(
        'This checkout is still being processed. Retry in a few seconds.',
      );
    }
    throw new ConflictError(
      'This checkout was already processed. Start a new checkout with a new Idempotency-Key.',
      {
        orderId: order.id,
      },
    );
  }

  private async assertPendingLimit(userId: string): Promise<void> {
    const pending = await this.prisma.order.count({
      where: { userId, status: 'PENDING_PAYMENT' },
    });
    if (pending >= MAX_PENDING_ORDERS_PER_USER) {
      throw new RateLimitedError(
        'You have too many unpaid orders. Complete one or wait for it to expire.',
      );
    }
  }

  private async loadCart(userId: string): Promise<CartLineInput[]> {
    const rows = await this.prisma.cartItem.findMany({
      where: { cart: { userId } },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((r) => ({
      variantId: r.variantId,
      qty: r.qty,
    }));
  }

  private toResponse(
    order: PayableOrder,
    razorpayOrderId: string,
  ): CheckoutResponse {
    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      razorpayOrderId,
      razorpayKeyId: this.gateway.keyId,
      amount: order.total,
      currency: 'INR',
    };
  }
}
