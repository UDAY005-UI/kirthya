import type { PrismaClient } from "@repo/db";
import type { AppConfigService } from "../../common/config/config.module";
import { RedisService } from "../../common/redis/redis.service";
import type { AuditService } from "../audit/audit.service";
import { CatalogCacheService } from "./catalog-cache.service";
import type { CategoriesService } from "./categories.service";
import { productInput, productRow } from "./catalog.test-utils";
import { ProductsService } from "./products.service";

describe("catalog cache (integration, real Redis)", () => {
  const config = {
    get: (key: string) =>
      ({
        REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6379",
        REDIS_KEY_PREFIX: `test-${Date.now()}`,
      })[key],
  } as unknown as AppConfigService;

  let redis: RedisService;
  let service: ProductsService;
  let dbName = "Old Name";

  beforeAll(() => {
    redis = new RedisService(config);
    const cache = new CatalogCacheService(redis);

    const tx = {
      category: { findUnique: jest.fn().mockResolvedValue({ id: "cat_1" }) },
      product: {
        findUnique: jest.fn(async () => productRow({ name: dbName })),
        update: jest.fn(async () => {
          dbName = "New Name";
        }),
        findUniqueOrThrow: jest.fn(async () => productRow({ name: dbName })),
      },
      productVariant: { updateMany: jest.fn(), upsert: jest.fn() },
      productImage: { deleteMany: jest.fn(), createMany: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
      product: { findFirst: jest.fn(async () => productRow({ name: dbName })) },
    };

    service = new ProductsService(
      prisma as unknown as PrismaClient,
      {} as unknown as CategoriesService,
      cache,
      { record: jest.fn() } as unknown as AuditService,
    );
  });

  afterAll(async () => {
    await redis.delByPattern(redis.key("catalog", "*"));
    await redis.onModuleDestroy();
  });

  it("serves stale data from cache, then fresh data after an admin edit", async () => {
    expect((await service.getPublicBySlug("test-saree")).name).toBe("Old Name");

    dbName = "Changed Behind The Cache";
    expect((await service.getPublicBySlug("test-saree")).name).toBe("Old Name");

    await service.update("admin_1", "prod_1", productInput());

    expect((await service.getPublicBySlug("test-saree")).name).toBe("New Name");
  });
});