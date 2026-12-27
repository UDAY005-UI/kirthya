import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UnauthorizedError } from '../../common/errors/domain-errors';
import type {
  AppRole,
  AuthenticatedRequest,
  AuthUser,
  ClerkClaims,
} from './auth.types';
import { ClerkTokenVerifier } from './clerk-token.verifier';
import { IS_PUBLIC_KEY } from './public.decorator';

export function extractBearerToken(
  header: string | string[] | undefined,
): string | null {
  const value = Array.isArray(header) ? header[0] : header;
  if (!value) return null;
  const [scheme, token, ...rest] = value.trim().split(/\s+/);
  if (scheme?.toLowerCase() !== 'bearer' || !token || rest.length > 0)
    return null;
  return token;
}

export function toAuthUser(claims: ClerkClaims): AuthUser {
  const role: AppRole =
    claims.metadata?.role === 'admin' || claims.metadata?.role === 'ADMIN'
      ? 'ADMIN'
      : 'CUSTOMER';
  return { clerkId: claims.sub, sessionId: claims.sid ?? null, role };
}

@Injectable()
export class ClerkAuthGuard implements CanActivate {
  private readonly logger = new Logger(ClerkAuthGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly verifier: ClerkTokenVerifier,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (ctx.getType() !== 'http') return true;

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = extractBearerToken(req.headers.authorization);

    if (!token) {
      if (isPublic) return true;
      throw new UnauthorizedError();
    }

    try {
      const claims = await this.verifier.verify(token);
      if (!claims?.sub) throw new Error('token has no subject');
      req.user = toAuthUser(claims);
      return true;
    } catch (err) {
      this.logger.debug(`Token rejected: ${(err as Error).message}`);
      if (isPublic) return true;
      throw new UnauthorizedError('Invalid or expired session');
    }
  }
}
