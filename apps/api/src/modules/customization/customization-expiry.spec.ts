import type { PrismaClient } from "@repo/db";
import type { RedisService } from "../../common/redis/redis.service";
import { CustomizationExpiryService } from "./customization-expiry.service";

function setup(dueIds: string[]) {
  const tx = {
    customizationRequest: { updateMany: jest.fn().mockResolvedValue({ count: dueIds.length }) },
    cartItem: { deleteMany: jest.fn().mockResolvedValue({ count: dueIds.length }) },
  };
  const prisma = {
    customizationRequest: { findMany: jest.fn().mockResolvedValue(dueIds.map((id) => ({ id }))) },
    $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const redis = {
    key: (...p: (string | number)[]) => p.join(":"),
    client: { set: jest.fn().mockResolvedValue("OK") },
  };
  const service = new CustomizationExpiryService(prisma as unknown as PrismaClient, redis as unknown as RedisService);
  return { service, prisma, tx, redis };
}

const now = new Date("2026-12-13T10:00:00Z");
const notInAnOrder = { none: { order: { status: { not: "CANCELLED" } } } };

describe("CustomizationExpiryService", () => {
  it("expires quotes past their deadline and releases their cart lines", async () => {
    const { service, prisma, tx } = setup(["cust_1", "cust_2"]);

    await expect(service.expireDue(now)).resolves.toBe(2);

    expect(prisma.customizationRequest.findMany.mock.calls[0][0].where).toEqual({
      status: "APPROVED",
      expiresAt: { lt: now },
      orderItems: notInAnOrder,
    });
    expect(tx.customizationRequest.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["cust_1", "cust_2"] }, status: "APPROVED", expiresAt: { lt: now }, orderItems: notInAnOrder },
      data: { status: "EXPIRED" },
    });
    expect(tx.cartItem.deleteMany).toHaveBeenCalledWith({
      where: { customizationId: { in: ["cust_1", "cust_2"] }, customization: { status: "EXPIRED" } },
    });
  });

  it("never touches quotes held by an order, because they are excluded from the search and the update", async () => {
    const { service, prisma, tx } = setup(["cust_1"]);

    await service.expireDue(now);

    expect(prisma.customizationRequest.findMany.mock.calls[0][0].where.orderItems).toEqual(notInAnOrder);
    expect(tx.customizationRequest.updateMany.mock.calls[0][0].where.orderItems).toEqual(notInAnOrder);
  });

  it("does nothing when no quote is due", async () => {
    const { service, prisma, tx } = setup([]);

    await expect(service.expireDue(now)).resolves.toBe(0);

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.cartItem.deleteMany).not.toHaveBeenCalled();
  });

  it("skips the run when another instance holds the lock", async () => {
    const { service, redis, prisma } = setup(["cust_1"]);
    redis.client.set.mockResolvedValue(null);

    await service.run();

    expect(prisma.customizationRequest.findMany).not.toHaveBeenCalled();
  });
});