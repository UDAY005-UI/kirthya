import { Module } from '@nestjs/common';
import { AddressesModule } from '../addresses/addresses.module';
import { CartModule } from '../cart/cart.module';
import { PaymentGatewayModule } from '../payments/payment-gateway.module';
import { UsersModule } from '../users/users.module';
import { AdminOrdersController } from './admin-orders.controller';
import { AdminOrdersService } from './admin-orders.service';
import { AdminStatsController } from './admin-stats.controller';
import { AdminStatsService } from './admin-stats.service';
import { CheckoutController } from './checkout.controller';
import { CheckoutService } from './checkout.service';
import { InventoryService } from './inventory.service';
import { OrderExpiryService } from './order-expiry.service';
import { OrderNumberService } from './order-number.service';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [UsersModule, CartModule, AddressesModule, PaymentGatewayModule],
  controllers: [
    CheckoutController,
    OrdersController,
    AdminOrdersController,
    AdminStatsController,
  ],
  providers: [
    OrdersService,
    OrderNumberService,
    InventoryService,
    CheckoutService,
    OrderExpiryService,
    AdminOrdersService,
    AdminStatsService,
  ],
  exports: [OrdersService, InventoryService],
})
export class OrdersModule {}
