import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaClient } from '@repo/db';
import { RedisService } from '../../common/redis/redis.service';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from '../payments/payment-gateway.interface';
import { OrdersService } from './orders.service';

@Injectable()
export class OrderExpiryService {
  private readonly logger = new Logger(OrderExpiryService.name);

  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly orders: OrdersService,
    private readonly redis: RedisService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async run(): Promise<void> {
    try {
      const lock = await this.redis.client.set(
        this.redis.key('lock', 'order-expiry'),
        '1',
        'EX',
        55,
        'NX',
      );
      if (lock !== 'OK') return;

      const { cancelled, skipped } = await this.expireAbandoned();
      if (cancelled + skipped > 0)
        this.logger.log(
          `Expired orders: ${cancelled} cancelled, ${skipped} skipped`,
        );
    } catch (err) {
      this.logger.error(`Order expiry run failed: ${(err as Error).message}`);
    }
  }

  async expireAbandoned(
    now: Date = new Date(),
    batchSize = 50,
  ): Promise<{ cancelled: number; skipped: number }> {
    const stale = await this.prisma.order.findMany({
      where: { status: 'PENDING_PAYMENT', expiresAt: { lt: now } },
      orderBy: { expiresAt: 'asc' },
      take: batchSize,
      select: {
        id: true,
        orderNumber: true,
        payments: {
          select: { rpOrderId: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    let cancelled = 0;
    let skipped = 0;

    for (const order of stale) {
      const rpOrderId = order.payments[0]?.rpOrderId;

      if (rpOrderId) {
        try {
          const payments = await this.gateway.fetchOrderPayments(rpOrderId);
          if (
            payments.some(
              (p) => p.status === 'captured' || p.status === 'authorized',
            )
          ) {
            this.logger.warn(
              `Order ${order.orderNumber} has a live payment; leaving it for reconciliation`,
            );
            skipped++;
            continue;
          }
        } catch (err) {
          this.logger.warn(
            `Razorpay check failed for ${order.orderNumber}, will retry: ${(err as Error).message}`,
          );
          skipped++;
          continue;
        }
      }

      if (await this.orders.cancelPending(order.id, 'expired')) cancelled++;
      else skipped++;
    }

    return { cancelled, skipped };
  }
}
