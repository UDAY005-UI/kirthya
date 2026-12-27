import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaClient } from '@repo/db';
import type { Queue } from 'bullmq';
import {
  EMAIL_PROVIDER,
  type EmailProvider,
} from '../../modules/notifications/notifier.interface';
import { esc } from '../../modules/notifications/templates/layout';
import {
  SHIPMENT_GATEWAY,
  type ShipmentGateway,
} from '../../modules/shipping/shipment-gateway';
import { INCOMPLETE_SHIPMENT_STATUSES } from '../../modules/shipping/shipment-status';
import { AppConfigService } from '../config/config.module';
import { RedisService } from '../redis/redis.service';
import { AlertSignalService } from './alert-signal.service';

export const ALERT_QUEUES = Symbol('ALERT_QUEUES');

export interface AlertFinding {
  key: string;
  title: string;
  detail: string;
}

export const ALERT_KEYS = [
  'stuck_pending_orders',
  'amount_mismatch',
  'shipments_pending_creation',
  'failed_refunds',
  'webhook_signature_failures',
  'queue_backlog',
  'unprocessed_webhooks',
  'failed_outbox_events',
  'low_shiprocket_wallet',
] as const;

const MINUTE = 60_000;
const DAY = 24 * 3600_000;
const REALERT_SECONDS = 6 * 3600;
const SIGNATURE_FAILURE_THRESHOLD = 3;
const QUEUE_BACKLOG_THRESHOLD = 100;

type QueueLike = Pick<Queue, 'name' | 'getJobCounts'>;

@Injectable()
export class AlertsService {
  private readonly logger = new Logger(AlertsService.name);

  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    @Inject(ALERT_QUEUES) private readonly queues: QueueLike[],
    @Inject(SHIPMENT_GATEWAY) private readonly gateway: ShipmentGateway,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
    private readonly signals: AlertSignalService,
    private readonly redis: RedisService,
    private readonly config: AppConfigService,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async run(): Promise<void> {
    try {
      const lock = await this.redis.client.set(
        this.redis.key('lock', 'alerts'),
        '1',
        'EX',
        240,
        'NX',
      );
      if (lock !== 'OK') return;
      await this.notify(await this.collect());
    } catch (err) {
      this.logger.error(`Alert run failed: ${(err as Error).message}`);
    }
  }

  async collect(now: Date = new Date()): Promise<AlertFinding[]> {
    const checks: [string, () => Promise<AlertFinding | null>][] = [
      ['stuck_pending_orders', () => this.stuckPendingOrders(now)],
      ['amount_mismatch', () => this.amountMismatch(now)],
      ['shipments_pending_creation', () => this.shipmentsPendingCreation(now)],
      ['failed_refunds', () => this.failedRefunds(now)],
      ['webhook_signature_failures', () => this.signatureFailures()],
      ['queue_backlog', () => this.queueBacklog()],
      ['unprocessed_webhooks', () => this.unprocessedWebhooks(now)],
      ['failed_outbox_events', () => this.failedOutboxEvents()],
      ['low_shiprocket_wallet', () => this.lowWallet()],
    ];

    const settled = await Promise.allSettled(
      checks.map(([, check]) => check()),
    );
    const findings: AlertFinding[] = [];
    settled.forEach((result, i) => {
      if (result.status === 'fulfilled') {
        if (result.value) findings.push(result.value);
      } else {
        this.logger.error(
          `Alert check ${checks[i][0]} failed: ${(result.reason as Error).message}`,
        );
      }
    });
    return findings;
  }

