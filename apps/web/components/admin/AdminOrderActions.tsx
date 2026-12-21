"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ApiError } from "../../lib/api-client";
import type { AdminOrderDetail } from "../../lib/admin-types";
import { formatInr } from "../../lib/format";
import { useApi } from "../../lib/queries";
import checkout from "../checkout/checkout.module.css";
import InvoiceButton from "../orders/InvoiceButton";
import styles from "../orders/orders.module.css";

type Message = { tone: "info" | "error"; text: string };
type Shipment = AdminOrderDetail["shipments"][number];

const INCOMPLETE = ["PENDING_CREATION", "CREATED", "AWB_ASSIGNED"];
const WITH_COURIER = ["SHIPPED", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED", "RTO"];
const NO_INVOICE = ["PENDING_PAYMENT", "CANCELLED", "REFUNDED"];
const CAN_SHIP = ["PAID", "IN_PRODUCTION", "READY_TO_SHIP"];
const CAN_CANCEL = ["PENDING_PAYMENT", "PAID", "IN_PRODUCTION", "READY_TO_SHIP"];

const messageOf = (err: unknown, fallback: string): string => (err instanceof ApiError ? err.message : fallback);
const last = <T,>(list: T[]): T | undefined => list[list.length - 1];

export default function AdminOrderActions({ order }: { order: AdminOrderDetail }) {
  const api = useApi();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<Message | null>(null);

  const [cancelReason, setCancelReason] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [refundMode, setRefundMode] = useState<"full" | "items">("full");
  const [refundQty, setRefundQty] = useState<Record<string, number>>({});
  const [includeShipping, setIncludeShipping] = useState(false);
  const refundKey = useRef(crypto.randomUUID());

  const forward = last(order.shipments.filter((s) => !s.isReturn && s.status !== "CANCELLED"));
  const returnShipment = last(order.shipments.filter((s) => s.isReturn && s.status !== "CANCELLED"));
  const withCourier = Boolean(forward && WITH_COURIER.includes(forward.status));

  const madeToOrder = order.items.some((i) => i.fulfillmentType === "MADE_TO_ORDER");
  const canStartProduction = order.status === "PAID" && madeToOrder;
  const canShip = CAN_SHIP.includes(order.status) && (!forward || INCOMPLETE.includes(forward.status));
  const canCancel = CAN_CANCEL.includes(order.status) && !withCourier;

  const captured = order.payments.find((p) => p.status === "CAPTURED" && p.errorCode !== "AMOUNT_MISMATCH");
  const reserved = captured?.refunds.filter((r) => r.status !== "FAILED").reduce((sum, r) => sum + r.amount, 0) ?? 0;
  const refundable = captured ? captured.amount - reserved : 0;

  const itemsRefund = order.items.reduce((sum, i) => sum + (refundQty[i.id] ?? 0) * i.unitPrice, 0) + (includeShipping ? order.shippingFee : 0);

  async function run(key: string, task: () => Promise<string | void>, failure: string): Promise<void> {
    setMessage(null);
    setBusy(key);
    try {
      const text = await task();
      setMessage({ tone: "info", text: text ?? "Done." });
      router.refresh();
    } catch (err) {
      setMessage({ tone: "error", text: messageOf(err, failure) });
    } finally {
      setBusy(null);
    }
  }

  const post = (path: string, body?: unknown) => api<unknown>(path, { method: "POST", body });

  async function openFile(shipment: Shipment, kind: "label" | "manifest"): Promise<void> {
    const result = await api<{ labelUrl?: string; manifestUrl?: string }>(`/admin/shipments/${shipment.id}/${kind}`);
    const url = result.labelUrl ?? result.manifestUrl;
    if (!url) throw new Error("No file was returned");
    window.open(url, "_blank", "noopener,noreferrer");
  }

  async function submitRefund(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const reason = refundReason.trim();
    if (reason.length < 3) return setMessage({ tone: "error", text: "Enter a reason for the refund." });

    const items = Object.entries(refundQty)
      .filter(([, qty]) => qty > 0)
      .map(([orderItemId, qty]) => ({ orderItemId, qty }));
    if (refundMode === "items" && items.length === 0) return setMessage({ tone: "error", text: "Choose at least one item to refund." });

    const amount = refundMode === "full" ? refundable : itemsRefund;
    if (!window.confirm(`Refund ${formatInr(amount)} to the customer? This cannot be undone.`)) return;

    await run(
      "refund",
      async () => {
        await api(`/admin/orders/${order.id}/refunds`, {
          method: "POST",
          idempotencyKey: refundKey.current,
          body: { reason, ...(refundMode === "items" ? { items, includeShipping } : {}) },
        });
        refundKey.current = crypto.randomUUID();
        setRefundReason("");
        setRefundQty({});
        setIncludeShipping(false);
        return `Refund of ${formatInr(amount)} started.`;
      },
      "Could not refund",
    );
  }

  const disabled = busy !== null;

  return (
    <section className={styles.panel} aria-label="Order actions">
      <h3>Actions</h3>

      {message && (
        <p role={message.tone === "error" ? "alert" : "status"} className={message.tone === "error" ? checkout.error : checkout.info}>
          {message.text}
        </p>
      )}

      <div className={styles.buttonRow}>
        {canStartProduction && (
          <button type="button" className={checkout.button} disabled={disabled} onClick={() => void run("production", async () => { await post(`/admin/orders/${order.id}/start-production`); return "Marked as being made."; }, "Could not update the order")}>
            Start production
          </button>
        )}
        {canShip && (
          <button type="button" className={checkout.button} disabled={disabled} onClick={() => void run("ship", async () => { await post(`/admin/orders/${order.id}/shipment`); return "Shipment booked and pickup scheduled."; }, "Could not book the shipment")}>
            {forward && INCOMPLETE.includes(forward.status) ? "Retry shipment" : madeToOrder ? "Ready to ship" : "Create shipment"}
          </button>
        )}
        {order.paidAt && !NO_INVOICE.includes(order.status) && <InvoiceButton path={`/admin/orders/${order.id}/invoice`} />}
      </div>

      {forward?.lastError && INCOMPLETE.includes(forward.status) && <p className={checkout.error}>Last attempt failed: {forward.lastError}</p>}

      {order.shipments
        .filter((s) => s.bookedAtCourier && s.status !== "CANCELLED")
        .map((s) => (
          <div key={s.id} className={styles.buttonRow}>
            <span className={checkout.muted}>{s.isReturn ? "Return pickup" : "Shipment"}</span>
            <button type="button" className={checkout.secondary} disabled={disabled} onClick={() => void run(`label-${s.id}`, async () => { await openFile(s, "label"); return "Label opened in a new tab."; }, "Could not get the label")}>
              Label
            </button>
            <button type="button" className={checkout.secondary} disabled={disabled} onClick={() => void run(`manifest-${s.id}`, async () => { await openFile(s, "manifest"); return "Manifest opened in a new tab."; }, "Could not get the manifest")}>
              Manifest
            </button>
          </div>
        ))}

      {order.status === "RETURN_REQUESTED" && (
        <div className={styles.panel}>
          <h3>Return requested</h3>
          <p className={checkout.muted}>
            Items: {order.items.filter((i) => i.returnRequested).map((i) => i.productName).join(", ") || "none marked"}
          </p>
          <div className={styles.buttonRow}>
            <button type="button" className={checkout.button} disabled={disabled} onClick={() => void run("approve", async () => { await post(`/admin/orders/${order.id}/returns/approve`); return "Return approved and pickup booked."; }, "Could not approve the return")}>
              {returnShipment ? "Retry pickup booking" : "Approve and book pickup"}
            </button>
          </div>
          {!returnShipment && (
            <div className={styles.field}>
              <label htmlFor="reject-reason">Reject with a reason (the customer is told)</label>
              <input id="reject-reason" className={styles.input} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} maxLength={500} />
              <div>
                <button
                  type="button"
                  className={`${checkout.button} ${styles.danger}`}
                  disabled={disabled || rejectReason.trim().length < 3}
                  onClick={() => void run("reject", async () => { await post(`/admin/orders/${order.id}/returns/reject`, { reason: rejectReason.trim() }); setRejectReason(""); return "Return rejected."; }, "Could not reject the return")}
                >
                  Reject return
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {canCancel && (
        <div className={styles.panel}>
          <h3>Cancel order</h3>
          <p className={checkout.muted}>
            {order.paidAt ? "The courier booking is cancelled, stock is put back and the customer is refunded in full." : "The customer has not paid yet, so nothing is refunded."}
          </p>
          <div className={styles.field}>
            <label htmlFor="cancel-reason">Reason</label>
            <input id="cancel-reason" className={styles.input} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} maxLength={500} />
          </div>
          <div>
            <button
              type="button"
              className={`${checkout.button} ${styles.danger}`}
              disabled={disabled || cancelReason.trim().length < 3}
              onClick={() => {
                if (!window.confirm("Cancel this order? This cannot be undone.")) return;
                void run(
                  "cancel",
                  async () => {
                    const result = await api<{ refund: "none" | "initiated" | "failed" }>(`/admin/orders/${order.id}/cancel`, { method: "POST", body: { reason: cancelReason.trim() } });
                    setCancelReason("");
                    return result.refund === "failed"
                      ? "Order cancelled, but the refund failed. Use the refund form below to retry it."
                      : "Order cancelled" + (result.refund === "initiated" ? " and the refund has started." : ".");
                  },
                  "Could not cancel the order",
                );
              }}
            >
              Cancel order
            </button>
          </div>
        </div>
      )}

      {refundable > 0 && (
        <form onSubmit={submitRefund} className={styles.panel}>
          <h3>Refund</h3>
          <p className={checkout.muted}>Still refundable: {formatInr(refundable)}. Refunds go back to the customer&apos;s original payment method.</p>

          <label className={styles.check}>
            <input type="radio" name="refund-mode" checked={refundMode === "full"} onChange={() => setRefundMode("full")} />
            Refund the full remaining amount ({formatInr(refundable)})
          </label>
          <label className={styles.check}>
            <input type="radio" name="refund-mode" checked={refundMode === "items"} onChange={() => setRefundMode("items")} />
            Refund selected items
          </label>

          {refundMode === "items" && (
            <div className={styles.panel}>
              {order.items.map((item) => (
                <label key={item.id} className={styles.check} style={{ alignItems: "center", justifyContent: "space-between" }}>
                  <span>
                    {item.productName} · Size {item.size} ({formatInr(item.unitPrice)} each)
                  </span>
                  <select
                    className={styles.input}
                    aria-label={`Quantity to refund for ${item.productName}`}
                    value={refundQty[item.id] ?? 0}
                    onChange={(e) => setRefundQty((q) => ({ ...q, [item.id]: Number(e.target.value) }))}
                  >
                    {Array.from({ length: item.qty + 1 }, (_, n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              {order.shippingFee > 0 && (
                <label className={styles.check}>
                  <input type="checkbox" checked={includeShipping} onChange={(e) => setIncludeShipping(e.target.checked)} />
                  Include shipping ({formatInr(order.shippingFee)})
                </label>
              )}
              <strong>Refund amount: {formatInr(itemsRefund)}</strong>
            </div>
          )}

          <div className={styles.field}>
            <label htmlFor="refund-reason">Reason</label>
            <input id="refund-reason" className={styles.input} value={refundReason} onChange={(e) => setRefundReason(e.target.value)} maxLength={500} />
          </div>
          <div>
            <button type="submit" className={checkout.button} disabled={disabled}>
              {busy === "refund" ? "Refunding…" : "Refund"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}