import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma, PrismaClient } from '@repo/db';
import type { Queue } from 'bullmq';
import { NotFoundError } from '../../common/errors/domain-errors';
import { QUEUES } from '../../common/queue/queue.module';
import { RedisService } from '../../common/redis/redis.service';
import type { OutboxEventMap, OutboxEventType } from './outbox.types';

@Injectable()
export class OutboxService {
  private readonly logger = new Logger(OutboxService.name);

  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    @InjectQueue(QUEUES.OUTBOX) private readonly queue: Queue,
    private readonly redis: RedisService,
  ) {}

  async add<K extends OutboxEventType>(
    db: Pick<PrismaClient, 'outboxEvent'>,
    type: K,
    aggregateId: string,
    payload: OutboxEventMap[K],
  ): Promise<void> {
    await db.outboxEvent.create({
      data: {
        type,
        aggregateId,
        payload: payload as unknown as Prisma.InputJsonValue,
      },
    });
  }

  @Cron(CronExpression.EVERY_10_SECONDS)
  async sweep(): Promise<void> {
    try {
      const lock = await this.redis.client.set(
        this.redis.key('lock', 'outbox-sweep'),
        '1',
        'EX',
        8,
        'NX',
      );
      if (lock !== 'OK') return;

      const queued = await this.dispatchPending();
      if (queued > 0) this.logger.debug(`Queued ${queued} outbox events`);
    } catch (err) {
      this.logger.error(`Outbox sweep failed: ${(err as Error).message}`);
    }
  }

  async dispatchPending(batchSize = 100): Promise<number> {
    const rows = await this.prisma.outboxEvent.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      take: batchSize,
      select: { id: true },
    });
    for (const { id } of rows)
      await this.queue.add('publish', { outboxId: id }, { jobId: id });
    return rows.length;
  }

  async requeue(id: string): Promise<void> {
    const reset = await this.prisma.outboxEvent.updateMany({
      where: { id, status: 'FAILED' },
      data: { status: 'PENDING', attempts: 0, lastError: null },
    });
    if (reset.count === 0) throw new NotFoundError('Failed outbox event', id);
    await this.queue.add(
      'publish',
      { outboxId: id },
      { jobId: `${id}-r${Date.now()}` },
    );
  }
}
