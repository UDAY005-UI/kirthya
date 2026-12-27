import { Module } from '@nestjs/common';
import { AppConfigService } from '../../common/config/config.module';
import { OrdersModule } from '../orders/orders.module';
import { UsersModule } from '../users/users.module';
import { AutoShipHandler } from './auto-ship.handler';
import { FakeShipmentGateway } from './fake-shipment.gateway';
import { SHIPMENT_GATEWAY, type ShipmentGateway } from './shipment-gateway';
import { ShipmentReconcileService } from './shipment-reconcile.service';
import { ShipmentRetryProcessor } from './shipment-retry.processor';
import { ShippingController } from './shipping.controller';
import { ShippingModule } from './shipping.module';
import { ShippingService } from './shipping.service';
import { ShiprocketClient } from './shiprocket.client';
import { ShiprocketWebhookController } from './shiprocket-webhook.controller';
import { ShiprocketWebhookProcessor } from './shiprocket-webhook.processor';
import { TrackingService } from './tracking.service';

@Module({
  imports: [UsersModule, OrdersModule, ShippingModule],
  controllers: [ShippingController, ShiprocketWebhookController],
  providers: [
    {
      provide: SHIPMENT_GATEWAY,
      inject: [AppConfigService, ShiprocketClient],
      useFactory: (
        config: AppConfigService,
        shiprocket: ShiprocketClient,
      ): ShipmentGateway =>
        config.get('SHIPPING_PROVIDER') === 'shiprocket'
          ? shiprocket
          : new FakeShipmentGateway(),
    },
    ShippingService,
    TrackingService,
    ShiprocketWebhookProcessor,
    ShipmentRetryProcessor,
    ShipmentReconcileService,
    AutoShipHandler,
  ],
  exports: [ShippingService, TrackingService, SHIPMENT_GATEWAY],
})
export class ShipmentsModule {}
