import { Injectable } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';

export type WebhookProvider = 'razorpay' | 'shiprocket' | 'clerk';
export const WEBHOOK_PROVIDERS: WebhookProvider[] = [
  'razorpay',
  'shiprocket',
  'clerk',
];

const WINDOW_SECONDS = 15 * 60;

export function webhookProviderFromPath(
  path: string | undefined,
): WebhookProvider | null {
  const match = /^\/webhooks\/(razorpay|shiprocket|clerk)(?:[/?#]|$)/.exec(
    path ?? '',
  );
  return (match?.[1] as WebhookProvider | undefined) ?? null;
}

@Injectable()
export class AlertSignalService {
  constructor(private readonly redis: RedisService) {}

  async recordSignatureFailure(provider: WebhookProvider): Promise<void> {
    const key = this.redis.key('alerts', 'sigfail', provider);
    const count = await this.redis.client.incr(key);
    if (count === 1) await this.redis.client.expire(key, WINDOW_SECONDS);
  }

  async signatureFailures(): Promise<Record<WebhookProvider, number>> {
    const values = await this.redis.client.mget(
      ...WEBHOOK_PROVIDERS.map((p) => this.redis.key('alerts', 'sigfail', p)),
    );
    return {
      razorpay: Number(values[0] ?? 0),
      shiprocket: Number(values[1] ?? 0),
      clerk: Number(values[2] ?? 0),
    };
  }
}
