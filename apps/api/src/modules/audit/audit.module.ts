import { Global, Module } from '@nestjs/common';
import { AuditAdminController } from './audit-admin.controller';
import { AuditAdminService } from './audit-admin.service';
import { AuditService } from './audit.service';

@Global()
@Module({
  controllers: [AuditAdminController],
  providers: [AuditService, AuditAdminService],
  exports: [AuditService],
})
export class AuditModule {}
