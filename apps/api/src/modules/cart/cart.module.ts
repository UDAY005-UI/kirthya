import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { CartController } from './cart.controller';
import { CartService } from './cart.service';
import { QuoteService } from './quote.service';

@Module({
  imports: [UsersModule],
  controllers: [CartController],
  providers: [QuoteService, CartService],
  exports: [QuoteService, CartService],
})
export class CartModule {}
