import type { Metadata } from "next";
import Link from "next/link";
import RetryShipmentButton from "../../../components/admin/RetryShipmentButton";
import { ApiError } from "../../../lib/api-client";
import { serverApi } from "../../../lib/api-server";
import type { PendingShipment } from "../../../lib/admin-types";
import { formatInr } from "../../../lib/format";
import { SHIPMENT_STATUS_LABEL, formatOrderDate } from "../../../lib/order-status";
import styles from "../admin.module.css";

export const metadata: Metadata = { title: "Shipping · Admin", robots: { index: false, follow: false } };

const LOW_WALLET_INR = 500;

export default async function AdminShippingPage() {
  const [pendingResult, walletResult] = await Promise.allSettled([
    serverApi<PendingShipment[]>("/admin/shipments/pending"),
    serverApi<{ balanceInr: number }>("/admin/shipping/wallet"),
  ]);

  const pending = pendingResult.status === "fulfilled" ? pendingResult.value : null;
  const balance = walletResult.status === "fulfilled" ? walletResult.value.balanceInr : null;
  const pendingError = pendingResult.status === "rejected" ? (pendingResult.reason instanceof ApiError ? pendingResult.reason.message : "Could not load shipments") : null;
  const walletLow = balance !== null && balance < LOW_WALLET_INR;

  return (
    <>
      <div className={styles.header}>
        <h1 className={styles.title}>Shipping</h1>
        <span className={styles.muted}>{balance !== null ? `Shiprocket wallet: ${formatInr(Math.round(balance * 100))}` : "Wallet balance unavailable"}</span>
      </div>

      {walletLow && (
        <p role="alert" className={styles.error} style={{ marginBottom: 16 }}>
          The Shiprocket wallet is low. Shipments fail with an empty wallet, so recharge it in the Shiprocket panel.
        </p>
      )}

      <h2>Waiting to be booked</h2>
      <p className={styles.muted}>Paid orders (or return pickups) that are not booked with the courier yet. The system keeps retrying; this is the manual retry.</p>

      {pendingError && (
        <p role="alert" className={styles.error}>
          {pendingError}
        </p>
      )}

      {pending && pending.length === 0 && <p className={styles.empty}>Nothing is waiting. Every shipment is booked.</p>}

      {pending && pending.length > 0 && (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Order</th>
                <th>Type</th>
                <th>Status</th>
                <th>Attempts</th>
                <th>Last error</th>
                <th>Waiting since</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {pending.map((s) => (
                <tr key={s.id}>
                  <td>
                    <Link href={`/admin/orders/${s.orderId}`}>{s.order.orderNumber}</Link>
                  </td>
                  <td>{s.isReturn ? "Return pickup" : "Delivery"}</td>
                  <td>{SHIPMENT_STATUS_LABEL[s.status]}</td>
                  <td>{s.attempts}</td>
                  <td style={{ maxWidth: 320 }}>{s.lastError ?? "—"}</td>
                  <td>{formatOrderDate(s.createdAt)}</td>
                  <td>
                    <RetryShipmentButton orderId={s.orderId} isReturn={s.isReturn} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}