  async notify(
    findings: AlertFinding[],
    now: Date = new Date(),
  ): Promise<AlertFinding[]> {
    const firing = new Set(findings.map((f) => f.key));
    const cleared = ALERT_KEYS.filter((k) => !firing.has(k)).map((k) =>
      this.redis.key('alerts', 'sent', k),
    );
    if (cleared.length > 0) await this.redis.client.del(...cleared);

    const fresh: AlertFinding[] = [];
    for (const finding of findings) {
      const first = await this.redis.client.set(
        this.redis.key('alerts', 'sent', finding.key),
        '1',
        'EX',
        REALERT_SECONDS,
        'NX',
      );
      if (first === 'OK') fresh.push(finding);
    }
    if (fresh.length === 0) return [];

    for (const f of fresh)
      this.logger.error(`ALERT ${f.key}: ${f.title}. ${f.detail}`);
    const [slack, email] = await Promise.allSettled([
      this.sendSlack(fresh),
      this.sendEmail(fresh, now),
    ]);
    if (slack.status === 'rejected')
      this.logger.error(
        `Slack alert failed: ${(slack.reason as Error).message}`,
      );
    if (email.status === 'rejected')
      this.logger.error(
        `Email alert failed: ${(email.reason as Error).message}`,
      );
    return fresh;
  }

  // ───────────── Checks ─────────────

  private async stuckPendingOrders(now: Date): Promise<AlertFinding | null> {
    // Abandoned orders are cancelled after 30 minutes, so anything older is stuck
    const n = await this.prisma.order.count({
      where: {
        status: 'PENDING_PAYMENT',
        createdAt: { lt: new Date(now.getTime() - 60 * MINUTE) },
      },
    });
    return this.finding(
      n,
      'stuck_pending_orders',
      `${n} order(s) stuck in PENDING_PAYMENT`,
      'Unpaid for over an hour. Check the Razorpay webhook log and run reconciliation (runbook: orders stuck in PENDING_PAYMENT).',
    );
  }

  private async amountMismatch(now: Date): Promise<AlertFinding | null> {
    const n = await this.prisma.payment.count({
      where: {
        errorCode: 'AMOUNT_MISMATCH',
        createdAt: { gt: new Date(now.getTime() - 7 * DAY) },
      },
    });
    return this.finding(
      n,
      'amount_mismatch',
      `${n} payment(s) captured for the wrong amount`,
      'The order was NOT marked paid and the money was NOT refunded automatically. Review each one in the Razorpay dashboard.',
    );
  }

  private async shipmentsPendingCreation(
    now: Date,
  ): Promise<AlertFinding | null> {
    const n = await this.prisma.shipment.count({
      where: {
        status: { in: [...INCOMPLETE_SHIPMENT_STATUSES] },
        updatedAt: { lt: new Date(now.getTime() - 30 * MINUTE) },
        order: { status: { in: ['PAID', 'IN_PRODUCTION', 'READY_TO_SHIP'] } },
      },
    });
    return this.finding(
      n,
      'shipments_pending_creation',
      `${n} shipment(s) not booked with Shiprocket`,
      'Paid orders are waiting for a shipment. Check the wallet balance and the pending list in admin; the retry queue keeps trying.',
    );
  }

  private async failedRefunds(now: Date): Promise<AlertFinding | null> {
    const n = await this.prisma.refund.count({
      where: {
        OR: [
          {
            status: 'FAILED',
            updatedAt: { gt: new Date(now.getTime() - 14 * DAY) },
          },
          {
            status: 'PENDING',
            updatedAt: { lt: new Date(now.getTime() - 60 * MINUTE) },
          },
        ],
      },
    });
    return this.finding(
      n,
      'failed_refunds',
      `${n} refund(s) failed or stuck`,
      'Check the refund status in Razorpay and retry from the admin refund action. Never refund twice by hand.',
    );
  }

  private async signatureFailures(): Promise<AlertFinding | null> {
    const counts = await this.signals.signatureFailures();
    const total = Object.values(counts).reduce((sum, c) => sum + c, 0);
    if (total < SIGNATURE_FAILURE_THRESHOLD) return null;
    const per = Object.entries(counts)
      .filter(([, c]) => c > 0)
      .map(([p, c]) => `${p}: ${c}`)
      .join(', ');
    return {
      key: 'webhook_signature_failures',
      title: `${total} webhook signature failure(s) in 15 minutes (${per})`,
      detail:
        'Usually a rotated secret or a re-serialized body. Payments and tracking may not be confirming; check the webhook secrets.',
    };
  }

