import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module';
import { ShipmentsModule } from '../shipping/shipments.module';
import { UsersModule } from '../users/users.module';
import { OrderCancelController } from './order-cancel.controller';
import { OrderCancelService } from './order-cancel.service';
import { OrdersModule } from './orders.module';

@Module({
  imports: [UsersModule, OrdersModule, ShipmentsModule, PaymentsModule],
  controllers: [OrderCancelController],
  providers: [OrderCancelService],
  exports: [OrderCancelService],
})
export class OrderCancelModule {}
