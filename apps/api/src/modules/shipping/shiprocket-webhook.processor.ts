import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { QUEUES } from '../../common/queue/queue.module';
import {
  TrackingService,
  type ShiprocketWebhookPayload,
} from './tracking.service';

@Processor(QUEUES.SHIPROCKET_WEBHOOKS)
export class ShiprocketWebhookProcessor extends WorkerHost {
  constructor(private readonly tracking: TrackingService) {
    super();
  }

  async process(job: Job<ShiprocketWebhookPayload>): Promise<void> {
    await this.tracking.applyWebhook(job.data);
  }
}
