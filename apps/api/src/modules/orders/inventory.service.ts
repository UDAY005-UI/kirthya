import { Injectable, Logger } from '@nestjs/common';
import type { PrismaClient } from '@repo/db';
import { OutOfStockError } from '../../common/errors/domain-errors';
import { RedisService } from '../../common/redis/redis.service';

export interface StockLine {
  variantId: string;
  qty: number;
}

export interface ReservationLine extends StockLine {
  stock: number;
}

const RESERVE_SCRIPT = `
local now = tonumber(ARGV[1])
local expires = tonumber(ARGV[2])
local orderId = ARGV[3]
for i = 1, #KEYS do
  redis.call('ZREMRANGEBYSCORE', KEYS[i], '-inf', now)
  local qty = tonumber(ARGV[2 + 2 * i])
  local stock = tonumber(ARGV[3 + 2 * i])
  local reserved = 0
  for _, member in ipairs(redis.call('ZRANGE', KEYS[i], 0, -1)) do
    reserved = reserved + tonumber(string.match(member, ':(%d+)$'))
  end
  if stock - reserved < qty then
    return {i, stock - reserved}
  end
end
local ttl = (expires - now) + 60000
for i = 1, #KEYS do
  redis.call('ZADD', KEYS[i], expires, orderId .. ':' .. ARGV[2 + 2 * i])
  if redis.call('PTTL', KEYS[i]) < ttl then
    redis.call('PEXPIRE', KEYS[i], ttl)
  end
end
return {0, 0}
`;

function mergeLines<T extends StockLine>(lines: T[]): T[] {
  const merged = new Map<string, T>();
  for (const line of lines) {
    const existing = merged.get(line.variantId);
    if (existing) existing.qty += line.qty;
    else merged.set(line.variantId, { ...line });
  }
  return [...merged.values()];
}

@Injectable()
export class InventoryService {
  private readonly logger = new Logger(InventoryService.name);

  constructor(private readonly redis: RedisService) {}

  async reserve(
    orderId: string,
    lines: ReservationLine[],
    ttlSeconds: number,
  ): Promise<void> {
    const merged = mergeLines(lines);
    if (merged.length === 0) return;

    const now = Date.now();
    const expires = now + ttlSeconds * 1000;
    const keys = merged.map((l) => this.key(l.variantId));
    const args: (string | number)[] = [now, expires, orderId];
    for (const l of merged) args.push(l.qty, l.stock);

    let result: [number, number];
    try {
      result = (await this.redis.client.eval(
        RESERVE_SCRIPT,
        keys.length,
        ...keys,
        ...args,
      )) as [number, number];
    } catch (err) {
      this.logger.warn(
        `Stock reservation skipped, Redis unavailable: ${(err as Error).message}`,
      );
      return;
    }

    const [failedIndex, available] = result;
    if (failedIndex > 0) {
      const line = merged[failedIndex - 1];
      throw new OutOfStockError(
        line.variantId,
        line.qty,
        Math.max(0, available),
      );
    }
  }

  async release(orderId: string, lines: StockLine[]): Promise<void> {
    const merged = mergeLines(lines);
    if (merged.length === 0) return;
    try {
      const pipeline = this.redis.client.pipeline();
      for (const l of merged)
        pipeline.zrem(this.key(l.variantId), `${orderId}:${l.qty}`);
      await pipeline.exec();
    } catch (err) {
      this.logger.warn(
        `Stock release failed for order ${orderId}: ${(err as Error).message}`,
      );
    }
  }

  async decrementStock(
    db: Pick<PrismaClient, 'productVariant'>,
    lines: StockLine[],
  ): Promise<void> {
    const merged = mergeLines(lines);
    if (merged.length === 0) return;

    const variants = await db.productVariant.findMany({
      where: { id: { in: merged.map((l) => l.variantId) } },
      select: { id: true, productId: true },
    });
    const productOf = new Map(variants.map((v) => [v.id, v.productId]));

    const wanted = new Map<string, { qty: number; variantId: string }>();
    for (const line of merged) {
      const productId = productOf.get(line.variantId);
      if (!productId) throw new OutOfStockError(line.variantId, line.qty, 0);
      const entry = wanted.get(productId);
      wanted.set(productId, {
        qty: (entry?.qty ?? 0) + line.qty,
        variantId: entry?.variantId ?? line.variantId,
      });
    }

    for (const [productId, { qty, variantId }] of [...wanted.entries()].sort(
      ([a], [b]) => a.localeCompare(b),
    )) {
      const sizes = await db.productVariant.count({ where: { productId } });
      const result = await db.productVariant.updateMany({
        where: { productId, stock: { gte: qty } },
        data: { stock: { decrement: qty } },
      });

      if (result.count !== sizes) {
        const lowest = await db.productVariant.aggregate({
          where: { productId },
          _min: { stock: true },
        });
        throw new OutOfStockError(variantId, qty, lowest._min.stock ?? 0);
      }
    }
  }

  private key(variantId: string): string {
    return this.redis.key('inv', 'res', variantId);
  }
}
