import { ORDER_STATUSES, PAYMENT_STATUSES, SHIPMENT_STATUSES } from "@repo/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { StatusBadge } from "../../../components/checkout/OrderView";
import { ApiError } from "../../../lib/api-client";
import { serverApi } from "../../../lib/api-server";
import type { AdminOrderSummary } from "../../../lib/admin-types";
import { formatInr } from "../../../lib/format";
import { ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL, SHIPMENT_STATUS_LABEL, formatOrderDate } from "../../../lib/order-status";
import type { Paginated } from "../../../lib/types";
import styles from "../admin.module.css";

export const metadata: Metadata = { title: "Orders · Admin", robots: { index: false, follow: false } };

type SearchParams = { q?: string; status?: string; payment?: string; shipment?: string; page?: string };
const PAGE_SIZE = 20;

const pick = <T extends string>(value: string | undefined, allowed: readonly T[]): T | undefined => (allowed.includes(value as T) ? (value as T) : undefined);

export default async function AdminOrdersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const q = sp.q?.trim().slice(0, 100) || undefined;
  const status = pick(sp.status, ORDER_STATUSES);
  const payment = pick(sp.payment, PAYMENT_STATUSES);
  const shipment = pick(sp.shipment, SHIPMENT_STATUSES);
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  function pageHref(next: number): string {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    if (payment) params.set("payment", payment);
    if (shipment) params.set("shipment", shipment);
    if (next > 1) params.set("page", String(next));
    const qs = params.toString();
    return `/admin/orders${qs ? `?${qs}` : ""}`;
  }

  let data: Paginated<AdminOrderSummary> | null = null;
  let error: string | null = null;
  try {
    data = await serverApi<Paginated<AdminOrderSummary>>("/admin/orders", { query: { q, status, payment, shipment, page, limit: PAGE_SIZE } });
  } catch (err) {
    error = err instanceof ApiError ? err.message : "Could not load orders";
  }

  const filtered = Boolean(q || status || payment || shipment);

  return (
    <>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Orders</h1>
          {data && <span className={styles.muted}>{data.total} order(s)</span>}
        </div>
      </div>

      <form method="get" action="/admin/orders" className={styles.filterBar}>
        <input type="search" name="q" defaultValue={q ?? ""} placeholder="Order number or email" className={styles.input} />
        <select name="status" defaultValue={status ?? ""} className={styles.input} aria-label="Order status">
          <option value="">All order statuses</option>
          {ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {ORDER_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <select name="payment" defaultValue={payment ?? ""} className={styles.input} aria-label="Payment status">
          <option value="">Any payment</option>
          {PAYMENT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {PAYMENT_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <select name="shipment" defaultValue={shipment ?? ""} className={styles.input} aria-label="Shipment status">
          <option value="">Any shipment</option>
          {SHIPMENT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {SHIPMENT_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <button type="submit" className={styles.primaryButton}>
          Apply
        </button>
        {filtered && (
          <Link href="/admin/orders" className={styles.muted}>
            Clear
          </Link>
        )}
      </form>

      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}

      {data && data.items.length === 0 && !error && <p className={styles.empty}>No orders match these filters.</p>}

      {data && data.items.length > 0 && (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Order</th>
                <th>Placed</th>
                <th>Customer</th>
                <th>Total</th>
                <th>Status</th>
                <th>Payment</th>
                <th>Shipment</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((o) => (
                <tr key={o.id}>
                  <td>
                    <Link href={`/admin/orders/${o.id}`}>{o.orderNumber}</Link>
                  </td>
                  <td>{formatOrderDate(o.createdAt)}</td>
                  <td>{o.customer.name ?? o.customer.email}</td>
                  <td>{formatInr(o.total)}</td>
                  <td>
                    <StatusBadge status={o.status} />
                  </td>
                  <td>{o.paymentStatus ? PAYMENT_STATUS_LABEL[o.paymentStatus] : "—"}</td>
                  <td>{o.shipmentStatus ? SHIPMENT_STATUS_LABEL[o.shipmentStatus] : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && data.totalPages > 1 && (
        <div className={styles.pager}>
          {data.page > 1 ? <Link href={pageHref(data.page - 1)}>← Newer</Link> : <span className={styles.muted}>← Newer</span>}
          <span className={styles.muted}>
            Page {data.page} of {data.totalPages}
          </span>
          {data.page < data.totalPages ? <Link href={pageHref(data.page + 1)}>Older →</Link> : <span className={styles.muted}>Older →</span>}
        </div>
      )}
    </>
  );
}