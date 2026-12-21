import type { Metadata } from "next";
import Link from "next/link";
import { ApiError } from "../../../lib/api-client";
import { serverApi } from "../../../lib/api-server";
import { ENTITY_TYPES, describeChanges, entityHref, formatChangeValue, type AuditEntry } from "../../../lib/audit";
import { formatOrderDate } from "../../../lib/order-status";
import type { Paginated } from "../../../lib/types";
import adminStyles from "../admin.module.css";
import styles from "../dashboard.module.css";

export const metadata: Metadata = { title: "Audit log · Admin", robots: { index: false, follow: false } };

type SearchParams = { entityType?: string; entityId?: string; action?: string; page?: string };
const PAGE_SIZE = 30;

export default async function AuditPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const entityType = ENTITY_TYPES.find((t) => t === sp.entityType);
  const entityId = sp.entityId?.trim().slice(0, 100) || undefined;
  const action = sp.action?.trim().slice(0, 50) || undefined;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  function pageHref(next: number): string {
    const params = new URLSearchParams();
    if (entityType) params.set("entityType", entityType);
    if (entityId) params.set("entityId", entityId);
    if (action) params.set("action", action);
    if (next > 1) params.set("page", String(next));
    const qs = params.toString();
    return `/admin/audit${qs ? `?${qs}` : ""}`;
  }

  let data: Paginated<AuditEntry> | null = null;
  let error: string | null = null;
  try {
    data = await serverApi<Paginated<AuditEntry>>("/admin/audit", { query: { entityType, entityId, action, page, limit: PAGE_SIZE } });
  } catch (err) {
    error = err instanceof ApiError ? err.message : "Could not load the audit log";
  }

  const filtered = Boolean(entityType || entityId || action);

  return (
    <>
      <div className={adminStyles.header}>
        <div>
          <h1 className={adminStyles.title}>Audit log</h1>
          <span className={adminStyles.muted}>Who changed prices, flags, stock, orders and refunds{data ? ` · ${data.total} entries` : ""}</span>
        </div>
      </div>

      <form method="get" action="/admin/audit" className={adminStyles.filterBar}>
        <select name="entityType" defaultValue={entityType ?? ""} className={adminStyles.input} aria-label="What changed">
          <option value="">Anything</option>
          {ENTITY_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <input name="action" defaultValue={action ?? ""} placeholder="Action, e.g. order." className={adminStyles.input} aria-label="Action starts with" />
        <input name="entityId" defaultValue={entityId ?? ""} placeholder="Order, product or request id" className={adminStyles.input} aria-label="Id" />
        <button type="submit" className={adminStyles.primaryButton}>
          Apply
        </button>
        {filtered && (
          <Link href="/admin/audit" className={adminStyles.muted}>
            Clear
          </Link>
        )}
      </form>

      {error && (
        <p role="alert" className={adminStyles.error}>
          {error}
        </p>
      )}

      {data && data.items.length === 0 && !error && <p className={adminStyles.empty}>No entries match these filters.</p>}

      {data && data.items.length > 0 && (
        <div className={adminStyles.tableWrap}>
          <table className={adminStyles.table}>
            <thead>
              <tr>
                <th>When</th>
                <th>Who</th>
                <th>Action</th>
                <th>What</th>
                <th>Changes</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((entry) => {
                const changes = describeChanges(entry.before, entry.after);
                const href = entityHref(entry.entityType, entry.entityId);
                return (
                  <tr key={entry.id}>
                    <td>{formatOrderDate(entry.createdAt)}</td>
                    <td>{entry.actor ? (entry.actor.name ?? entry.actor.email) : "System"}</td>
                    <td>
                      <code>{entry.action}</code>
                    </td>
                    <td>
                      {entry.entityType}
                      <div className={adminStyles.muted}>{href ? <Link href={href}>{entry.entityId}</Link> : entry.entityId}</div>
                    </td>
                    <td style={{ maxWidth: 420 }}>
                      {changes.length === 0 ? (
                        "—"
                      ) : (
                        <details>
                          <summary>{changes.length} change(s)</summary>
                          <ul className={styles.changes}>
                            {changes.map((c) => (
                              <li key={c.path}>
                                <code>{c.path}</code>: {formatChangeValue(c.path, c.from)} → {formatChangeValue(c.path, c.to)}
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {data && data.totalPages > 1 && (
        <div className={adminStyles.pager}>
          {data.page > 1 ? <Link href={pageHref(data.page - 1)}>← Newer</Link> : <span className={adminStyles.muted}>← Newer</span>}
          <span className={adminStyles.muted}>
            Page {data.page} of {data.totalPages}
          </span>
          {data.page < data.totalPages ? <Link href={pageHref(data.page + 1)}>Older →</Link> : <span className={adminStyles.muted}>Older →</span>}
        </div>
      )}
    </>
  );
}