import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UnauthorizedError } from '../../common/errors/domain-errors';
import type { AuthenticatedRequest } from './auth.types';
import { ClerkAuthGuard, extractBearerToken } from './clerk-auth.guard';
import type { ClerkTokenVerifier } from './clerk-token.verifier';
import { Public } from './public.decorator';

class PrivateController {
  handler(): void {}
}

class PublicController {
  @Public()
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

describe('ClerkAuthGuard', () => {
  let verify: jest.Mock;
  let guard: ClerkAuthGuard;

  beforeEach(() => {
    verify = jest.fn();
    guard = new ClerkAuthGuard(new Reflector(), {
      verify,
    } as unknown as ClerkTokenVerifier);
  });

  it('rejects a missing token', async () => {
    const req: AuthenticatedRequest = { headers: {} };
    await expect(
      guard.canActivate(contextFor(PrivateController, req)),
    ).rejects.toBeInstanceOf(UnauthorizedError);
    expect(verify).not.toHaveBeenCalled();
  });

  it('rejects a malformed header', async () => {
    const req: AuthenticatedRequest = {
      headers: { authorization: 'Basic abc123' },
    };
    await expect(
      guard.canActivate(contextFor(PrivateController, req)),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('rejects an expired token', async () => {
    verify.mockRejectedValue(new Error('JWT is expired'));
    const req: AuthenticatedRequest = {
      headers: { authorization: 'Bearer expired.jwt.token' },
    };
    await expect(
      guard.canActivate(contextFor(PrivateController, req)),
    ).rejects.toBeInstanceOf(UnauthorizedError);
    expect(req.user).toBeUndefined();
  });

  it('rejects an invalid signature', async () => {
    verify.mockRejectedValue(new Error('Invalid JWT signature'));
    const req: AuthenticatedRequest = {
      headers: { authorization: 'Bearer forged.jwt.token' },
    };
    await expect(
      guard.canActivate(contextFor(PrivateController, req)),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('rejects a token with no subject', async () => {
    verify.mockResolvedValue({ sid: 'sess_1' });
    const req: AuthenticatedRequest = {
      headers: { authorization: 'Bearer no.sub.token' },
    };
    await expect(
      guard.canActivate(contextFor(PrivateController, req)),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('accepts a valid token and attaches the user', async () => {
    verify.mockResolvedValue({
      sub: 'user_1',
      sid: 'sess_1',
      metadata: { role: 'admin' },
    });
    const req: AuthenticatedRequest = {
      headers: { authorization: 'Bearer good.jwt.token' },
    };
    await expect(
      guard.canActivate(contextFor(PrivateController, req)),
    ).resolves.toBe(true);
    expect(req.user).toEqual({
      clerkId: 'user_1',
      sessionId: 'sess_1',
      role: 'ADMIN',
    });
  });

  it('defaults role to CUSTOMER', async () => {
    verify.mockResolvedValue({ sub: 'user_2' });
    const req: AuthenticatedRequest = {
      headers: { authorization: 'Bearer good.jwt.token' },
    };
    await guard.canActivate(contextFor(PrivateController, req));
    expect(req.user?.role).toBe('CUSTOMER');
  });

  it('lets guests through public routes', async () => {
    const req: AuthenticatedRequest = { headers: {} };
    await expect(
      guard.canActivate(contextFor(PublicController, req)),
    ).resolves.toBe(true);
    expect(req.user).toBeUndefined();
  });

  it('treats a bad token on a public route as a guest', async () => {
    verify.mockRejectedValue(new Error('JWT is expired'));
    const req: AuthenticatedRequest = {
      headers: { authorization: 'Bearer expired.jwt.token' },
    };
    await expect(
      guard.canActivate(contextFor(PublicController, req)),
    ).resolves.toBe(true);
    expect(req.user).toBeUndefined();
  });
});

describe('extractBearerToken', () => {
  it.each([
    [undefined, null],
    ['', null],
    ['Bearer', null],
    ['Basic abc', null],
    ['Bearer a b', null],
    ['Bearer abc', 'abc'],
    ['bearer   abc', 'abc'],
  ])('%p -> %p', (input, expected) => {
    expect(extractBearerToken(input)).toBe(expected);
  });
});
