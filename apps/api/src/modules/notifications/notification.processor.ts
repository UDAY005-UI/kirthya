import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { PrismaClient } from '@repo/db';
import { UnrecoverableError, type Job } from 'bullmq';
import { QUEUES } from '../../common/queue/queue.module';
import { NotificationComposer } from './notification.composer';
import {
  EMAIL_PROVIDER,
  EmailSendError,
  notificationJobKey,
  type EmailProvider,
  type NotificationJob,
} from './notifier.interface';

const UNDELIVERABLE = /@deleted\.invalid$/i;

@Processor(QUEUES.NOTIFICATIONS, { concurrency: 3 })
export class NotificationProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationProcessor.name);

  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly composer: NotificationComposer,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
  ) {
    super();
  }

  async process(job: Job<NotificationJob>): Promise<void> {
    const key = notificationJobKey(job.data);
    const where = { dedupeKey: key };

    const existing = await this.prisma.notificationLog.findUnique({
      where,
      select: { status: true },
    });
    if (existing?.status === 'SENT') return;

    const mail = await this.composer.compose(job.data);
    if (!mail) {
      this.logger.debug(`Nothing to send for ${key}`);
      return;
    }

    if (UNDELIVERABLE.test(mail.recipient)) {
      const error = 'no deliverable email address';
      await this.prisma.notificationLog.upsert({
        where,
        create: {
          dedupeKey: key,
          userId: mail.userId,
          channel: 'EMAIL',
          template: mail.template,
          recipient: mail.recipient,
          status: 'FAILED',
          error,
        },
        update: { status: 'FAILED', error },
      });
      return;
    }

    await this.prisma.notificationLog.upsert({
      where,
      create: {
        dedupeKey: key,
        userId: mail.userId,
        channel: 'EMAIL',
        template: mail.template,
        recipient: mail.recipient,
        status: 'PENDING',
      },
      update: { recipient: mail.recipient, status: 'PENDING' },
    });

    try {
      const sent = await this.email.send({
        to: mail.recipient,
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        idempotencyKey: key,
      });
      await this.prisma.notificationLog.update({
        where,
        data: {
          status: 'SENT',
          providerId: sent.id,
          sentAt: new Date(),
          attempts: { increment: 1 },
          error: null,
        },
      });
    } catch (err) {
      const message = (err as Error).message.slice(0, 500);
      const retryable = !(err instanceof EmailSendError) || err.retryable;
      const lastAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);

      await this.prisma.notificationLog.update({
        where,
        data: {
          status: retryable && !lastAttempt ? 'PENDING' : 'FAILED',
          attempts: { increment: 1 },
          error: message,
        },
      });
      if (lastAttempt)
        this.logger.error(
          `Email ${key} gave up after ${job.attemptsMade + 1} attempts: ${message}`,
        );

      if (!retryable) throw new UnrecoverableError(message);
      throw err;
    }
  }
}
