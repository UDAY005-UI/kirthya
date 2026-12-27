import { getQueueToken } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { NotificationsModule } from '../../modules/notifications/notifications.module';
import { ShipmentsModule } from '../../modules/shipping/shipments.module';
import { QUEUES } from '../queue/queue.module';
import { AlertSignalService } from './alert-signal.service';
import { ALERT_QUEUES, AlertsService } from './alerts.service';

@Global()
@Module({
  imports: [ShipmentsModule, NotificationsModule],
  providers: [
    AlertSignalService,
    {
      provide: ALERT_QUEUES,
      inject: Object.values(QUEUES).map((name) => getQueueToken(name)),
      useFactory: (...queues: Queue[]) => queues,
    },
    AlertsService,
  ],
  exports: [AlertSignalService],
})
export class AlertsModule {}
