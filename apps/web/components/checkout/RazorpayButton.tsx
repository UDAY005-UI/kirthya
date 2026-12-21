"use client";

import type { CheckoutResponse } from "@repo/shared";
import { useRef, useState } from "react";
import { ApiError } from "../../lib/api-client";
import { useApi } from "../../lib/queries";
import { loadRazorpay, RazorpayLoadError, type RazorpaySuccess } from "../../lib/razorpay";
import styles from "./checkout.module.css";

export class StartHandledError extends Error {
  constructor() {
    super("handled");
    this.name = "StartHandledError";
  }
}

interface Props {
  start: () => Promise<CheckoutResponse>;
  label: string;
  prefill?: { name?: string; email?: string; contact?: string };
  storeName?: string;
  disabled?: boolean;
  onPaid: (orderId: string) => void;
}

type Message = { tone: "info" | "error"; text: string };

export default function RazorpayButton({ start, label, prefill, storeName = "Kirthya", disabled, onPaid }: Props) {
  const api = useApi();
  const session = useRef<CheckoutResponse | null>(null);
  const succeeded = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  async function finish(order: CheckoutResponse, response: RazorpaySuccess): Promise<void> {
    succeeded.current = true;
    setMessage({ tone: "info", text: "Payment received. Confirming your order…" });
    try {
      await api("/payments/verify", {
        method: "POST",
        body: {
          razorpay_order_id: response.razorpay_order_id,
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_signature: response.razorpay_signature,
        },
      });
    } catch {
    }
    onPaid(order.orderId);
  }

  async function onClick(): Promise<void> {
    if (busy) return;
    setMessage(null);
    setBusy(true);
    succeeded.current = false;

    try {
      const order = session.current ?? (await start());
      session.current = order;

      const Razorpay = await loadRazorpay();
      const checkout = new Razorpay({
        key: order.razorpayKeyId,
        order_id: order.razorpayOrderId,
        amount: order.amount,
        currency: order.currency,
        name: storeName,
        description: `Order ${order.orderNumber}`,
        prefill,
        theme: { color: "#1a1a1a" },
        handler: (response) => void finish(order, response),
        modal: {
          confirm_close: true,
          ondismiss: () => {
            if (succeeded.current) return;
            setBusy(false);
            setMessage({ tone: "info", text: "Payment was not completed. Your order is saved, so you can try again." });
          },
        },
      });
      checkout.on("payment.failed", (failure) => {
        setMessage({ tone: "error", text: failure.error.description ?? "The payment failed. Please try again." });
      });
      checkout.open();
    } catch (err) {
      setBusy(false);
      if (err instanceof StartHandledError) return;
      const known = err instanceof ApiError || err instanceof RazorpayLoadError;
      setMessage({ tone: "error", text: known ? err.message : "Something went wrong. Please try again." });
    }
  }

  return (
    <div>
      <button type="button" className={styles.button} disabled={disabled || busy} onClick={() => void onClick()}>
        {busy ? "Complete the payment in the window…" : label}
      </button>
      {message && (
        <p role={message.tone === "error" ? "alert" : "status"} className={message.tone === "error" ? styles.error : styles.info} style={{ marginTop: 12 }}>
          {message.text}
        </p>
      )}
    </div>
  );
}