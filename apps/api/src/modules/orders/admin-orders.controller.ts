import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  SHIPMENT_STATUSES,
} from '@repo/shared';
import { z } from 'zod';
import { createZodDto } from '../../common/validation/zod-dto';
import { AdminOnly } from '../auth/roles.decorator';
import {
  AdminOrdersService,
  type AdminOrderDetail,
  type AdminOrderSummary,
  type AdminPage,
} from './admin-orders.service';

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(ORDER_STATUSES).optional(),
  payment: z.enum(PAYMENT_STATUSES).optional(),
  shipment: z.enum(SHIPMENT_STATUSES).optional(),
  q: z.string().trim().min(1).max(100).optional(),
});

class AdminOrderListQueryDto extends createZodDto(listQuerySchema) {}

@AdminOnly()
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(private readonly orders: AdminOrdersService) {}

  @Get()
  list(
    @Query() query: AdminOrderListQueryDto,
  ): Promise<AdminPage<AdminOrderSummary>> {
    return this.orders.list(query);
  }

  @Get(':id')
  get(@Param('id') id: string): Promise<AdminOrderDetail> {
    return this.orders.get(id);
  }
}
