import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Param,
  Post,
  UseInterceptors,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Refund } from '@repo/db';
import { IdempotencyInterceptor } from '../../common/idempotency/idempotency.interceptor';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { AdminOnly } from '../auth/roles.decorator';
import { UsersService } from '../users/users.service';
import { RefundRequestDto } from './payments.dto';
import { RefundsService } from './refunds.service';

@AdminOnly()
@Controller('admin/orders')
export class RefundsController {
  constructor(
    private readonly refunds: RefundsService,
    private readonly users: UsersService,
  ) {}

  @Post(':orderId/refunds')
  @HttpCode(200)
  @UseInterceptors(IdempotencyInterceptor)
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  async refund(
    @CurrentUser() auth: AuthUser,
    @Param('orderId') orderId: string,
    @Headers('idempotency-key') idempotencyKey: string,
    @Body() body: RefundRequestDto,
  ): Promise<Refund> {
    const actor = await this.users.ensureUser(auth.clerkId);
    return this.refunds.refundOrder(actor.id, orderId, body, idempotencyKey);
  }
}
