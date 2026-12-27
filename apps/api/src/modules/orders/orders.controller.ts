import { Controller, Get, Param, Query } from '@nestjs/common';
import type { OrderResponse, OrderStatusResponse } from '@repo/shared';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { UsersService } from '../users/users.service';
import { OrderListQueryDto } from './orders.dto';
import { OrdersService, type OrderPage } from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly users: UsersService,
  ) {}

  @Get()
  async list(
    @CurrentUser() auth: AuthUser,
    @Query() query: OrderListQueryDto,
  ): Promise<OrderPage> {
    const user = await this.users.ensureUser(auth.clerkId);
    return this.orders.listForUser(user.id, query.page, query.limit);
  }

  @Get(':id/status')
  async status(
    @CurrentUser() auth: AuthUser,
    @Param('id') id: string,
  ): Promise<OrderStatusResponse> {
    const user = await this.users.ensureUser(auth.clerkId);
    return this.orders.getStatusForUser(user.id, id);
  }

  @Get(':id')
  async get(
    @CurrentUser() auth: AuthUser,
    @Param('id') id: string,
  ): Promise<OrderResponse> {
    const user = await this.users.ensureUser(auth.clerkId);
    return this.orders.getForUser(user.id, id);
  }
}
