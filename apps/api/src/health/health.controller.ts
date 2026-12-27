import { Controller, Get, HttpStatus, Inject, Res } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { PrismaClient } from '@repo/db';
import type { Response } from 'express';
import { RedisService } from '../common/redis/redis.service';

type CheckStatus = 'up' | 'down';

interface CheckResult {
  status: CheckStatus;
  latencyMs: number;
  error?: string;
}

interface HealthResponse {
  status: 'ok' | 'error';
  uptimeSeconds: number;
  timestamp: string;
  checks: {
    database: CheckResult;
    redis: CheckResult;
  };
}

const CHECK_TIMEOUT_MS = 2_000;

async function timed(fn: () => Promise<boolean>): Promise<CheckResult> {
  const start = performance.now();
  try {
    const ok = await Promise.race([
      fn(),
      new Promise<boolean>((_, reject) =>
        setTimeout(
          () => reject(new Error(`timed out after ${CHECK_TIMEOUT_MS}ms`)),
          CHECK_TIMEOUT_MS,
        ),
      ),
    ]);
    return {
      status: ok ? 'up' : 'down',
      latencyMs: Math.round(performance.now() - start),
      ...(ok ? {} : { error: 'check returned false' }),
    };
  } catch (err) {
    return {
      status: 'down',
      latencyMs: Math.round(performance.now() - start),
      error: err instanceof Error ? err.message : 'unknown error',
    };
  }
}

@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly redis: RedisService,
  ) {}

  @Get()
  async check(
    @Res({ passthrough: true }) res: Response,
  ): Promise<HealthResponse> {
    const [database, redis] = await Promise.all([
      timed(async () => {
        await this.prisma.$queryRaw`SELECT 1`;
        return true;
      }),
      timed(() => this.redis.ping()),
    ]);

    const healthy = database.status === 'up' && redis.status === 'up';
    res.status(healthy ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    res.setHeader('Cache-Control', 'no-store');

    return {
      status: healthy ? 'ok' : 'error',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      checks: { database, redis },
    };
  }
}
