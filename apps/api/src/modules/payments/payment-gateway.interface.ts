export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

export interface GatewayOrder {
  id: string;
  amount: number; // paise
  currency: string;
  receipt: string;
  status: 'created' | 'attempted' | 'paid';
}

export interface GatewayPayment {
  id: string;
  orderId: string;
  amount: number; // paise
  currency: string;
  status: 'created' | 'authorized' | 'captured' | 'failed' | 'refunded';
  method?: string | null;
  errorCode?: string | null;
}

export interface GatewayRefund {
  id: string;
  paymentId: string;
  amount: number; // paise
  status: 'pending' | 'processed' | 'failed';
  receipt?: string | null;
}

export interface PaymentGateway {
  readonly keyId: string;
  createOrder(input: {
    amount: number;
    receipt: string;
    notes: Record<string, string>;
  }): Promise<GatewayOrder>;
  fetchOrderPayments(gatewayOrderId: string): Promise<GatewayPayment[]>;
  refund(input: {
    paymentId: string;
    amount: number;
    receipt: string;
    notes?: Record<string, string>;
  }): Promise<GatewayRefund>;
  fetchPaymentRefunds(paymentId: string): Promise<GatewayRefund[]>;
  verifyCheckoutSignature(
    orderId: string,
    paymentId: string,
    signature: string,
  ): boolean;
}
