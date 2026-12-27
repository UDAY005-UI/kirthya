import {
  applyDecorators,
  CanActivate,
  ExecutionContext,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConflictError } from '../errors/domain-errors';
import { FlagsService, type FlagName } from './flags.service';

export const REQUIRED_FLAG_KEY = 'flags:required';

@Injectable()
export class FeatureFlagGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly flags: FlagsService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const name = this.reflector.get<FlagName | undefined>(
      REQUIRED_FLAG_KEY,
      ctx.getHandler(),
    );
    if (name && !(await this.flags.isEnabled(name))) {
      throw new ConflictError(
        'This feature is temporarily unavailable. Please try again later.',
      );
    }
    return true;
  }
}

export const RequireFlag = (name: FlagName): MethodDecorator =>
  applyDecorators(
    SetMetadata(REQUIRED_FLAG_KEY, name),
    UseGuards(FeatureFlagGuard),
  );
