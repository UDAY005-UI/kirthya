import { Inject, Injectable } from '@nestjs/common';
import { isValidPincode, normalizePincode } from '@repo/shared';
import {
  NotServiceableError,
  ValidationError,
} from '../../common/errors/domain-errors';
import { RedisService } from '../../common/redis/redis.service';
import {
  SHIPPING_PROVIDER,
  type ServiceabilityResult,
  type ShippingProvider,
} from './shipping-provider';

const CACHE_TTL_SECONDS = 3600;
const DEFAULT_WEIGHT_GRAMS = 500;

@Injectable()
export class ServiceabilityService {
  constructor(
    @Inject(SHIPPING_PROVIDER) private readonly provider: ShippingProvider,
    private readonly redis: RedisService,
  ) {}

  async check(rawPincode: string): Promise<ServiceabilityResult> {
    const pincode = normalizePincode(rawPincode);
    if (!isValidPincode(pincode))
      throw new ValidationError('Enter a valid 6-digit pincode');

    return this.redis.cacheAside(
      this.redis.key('serviceability', pincode),
      CACHE_TTL_SECONDS,
      () => this.provider.checkServiceability(pincode, DEFAULT_WEIGHT_GRAMS),
    );
  }

  async assertServiceable(rawPincode: string): Promise<ServiceabilityResult> {
    const result = await this.check(rawPincode);
    if (!result.serviceable) throw new NotServiceableError(result.pincode);
    return result;
  }
}
