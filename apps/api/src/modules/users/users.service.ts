
import { createClerkClient, type ClerkClient } from "@clerk/backend";
import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
} from "@nestjs/common";
import { Prisma, PrismaClient, Role, type User } from "@repo/db";
import { AppConfigService } from "../../common/config/config.module";
import { NotFoundError } from "../../common/errors/domain-errors";
import type { ClerkUserSnapshot, ClerkWebhookUser } from "./clerk-webhook.types";

function toRole(raw: unknown): "ADMIN" | "CUSTOMER" {
  return typeof raw === "string" && raw.toLowerCase() === "admin"
    ? "ADMIN"
    : "CUSTOMER";
}

function joinName(
  first: string | null | undefined,
  last: string | null | undefined,
): string | null {
  const name = [first, last].filter(Boolean).join(" ").trim();
  return name || null;
}

export const toTenDigitPhone = (phone: string): string =>
  phone.replace(/^\+91/, "");

export function snapshotFromWebhook(u: ClerkWebhookUser): ClerkUserSnapshot {
  const email =
    u.email_addresses.find((e) => e.id === u.primary_email_address_id)
      ?.email_address ??
    u.email_addresses[0]?.email_address ??
    null;

  const phone =
    u.phone_numbers.find((p) => p.id === u.primary_phone_number_id)
      ?.phone_number ??
    u.phone_numbers[0]?.phone_number ??
    null;

  return {
    clerkId: u.id,
    email: email?.toLowerCase() ?? null,
    phone,
    name: joinName(u.first_name, u.last_name),
    role: toRole(u.public_metadata?.role),
  };
}

const tombstoneEmail = (clerkId: string): string =>
  `deleted+${clerkId}@deleted.invalid`;

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);
  private readonly clerk: ClerkClient | null;

  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    config: AppConfigService,
  ) {
    const secretKey = config.get("CLERK_SECRET_KEY");
    this.clerk = secretKey ? createClerkClient({ secretKey }) : null;
  }

  async upsertFromClerk(snap: ClerkUserSnapshot): Promise<User | null> {
    if (!snap.email) {
      this.logger.warn(
        `Clerk user ${snap.clerkId} has no email; skipping sync`,
      );
      return null;
    }

    const existing = await this.prisma.user.findUnique({
      where: { clerkId: snap.clerkId },
    });

    if (existing?.deletedAt) {
      this.logger.debug(`Ignoring event for deleted user ${snap.clerkId}`);
      return null;
    }

    const role = snap.role === "ADMIN" ? Role.ADMIN : Role.CUSTOMER;

    return this.prisma.user.upsert({
      where: { clerkId: snap.clerkId },
      create: {
        clerkId: snap.clerkId,
        email: snap.email,
        phone: snap.phone ? toTenDigitPhone(snap.phone) : null,
        name: snap.name,
        role,
      },
      update: {
        email: snap.email,
        role,
        ...(existing && !existing.name && snap.name
          ? { name: snap.name }
          : {}),
      },
    });
  }

  async updateProfile(
    userId: string,
    input: { name?: string; phone?: string },
  ): Promise<User> {
    const phone =
      input.phone !== undefined
        ? input.phone.trim()
          ? toTenDigitPhone(input.phone.trim())
          : null
        : undefined;

    try {
      return await this.prisma.user.update({
        where: { id: userId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(phone !== undefined ? { phone } : {}),
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictException(
          "This phone number is already associated with another account.",
        );
      }

      throw error;
    }
  }

  async softDeleteByClerkId(clerkId: string): Promise<void> {
    await this.prisma.user.upsert({
      where: { clerkId },
      create: {
        clerkId,
        email: tombstoneEmail(clerkId),
        deletedAt: new Date(),
      },
      update: {
        email: tombstoneEmail(clerkId),
        phone: null,
        name: null,
        deletedAt: new Date(),
      },
    });
  }

  async findActiveByClerkId(clerkId: string): Promise<User | null> {
    return this.prisma.user.findFirst({
      where: { clerkId, deletedAt: null },
    });
  }

  async ensureUser(clerkId: string): Promise<User> {
    const found = await this.findActiveByClerkId(clerkId);
    if (found) return found;

    if (!this.clerk) {
      throw new NotFoundError("User", clerkId);
    }

    const u = await this.clerk.users.getUser(clerkId);

    const snap: ClerkUserSnapshot = {
      clerkId: u.id,
      email:
        (
          u.emailAddresses.find((e) => e.id === u.primaryEmailAddressId) ??
          u.emailAddresses[0]
        )?.emailAddress?.toLowerCase() ?? null,
      phone:
        (
          u.phoneNumbers.find((p) => p.id === u.primaryPhoneNumberId) ??
          u.phoneNumbers[0]
        )?.phoneNumber ?? null,
      name: joinName(u.firstName, u.lastName),
      role: toRole(
        (u.publicMetadata as { role?: unknown } | undefined)?.role,
      ),
    };

    const created = await this.upsertFromClerk(snap);

    if (!created) {
      throw new NotFoundError("User", clerkId);
    }

    return created;
  }
}
