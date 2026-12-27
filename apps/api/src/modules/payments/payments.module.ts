import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module';
import { UsersModule } from '../users/users.module';
import { MarkOrderPaidService } from './mark-order-paid.service';
import { PaymentGatewayModule } from './payment-gateway.module';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { RazorpayWebhookController } from './razorpay-webhook.controller';
import { RazorpayWebhookProcessor } from './razorpay-webhook.processor';
import { ReconciliationService } from './reconciliation.service';
import { RefundsController } from './refunds.controller';
import { RefundsService } from './refunds.service';

@Module({
  imports: [UsersModule, OrdersModule, PaymentGatewayModule],
  controllers: [
    PaymentsController,
    RazorpayWebhookController,
    RefundsController,
  ],
  providers: [
    PaymentsService,
    MarkOrderPaidService,
    RefundsService,
    RazorpayWebhookProcessor,
    ReconciliationService,
  ],
  exports: [MarkOrderPaidService, RefundsService],
})
export class PaymentsModule {}