  private async queueBacklog(): Promise<AlertFinding | null> {
    const backed: string[] = [];
    for (const queue of this.queues) {
      const counts = await queue.getJobCounts('waiting', 'active');
      if ((counts.waiting ?? 0) > QUEUE_BACKLOG_THRESHOLD)
        backed.push(`${queue.name} (${counts.waiting} waiting)`);
    }
    if (backed.length === 0) return null;
    return {
      key: 'queue_backlog',
      title: `Queue backlog: ${backed.join(', ')}`,
      detail:
        'Jobs are piling up. Check that the worker is running and that Redis is healthy.',
    };
  }

  private async unprocessedWebhooks(now: Date): Promise<AlertFinding | null> {
    const n = await this.prisma.paymentWebhookEvent.count({
      where: {
        processed: false,
        createdAt: { lt: new Date(now.getTime() - 10 * MINUTE) },
      },
    });
    return this.finding(
      n,
      'unprocessed_webhooks',
      `${n} Razorpay webhook(s) stored but not processed`,
      'The queue worker may be down. Reconciliation will settle payments, but check the worker.',
    );
  }

  private async failedOutboxEvents(): Promise<AlertFinding | null> {
    const n = await this.prisma.outboxEvent.count({
      where: { status: 'FAILED' },
    });
    return this.finding(
      n,
      'failed_outbox_events',
      `${n} outbox event(s) failed permanently`,
      'Emails or shipments triggered by these events did not run. Fix the cause, then requeue them.',
    );
  }

  private async lowWallet(): Promise<AlertFinding | null> {
    if (this.config.get('SHIPPING_PROVIDER') !== 'shiprocket') return null;
    const balance = await this.gateway.getWalletBalance();
    const minimum = this.config.get('WALLET_ALERT_INR');
    if (balance >= minimum) return null;
    return {
      key: 'low_shiprocket_wallet',
      title: `Shiprocket wallet is low: Rs. ${balance}`,
      detail: `Below Rs. ${minimum}. Shipments will fail with an empty wallet, so recharge it.`,
    };
  }

  private finding(
    count: number,
    key: string,
    title: string,
    detail: string,
  ): AlertFinding | null {
    return count > 0 ? { key, title, detail } : null;
  }

  // ───────────── Delivery ─────────────

  private async sendSlack(fresh: AlertFinding[]): Promise<void> {
    const url = this.config.get('ALERT_SLACK_WEBHOOK');
    if (!url) return;

    const lines = fresh.map((f) => `• *${f.title}*\n${f.detail}`).join('\n');
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: `*${this.config.get('STORE_NAME')}: ${fresh.length} alert(s)*\n${lines}`,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Slack returned HTTP ${res.status}`);
  }

  private async sendEmail(fresh: AlertFinding[], now: Date): Promise<void> {
    const to = this.config.get('ALERT_EMAIL_TO');
    if (!to) return;

    const store = this.config.get('STORE_NAME');
    const bucket = Math.floor(now.getTime() / (REALERT_SECONDS * 1000));
    await this.email.send({
      to,
      subject: `[Alert] ${fresh.length} issue(s) at ${store}`,
      html: `<h3>${esc(store)}: ${fresh.length} alert(s)</h3><ul>${fresh.map((f) => `<li><strong>${esc(f.title)}</strong><br>${esc(f.detail)}</li>`).join('')}</ul>`,
      text: fresh.map((f) => `${f.title}\n${f.detail}`).join('\n\n'),
      idempotencyKey: `alert-${fresh
        .map((f) => f.key)
        .sort()
        .join('-')}-${bucket}`.slice(0, 200),
    });
  }
}
