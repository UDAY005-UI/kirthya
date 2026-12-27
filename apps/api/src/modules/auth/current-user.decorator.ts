import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { UnauthorizedError } from '../../common/errors/domain-errors';
import type { AuthenticatedRequest, AuthUser } from './auth.types';

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!req.user) throw new UnauthorizedError();
    return req.user;
  },
);

export const OptionalUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser | undefined => {
    return ctx.switchToHttp().getRequest<AuthenticatedRequest>().user;
  },
);
