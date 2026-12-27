import {
  Body,
  Controller,
  Headers,
  Post,
  UseInterceptors,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { CheckoutResponse } from '@repo/shared';
import { ValidationError } from '../../common/errors/domain-errors';
import { IdempotencyInterceptor } from '../../common/idempotency/idempotency.interceptor';
import { THROTTLE } from '../../common/throttling/throttler.config';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { UsersService } from '../users/users.service';
import { CheckoutService } from './checkout.service';
import { CheckoutDto } from './orders.dto';

@Controller('checkout')
export class CheckoutController {
  constructor(
    private readonly checkout: CheckoutService,
    private readonly users: UsersService,
  ) {}

  @Post()
  @UseInterceptors(IdempotencyInterceptor)
  @Throttle({ default: THROTTLE.CHECKOUT })
  async create(
    @CurrentUser() auth: AuthUser,
    @Headers('idempotency-key') idempotencyKey: string,
    @Body() body: CheckoutDto,
  ): Promise<CheckoutResponse> {
    const user = await this.users.ensureUser(auth.clerkId);

    if (!user.phone) {
      throw new ValidationError(
        'Add your mobile number to your account before placing an order',
        { field: 'phone' },
      );
    }
    return this.checkout.checkout(user.id, body, idempotencyKey);
  }
}
