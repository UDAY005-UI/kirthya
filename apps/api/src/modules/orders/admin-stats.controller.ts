import { Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';
import { createZodDto } from '../../common/validation/zod-dto';
import { AdminOnly } from '../auth/roles.decorator';
import { AdminStatsService, type DashboardStats } from './admin-stats.service';

const statsQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
});

class AdminStatsQueryDto extends createZodDto(statsQuerySchema) {}

@AdminOnly()
@Controller('admin/stats')
export class AdminStatsController {
  constructor(private readonly stats: AdminStatsService) {}

  @Get()
  get(@Query() query: AdminStatsQueryDto): Promise<DashboardStats> {
    return this.stats.getDashboard(query.days);
  }
}
