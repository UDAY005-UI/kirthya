import { InjectQueue } from "@nestjs/bullmq";
import { Inject, Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { PrismaClient } from "@repo/db";
import type { Queue } from "bullmq";
import { QUEUES } from "../../common/queue/queue.module";
import { RedisService } from "../../common/redis/redis.service";
import { OutboxHandlerRegistry } from "../outbox/outbox-handler.registry";
import type {
  CustomizationDecisionPayload,
  OrderPaidPayload,
  OutboxHandler,
  OutboxMessage,
} from "../outbox/outbox.types";
import { NOTIFICATION_JOB_OPTIONS, notificationJobKey, type NotificationJob } from "./notifier.interface";

const REFUND_LOOKBACK_MS = 3 * 24 * 3600_000;

@Injectable()
export class NotificationTriggers implements OnModuleInit {
  private readonly logger = new Logger(NotificationTriggers.name);

  constructor(
    private readonly registry: OutboxHandlerRegistry,
    @InjectQueue(QUEUES.NOTIFICATIONS) private readonly queue: Queue,
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly redis: RedisService,
  ) {}

  onModuleInit(): void {
    this.registry.register(
      "order.paid",
      this.on((m) => ({ kind: "order_confirmed", orderId: (m.payload as OrderPaidPayload).orderId })),
    );
    this.registry.register(
      "customization.approved",
      this.on((m) => ({
        kind: "customization_approved",
        customizationId: (m.payload as CustomizationDecisionPayload).customizationId,
      })),
    );
    this.registry.register(
      "customization.rejected",
      this.on((m) => ({
        kind: "customization_rejected",
        customizationId: (m.payload as CustomizationDecisionPayload).customizationId,
      })),
    );
  }

  async enqueue(job: NotificationJob): Promise<void> {
    await this.queue.add("send", job, { jobId: notificationJobKey(job), ...NOTIFICATION_JOB_OPTIONS });
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async runRefundEmails(): Promise<void> {
    try {
      const lock = await this.redis.client.set(this.redis.key("lock", "refund-emails"), "1", "EX", 50, "NX");
      if (lock !== "OK") return;

      const queued = await this.enqueueProcessedRefunds();
      if (queued > 0) this.logger.log(`Queued ${queued} refund emails`);
    } catch (err) {
      this.logger.error(`Refund email scan failed: ${(err as Error).message}`);
    }
  }

  async enqueueProcessedRefunds(now: Date = new Date()): Promise<number> {
    const refunds = await this.prisma.refund.findMany({
      where: { status: "PROCESSED", updatedAt: { gt: new Date(now.getTime() - REFUND_LOOKBACK_MS) } },
      orderBy: { updatedAt: "desc" },
      take: 100,
      select: { id: true },
    });
    if (refunds.length === 0) return 0;

    const jobs: NotificationJob[] = refunds.map((r) => ({ kind: "refund_processed", refundId: r.id }));
    const logged = await this.prisma.notificationLog.findMany({
      where: { dedupeKey: { in: jobs.map(notificationJobKey) } },
      select: { dedupeKey: true },
    });
    const done = new Set(logged.map((l) => l.dedupeKey));

    const missing = jobs.filter((j) => !done.has(notificationJobKey(j)));
    for (const job of missing) await this.enqueue(job);
    return missing.length;
  }

  private on(toJob: (message: OutboxMessage) => NotificationJob): OutboxHandler {
    return { handle: (message) => this.enqueue(toJob(message)) };
  }
}