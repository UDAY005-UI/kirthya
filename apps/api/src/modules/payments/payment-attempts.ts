import type { Payment, PrismaClient } from '@repo/db';
import {
  canTransition,
  PAYMENT_TRANSITIONS,
  type PaymentStatus,
} from '@repo/shared';
import type { GatewayPayment } from './payment-gateway.interface';

const STATUS_MAP: Record<GatewayPayment['status'], PaymentStatus> = {
  created: 'CREATED',
  authorized: 'AUTHORIZED',
  captured: 'CAPTURED',
  failed: 'FAILED',
  refunded: 'REFUNDED',
};

export function toPaymentStatus(
  status: GatewayPayment['status'],
): PaymentStatus {
  return STATUS_MAP[status];
}

export function nextPaymentStatus(
  current: PaymentStatus,
  incoming: PaymentStatus,
): PaymentStatus {
  if (current === incoming) return current;
  return canTransition(current, incoming, PAYMENT_TRANSITIONS)
    ? incoming
    : current;
}

export async function upsertPaymentAttempt(
  db: Pick<PrismaClient, 'payment'>,
  orderId: string,
  p: GatewayPayment,
): Promise<Payment> {
  const incoming = toPaymentStatus(p.status);

  const fieldsFor = (current: Payment | null) => {
    const status = current
      ? nextPaymentStatus(current.status, incoming)
      : incoming;
    return {
      status,
      amount: p.amount,
      currency: p.currency,
      method: p.method ?? current?.method ?? null,
      errorCode: p.errorCode ?? current?.errorCode ?? null,
      capturedAt:
        status === 'CAPTURED'
          ? (current?.capturedAt ?? new Date())
          : (current?.capturedAt ?? null),
    };
  };

  const existing = await db.payment.findUnique({
    where: { rpPaymentId: p.id },
  });
  if (existing)
    return db.payment.update({
      where: { id: existing.id },
      data: fieldsFor(existing),
    });

  const placeholder = await db.payment.findFirst({
    where: { orderId, rpOrderId: p.orderId, rpPaymentId: null },
    orderBy: { createdAt: 'asc' },
  });
  if (placeholder) {
    return db.payment.update({
      where: { id: placeholder.id },
      data: { rpPaymentId: p.id, ...fieldsFor(placeholder) },
    });
  }

  return db.payment.create({
    data: {
      orderId,
      rpOrderId: p.orderId,
      rpPaymentId: p.id,
      ...fieldsFor(null),
    },
  });
}
