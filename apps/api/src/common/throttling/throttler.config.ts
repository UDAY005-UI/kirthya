import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import type { ExecutionContext } from '@nestjs/common';
import type {
  ThrottlerModuleOptions,
  ThrottlerOptions,
} from '@nestjs/throttler';
import type { AppConfigService } from '../config/config.module';
import type { RedisService } from '../redis/redis.service';

const MINUTE = 60_000;

export interface Limit {
  ttl: number;
  limit: number;
}

export const THROTTLE = {
  DEFAULT: { ttl: MINUTE, limit: 120 },
  WRITES: { ttl: MINUTE, limit: 40 },
  CHECKOUT: { ttl: MINUTE, limit: 10 },
  PAYMENT_VERIFY: { ttl: MINUTE, limit: 20 },
  AUTH: { ttl: MINUTE, limit: 10 },
  SERVICEABILITY: { ttl: MINUTE, limit: 30 },
} as const satisfies Record<string, Limit>;

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function isReadOrWebhook(ctx: ExecutionContext): boolean {
  const req = ctx
    .switchToHttp()
    .getRequest<{ method: string; originalUrl?: string; url: string }>();
  return (
    SAFE_METHODS.has(req.method) ||
    (req.originalUrl ?? req.url).startsWith('/webhooks/')
  );
}

export function createThrottlers(
  overrides: { default?: Limit; writes?: Limit } = {},
): ThrottlerOptions[] {
  return [
    { name: 'default', ...(overrides.default ?? THROTTLE.DEFAULT) },
    {
      name: 'writes',
      ...(overrides.writes ?? THROTTLE.WRITES),
      skipIf: isReadOrWebhook,
    },
  ];
}

export function createThrottlerOptions(
  config: AppConfigService,
  redis: RedisService,
): ThrottlerModuleOptions {
  return {
    throttlers: createThrottlers(),
    storage: new ThrottlerStorageRedisService(redis.client),
    skipIf: () => config.get('NODE_ENV') === 'test',
    errorMessage: 'Too many requests. Please slow down.',
  };
}
