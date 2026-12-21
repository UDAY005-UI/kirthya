import { MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_PIPE } from "@nestjs/core";
import { ScheduleModule } from "@nestjs/schedule";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { AlertsModule } from "./common/alerts/alerts.module";
import { AppConfigModule, AppConfigService } from "./common/config/config.module";
import { DomainExceptionFilter } from "./common/errors/domain-exception.filter";
import { FlagsModule } from "./common/flags/flags.module";
import { AppLoggerModule } from "./common/logging/logger.module";
import { RequestIdMiddleware } from "./common/logging/request-id.middleware";
import { PrismaModule } from "./common/prisma/prisma.module";
import { QueueModule } from "./common/queue/queue.module";
import { RedisModule } from "./common/redis/redis.module";
import { RedisService } from "./common/redis/redis.service";
import { createThrottlerOptions } from "./common/throttling/throttler.config";
import { ZodValidationPipe } from "./common/validation/zod-validation.pipe";
import { HealthModule } from "./health/health.module";
import { AddressesModule } from "./modules/addresses/addresses.module";
import { AuditModule } from "./modules/audit/audit.module";
import { AuthModule } from "./modules/auth/auth.module";
import { ClerkAuthGuard } from "./modules/auth/clerk-auth.guard";
import { RolesGuard } from "./modules/auth/roles.guard";
import { CartModule } from "./modules/cart/cart.module";
import { CatalogModule } from "./modules/catalog/catalog.module";
import { CustomizationModule } from "./modules/customization/customization.module";
import { InvoicesModule } from "./modules/invoices/invoices.module";
import { MediaModule } from "./modules/media/media.module";
import { NotificationsModule } from "./modules/notifications/notifications.module";
import { OrderCancelModule } from "./modules/orders/order-cancel.module";
import { OrdersModule } from "./modules/orders/orders.module";
import { OutboxModule } from "./modules/outbox/outbox.module";
import { PaymentsModule } from "./modules/payments/payments.module";
import { ReturnsModule } from "./modules/returns/returns.module";
import { ShipmentsModule } from "./modules/shipping/shipments.module";
import { ShippingModule } from "./modules/shipping/shipping.module";
import { UsersModule } from "./modules/users/users.module";

@Module({
  imports: [
    // Infrastructure
    AppConfigModule,
    AppLoggerModule,
    PrismaModule,
    RedisModule,
    QueueModule,
    ScheduleModule.forRoot(),
    ThrottlerModule.forRootAsync({
      inject: [AppConfigService, RedisService],
      useFactory: createThrottlerOptions,
    }),

    // Features
    AuthModule,
    AuditModule,
    OutboxModule,
    FlagsModule,
    AlertsModule,
    HealthModule,
    UsersModule,
    CatalogModule,
    MediaModule,
    CartModule,
    ShippingModule,
    AddressesModule,
    PaymentsModule,
    OrdersModule,
    ShipmentsModule,
    OrderCancelModule,
    ReturnsModule,
    CustomizationModule,
    NotificationsModule,
    InvoicesModule,
  ],
  providers: [
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    { provide: APP_FILTER, useClass: DomainExceptionFilter },
    // Order matters: throttle -> authenticate -> authorize
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: ClerkAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes("*");
  }
}