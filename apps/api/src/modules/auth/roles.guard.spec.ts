import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ForbiddenError,
  UnauthorizedError,
} from '../../common/errors/domain-errors';
import type { AuthenticatedRequest } from './auth.types';
import { AdminOnly } from './roles.decorator';
import { RolesGuard } from './roles.guard';

class OpenController {
  handler(): void {}
}

@AdminOnly()
class AdminController {
  handler(): void {}
}

function contextFor(
  controller: new () => { handler: () => void },
  req: AuthenticatedRequest,
): ExecutionContext {
  return {
    getType: () => 'http',
    getHandler: () => (controller.prototype as { handler: () => void }).handler,
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());

  it('allows routes without role metadata', () => {
    expect(guard.canActivate(contextFor(OpenController, { headers: {} }))).toBe(
      true,
    );
  });

  it('gives a customer 403 on admin routes', () => {
    const req: AuthenticatedRequest = {
      headers: {},
      user: { clerkId: 'user_1', sessionId: null, role: 'CUSTOMER' },
    };
    expect(() => guard.canActivate(contextFor(AdminController, req))).toThrow(
      ForbiddenError,
    );
  });

  it('gives an anonymous request 401 on admin routes', () => {
    expect(() =>
      guard.canActivate(contextFor(AdminController, { headers: {} })),
    ).toThrow(UnauthorizedError);
  });

  it('allows an admin', () => {
    const req: AuthenticatedRequest = {
      headers: {},
      user: { clerkId: 'user_2', sessionId: null, role: 'ADMIN' },
    };
    expect(guard.canActivate(contextFor(AdminController, req))).toBe(true);
  });
});
