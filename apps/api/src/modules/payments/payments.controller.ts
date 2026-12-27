import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { CheckoutResponse, OrderStatusResponse } from '@repo/shared';
import { THROTTLE } from '../../common/throttling/throttler.config';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { UsersService } from '../users/users.service';
import { PaymentVerifyDto } from './payments.dto';
import { PaymentsService } from './payments.service';

@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly users: UsersService,
  ) {}

  @Post('verify')
  @HttpCode(200)
  @Throttle({ default: THROTTLE.PAYMENT_VERIFY })
  async verify(
    @CurrentUser() auth: AuthUser,
    @Body() body: PaymentVerifyDto,
  ): Promise<OrderStatusResponse> {
    const user = await this.users.ensureUser(auth.clerkId);
    return this.payments.verifyCheckout(user.id, body);
  }

  @Get(':orderId/init')
  async retryInit(
    @CurrentUser() auth: AuthUser,
    @Param('orderId') orderId: string,
  ): Promise<CheckoutResponse> {
    const user = await this.users.ensureUser(auth.clerkId);
    return this.payments.getRetryInit(user.id, orderId);
  }
}
