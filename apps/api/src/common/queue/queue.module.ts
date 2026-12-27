import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import Redis from 'ioredis';
import { AppConfigService } from '../config/config.module';

export const QUEUES = {
  RAZORPAY_WEBHOOKS: 'razorpay-webhooks',
  SHIPROCKET_WEBHOOKS: 'shiprocket-webhooks',
  OUTBOX: 'outbox',
  NOTIFICATIONS: 'notifications',
  SHIPMENTS: 'shipments',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

const registered = BullModule.registerQueue(
  ...Object.values(QUEUES).map((name) => ({ name })),
);

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        connection: new Redis(config.get('REDIS_URL'), {
          maxRetriesPerRequest: null,
        }),
        prefix: `${config.get('REDIS_KEY_PREFIX')}:bull`,
        defaultJobOptions: {
          attempts: 5,
          backoff: { type: 'exponential', delay: 5_000 },
          removeOnComplete: { age: 24 * 3600, count: 1000 },
          removeOnFail: { age: 7 * 24 * 3600 },
        },
      }),
    }),
    registered,
  ],
  exports: [registered],
})
export class QueueModule {}
