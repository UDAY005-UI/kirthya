import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../../common/config/config.module';
import {
  ExternalServiceError,
  PaymentError,
} from '../../common/errors/domain-errors';
import type {
  GatewayOrder,
  GatewayPayment,
  GatewayRefund,
  PaymentGateway,
} from './payment-gateway.interface';

const BASE_URL = 'https://api.razorpay.com/v1';
const REQUEST_TIMEOUT_MS = 10_000;

export interface RazorpayPaymentEntity {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
  method?: string | null;
  error_code?: string | null;
}

export interface RazorpayRefundEntity {
  id: string;
  payment_id: string;
  amount: number;
  status: string;
  receipt?: string | null;
}

const PAYMENT_STATUSES = new Set([
  'created',
  'authorized',
  'captured',
  'failed',
  'refunded',
]);
const REFUND_STATUSES = new Set(['pending', 'processed', 'failed']);

export function toGatewayPayment(e: RazorpayPaymentEntity): GatewayPayment {
  return {
    id: e.id,
    orderId: e.order_id,
    amount: e.amount,
    currency: e.currency,
    status: PAYMENT_STATUSES.has(e.status)
      ? (e.status as GatewayPayment['status'])
      : 'created',
    method: e.method ?? null,
    errorCode: e.error_code ?? null,
  };
}

export function toGatewayRefund(e: RazorpayRefundEntity): GatewayRefund {
  return {
    id: e.id,
    paymentId: e.payment_id,
    amount: e.amount,
    status: REFUND_STATUSES.has(e.status)
      ? (e.status as GatewayRefund['status'])
      : 'pending',
    receipt: e.receipt ?? null,
  };
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

@Injectable()
export class RazorpayGateway implements PaymentGateway {
  constructor(private readonly config: AppConfigService) {}

  get keyId(): string {
    return this.config.getOrThrow('RAZORPAY_KEY_ID');
  }

  async createOrder(input: {
    amount: number;
    receipt: string;
    notes: Record<string, string>;
  }): Promise<GatewayOrder> {
    const order = await this.call<{
      id: string;
      amount: number;
      currency: string;
      receipt: string;
      status: string;
    }>('POST', '/orders', {
      amount: input.amount,
      currency: 'INR',
      receipt: input.receipt,
      notes: input.notes,
    });
    return {
      id: order.id,
      amount: order.amount,
      currency: order.currency,
      receipt: order.receipt,
      status: order.status as GatewayOrder['status'],
    };
  }

  async fetchOrderPayments(gatewayOrderId: string): Promise<GatewayPayment[]> {
    const res = await this.call<{ items: RazorpayPaymentEntity[] }>(
      'GET',
      `/orders/${encodeURIComponent(gatewayOrderId)}/payments`,
    );
    return res.items.map(toGatewayPayment);
  }

  async refund(input: {
    paymentId: string;
    amount: number;
    receipt: string;
    notes?: Record<string, string>;
  }): Promise<GatewayRefund> {
    const res = await this.call<RazorpayRefundEntity>(
      'POST',
      `/payments/${encodeURIComponent(input.paymentId)}/refund`,
      {
        amount: input.amount,
        speed: 'normal',
        receipt: input.receipt,
        notes: input.notes ?? {},
      },
    );
    return toGatewayRefund(res);
  }

  async fetchPaymentRefunds(paymentId: string): Promise<GatewayRefund[]> {
    const res = await this.call<{ items: RazorpayRefundEntity[] }>(
      'GET',
      `/payments/${encodeURIComponent(paymentId)}/refunds`,
    );
    return res.items.map(toGatewayRefund);
  }

  verifyCheckoutSignature(
    orderId: string,
    paymentId: string,
    signature: string,
  ): boolean {
    const expected = createHmac(
      'sha256',
      this.config.getOrThrow('RAZORPAY_KEY_SECRET'),
    )
      .update(`${orderId}|${paymentId}`)
      .digest('hex');
    return safeEqual(expected, signature);
  }

  private async call<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
  ): Promise<T> {
    const auth = Buffer.from(
      `${this.config.getOrThrow('RAZORPAY_KEY_ID')}:${this.config.getOrThrow('RAZORPAY_KEY_SECRET')}`,
    ).toString('base64');

    let res: Response;
    try {
      res = await fetch(`${BASE_URL}${path}`, {
        method,
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      throw new ExternalServiceError('Razorpay', err);
    }

    const json = (await res.json().catch(() => null)) as {
      error?: { description?: string };
    } | null;
    if (res.status >= 500 || res.status === 429)
      throw new ExternalServiceError('Razorpay', `HTTP ${res.status}`);
    if (!res.ok)
      throw new PaymentError(
        json?.error?.description ??
          `Razorpay rejected the request (HTTP ${res.status})`,
      );
    return json as T;
  }
}
