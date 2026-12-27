import { createHash } from 'node:crypto';
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  catchError,
  from,
  map,
  mergeMap,
  Observable,
  of,
  throwError,
} from 'rxjs';
import { ConflictError, ValidationError } from '../errors/domain-errors';
import { RedisService } from '../redis/redis.service';

const KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;
const IN_PROGRESS_TTL_SECONDS = 120;
const COMPLETED_TTL_SECONDS = 24 * 3600;

type Stored =
  | { state: 'processing'; fingerprint: string }
  | { state: 'completed'; fingerprint: string; body: unknown };

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly logger = new Logger(IdempotencyInterceptor.name);

  constructor(private readonly redis: RedisService) {}

  async intercept(
    ctx: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    if (ctx.getType() !== 'http') return next.handle();

    const http = ctx.switchToHttp();
    const req = http.getRequest<Request & { user?: { clerkId: string } }>();
    const res = http.getResponse<Response>();

    const header = req.header('idempotency-key');
    if (!header || !KEY_PATTERN.test(header)) {
      throw new ValidationError(
        'A valid Idempotency-Key header is required (8 to 128 characters)',
      );
    }

    const fingerprint = createHash('sha256')
      .update(JSON.stringify(req.body ?? {}))
      .digest('hex');
    const redisKey = this.redis.key(
      'idem',
      req.user?.clerkId ?? req.ip ?? 'anon',
      req.method,
      req.path,
      header,
    );

    let claimed: boolean;
    try {
      const processing: Stored = { state: 'processing', fingerprint };
      claimed =
        (await this.redis.client.set(
          redisKey,
          JSON.stringify(processing),
          'EX',
          IN_PROGRESS_TTL_SECONDS,
          'NX',
        )) === 'OK';
    } catch (err) {
      this.logger.warn(
        `Idempotency store unavailable, continuing without it: ${(err as Error).message}`,
      );
      return next.handle();
    }

    if (!claimed) {
      const stored = await this.read(redisKey);
      if (stored) {
        if (stored.fingerprint !== fingerprint) {
          throw new ConflictError(
            'This Idempotency-Key was already used with a different request',
          );
        }
        if (stored.state === 'processing') {
          throw new ConflictError(
            'This request is still being processed. Retry in a few seconds.',
          );
        }
        res.setHeader('Idempotent-Replayed', 'true');
        return of(stored.body);
      }
    }

    return next.handle().pipe(
      mergeMap((body: unknown) =>
        from(this.complete(redisKey, fingerprint, body)).pipe(map(() => body)),
      ),
      catchError((err: unknown) =>
        from(this.release(redisKey)).pipe(
          mergeMap(() => throwError(() => err)),
        ),
      ),
    );
  }

  private async read(key: string): Promise<Stored | null> {
    try {
      const raw = await this.redis.client.get(key);
      return raw ? (JSON.parse(raw) as Stored) : null;
    } catch {
      return null;
    }
  }

  private async complete(
    key: string,
    fingerprint: string,
    body: unknown,
  ): Promise<void> {
    try {
      const done: Stored = { state: 'completed', fingerprint, body };
      await this.redis.client.set(
        key,
        JSON.stringify(done),
        'EX',
        COMPLETED_TTL_SECONDS,
      );
    } catch (err) {
      this.logger.warn(
        `Could not store idempotent response: ${(err as Error).message}`,
      );
    }
  }

  private async release(key: string): Promise<void> {
    try {
      await this.redis.client.del(key);
    } catch (err) {
      this.logger.warn(
        `Could not release idempotency key: ${(err as Error).message}`,
      );
    }
  }
}
