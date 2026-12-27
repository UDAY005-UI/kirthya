import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { IllegalTransitionError } from '@repo/shared';
import * as Sentry from '@sentry/nestjs';
import type { Request, Response } from 'express';
import {
  AlertSignalService,
  webhookProviderFromPath,
} from '../alerts/alert-signal.service';
import { DomainError, ExternalServiceError } from './domain-errors';

interface ErrorBody {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
}

@Catch()
export class DomainExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  constructor(private readonly signals: AlertSignalService) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request & { id?: string }>();
    const res = ctx.getResponse<Response>();
    const requestId = req.id;

    const body = this.toBody(exception, requestId);

    if (body.statusCode >= 500) {
      this.logger.error(
        { err: exception, requestId, method: req.method, url: req.originalUrl },
        exception instanceof Error ? exception.message : 'Unhandled exception',
      );
      Sentry.captureException(exception, {
        tags: { requestId: requestId ?? 'unknown' },
      });
    } else if (exception instanceof ExternalServiceError) {
      this.logger.warn(
        { service: exception.service, cause: exception.cause, requestId },
        exception.message,
      );
    }

    if (body.statusCode === Number(HttpStatus.UNAUTHORIZED)) {
      const provider = webhookProviderFromPath(req.originalUrl);
      if (provider)
        void this.signals
          .recordSignatureFailure(provider)
          .catch(() => undefined);
    }

    if (!res.headersSent) res.status(body.statusCode).json(body);
  }

  private toBody(exception: unknown, requestId?: string): ErrorBody {
    if (exception instanceof DomainError) {
      return {
        statusCode: exception.status,
        code: exception.code,
        message: exception.message,
        ...(exception.details !== undefined &&
        !(exception instanceof ExternalServiceError)
          ? { details: exception.details }
          : {}),
        requestId,
      };
    }

    if (exception instanceof IllegalTransitionError) {
      return {
        statusCode: HttpStatus.CONFLICT,
        code: 'ILLEGAL_TRANSITION',
        message: exception.message,
        details: { from: exception.from, to: exception.to },
        requestId,
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      const message =
        typeof response === 'string'
          ? response
          : Array.isArray((response as { message?: unknown }).message)
            ? (response as { message: string[] }).message.join(', ')
            : ((response as { message?: string }).message ?? exception.message);

      return {
        statusCode: status,
        code:
          status === 429
            ? 'RATE_LIMITED'
            : (HttpStatus[status] ?? 'HTTP_ERROR'),
        message: status >= 500 ? 'Internal server error' : message,
        requestId,
      };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong. Please try again.',
      requestId,
    };
  }
}
