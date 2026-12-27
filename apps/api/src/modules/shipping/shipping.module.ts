import { Module } from '@nestjs/common';
import { AppConfigService } from '../../common/config/config.module';
import { FakeShippingProvider } from './fake-shipping-provider';
import { ServiceabilityController } from './serviceability.controller';
import { ServiceabilityService } from './serviceability.service';
import { SHIPPING_PROVIDER, type ShippingProvider } from './shipping-provider';
import { ShiprocketClient } from './shiprocket.client';

@Module({
  controllers: [ServiceabilityController],
  providers: [
    ShiprocketClient,
    {
      provide: SHIPPING_PROVIDER,
      inject: [AppConfigService, ShiprocketClient],
      useFactory: (
        config: AppConfigService,
        shiprocket: ShiprocketClient,
      ): ShippingProvider =>
        config.get('SHIPPING_PROVIDER') === 'shiprocket'
          ? shiprocket
          : new FakeShippingProvider(),
    },
    ServiceabilityService,
  ],
  exports: [ServiceabilityService, ShiprocketClient, SHIPPING_PROVIDER],
})
export class ShippingModule {}
