export type DomainErrorCode =
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'VALIDATION_FAILED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'ILLEGAL_TRANSITION'
  | 'PAYMENT_FAILED'
  | 'OUT_OF_STOCK'
  | 'NOT_SERVICEABLE'
  | 'RATE_LIMITED'
  | 'EXTERNAL_SERVICE';

export abstract class DomainError extends Error {
  abstract readonly code: DomainErrorCode;
  abstract readonly status: number;

  constructor(
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class NotFoundError extends DomainError {
  readonly code = 'NOT_FOUND';
  readonly status = 404;
  constructor(entity: string, id?: string) {
    super(id ? `${entity} ${id} not found` : `${entity} not found`);
  }
}

export class ConflictError extends DomainError {
  readonly code = 'CONFLICT';
  readonly status = 409;
}

export class ValidationError extends DomainError {
  readonly code = 'VALIDATION_FAILED';
  readonly status = 400;
}

export class UnauthorizedError extends DomainError {
  readonly code = 'UNAUTHORIZED';
  readonly status = 401;
  constructor(message = 'Authentication required') {
    super(message);
  }
}

export class ForbiddenError extends DomainError {
  readonly code = 'FORBIDDEN';
  readonly status = 403;
  constructor(message = 'You do not have access to this resource') {
    super(message);
  }
}

export class IllegalStateTransitionError extends DomainError {
  readonly code = 'ILLEGAL_TRANSITION';
  readonly status = 409;
  constructor(entity: string, from: string, to: string) {
    super(`${entity} cannot move from ${from} to ${to}`, { from, to });
  }
}

export class PaymentError extends DomainError {
  readonly code = 'PAYMENT_FAILED';
  readonly status = 402;
}

export class OutOfStockError extends DomainError {
  readonly code = 'OUT_OF_STOCK';
  readonly status = 409;
  constructor(variantId: string, requested: number, available: number) {
    super('Not enough stock for this item', {
      variantId,
      requested,
      available,
    });
  }
}

export class NotServiceableError extends DomainError {
  readonly code = 'NOT_SERVICEABLE';
  readonly status = 422;
  constructor(pincode: string) {
    super(`Delivery is not available to pincode ${pincode}`, { pincode });
  }
}

export class RateLimitedError extends DomainError {
  readonly code = 'RATE_LIMITED';
  readonly status = 429;
}

export class ExternalServiceError extends DomainError {
  readonly code = 'EXTERNAL_SERVICE';
  readonly status = 502;
  constructor(
    public readonly service: string,
    public readonly cause?: unknown,
  ) {
    super(`${service} is temporarily unavailable`);
  }
}
