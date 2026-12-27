import { createHmac } from 'node:crypto';
import { InjectQueue } from '@nestjs/bullmq';
import {
  Controller,
  Headers,
  HttpCode,
  Inject,
  Logger,
  Post,
  Req,
  type RawBodyRequest,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Prisma, PrismaClient } from '@repo/db';
import type { Queue } from 'bullmq';
import type { Request } from 'express';
import { AppConfigService } from '../../common/config/config.module';
import {
  UnauthorizedError,
  ValidationError,
} from '../../common/errors/domain-errors';
import { isUniqueViolation } from '../../common/prisma/prisma-errors';
import { QUEUES } from '../../common/queue/queue.module';
import { Public } from '../auth/public.decorator';
import { safeEqual } from './razorpay.gateway';

export interface WebhookAck {
  received: true;
  duplicate?: true;
}

@Public()
@SkipThrottle()
@Controller('webhooks/razorpay')
export class RazorpayWebhookController {
  private readonly logger = new Logger(RazorpayWebhookController.name);

  constructor(
    private readonly config: AppConfigService,
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    @InjectQueue(QUEUES.RAZORPAY_WEBHOOKS) private readonly queue: Queue,
  ) {}

  @Post()
  @HttpCode(200)
  async handle(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-razorpay-signature') signature: string | undefined,
    @Headers('x-razorpay-event-id') eventId: string | undefined,
  ): Promise<WebhookAck> {
    if (!req.rawBody) throw new ValidationError('Missing raw body');
    this.assertSignature(req.rawBody, signature);
    if (!eventId)
      throw new ValidationError('Missing x-razorpay-event-id header');

    let body: { event?: unknown };
    try {
      body = JSON.parse(req.rawBody.toString('utf8')) as { event?: unknown };
    } catch {
      throw new ValidationError('Malformed webhook body');
    }
    if (typeof body.event !== 'string')
      throw new ValidationError('Malformed webhook body');

    try {
      await this.prisma.paymentWebhookEvent.create({
        data: {
          eventId,
          type: body.event,
          payload: body as Prisma.InputJsonValue,
        },
      });
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;

      const existing = await this.prisma.paymentWebhookEvent.findUnique({
        where: { eventId },
      });
      if (existing?.processed) return { received: true, duplicate: true };

      await this.enqueue(eventId, true);
      return { received: true, duplicate: true };
    }

    await this.enqueue(eventId, false);
    return { received: true };
  }

  private async enqueue(eventId: string, retry: boolean): Promise<void> {
    await this.queue.add(
      'process',
      { eventId },
      { jobId: retry ? `${eventId}-r${Date.now()}` : eventId },
    );
  }

  private assertSignature(
    rawBody: Buffer,
    signature: string | undefined,
  ): void {
    const secrets = [
      this.config.get('RAZORPAY_WEBHOOK_SECRET'),
      this.config.get('RAZORPAY_WEBHOOK_SECRET_PREVIOUS'),
    ].filter((s): s is string => Boolean(s));

    if (secrets.length === 0)
      throw new UnauthorizedError('Razorpay webhook is not configured');
    if (!signature) throw new UnauthorizedError('Missing webhook signature');

    const valid = secrets.some((secret) =>
      safeEqual(
        createHmac('sha256', secret).update(rawBody).digest('hex'),
        signature,
      ),
    );
    if (!valid) {
      this.logger.warn('Razorpay webhook signature check failed');
      throw new UnauthorizedError('Invalid webhook signature');
    }
  }
}
