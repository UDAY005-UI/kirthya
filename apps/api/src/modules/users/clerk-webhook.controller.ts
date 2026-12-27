import {
  Controller,
  Headers,
  HttpCode,
  Logger,
  Post,
  Req,
  type RawBodyRequest,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Webhook } from 'svix';
import { AppConfigService } from '../../common/config/config.module';
import {
  UnauthorizedError,
  ValidationError,
} from '../../common/errors/domain-errors';
import { RedisService } from '../../common/redis/redis.service';
import { Public } from '../auth/public.decorator';
import type {
  ClerkDeletedUser,
  ClerkWebhookEvent,
  ClerkWebhookUser,
} from './clerk-webhook.types';
import { snapshotFromWebhook, UsersService } from './users.service';

const DEDUPE_TTL_SECONDS = 7 * 24 * 3600;

export interface WebhookAck {
  received: true;
  duplicate?: true;
}

@Public()
@SkipThrottle()
@Controller('webhooks/clerk')
export class ClerkWebhookController {
  private readonly logger = new Logger(ClerkWebhookController.name);

  constructor(
    private readonly config: AppConfigService,
    private readonly users: UsersService,
    private readonly redis: RedisService,
  ) {}

  @Post()
  @HttpCode(200)
  async handle(
    @Req() req: RawBodyRequest<Request>,
    @Headers() headers: Record<string, string | undefined>,
  ): Promise<WebhookAck> {
    const event = this.verify(req, headers);
    const svixId = headers['svix-id'] as string;
    const dedupeKey = this.redis.key('webhook', 'clerk', svixId);

    if (await this.redis.client.exists(dedupeKey)) {
      this.logger.debug(`Duplicate Clerk event ${svixId} ignored`);
      return { received: true, duplicate: true };
    }

    await this.process(event);

    await this.redis.client.set(dedupeKey, '1', 'EX', DEDUPE_TTL_SECONDS);
    return { received: true };
  }

  private verify(
    req: RawBodyRequest<Request>,
    headers: Record<string, string | undefined>,
  ): ClerkWebhookEvent {
    const secret = this.config.get('CLERK_WEBHOOK_SECRET');
    if (!secret) throw new UnauthorizedError('Clerk webhook is not configured');
    if (!req.rawBody) throw new ValidationError('Missing raw body');

    const id = headers['svix-id'];
    const timestamp = headers['svix-timestamp'];
    const signature = headers['svix-signature'];
    if (!id || !timestamp || !signature)
      throw new UnauthorizedError('Missing webhook signature headers');

    let payload: unknown;
    try {
      payload = new Webhook(secret).verify(req.rawBody.toString('utf8'), {
        'svix-id': id,
        'svix-timestamp': timestamp,
        'svix-signature': signature,
      });
    } catch {
      this.logger.warn(`Clerk webhook signature check failed (svix-id ${id})`);
      throw new UnauthorizedError('Invalid webhook signature');
    }

    if (
      !payload ||
      typeof payload !== 'object' ||
      typeof (payload as { type?: unknown }).type !== 'string'
    ) {
      throw new ValidationError('Malformed Clerk webhook payload');
    }
    return payload as ClerkWebhookEvent;
  }

  private async process(event: ClerkWebhookEvent): Promise<void> {
    switch (event.type) {
      case 'user.created':
      case 'user.updated':
        await this.users.upsertFromClerk(
          snapshotFromWebhook(event.data as ClerkWebhookUser),
        );
        break;
      case 'user.deleted': {
        const id = (event.data as ClerkDeletedUser).id;
        if (id) await this.users.softDeleteByClerkId(id);
        break;
      }
      default:
        this.logger.debug(`Unhandled Clerk event type ${event.type}`);
    }
  }
}
