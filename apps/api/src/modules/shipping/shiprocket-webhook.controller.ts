import { InjectQueue } from '@nestjs/bullmq';
import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Logger,
  Post,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Queue } from 'bullmq';
import { AppConfigService } from '../../common/config/config.module';
import { UnauthorizedError } from '../../common/errors/domain-errors';
import { QUEUES } from '../../common/queue/queue.module';
import { Public } from '../auth/public.decorator';
import { safeEqual } from '../payments/razorpay.gateway';
import { buildEventKey, hashKey, parseShiprocketDate } from './shipment-status';
import type { ShiprocketWebhookPayload } from './tracking.service';

@Public()
@SkipThrottle()
@Controller('webhooks/shiprocket')
export class ShiprocketWebhookController {
  private readonly logger = new Logger(ShiprocketWebhookController.name);

  constructor(
    private readonly config: AppConfigService,
    @InjectQueue(QUEUES.SHIPROCKET_WEBHOOKS) private readonly queue: Queue,
  ) {}
  @Post()
  @HttpCode(200)
  async handle(
    @Headers('x-api-key') apiKey: string | undefined,
    @Body() body: unknown,
  ): Promise<{ received: true }> {
    const expected = this.config.get('SHIPROCKET_WEBHOOK_TOKEN');
    if (!expected)
      throw new UnauthorizedError('Shiprocket webhook is not configured');
    if (!apiKey || !safeEqual(apiKey, expected)) {
      this.logger.warn(
        'Shiprocket webhook rejected: wrong or missing x-api-key',
      );
      throw new UnauthorizedError('Invalid webhook key');
    }

    const payload = body as ShiprocketWebhookPayload | null;
    if (!payload || typeof payload !== 'object' || !payload.awb)
      return { received: true };

    const label = payload.current_status ?? payload.shipment_status ?? '';
    const at = parseShiprocketDate(payload.current_timestamp);
    const key =
      buildEventKey(String(payload.awb), label, at ?? new Date(0)) +
      `|${at ? '' : JSON.stringify(payload).length}`;

    await this.queue.add('track', payload, { jobId: hashKey(key) });
    return { received: true };
  }
}
