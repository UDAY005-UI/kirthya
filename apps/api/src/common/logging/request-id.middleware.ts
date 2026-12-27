import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

const HEADER = 'x-request-id';
const SAFE_ID = /^[A-Za-z0-9._-]{8,128}$/;

type WithId = IncomingMessage & { id?: string };

export function resolveRequestId(
  req: IncomingMessage,
  res: ServerResponse,
): string {
  const r = req as WithId;
  if (r.id) return r.id;

  const incoming = req.headers[HEADER];
  const candidate = Array.isArray(incoming) ? incoming[0] : incoming;
  const id = candidate && SAFE_ID.test(candidate) ? candidate : randomUUID();

  r.id = id;
  if (!res.headersSent) res.setHeader('X-Request-Id', id);
  return id;
}

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: IncomingMessage, res: ServerResponse, next: () => void): void {
    resolveRequestId(req, res);
    next();
  }
}
