import type { PrismaClient } from '@repo/db';
import { UnrecoverableError, type Job } from 'bullmq';
import type {
  NotificationComposer,
  ComposedEmail,
} from './notification.composer';
import { FakeNotifier } from './fake-notifier';
import { NotificationProcessor } from './notification.processor';
import { EmailSendError, type NotificationJob } from './notifier.interface';

const jobData: NotificationJob = {
  kind: 'order_confirmed',
  orderId: 'order_1',
};
const KEY = 'order_confirmed-order_1';

const mail: ComposedEmail = {
  template: 'order_confirmed',
  userId: 'user_1',
  recipient: 'riya@example.com',
  subject: 'Order KRT-1 confirmed',
  html: '<p>hi</p>',
  text: 'hi',
};

const job = (attemptsMade = 0, attempts = 10) =>
  ({
    data: jobData,
    attemptsMade,
    opts: { attempts },
  }) as unknown as Job<NotificationJob>;

type Row = Record<string, unknown>;
type Where = { dedupeKey: string };

function setup(composed: ComposedEmail | null = mail) {
  const logs = new Map<string, Row>();
  const prisma = {
    notificationLog: {
      findUnique: jest.fn(({ where }: { where: Where }) =>
        Promise.resolve(logs.get(where.dedupeKey) ?? null),
      ),
      upsert: jest.fn(
        ({
          where,
          create,
          update,
        }: {
          where: Where;
          create: Row;
          update: Row;
        }) => {
          const current = logs.get(where.dedupeKey);
          const next: Row = current
            ? { ...current, ...update }
            : { attempts: 0, ...create };
          logs.set(where.dedupeKey, next);
          return Promise.resolve(next);
        },
      ),
      update: jest.fn(
        ({
          where,
          data,
        }: {
          where: Where;
          data: Row & { attempts?: { increment: number } };
        }) => {
          const current = logs.get(where.dedupeKey) as Row & {
            attempts: number;
          };
          const { attempts, ...rest } = data;
          const next = {
            ...current,
            ...rest,
            attempts: current.attempts + (attempts?.increment ?? 0),
          };
          logs.set(where.dedupeKey, next);
          return Promise.resolve(next);
        },
      ),
    },
  };
  const composer = { compose: jest.fn().mockResolvedValue(composed) };
  const notifier = new FakeNotifier();
  const processor = new NotificationProcessor(
    prisma as unknown as PrismaClient,
    composer as unknown as NotificationComposer,
    notifier,
  );
  return { processor, notifier, logs, composer };
}

describe('NotificationProcessor', () => {
  it('sends the email once, logs it as SENT and passes the key as the idempotency key', async () => {
    const { processor, notifier, logs } = setup();

    await processor.process(job());

    expect(notifier.sent).toEqual([
      {
        to: 'riya@example.com',
        subject: 'Order KRT-1 confirmed',
        html: '<p>hi</p>',
        text: 'hi',
        idempotencyKey: KEY,
      },
    ]);
    expect(logs.get(KEY)).toMatchObject({
      status: 'SENT',
      channel: 'EMAIL',
      template: 'order_confirmed',
      recipient: 'riya@example.com',
      providerId: 'fake_email_1',
      attempts: 1,
    });
  });

  it('sends no duplicate when the same job runs again after success', async () => {
    const { processor, notifier, composer } = setup();

    await processor.process(job());
    await processor.process(job());
    await processor.process(job(3));

    expect(notifier.sent).toHaveLength(1);
    expect(composer.compose).toHaveBeenCalledTimes(1);
  });

  it('retries after a provider failure and still delivers exactly once', async () => {
    const { processor, notifier, logs } = setup();
    notifier.failures.push(
      new EmailSendError(
        'Resend rejected the email (429): daily quota exceeded',
        true,
      ),
    );

    await expect(processor.process(job(0))).rejects.toThrow(
      'daily quota exceeded',
    );
    expect(notifier.sent).toHaveLength(0);
    expect(logs.get(KEY)).toMatchObject({
      status: 'PENDING',
      attempts: 1,
      error: expect.stringContaining('429') as unknown,
    });

    await processor.process(job(1));

    expect(notifier.sent).toHaveLength(1);
    expect(logs.get(KEY)).toMatchObject({
      status: 'SENT',
      attempts: 2,
      error: null,
    });
  });

  it('marks the email FAILED on the last attempt', async () => {
    const { processor, notifier, logs } = setup();
    notifier.failures.push(new EmailSendError('Resend unreachable', true));

    await expect(processor.process(job(9, 10))).rejects.toThrow(
      'Resend unreachable',
    );

    expect(logs.get(KEY)).toMatchObject({ status: 'FAILED', attempts: 1 });
  });

  it('does not retry an email the provider refused for good', async () => {
    const { processor, notifier, logs } = setup();
    notifier.failures.push(
      new EmailSendError(
        'Resend rejected the email (422): invalid `to` field',
        false,
      ),
    );

    await expect(processor.process(job(0))).rejects.toBeInstanceOf(
      UnrecoverableError,
    );

    expect(logs.get(KEY)).toMatchObject({ status: 'FAILED', attempts: 1 });
  });

  it('sends nothing and writes no log when the email is no longer relevant', async () => {
    const { processor, notifier, logs } = setup(null);

    await processor.process(job());

    expect(notifier.sent).toHaveLength(0);
    expect(logs.size).toBe(0);
  });

  it('skips a deleted account without retrying', async () => {
    const { processor, notifier, logs } = setup({
      ...mail,
      recipient: 'deleted+user_1@deleted.invalid',
    });

    await expect(processor.process(job())).resolves.toBeUndefined();

    expect(notifier.sent).toHaveLength(0);
    expect(logs.get(KEY)).toMatchObject({
      status: 'FAILED',
      error: 'no deliverable email address',
    });
  });
});
