import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../config/config.module';
import { AuditService } from '../../modules/audit/audit.service';
import { RedisService } from '../redis/redis.service';

export const FLAG_NAMES = ['auto_ship'] as const;
export type FlagName = (typeof FLAG_NAMES)[number];

export const isFlagName = (value: string): value is FlagName =>
  (FLAG_NAMES as readonly string[]).includes(value);

export interface FlagState {
  name: FlagName;
  enabled: boolean;
  overridden: boolean;
}

@Injectable()
export class FlagsService {
  constructor(
    private readonly redis: RedisService,
    private readonly config: AppConfigService,
    private readonly audit: AuditService,
  ) {}

  private get hashKey(): string {
    return this.redis.key('flags');
  }

  private defaultFor(name: FlagName): boolean {
    return name === 'auto_ship' ? this.config.get('AUTO_SHIP_ENABLED') : true;
  }

  async isEnabled(name: FlagName): Promise<boolean> {
    try {
      const value = await this.redis.client.hget(this.hashKey, name);
      if (value === '1') return true;
      if (value === '0') return false;
    } catch {
      // Redis is unavailable, so fall back to the default below.
    }
    return this.defaultFor(name);
  }

  async list(): Promise<FlagState[]> {
    let overrides: Record<string, string> = {};
    try {
      overrides = await this.redis.client.hgetall(this.hashKey);
    } catch {
      // Redis is unavailable, so show the defaults.
    }
    return FLAG_NAMES.map((name) => {
      const value = overrides[name];
      return {
        name,
        enabled: value === undefined ? this.defaultFor(name) : value === '1',
        overridden: value !== undefined,
      };
    });
  }

  async set(
    name: FlagName,
    enabled: boolean,
    actorId: string,
  ): Promise<FlagState> {
    const before = await this.isEnabled(name);
    await this.redis.client.hset(this.hashKey, name, enabled ? '1' : '0');
    await this.audit.record({
      actorId,
      action: 'flag.set',
      entityType: 'FeatureFlag',
      entityId: name,
      before: { enabled: before },
      after: { enabled },
    });
    return { name, enabled, overridden: true };
  }
}
