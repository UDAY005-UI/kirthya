import { Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';
import { createZodDto } from '../../common/validation/zod-dto';
import { AdminOnly } from '../auth/roles.decorator';
import { AuditAdminService } from './audit-admin.service';

const text = (max: number) => z.string().trim().min(1).max(max).optional();

const auditQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  entityType: text(50),
  entityId: text(100),
  action: text(50),
});

class AuditQueryDto extends createZodDto(auditQuerySchema) {}

@AdminOnly()
@Controller('admin/audit')
export class AuditAdminController {
  constructor(private readonly audit: AuditAdminService) {}

  @Get()
  list(@Query() query: AuditQueryDto) {
    return this.audit.list(query);
  }
}
