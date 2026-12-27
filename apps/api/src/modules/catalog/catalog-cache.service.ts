import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../../common/redis/redis.service';

const TTL_SECONDS = { tree: 3600, list: 300, detail: 600 } as const;

@Injectable()
export class CatalogCacheService {
  private readonly logger = new Logger(CatalogCacheService.name);

  constructor(private readonly redis: RedisService) {}

  tree<T>(loader: () => Promise<T>): Promise<T> {
    return this.redis.cacheAside(
      this.redis.key('catalog', 'tree'),
      TTL_SECONDS.tree,
      loader,
    );
  }

  list<T>(query: unknown, loader: () => Promise<T>): Promise<T> {
    const hash = createHash('sha1')
      .update(JSON.stringify(query))
      .digest('hex')
      .slice(0, 16);
    return this.redis.cacheAside(
      this.redis.key('catalog', 'list', hash),
      TTL_SECONDS.list,
      loader,
    );
  }

  detail<T>(slug: string, loader: () => Promise<T>): Promise<T> {
    return this.redis.cacheAside(
      this.redis.key('catalog', 'product', slug),
      TTL_SECONDS.detail,
      loader,
    );
  }

  async invalidate(): Promise<void> {
    try {
      const deleted = await this.redis.delByPattern(
        this.redis.key('catalog', '*'),
      );
      this.logger.debug(`Invalidated ${deleted} catalog cache keys`);
    } catch (err) {
      this.logger.warn(
        `Catalog cache invalidation failed: ${(err as Error).message}`,
      );
    }
  }
}
