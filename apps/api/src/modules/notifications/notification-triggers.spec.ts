import type { PrismaClient } from "@repo/db";
import type { Queue } from "bullmq";
import type { RedisService } from "../../common/redis/redis.service";
import { OutboxHandlerRegistry } from "../outbox/outbox-handler.registry";
import type { OutboxMessage } from "../outbox/outbox.types";
import { NotificationTriggers } from "./notification-triggers.service";

const message = (type: string, payload: Record<string, unknown>): OutboxMessage => ({
  id: "ob_1",
  type,
  aggregateId: "x",
  payload,
  createdAt: new Date(),
  attempts: 0,
});

function setup() {
  const registry = new OutboxHandlerRegistry();
  const queue = { add: jest.fn() };
  const prisma = { refund: { findMany: jest.fn() }, notificationLog: { findMany: jest.fn() } };
  const redis = { key: (...p: string[]) => p.join(":"), client: { set: jest.fn().mockResolvedValue("OK") } };
  const triggers = new NotificationTriggers(
    registry,
    queue as unknown as Queue,
    prisma as unknown as PrismaClient,
    redis as unknown as RedisService,
  );
  triggers.onModuleInit();
  return { registry, queue, prisma, triggers };
}

const slowRetry = { attempts: 10, backoff: { type: "exponential", delay: 300_000 } };

describe("NotificationTriggers", () => {
  it("queues an order confirmation when an order is paid, using the email key as the job id", async () => {
    const { registry, queue } = setup();

    for (const h of registry.handlersFor("order.paid")) await h.handle(message("order.paid", { orderId: "order_1" }));

    expect(queue.add).toHaveBeenCalledWith(
      "send",
      { kind: "order_confirmed", orderId: "order_1" },
      { jobId: "order_confirmed-order_1", ...slowRetry },
    );
  });

  it("queues the right email for an approved and a rejected customization", async () => {
    const { registry, queue } = setup();

    for (const h of registry.handlersFor("customization.approved")) {
      await h.handle(message("customization.approved", { customizationId: "cust_1" }));
    }
    for (const h of registry.handlersFor("customization.rejected")) {
      await h.handle(message("customization.rejected", { customizationId: "cust_2" }));
    }

    expect(queue.add).toHaveBeenCalledWith(
      "send",
      { kind: "customization_approved", customizationId: "cust_1" },
      expect.objectContaining({ jobId: "customization_approved-cust_1" }),
    );
    expect(queue.add).toHaveBeenCalledWith(
      "send",
      { kind: "customization_rejected", customizationId: "cust_2" },
      expect.objectContaining({ jobId: "customization_rejected-cust_2" }),
    );
  });

  it("queues refund emails only for refunds that have none yet", async () => {
    const { triggers, queue, prisma } = setup();
    prisma.refund.findMany.mockResolvedValue([{ id: "rf_1" }, { id: "rf_2" }]);
    prisma.notificationLog.findMany.mockResolvedValue([{ dedupeKey: "refund_processed-rf_1" }]);

    await expect(triggers.enqueueProcessedRefunds()).resolves.toBe(1);

    expect(queue.add).toHaveBeenCalledTimes(1);
    expect(queue.add).toHaveBeenCalledWith(
      "send",
      { kind: "refund_processed", refundId: "rf_2" },
      expect.objectContaining({ jobId: "refund_processed-rf_2" }),
    );
  });

  it("does nothing when there are no processed refunds", async () => {
    const { triggers, queue, prisma } = setup();
    prisma.refund.findMany.mockResolvedValue([]);

    await expect(triggers.enqueueProcessedRefunds()).resolves.toBe(0);

    expect(prisma.notificationLog.findMany).not.toHaveBeenCalled();
    expect(queue.add).not.toHaveBeenCalled();
  });
});