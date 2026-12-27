import { Module } from '@nestjs/common';
import { AppConfigService } from '../../common/config/config.module';
import { ResendEmailProvider } from './email.provider';
import { FakeNotifier } from './fake-notifier';
import { NotificationComposer } from './notification.composer';
import { NotificationProcessor } from './notification.processor';
import { NotificationTriggers } from './notification-triggers.service';
import { EMAIL_PROVIDER, type EmailProvider } from './notifier.interface';

@Module({
  providers: [
    ResendEmailProvider,
    {
      provide: EMAIL_PROVIDER,
      inject: [AppConfigService, ResendEmailProvider],
      useFactory: (
        config: AppConfigService,
        resend: ResendEmailProvider,
      ): EmailProvider =>
        config.get('EMAIL_PROVIDER') === 'resend'
          ? resend
          : new FakeNotifier(true),
    },
    NotificationComposer,
    NotificationProcessor,
    NotificationTriggers,
  ],
  exports: [EMAIL_PROVIDER],
})
export class NotificationsModule {}
