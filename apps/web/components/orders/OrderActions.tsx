"use client";

import type { OrderResponse } from "@repo/shared";
import { useState } from "react";
import { ApiError } from "../../lib/api-client";
import { formatDay } from "../../lib/order-status";
import { useApi } from "../../lib/queries";
import checkout from "../checkout/checkout.module.css";
import styles from "./orders.module.css";

const DAY_MS = 86_400_000;
type Item = OrderResponse["items"][number];
type Message = { tone: "info" | "error"; text: string };

interface CancelResult {
  orderStatus: "CANCELLED" | "REFUNDED";
  refund: "none" | "initiated" | "failed";
}

export function deliveredAt(order: OrderResponse): Date | null {
  const times = order.shipments
    .filter((s) => !s.isReturn)
    .flatMap((s) => s.events.filter((e) => e.status === "DELIVERED").map((e) => Date.parse(e.occurredAt)));
  return times.length > 0 ? new Date(Math.max(...times)) : null;
}

export function returnEligibility(item: Item, delivered: Date | null, now: Date = new Date()): { eligible: boolean; note: string } {
  if (!item.isReturnable || item.customizationId) return { eligible: false, note: "Not returnable" };
  if (!delivered) return { eligible: true, note: `Returnable within ${item.returnWindowDays} days of delivery` };

  const deadline = new Date(delivered.getTime() + item.returnWindowDays * DAY_MS);
  return now > deadline
    ? { eligible: false, note: `Return window closed on ${formatDay(deadline)}` }
    : { eligible: true, note: `Return by ${formatDay(deadline)}` };
}

const messageOf = (err: unknown, fallback: string): string => (err instanceof ApiError ? err.message : fallback);

export default function OrderActions({ order, onChanged }: { order: OrderResponse; onChanged: () => void }) {
  const api = useApi();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [refundFailed, setRefundFailed] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState("");

  const delivered = deliveredAt(order);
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

  async function requestReturn(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    if (selected.size === 0) return setMessage({ tone: "error", text: "Choose at least one item to return." });
    if (reason.trim().length < 3) return setMessage({ tone: "error", text: "Tell us briefly why you are returning it." });

    setMessage(null);
    setBusy(true);
    try {
      await api(`/orders/${order.id}/returns`, { method: "POST", body: { itemIds: [...selected], reason: reason.trim() } });
      setMessage({ tone: "info", text: "Return requested. We will arrange the pickup and email you." });
      setSelected(new Set());
      setReason("");
      onChanged();
    } catch (err) {
      setMessage({ tone: "error", text: messageOf(err, "Could not request the return") });
    } finally {
      setBusy(false);
    }
  }

  const toggle = (id: string): void =>
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const showReturn = order.status === "DELIVERED";
  if (!canCancel && !cancelRetry && !cannotCancelHere && !showReturn && !message) return null;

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

      {showReturn && (
        <form onSubmit={requestReturn} className={styles.panel} style={{ border: 0, padding: 0 }}>
          <h3>Return items</h3>
          {order.items.map((item) => {
            const { eligible, note } = returnEligibility(item, delivered);
            return (
              <label key={item.id} className={`${styles.check} ${eligible ? "" : styles.checkMuted}`}>
                <input type="checkbox" disabled={!eligible || busy} checked={selected.has(item.id)} onChange={() => toggle(item.id)} />
                <span>
                  {item.productName} · Size {item.size === "FREE_SIZE" ? "Free size" : item.size} · Qty {item.qty}
                  <br />
                  <span className={checkout.muted}>{note}</span>
                </span>
              </label>
            );
          })}
          {order.items.some((i) => returnEligibility(i, delivered).eligible) ? (
            <>
              <div className={styles.field}>
                <label htmlFor="return-reason">Reason for return</label>
                <textarea id="return-reason" rows={3} className={styles.input} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
              </div>
              <div>
                <button type="submit" className={checkout.button} disabled={busy}>
                  {busy ? "Sending…" : "Request return"}
                </button>
              </div>
            </>
          ) : (
            <p className={checkout.muted}>None of the items in this order can be returned.</p>
          )}
        </form>
      )}

      {message && (
        <p role={message.tone === "error" ? "alert" : "status"} className={message.tone === "error" ? checkout.error : checkout.info}>
          {message.text}
        </p>
      )}
    </section>
  );
}