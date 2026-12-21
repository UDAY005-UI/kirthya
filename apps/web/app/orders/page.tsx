import type { OrderSummary } from "@repo/shared";
import type { Metadata } from "next";
import Link from "next/link";
import styles from "../../components/checkout/checkout.module.css";
import { StatusBadge } from "../../components/checkout/OrderView";
import { ApiError } from "../../lib/api-client";
import { serverApi } from "../../lib/api-server";
import { formatInr } from "../../lib/format";
import { formatOrderDate } from "../../lib/order-status";
import type { Paginated } from "../../lib/types";

export const metadata: Metadata = {
  title: "Your orders · Kirthya",
  robots: { index: false, follow: false },
};

const PAGE_SIZE = 10;

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const page = Math.max(1, Number.parseInt((await searchParams).page ?? "1", 10) || 1);

  let data: Paginated<OrderSummary> | null = null;
  let error: string | null = null;
  try {
    data = await serverApi<Paginated<OrderSummary>>("/orders", { query: { page, limit: PAGE_SIZE } });
  } catch (err) {
    error = err instanceof ApiError ? err.message : "Could not load your orders";
  }

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Your orders</h1>

      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}

      {data && data.items.length === 0 && (
        <p className={styles.empty}>
          You have not placed any orders yet. <Link href="/">Start shopping</Link>
        </p>
      )}

      {data && data.items.length > 0 && (
        <ul className={styles.orderList}>
          {data.items.map((order) => (
            <li key={order.id} className={styles.orderRow}>
              <div>
                <strong>{order.orderNumber}</strong>
                <div className={styles.muted}>{formatOrderDate(order.createdAt)}</div>
              </div>
              <StatusBadge status={order.status} />
              <strong>{formatInr(order.total)}</strong>
              <Link href={`/orders/${order.id}`}>View</Link>
            </li>
          ))}
        </ul>
      )}

      {data && data.totalPages > 1 && (
        <div className={styles.pager}>
          {data.page > 1 ? <Link href={`/orders?page=${data.page - 1}`}>← Newer</Link> : <span className={styles.muted}>← Newer</span>}
          <span className={styles.muted}>
            Page {data.page} of {data.totalPages}
          </span>
          {data.page < data.totalPages ? <Link href={`/orders?page=${data.page + 1}`}>Older →</Link> : <span className={styles.muted}>Older →</span>}
        </div>
      )}
    </main>
  );
}