"use client";

import type { OrderResponse } from "@repo/shared";
import { useState } from "react";
import { ApiError } from "../../lib/api-client";
import { useApi } from "../../lib/queries";
import checkout from "../checkout/checkout.module.css";
import styles from "./orders.module.css";

type Message = { tone: "info" | "error"; text: string };

interface CancelResult {
  orderStatus: "CANCELLED" | "REFUNDED";
  refund: "none" | "initiated" | "failed";
}

const messageOf = (err: unknown, fallback: string): string => (err instanceof ApiError ? err.message : fallback);

/** Cancelling is the only thing a customer can do to an order. */
export default function OrderActions({ order, onChanged }: { order: OrderResponse; onChanged: () => void }) {
  const api = useApi();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [refundFailed, setRefundFailed] = useState(false);

  const canCancel = order.status === "PAID";
  const cancelRetry = order.status === "CANCELLED" && refundFailed;
  const cannotCancelHere = order.status === "IN_PRODUCTION" || order.status === "READY_TO_SHIP";

  async function cancel(): Promise<void> {
    if (!cancelRetry && !window.confirm("Cancel this order? You will be refunded in full.")) return;
    setMessage(null);
    setBusy(true);
    try {
      const result = await api<CancelResult>(`/orders/${order.id}/cancel`, { method: "POST" });
      setRefundFailed(result.refund === "failed");
      setMessage({
        tone: result.refund === "failed" ? "error" : "info",
        text:
          result.refund === "failed"
            ? "Your order is cancelled, but we could not start your refund automatically. Please try again in a moment."
            : "Your order is cancelled and your refund has started. It usually reaches your account in 5 to 7 working days.",
      });
      onChanged();
    } catch (err) {
      setMessage({ tone: "error", text: messageOf(err, "Could not cancel the order") });
    } finally {
      setBusy(false);
    }
  }

  if (!canCancel && !cancelRetry && !cannotCancelHere && !message) return null;

  return (
    <section className={styles.panel} aria-label="Order actions">
      {(canCancel || cancelRetry) && (
        <div className={styles.buttonRow}>
          <button type="button" className={`${checkout.button} ${styles.danger}`} disabled={busy} onClick={() => void cancel()}>
            {busy ? "Working…" : cancelRetry ? "Try the refund again" : "Cancel order"}
          </button>
          <span className={checkout.muted}>You can cancel until your order is being made or packed.</span>
        </div>
      )}

      {cannotCancelHere && <p className={checkout.muted}>Your order is already being prepared, so it can no longer be cancelled here. Please contact us if you need help.</p>}

      {message && (
        <p role={message.tone === "error" ? "alert" : "status"} className={message.tone === "error" ? checkout.error : checkout.info}>
          {message.text}
        </p>
      )}
    </section>
  );
}