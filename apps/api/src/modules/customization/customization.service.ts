import { Inject, Injectable } from "@nestjs/common";
import { Prisma, PrismaClient } from "@repo/db";
import {
  CUSTOMIZATION_TRANSITIONS,
  transition as assertTransition,
  type CustomizationApprovalInput,
  type CustomizationRejectionInput,
  type CustomizationRequestInput,
  type CustomizationStatus,
} from "@repo/shared";
import { ConflictError, NotFoundError, ValidationError } from "../../common/errors/domain-errors";
import { AuditService } from "../audit/audit.service";
import { CloudinaryService } from "../media/cloudinary.service";
import { OutboxService } from "../outbox/outbox.service";

export const MAX_OPEN_REQUESTS_PER_USER = 5;

const include = {
  product: { select: { name: true, slug: true } },
  user: { select: { id: true, email: true, name: true, phone: true } },
  orderItems: { where: { order: { status: { not: "CANCELLED" } } }, select: { id: true }, take: 1 },
} satisfies Prisma.CustomizationRequestInclude;

type Row = Prisma.CustomizationRequestGetPayload<{ include: typeof include }>;

export interface CustomizationDto {
  id: string;
  productId: string;
  product: { name: string; slug: string };
  status: CustomizationStatus;
  notes: string;
  images: string[];
  adminNotes: string | null;
  finalPrice: number | null;
  leadTime: number | null;
  expiresAt: string | null;
  createdAt: string;
}

