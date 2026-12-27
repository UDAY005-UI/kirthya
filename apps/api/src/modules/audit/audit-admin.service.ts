import { Inject, Injectable } from '@nestjs/common';
import { Prisma, PrismaClient } from '@repo/db';

export interface AuditEntryDto {
  id: string;
  createdAt: string;
  action: string;
  entityType: string;
  entityId: string;
  actor: { id: string; email: string; name: string | null } | null;
  before: unknown;
  after: unknown;
}

export interface AuditQuery {
  page: number;
  limit: number;
  entityType?: string;
  entityId?: string;
  action?: string;
}

@Injectable()
export class AuditAdminService {
  constructor(@Inject(PrismaClient) private readonly prisma: PrismaClient) {}

  async list(q: AuditQuery): Promise<{
    items: AuditEntryDto[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const where: Prisma.AuditLogWhereInput = {
      ...(q.entityType ? { entityType: q.entityType } : {}),
      ...(q.entityId ? { entityId: q.entityId } : {}),
      ...(q.action
        ? { action: { startsWith: q.action, mode: 'insensitive' } }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (q.page - 1) * q.limit,
        take: q.limit,
        include: { actor: { select: { id: true, email: true, name: true } } },
      }),
    ]);

    return {
      items: rows.map((r) => ({
        id: r.id,
        createdAt: r.createdAt.toISOString(),
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        actor: r.actor,
        before: r.before,
        after: r.after,
      })),
      total,
      page: q.page,
      limit: q.limit,
      totalPages: Math.ceil(total / q.limit),
    };
  }
}
