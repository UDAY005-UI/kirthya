import { Controller, Get, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { pincodeSchema } from '@repo/shared';
import { z } from 'zod';
import { createZodDto } from '../../common/validation/zod-dto';
import { THROTTLE } from '../../common/throttling/throttler.config';
import { Public } from '../auth/public.decorator';
import { ServiceabilityService } from './serviceability.service';
import type { ServiceabilityResult } from './shipping-provider';

class ServiceabilityQueryDto extends createZodDto(
  z.object({ pincode: pincodeSchema }),
) {}

@Public()
@Controller('serviceability')
export class ServiceabilityController {
  constructor(private readonly serviceability: ServiceabilityService) {}

  @Get()
  @Throttle({ default: THROTTLE.SERVICEABILITY })
  check(@Query() query: ServiceabilityQueryDto): Promise<ServiceabilityResult> {
    return this.serviceability.check(query.pincode);
  }
}