export interface AdminCustomizationDto extends CustomizationDto {
  user: { id: string; email: string; name: string | null; phone: string | null };
  decidedAt: string | null;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export function effectiveStatus(
  row: { status: string; expiresAt: Date | null },
  used: boolean,
  now: Date,
): CustomizationStatus {
  if (row.status === "APPROVED" && !used && row.expiresAt !== null && row.expiresAt <= now) return "EXPIRED";
  return row.status as CustomizationStatus;
}

export function toCustomizationDto(row: Row, now: Date = new Date()): CustomizationDto {
  return {
    id: row.id,
    productId: row.productId,
    product: row.product,
    status: effectiveStatus(row, row.orderItems.length > 0, now),
    notes: row.notes,
    images: row.images,
    adminNotes: row.adminNotes,
    finalPrice: row.finalPrice,
    leadTime: row.leadTime,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toAdminCustomizationDto(row: Row, now: Date = new Date()): AdminCustomizationDto {
  return { ...toCustomizationDto(row, now), user: row.user, decidedAt: row.decidedAt?.toISOString() ?? null };
}

function page<T>(items: T[], total: number, pageNo: number, limit: number): Page<T> {
  return { items, total, page: pageNo, limit, totalPages: Math.ceil(total / limit) };
}

@Injectable()
export class CustomizationService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly cloudinary: CloudinaryService,
  ) {}

  async create(userId: string, input: CustomizationRequestInput): Promise<CustomizationDto> {
    const product = await this.prisma.product.findUnique({
      where: { id: input.productId },
      select: { id: true, isActive: true, isArchived: true, isCustomizable: true },
    });
    if (!product || !product.isActive || product.isArchived) throw new NotFoundError("Product", input.productId);
    if (!product.isCustomizable) throw new ValidationError("This product cannot be customized");

    const images = [...new Set(input.images)];
    if (images.some((id) => !this.cloudinary.isValidPublicId(id, "customization"))) {
      throw new ValidationError("One of the images is not valid. Please upload it again.");
    }

    const open = await this.prisma.customizationRequest.count({ where: { userId, status: "PENDING" } });
    if (open >= MAX_OPEN_REQUESTS_PER_USER) {
      throw new ConflictError("You already have several requests waiting for approval. Please wait for a reply.");
    }

    const created = await this.prisma.customizationRequest.create({
      data: { userId, productId: product.id, notes: input.notes, images },
      include,
    });
    return toCustomizationDto(created);
  }

  async listForUser(userId: string, pageNo: number, limit: number): Promise<Page<CustomizationDto>> {
    const where = { userId };
    const [total, rows] = await Promise.all([
      this.prisma.customizationRequest.count({ where }),
      this.prisma.customizationRequest.findMany({
        where,
        include,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (pageNo - 1) * limit,
        take: limit,
      }),
    ]);
    const now = new Date();
    return page(rows.map((r) => toCustomizationDto(r, now)), total, pageNo, limit);
  }

  async getForUser(userId: string, id: string): Promise<CustomizationDto> {
    const row = await this.prisma.customizationRequest.findFirst({ where: { id, userId }, include });
    if (!row) throw new NotFoundError("Customization request", id);
    return toCustomizationDto(row);
  }

  async adminList(query: { status?: CustomizationStatus; page: number; limit: number }): Promise<Page<AdminCustomizationDto>> {
    const where = query.status ? { status: query.status } : {};
    const [total, rows] = await Promise.all([
      this.prisma.customizationRequest.count({ where }),
      this.prisma.customizationRequest.findMany({
        where,
        include,
        orderBy: [{ createdAt: query.status === "PENDING" ? "asc" : "desc" }, { id: "asc" }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);
    const now = new Date();
    return page(rows.map((r) => toAdminCustomizationDto(r, now)), total, query.page, query.limit);
  }

  async adminGet(id: string): Promise<AdminCustomizationDto> {
    const row = await this.prisma.customizationRequest.findUnique({ where: { id }, include });
    if (!row) throw new NotFoundError("Customization request", id);
    return toAdminCustomizationDto(row);
  }

  async approve(adminId: string, id: string, input: CustomizationApprovalInput): Promise<AdminCustomizationDto> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + input.validityHours * 3_600_000);

    const updated = await this.prisma.$transaction(async (tx) => {
      const current = await tx.customizationRequest.findUnique({ where: { id }, include });
      if (!current) throw new NotFoundError("Customization request", id);
      assertTransition(current.status as CustomizationStatus, "APPROVED", CUSTOMIZATION_TRANSITIONS);

      const result = await tx.customizationRequest.updateMany({
        where: { id, status: "PENDING" },
        data: {
          status: "APPROVED",
          finalPrice: input.finalPrice,
          leadTime: input.leadTime,
          expiresAt,
          adminNotes: input.adminNotes ?? null,
          decidedAt: now,
        },
      });
      if (result.count === 0) throw new ConflictError("This request was just updated by someone else");

      const row = await tx.customizationRequest.findUniqueOrThrow({ where: { id }, include });
      await this.audit.record(
        {
          actorId: adminId,
          action: "customization.approve",
          entityType: "CustomizationRequest",
          entityId: id,
          before: { status: current.status },
          after: { status: "APPROVED", finalPrice: input.finalPrice, leadTime: input.leadTime, expiresAt: expiresAt.toISOString() },
        },
        tx,
      );
      await this.outbox.add(tx, "customization.approved", id, {
        customizationId: id,
        userId: row.userId,
        productId: row.productId,
        status: "APPROVED",
        finalPrice: input.finalPrice,
        leadTime: input.leadTime,
        expiresAt: expiresAt.toISOString(),
      });
      return row;
    });

    return toAdminCustomizationDto(updated, now);
  }

  async reject(adminId: string, id: string, input: CustomizationRejectionInput): Promise<AdminCustomizationDto> {
    const now = new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      const current = await tx.customizationRequest.findUnique({ where: { id }, include });
      if (!current) throw new NotFoundError("Customization request", id);
      assertTransition(current.status as CustomizationStatus, "REJECTED", CUSTOMIZATION_TRANSITIONS);

      const result = await tx.customizationRequest.updateMany({
        where: { id, status: "PENDING" },
        data: { status: "REJECTED", adminNotes: input.reason, decidedAt: now },
      });
      if (result.count === 0) throw new ConflictError("This request was just updated by someone else");

      const row = await tx.customizationRequest.findUniqueOrThrow({ where: { id }, include });
      await this.audit.record(
        {
          actorId: adminId,
          action: "customization.reject",
          entityType: "CustomizationRequest",
          entityId: id,
          before: { status: current.status },
          after: { status: "REJECTED", reason: input.reason },
        },
        tx,
      );
      await this.outbox.add(tx, "customization.rejected", id, {
        customizationId: id,
        userId: row.userId,
        productId: row.productId,
        status: "REJECTED",
        finalPrice: null,
        leadTime: null,
        expiresAt: null,
      });
      return row;
    });

    return toAdminCustomizationDto(updated, now);
  }
}