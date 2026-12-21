"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError } from "../../lib/api-client";
import { formatInr } from "../../lib/format";
import { useApi } from "../../lib/queries";
import checkout from "../checkout/checkout.module.css";
import styles from "../orders/orders.module.css";

interface Props {
  id: string;
  listedFrom?: number;
  customizationFee?: number;
}

type Message = { tone: "info" | "error"; text: string };

export default function CustomizationReview({ id, listedFrom, customizationFee }: Props) {
  const api = useApi();
  const router = useRouter();

  const [price, setPrice] = useState("");
  const [leadTime, setLeadTime] = useState("");
  const [validity, setValidity] = useState("48");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);
  const [message, setMessage] = useState<Message | null>(null);

  const fail = (text: string): void => setMessage({ tone: "error", text });
  const messageOf = (err: unknown, fallback: string): string => (err instanceof ApiError ? err.message : fallback);

  async function approve(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setMessage(null);

    const rupees = Number(price);
    const days = Number(leadTime);
    const hours = Number(validity);
    if (!(rupees > 0)) return fail("Enter the price for the customer.");
    if (!Number.isInteger(days) || days < 1 || days > 365) return fail("Enter how many days it takes to make (1 to 365).");
    if (!Number.isInteger(hours) || hours < 1 || hours > 72) return fail("The price can stay open for 1 to 72 hours.");

    const paise = Math.round(rupees * 100);
    if (!window.confirm(`Approve at ${formatInr(paise)} and email the customer? They can buy it for ${hours} hours.`)) return;

    setBusy("approve");
    try {
      await api(`/admin/customizations/${id}/approve`, {
        method: "POST",
        body: { finalPrice: paise, leadTime: days, validityHours: hours, ...(note.trim() ? { adminNotes: note.trim() } : {}) },
      });
      router.refresh();
    } catch (err) {
      fail(messageOf(err, "Could not approve the request"));
    } finally {
      setBusy(null);
    }
  }

  async function reject(): Promise<void> {
    setMessage(null);
    if (reason.trim().length < 3) return fail("Give the customer a short reason.");
    if (!window.confirm("Reject this request and email the customer?")) return;

    setBusy("reject");
    try {
      await api(`/admin/customizations/${id}/reject`, { method: "POST", body: { reason: reason.trim() } });
      router.refresh();
    } catch (err) {
      fail(messageOf(err, "Could not reject the request"));
    } finally {
      setBusy(null);
    }
  }

  const disabled = busy !== null;

  return (
    <section className={styles.panel} aria-label="Review request">
      <h3>Review</h3>

      {message && (
        <p role={message.tone === "error" ? "alert" : "status"} className={message.tone === "error" ? checkout.error : checkout.info}>
          {message.text}
        </p>
      )}

      <form onSubmit={approve} className={styles.panel} style={{ border: 0, padding: 0 }}>
        <p className={checkout.muted}>
          The price you enter is the full price for one piece and replaces the listed price.
          {listedFrom !== undefined && ` Listed from ${formatInr(listedFrom)}.`}
          {customizationFee ? ` Standard customization fee ${formatInr(customizationFee)}.` : ""}
        </p>

        <div className={styles.field}>
          <label htmlFor="cust-price">Price for the customer (₹)</label>
          <input id="cust-price" type="number" min={1} step="any" className={styles.input} value={price} onChange={(e) => setPrice(e.target.value)} />
        </div>
        <div className={styles.field}>
          <label htmlFor="cust-days">Time to make (days)</label>
          <input id="cust-days" type="number" min={1} max={365} step={1} className={styles.input} value={leadTime} onChange={(e) => setLeadTime(e.target.value)} />
        </div>
        <div className={styles.field}>
          <label htmlFor="cust-hours">Keep the price open for (hours)</label>
          <input id="cust-hours" type="number" min={1} max={72} step={1} className={styles.input} value={validity} onChange={(e) => setValidity(e.target.value)} />
        </div>
        <div className={styles.field}>
          <label htmlFor="cust-note">Note for the customer (optional, shown in their email and account)</label>
          <textarea id="cust-note" rows={3} maxLength={2000} className={styles.input} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <div>
          <button type="submit" className={checkout.button} disabled={disabled}>
            {busy === "approve" ? "Approving…" : "Approve and email customer"}
          </button>
        </div>
      </form>

      <div className={styles.panel}>
        <h3>Or reject</h3>
        <div className={styles.field}>
          <label htmlFor="cust-reason">Reason (the customer is told)</label>
          <input id="cust-reason" className={styles.input} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <div>
          <button type="button" className={`${checkout.button} ${styles.danger}`} disabled={disabled} onClick={() => void reject()}>
            {busy === "reject" ? "Rejecting…" : "Reject request"}
          </button>
        </div>
      </div>
    </section>
  );
}