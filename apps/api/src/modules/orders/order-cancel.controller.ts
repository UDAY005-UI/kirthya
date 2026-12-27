import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { createZodDto } from '../../common/validation/zod-dto';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { AdminOnly } from '../auth/roles.decorator';
import { UsersService } from '../users/users.service';
import { OrderCancelService, type CancelResult } from './order-cancel.service';

class AdminCancelDto extends createZodDto(
  z.object({ reason: z.string().trim().min(3).max(500) }),
) {}

@Controller()
export class OrderCancelController {
  constructor(
    private readonly cancellation: OrderCancelService,
    private readonly users: UsersService,
  ) {}

  @Post('orders/:orderId/cancel')
  @HttpCode(200)
  async cancel(
    @CurrentUser() auth: AuthUser,
    @Param('orderId') orderId: string,
  ): Promise<CancelResult> {
    const user = await this.users.ensureUser(auth.clerkId);
    return this.cancellation.cancelAsCustomer(user.id, orderId);
  }

  @AdminOnly()
  @Post('admin/orders/:orderId/cancel')
  @HttpCode(200)
  async cancelAsAdmin(
    @CurrentUser() auth: AuthUser,
    @Param('orderId') orderId: string,
    @Body() body: AdminCancelDto,
  ): Promise<CancelResult> {
    const actor = await this.users.ensureUser(auth.clerkId);
    return this.cancellation.cancelAsAdmin(actor.id, orderId, body.reason);
  }
}
