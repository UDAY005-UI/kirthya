import { Inject, Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { Prisma, PrismaClient } from "@repo/db";
import { RedisService } from "../../common/redis/redis.service";

const NOT_IN_AN_ORDER: Prisma.CustomizationRequestWhereInput["orderItems"] = {
  none: { order: { status: { not: "CANCELLED" } } },
};

@Injectable()
export class CustomizationExpiryService {
  private readonly logger = new Logger(CustomizationExpiryService.name);

  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly redis: RedisService,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async run(): Promise<void> {
    try {
      const lock = await this.redis.client.set(this.redis.key("lock", "customization-expiry"), "1", "EX", 240, "NX");
      if (lock !== "OK") return;

      const expired = await this.expireDue();
      if (expired > 0) this.logger.log(`Expired ${expired} customization quotes`);
    } catch (err) {
      this.logger.error(`Customization expiry failed: ${(err as Error).message}`);
    }
  }

  async expireDue(now: Date = new Date(), batchSize = 200): Promise<number> {
    const due = await this.prisma.customizationRequest.findMany({
      where: { status: "APPROVED", expiresAt: { lt: now }, orderItems: NOT_IN_AN_ORDER },
      orderBy: { expiresAt: "asc" },
      take: batchSize,
      select: { id: true },
    });
    if (due.length === 0) return 0;
    const ids = due.map((d) => d.id);

    return this.prisma.$transaction(async (tx) => {
      const result = await tx.customizationRequest.updateMany({
        where: { id: { in: ids }, status: "APPROVED", expiresAt: { lt: now }, orderItems: NOT_IN_AN_ORDER },
        data: { status: "EXPIRED" },
      });
      await tx.cartItem.deleteMany({ where: { customizationId: { in: ids }, customization: { status: "EXPIRED" } } });
      return result.count;
    });
  }
}