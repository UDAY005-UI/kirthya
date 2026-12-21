import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import AdminOrderActions from "../../../../components/admin/AdminOrderActions";
import { StatusBadge } from "../../../../components/checkout/OrderView";
import { ApiError } from "../../../../lib/api-client";
import { serverApi } from "../../../../lib/api-server";
import type { AdminOrderDetail } from "../../../../lib/admin-types";
import { formatInr } from "../../../../lib/format";
import { PAYMENT_STATUS_LABEL, SHIPMENT_STATUS_LABEL, formatOrderDate, snapshotAddressLines } from "../../../../lib/order-status";
import adminStyles from "../../admin.module.css";
import styles from "../orders.module.css";

export const metadata: Metadata = { title: "Order · Admin", robots: { index: false, follow: false } };

const pillFor = (status: string): string =>
  (status === "CAPTURED" || status === "PROCESSED" || status === "DELIVERED" ? styles.pillGood : status === "FAILED" || status === "RTO" ? styles.pillBad : status === "PENDING" ? styles.pillWarn : "") ?? "";

export default async function AdminOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let order: AdminOrderDetail | null = null;
  let error: string | null = null;
  try {
    order = await serverApi<AdminOrderDetail>(`/admin/orders/${encodeURIComponent(id)}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    error = err instanceof ApiError ? err.message : "Could not load this order";
  }

  if (error || !order) {
    return (
      <p role="alert" className={adminStyles.error}>
        {error ?? "Could not load this order"}
      </p>
    );
  }

  const mismatch = order.payments.find((p) => p.errorCode === "AMOUNT_MISMATCH");

  return (
    <>
      <div className={adminStyles.header}>
        <div>
          <h1 className={adminStyles.title}>Order {order.orderNumber}</h1>
          <span className={adminStyles.muted}>Placed {formatOrderDate(order.createdAt)}</span>
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <StatusBadge status={order.status} />
          <Link href="/admin/orders">← All orders</Link>
        </div>
      </div>

      {mismatch && (
        <p className={styles.warning} role="alert">
          A payment of {formatInr(mismatch.amount)} was received that does not match this order ({formatInr(order.total)}). The order was not marked paid and nothing was refunded
          automatically. Check payment {mismatch.rpPaymentId ?? mismatch.rpOrderId} in the Razorpay dashboard.
        </p>
      )}

      <div className={styles.layout}>
        <div className={styles.column}>
          <section className={styles.card}>
            <h2>Items</h2>
            <table className={adminStyles.table}>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Qty</th>
                  <th>Price</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {order.items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      {item.productName}
                      <div className={styles.small}>
                        {item.sku} · Size {item.size}
                        {item.fulfillmentType === "MADE_TO_ORDER" ? " · Made to order" : ""}
                        {item.customizationId ? " · Customized" : ""}
                        {item.returnRequested ? " · Return requested" : ""}
                      </div>
                    </td>
                    <td>{item.qty}</td>
                    <td>{formatInr(item.unitPrice)}</td>
                    <td>{formatInr(item.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className={styles.kv}>
              <span>Subtotal</span>
              <span>{formatInr(order.subtotal)}</span>
            </div>
            <div className={styles.kv}>
              <span>Shipping</span>
              <span>{formatInr(order.shippingFee)}</span>
            </div>
            {order.discount > 0 && (
              <div className={styles.kv}>
                <span>Discount</span>
                <span>−{formatInr(order.discount)}</span>
              </div>
            )}
            <div className={styles.kv} style={{ fontWeight: 700 }}>
              <span>Total</span>
              <span>{formatInr(order.total)}</span>
            </div>
          </section>

          <section className={styles.card}>
            <h2>Payments</h2>
            {order.payments.length === 0 && <p className={styles.small}>No payment attempts yet.</p>}
            {order.payments.map((p) => (
              <div key={p.id} className={styles.card}>
                <div className={styles.kv}>
                  <span>
                    <span className={`${styles.pill} ${pillFor(p.status)}`}>{PAYMENT_STATUS_LABEL[p.status]}</span> {formatInr(p.amount)}
                    {p.method ? ` · ${p.method}` : ""}
                  </span>
                  <span className={styles.small}>{formatOrderDate(p.capturedAt ?? p.createdAt)}</span>
                </div>
                <div className={styles.small}>
                  Razorpay order {p.rpOrderId}
                  {p.rpPaymentId ? ` · payment ${p.rpPaymentId}` : ""}
                </div>
                {p.errorCode && (
                  <div className={styles.errorText}>
                    {p.errorCode}
                    {p.errorReason ? `: ${p.errorReason}` : ""}
                  </div>
                )}
                {p.refunds.map((r) => (
                  <div key={r.id} className={styles.kv}>
                    <span>
                      <span className={`${styles.pill} ${pillFor(r.status)}`}>Refund {r.status.toLowerCase()}</span> {formatInr(r.amount)}
                      {r.reason ? ` · ${r.reason}` : ""}
                    </span>
                    <span className={styles.small}>{formatOrderDate(r.createdAt)}</span>
                  </div>
                ))}
              </div>
            ))}
          </section>

          <section className={styles.card}>
            <h2>Shipments</h2>
            {order.shipments.length === 0 && <p className={styles.small}>Nothing has been booked with the courier yet.</p>}
            {order.shipments.map((s) => (
              <div key={s.id} className={styles.card}>
                <div className={styles.kv}>
                  <span>
                    <span className={`${styles.pill} ${pillFor(s.status)}`}>{SHIPMENT_STATUS_LABEL[s.status]}</span> {s.isReturn ? "Return pickup" : "Delivery"}
                  </span>
                  <span className={styles.small}>{formatOrderDate(s.createdAt)}</span>
                </div>
                <div className={styles.small}>
                  {s.courier ?? "No courier yet"}
                  {s.awb ? ` · AWB ${s.awb}` : ""}
                  {s.edd ? ` · expected ${formatOrderDate(s.edd).split(",")[0]}` : ""}
                  {s.trackingUrl && (
                    <>
                      {" · "}
                      <a href={s.trackingUrl} target="_blank" rel="noopener noreferrer">
                        Track
                      </a>
                    </>
                  )}
                </div>
                {s.lastError && (
                  <div className={styles.errorText}>
                    Attempt {s.attempts} failed: {s.lastError}
                  </div>
                )}
                {s.events.length > 0 && (
                  <ol className={styles.timeline}>
                    {s.events.map((e, i) => (
                      <li key={`${e.occurredAt}-${i}`}>
                        {formatOrderDate(e.occurredAt)} · {e.rawStatus}
                        {e.location ? ` · ${e.location}` : ""}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            ))}
          </section>
        </div>

        <div className={styles.column}>
          <section className={styles.card}>
            <h2>Customer</h2>
            <p>{order.customer.name ?? "No name"}</p>
            <p className={styles.small}>{order.customer.email}</p>
            {order.customer.phone && <p className={styles.small}>{order.customer.phone}</p>}
            <h3>Deliver to</h3>
            {snapshotAddressLines(order.addressSnapshot).map((line) => (
              <p key={line}>{line}</p>
            ))}
          </section>

          <AdminOrderActions order={order} />
        </div>
      </div>
    </>
  );
}