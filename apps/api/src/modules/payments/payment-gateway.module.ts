import { Module } from '@nestjs/common';
import { AppConfigService } from '../../common/config/config.module';
import { FakePaymentGateway } from './fake-payment.gateway';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from './payment-gateway.interface';
import { RazorpayGateway } from './razorpay.gateway';

@Module({
  providers: [
    RazorpayGateway,
    {
      provide: PAYMENT_GATEWAY,
      inject: [AppConfigService, RazorpayGateway],
      useFactory: (
        config: AppConfigService,
        razorpay: RazorpayGateway,
      ): PaymentGateway =>
        config.get('PAYMENT_PROVIDER') === 'razorpay'
          ? razorpay
          : new FakePaymentGateway(),
    },
  ],
  exports: [PAYMENT_GATEWAY],
})
export class PaymentGatewayModule {}
