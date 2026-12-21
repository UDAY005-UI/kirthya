import type { Metadata } from "next";
import Link from "next/link";
import { ApiError } from "../../../lib/api-client";
import { serverApi } from "../../../lib/api-server";
import { STATUS_LABEL, type AdminCustomization } from "../../../lib/customization";
import { formatOrderDate } from "../../../lib/order-status";
import type { Paginated } from "../../../lib/types";
import styles from "../admin.module.css";

export const metadata: Metadata = { title: "Customizations · Admin", robots: { index: false, follow: false } };

const FILTERS = [
  ["PENDING", "Waiting for review"],
  ["APPROVED", "Approved"],
  ["REJECTED", "Not accepted"],
  ["EXPIRED", "Expired"],
  ["all", "All"],
] as const;
const PAGE_SIZE = 20;

type SearchParams = { status?: string; page?: string };

export default async function AdminCustomizationsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const filter = FILTERS.find(([value]) => value === sp.status)?.[0] ?? "PENDING";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  const href = (status: string, pageNo = 1): string => `/admin/customizations?status=${status}${pageNo > 1 ? `&page=${pageNo}` : ""}`;

  let data: Paginated<AdminCustomization> | null = null;
  let error: string | null = null;
  try {
    data = await serverApi<Paginated<AdminCustomization>>("/admin/customizations", {
      query: { status: filter === "all" ? undefined : filter, page, limit: PAGE_SIZE },
    });
  } catch (err) {
    error = err instanceof ApiError ? err.message : "Could not load requests";
  }

  return (
    <>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Customization requests</h1>
          {data && <span className={styles.muted}>{data.total} request(s)</span>}
        </div>
      </div>

      <div className={styles.chips}>
        {FILTERS.map(([value, label]) => (
          <Link key={value} href={href(value)} className={`${styles.chip} ${filter === value ? styles.chipActive : ""}`}>
            {label}
          </Link>
        ))}
      </div>

      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}

      {data && data.items.length === 0 && !error && <p className={styles.empty}>{filter === "PENDING" ? "Nothing is waiting for review." : "No requests here."}</p>}

      {data && data.items.length > 0 && (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Requested</th>
                <th>Customer</th>
                <th>Product</th>
                <th>Request</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((c) => {
                const preview = c.notes.replace(/\s+/g, " ").trim();
                return (
                  <tr key={c.id}>
                    <td>{formatOrderDate(c.createdAt)}</td>
                    <td>{c.user.name ?? c.user.email}</td>
                    <td>{c.product.name}</td>
                    <td style={{ maxWidth: 360 }}>
                      <Link href={`/admin/customizations/${c.id}`}>{preview.length > 60 ? `${preview.slice(0, 60)}…` : preview}</Link>
                    </td>
                    <td>{STATUS_LABEL[c.status]}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {data && data.totalPages > 1 && (
        <div className={styles.pager}>
          {data.page > 1 ? <Link href={href(filter, data.page - 1)}>← Previous</Link> : <span className={styles.muted}>← Previous</span>}
          <span className={styles.muted}>
            Page {data.page} of {data.totalPages}
          </span>
          {data.page < data.totalPages ? <Link href={href(filter, data.page + 1)}>Next →</Link> : <span className={styles.muted}>Next →</span>}
        </div>
      )}
    </>
  );
}