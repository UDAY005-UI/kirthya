import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { PrismaClient } from '@repo/db';
import type { Job } from 'bullmq';
import { QUEUES } from '../../common/queue/queue.module';
import { OutboxHandlerRegistry } from './outbox-handler.registry';
import type { OutboxMessage } from './outbox.types';

@Processor(QUEUES.OUTBOX, { concurrency: 5 })
export class OutboxProcessor extends WorkerHost {
  private readonly logger = new Logger(OutboxProcessor.name);

  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly registry: OutboxHandlerRegistry,
  ) {
    super();
  }

  async process(job: Job<{ outboxId: string }>): Promise<void> {
    const { outboxId } = job.data;
    const row = await this.prisma.outboxEvent.findUnique({
      where: { id: outboxId },
    });
    if (!row || row.status !== 'PENDING') return;

    const message: OutboxMessage = {
      id: row.id,
      type: row.type,
      aggregateId: row.aggregateId,
      payload: row.payload,
      createdAt: row.createdAt,
      attempts: job.attemptsMade,
    };

    try {
      const handlers = this.registry.handlersFor(row.type);
      if (handlers.length === 0)
        this.logger.debug(
          `No handler for ${row.type}; marking ${row.id} processed`,
        );
      for (const handler of handlers) await handler.handle(message);

      await this.prisma.outboxEvent.updateMany({
        where: { id: row.id, status: 'PENDING' },
        data: {
          status: 'PROCESSED',
          processedAt: new Date(),
          attempts: job.attemptsMade + 1,
          lastError: null,
        },
      });
    } catch (err) {
      const attempt = job.attemptsMade + 1;
      const isLast = attempt >= (job.opts.attempts ?? 1);
      await this.prisma.outboxEvent.update({
        where: { id: row.id },
        data: {
          attempts: attempt,
          lastError: (err as Error).message.slice(0, 500),
          status: isLast ? 'FAILED' : 'PENDING',
        },
      });
      if (isLast)
        this.logger.error(
          `Outbox event ${row.id} (${row.type}) failed permanently: ${(err as Error).message}`,
        );
      throw err;
    }
  }
}
