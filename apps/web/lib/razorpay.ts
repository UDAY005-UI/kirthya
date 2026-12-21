export interface RazorpaySuccess {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface RazorpayFailure {
  error: { description?: string; reason?: string };
}

export interface RazorpayOptions {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description?: string;
  prefill?: { name?: string; email?: string; contact?: string };
  theme?: { color?: string };
  handler: (response: RazorpaySuccess) => void;
  modal?: { ondismiss?: () => void; confirm_close?: boolean };
}

export interface RazorpayInstance {
  open(): void;
  on(event: "payment.failed", callback: (response: RazorpayFailure) => void): void;
}

export type RazorpayConstructor = new (options: RazorpayOptions) => RazorpayInstance;

export class RazorpayLoadError extends Error {
  constructor() {
    super("Could not open the payment window. Check your connection and try again.");
    this.name = "RazorpayLoadError";
  }
}

const SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";
const present = (): RazorpayConstructor | undefined => (window as unknown as { Razorpay?: RazorpayConstructor }).Razorpay;

let pending: Promise<RazorpayConstructor> | null = null;

export function loadRazorpay(): Promise<RazorpayConstructor> {
  if (typeof window === "undefined") return Promise.reject(new RazorpayLoadError());
  const existing = present();
  if (existing) return Promise.resolve(existing);
  if (pending) return pending;

  pending = new Promise<RazorpayConstructor>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => {
      const ctor = present();
      if (ctor) resolve(ctor);
      else reject(new RazorpayLoadError());
    };
    script.onerror = () => {
      script.remove();
      reject(new RazorpayLoadError());
    };
    document.head.appendChild(script);
  });
  pending.catch(() => {
    pending = null;
  });
  return pending;
}