import type { Queue } from 'bullmq';
import type { Job } from 'bullmq';
import type { PrismaClient } from '@repo/db';
import { NotFoundError } from '../../common/errors/domain-errors';
import type { RedisService } from '../../common/redis/redis.service';
import { OutboxHandlerRegistry } from './outbox-handler.registry';
import { OutboxProcessor } from './outbox.processor';
import { OutboxService } from './outbox.service';

const row = (over: Record<string, unknown> = {}) => ({
  id: 'ob_1',
  type: 'order.paid',
  aggregateId: 'order_1',
  payload: { orderId: 'order_1' },
  status: 'PENDING',
  createdAt: new Date(),
  ...over,
});

const job = (attemptsMade = 0, attempts = 5) =>
  ({
    data: { outboxId: 'ob_1' },
    attemptsMade,
    opts: { attempts },
  }) as unknown as Job<{ outboxId: string }>;

describe('OutboxService', () => {
  function setup() {
    const prisma = {
      outboxEvent: { findMany: jest.fn(), updateMany: jest.fn() },
    };
    const queue = { add: jest.fn() };
    const service = new OutboxService(
      prisma as unknown as PrismaClient,
      queue as unknown as Queue,
      {} as unknown as RedisService,
    );
    return { service, prisma, queue };
  }

  it("writes the event with the caller's transaction client", async () => {
    const { service } = setup();
    const tx = { outboxEvent: { create: jest.fn() } };

    await service.add(tx as never, 'order.paid', 'order_1', {
      orderId: 'order_1',
      orderNumber: 'KRT-1',
      paymentId: 'p1',
      source: 'webhook',
    });

    expect(tx.outboxEvent.create).toHaveBeenCalledWith({
      data: {
        type: 'order.paid',
        aggregateId: 'order_1',
        payload: expect.objectContaining({ orderId: 'order_1' }) as unknown,
      },
    });
  });

  it('queues pending events using the event id as the job id, so none is queued twice', async () => {
    const { service, prisma, queue } = setup();
    prisma.outboxEvent.findMany.mockResolvedValue([{ id: 'a' }, { id: 'b' }]);

    await expect(service.dispatchPending()).resolves.toBe(2);

    expect(queue.add).toHaveBeenCalledWith(
      'publish',
      { outboxId: 'a' },
      { jobId: 'a' },
    );
    expect(queue.add).toHaveBeenCalledWith(
      'publish',
      { outboxId: 'b' },
      { jobId: 'b' },
    );
  });

  it('requeues a failed event under a fresh job id, and refuses one that is not failed', async () => {
    const { service, prisma, queue } = setup();
    prisma.outboxEvent.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });

    await service.requeue('ob_1');
    expect(queue.add).toHaveBeenCalledWith(
      'publish',
      { outboxId: 'ob_1' },
      { jobId: expect.stringMatching(/^ob_1-r\d+$/) as unknown },
    );

    await expect(service.requeue('ob_2')).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('OutboxProcessor', () => {
  function setup() {
    const prisma = {
      outboxEvent: {
        findUnique: jest.fn().mockResolvedValue(row()),
        updateMany: jest.fn(),
        update: jest.fn(),
      },
    };
    const registry = new OutboxHandlerRegistry();
    const processor = new OutboxProcessor(
      prisma as unknown as PrismaClient,
      registry,
    );
    return { processor, prisma, registry };
  }

  it('runs every handler registered for the type, then marks the event processed', async () => {
    const { processor, prisma, registry } = setup();
    const a = { handle: jest.fn() };
    const b = { handle: jest.fn() };
    const other = { handle: jest.fn() };
    registry.register('order.paid', a);
    registry.register('order.paid', b);
    registry.register('order.cancelled', other);

    await processor.process(job());

    expect(a.handle).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'ob_1',
        type: 'order.paid',
        aggregateId: 'order_1',
      }),
    );
    expect(b.handle).toHaveBeenCalled();
    expect(other.handle).not.toHaveBeenCalled();
    expect(prisma.outboxEvent.updateMany).toHaveBeenCalledWith({
      where: { id: 'ob_1', status: 'PENDING' },
      data: expect.objectContaining({
        status: 'PROCESSED',
        lastError: null,
      }) as unknown,
    });
  });

  it('marks an event with no handlers processed instead of retrying forever', async () => {
    const { processor, prisma } = setup();
    await processor.process(job());
    expect(prisma.outboxEvent.updateMany).toHaveBeenCalled();
  });

  it('ignores events that are already processed, failed or missing', async () => {
    const { processor, prisma, registry } = setup();
    const handler = { handle: jest.fn() };
    registry.register('order.paid', handler);

    prisma.outboxEvent.findUnique.mockResolvedValue(
      row({ status: 'PROCESSED' }),
    );
    await processor.process(job());
    prisma.outboxEvent.findUnique.mockResolvedValue(row({ status: 'FAILED' }));
    await processor.process(job());
    prisma.outboxEvent.findUnique.mockResolvedValue(null);
    await processor.process(job());

    expect(handler.handle).not.toHaveBeenCalled();
    expect(prisma.outboxEvent.updateMany).not.toHaveBeenCalled();
  });

  it('keeps the event pending and rethrows so BullMQ retries while attempts remain', async () => {
    const { processor, prisma, registry } = setup();
    registry.register('order.paid', {
      handle: jest.fn().mockRejectedValue(new Error('email provider down')),
    });

    await expect(processor.process(job(1, 5))).rejects.toThrow(
      'email provider down',
    );

    expect(prisma.outboxEvent.update).toHaveBeenCalledWith({
      where: { id: 'ob_1' },
      data: {
        attempts: 2,
        lastError: 'email provider down',
        status: 'PENDING',
      },
    });
    expect(prisma.outboxEvent.updateMany).not.toHaveBeenCalled();
  });

  it('marks the event FAILED on the last attempt', async () => {
    const { processor, prisma, registry } = setup();
    registry.register('order.paid', {
      handle: jest.fn().mockRejectedValue(new Error('still down')),
    });

    await expect(processor.process(job(4, 5))).rejects.toThrow('still down');

    expect(prisma.outboxEvent.update).toHaveBeenCalledWith({
      where: { id: 'ob_1' },
      data: expect.objectContaining({
        attempts: 5,
        status: 'FAILED',
      }) as unknown,
    });
  });
});
