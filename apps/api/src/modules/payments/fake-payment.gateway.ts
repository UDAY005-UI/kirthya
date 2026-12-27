/* eslint-disable @typescript-eslint/require-await */
import { createHmac, timingSafeEqual } from 'node:crypto';
import type {
  GatewayOrder,
  GatewayPayment,
  GatewayRefund,
  PaymentGateway,
} from './payment-gateway.interface';

export const FAKE_KEY_SECRET = 'fake_key_secret_for_tests';

export class FakePaymentGateway implements PaymentGateway {
  readonly keyId = 'rzp_test_fakekey000000';
  readonly orders = new Map<string, GatewayOrder>();
  readonly refunds: GatewayRefund[] = [];
  /** Set to make the next refund() calls throw. */
  refundError: Error | null = null;
  private readonly payments = new Map<string, GatewayPayment[]>();
  private seq = 0;

  async createOrder(input: {
    amount: number;
    receipt: string;
  }): Promise<GatewayOrder> {
    const order: GatewayOrder = {
      id: `order_fake_${++this.seq}`,
      amount: input.amount,
      currency: 'INR',
      receipt: input.receipt,
      status: 'created',
    };
    this.orders.set(order.id, order);
    return order;
  }

  async fetchOrderPayments(gatewayOrderId: string): Promise<GatewayPayment[]> {
    return [...(this.payments.get(gatewayOrderId) ?? [])];
  }

  async refund(input: {
    paymentId: string;
    amount: number;
    receipt: string;
  }): Promise<GatewayRefund> {
    if (this.refundError) throw this.refundError;
    const refund: GatewayRefund = {
      id: `rfnd_fake_${this.refunds.length + 1}`,
      paymentId: input.paymentId,
      amount: input.amount,
      status: 'processed',
      receipt: input.receipt,
    };
    this.refunds.push(refund);
    return refund;
  }

  async fetchPaymentRefunds(paymentId: string): Promise<GatewayRefund[]> {
    return this.refunds.filter((r) => r.paymentId === paymentId);
  }

  signCheckout(orderId: string, paymentId: string): string {
    return createHmac('sha256', FAKE_KEY_SECRET)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');
  }

  verifyCheckoutSignature(
    orderId: string,
    paymentId: string,
    signature: string,
  ): boolean {
    const expected = Buffer.from(this.signCheckout(orderId, paymentId));
    const given = Buffer.from(signature);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  addPayment(
    gatewayOrderId: string,
    payment: Partial<GatewayPayment> & Pick<GatewayPayment, 'status'>,
  ): GatewayPayment {
    const order = this.orders.get(gatewayOrderId);
    const full: GatewayPayment = {
      id: `pay_fake_${Math.random().toString(36).slice(2, 12)}`,
      orderId: gatewayOrderId,
      amount: order?.amount ?? 0,
      currency: 'INR',
      method: 'upi',
      errorCode: null,
      ...payment,
    };
    this.payments.set(gatewayOrderId, [
      ...(this.payments.get(gatewayOrderId) ?? []),
      full,
    ]);
    return full;
  }
}
