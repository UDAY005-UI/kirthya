import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaClient } from '@repo/db';
import { RedisService } from '../../common/redis/redis.service';
import { MarkOrderPaidService } from './mark-order-paid.service';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from './payment-gateway.interface';

const MIN_AGE_MS = 5 * 60_000;
const MAX_AGE_MS = 24 * 3600_000;
const CANCELLED_RECHECK_SECONDS = 3600;

interface Candidate {
  id: string;
  payments: { rpOrderId: string }[];
}

@Injectable()
export class ReconciliationService {
  private readonly logger = new Logger(ReconciliationService.name);

  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly markPaid: MarkOrderPaidService,
    private readonly redis: RedisService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async run(): Promise<void> {
    try {
      const lock = await this.redis.client.set(
        this.redis.key('lock', 'reconciliation'),
        '1',
        'EX',
        240,
        'NX',
      );
      if (lock !== 'OK') return;

      const { checked, settled } = await this.reconcile();
      if (checked > 0)
        this.logger.log(
          `Reconciliation: ${checked} orders checked, ${settled} settled`,
        );
    } catch (err) {
      this.logger.error(`Reconciliation run failed: ${(err as Error).message}`);
    }
  }

  async reconcile(
    now: Date = new Date(),
    batchSize = 50,
  ): Promise<{ checked: number; settled: number }> {
    const createdAt = {
      gt: new Date(now.getTime() - MAX_AGE_MS),
      lt: new Date(now.getTime() - MIN_AGE_MS),
    };
    const select = {
      id: true,
      payments: { select: { rpOrderId: true } },
    } as const;

    const pending = await this.prisma.order.findMany({
      where: {
        status: 'PENDING_PAYMENT',
        paidAt: null,
        createdAt,
        payments: { some: {} },
      },
      orderBy: { createdAt: 'asc' },
      take: batchSize,
      select,
    });

    const cancelledAll = await this.prisma.order.findMany({
      where: {
        status: 'CANCELLED',
        paidAt: null,
        createdAt,
        payments: { some: {} },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select,
    });
    const markerKeys = cancelledAll.map((o) =>
      this.redis.key('recon', 'cancelled', o.id),
    );
    const markers = markerKeys.length
      ? await this.redis.client.mget(...markerKeys)
      : [];
    const cancelled = cancelledAll
      .filter((_, i) => markers[i] === null)
      .slice(0, batchSize);

    let settled = 0;
    for (const order of [...pending, ...cancelled]) {
      try {
        settled += await this.checkOrder(order);
      } catch (err) {
        this.logger.warn(
          `Reconciliation failed for order ${order.id}: ${(err as Error).message}`,
        );
      }
    }

    for (const order of cancelled) {
      await this.redis.client
        .set(
          this.redis.key('recon', 'cancelled', order.id),
          '1',
          'EX',
          CANCELLED_RECHECK_SECONDS,
        )
        .catch(() => undefined);
    }

    return { checked: pending.length + cancelled.length, settled };
  }

  private async checkOrder(order: Candidate): Promise<number> {
    let settled = 0;
    for (const rpOrderId of new Set(order.payments.map((p) => p.rpOrderId))) {
      for (const payment of await this.gateway.fetchOrderPayments(rpOrderId)) {
        if (payment.status !== 'captured') continue;
        const outcome = await this.markPaid.markOrderPaid(
          order.id,
          payment,
          'reconciliation',
        );
        if (outcome.result === 'paid' || outcome.result === 'revived')
          settled++;
      }
    }
    return settled;
  }
}
