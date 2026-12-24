import { MotionConfig } from "framer-motion";
import * as motion from "framer-motion/client";
import type { Metadata } from "next";
import { Mooli } from "next/font/google";
import Link from "next/link";
import { ApiError } from "../../../lib/api-client";
import { serverApi } from "../../../lib/api-server";
import { ENTITY_TYPES, describeChanges, entityHref, formatChangeValue, type AuditEntry } from "../../../lib/audit";
import { formatOrderDate } from "../../../lib/order-status";
import type { Paginated } from "../../../lib/types";

export const metadata: Metadata = { title: "Audit log · Admin", robots: { index: false, follow: false } };

const mooli = Mooli({ subsets: ["latin"], weight: "400", display: "swap" });

type SearchParams = { entityType?: string; entityId?: string; action?: string; page?: string };
const PAGE_SIZE = 30;

const cellCls = "px-4 py-3 align-top";
const inputCls = "rounded-full border border-black/10 bg-white px-4 py-2 text-base";
const linkCls = "font-semibold underline underline-offset-4";

const chevronStyle = {
  backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='none' stroke='black' stroke-width='2'%3E%3Cpath d='M5 8l5 5 5-5'/%3E%3C/svg%3E")`,
  backgroundPosition: "right 16px center",
  backgroundSize: "16px",
};

function fade(delay: number) {
  return {
    initial: { opacity: 0, y: 16 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.618, delay: delay },
  };
}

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
    <div className="w-full font-[family-name:var(--yaldevi-font)] font-light text-black">
      <MotionConfig reducedMotion="user">
        <motion.div {...fade(0)}>
          <h1 className={`${mooli.className} text-[1.618rem] font-normal leading-tight sm:text-[2.058rem] lg:text-[2.618rem]`}>Audit log</h1>
          <p className="mt-[10px] text-base text-black/60">Who changed prices, flags, stock, orders and refunds{data ? ` · ${data.total} entries` : ""}</p>
        </motion.div>

        <motion.section className="mt-[42px] rounded-2xl border border-black/10 bg-white p-[26px]" {...fade(0.1)}>
          <form key={`${entityType}-${action}-${entityId}`} method="get" action="/admin/audit" className="flex flex-wrap items-center gap-[10px]">
            <select
              name="entityType"
              defaultValue={entityType ?? ""}
              className={`${inputCls} appearance-none bg-no-repeat pr-12`}
              style={chevronStyle}
              aria-label="What changed"
            >
              <option value="">Anything</option>
              {ENTITY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <input name="action" defaultValue={action ?? ""} placeholder="Action, e.g. order." className={`${inputCls} min-w-0 flex-1 basis-48`} aria-label="Action starts with" />
            <input name="entityId" defaultValue={entityId ?? ""} placeholder="Order, product or request id" className={`${inputCls} min-w-0 flex-1 basis-60`} aria-label="Id" />
            <button type="submit" className="rounded-full bg-black px-[26px] py-2 text-sm font-semibold text-white">
              Apply
            </button>
            {filtered && (
              <Link href="/admin/audit" className={`${linkCls} text-base`}>
                Clear
              </Link>
            )}
          </form>

          {error && (
            <p role="alert" className="mt-[26px] rounded-lg bg-red-100 px-4 py-3 text-base text-red-800">
              {error}
            </p>
          )}

          {data && data.items.length === 0 && !error && <p className="mt-[26px] text-base text-black/60">No entries match these filters.</p>}

          {data && data.items.length > 0 && (
            <div className="mt-[26px] overflow-x-auto">
              <table className="w-full min-w-[800px] text-left text-base">
                <thead>
                  <tr className="border-b border-black/10">
                    <th className={cellCls}>When</th>
                    <th className={cellCls}>Who</th>
                    <th className={cellCls}>Action</th>
                    <th className={cellCls}>What</th>
                    <th className={cellCls}>Changes</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((entry) => {
                    const changes = describeChanges(entry.before, entry.after);
                    const href = entityHref(entry.entityType, entry.entityId);
                    return (
                      <tr key={entry.id} className="border-b border-black/5">
                        <td className={cellCls}>{formatOrderDate(entry.createdAt)}</td>
                        <td className={cellCls}>{entry.actor ? (entry.actor.name ?? entry.actor.email) : "System"}</td>
                        <td className={cellCls}>
                          <code className="text-sm">{entry.action}</code>
                        </td>
                        <td className={cellCls}>
                          {entry.entityType}
                          <div className="break-all text-sm text-black/60">
                            {href ? (
                              <Link href={href} className="underline underline-offset-4">
                                {entry.entityId}
                              </Link>
                            ) : (
                              entry.entityId
                            )}
                          </div>
                        </td>
                        <td className={`${cellCls} max-w-[420px]`}>
                          {changes.length === 0 ? (
                            "—"
                          ) : (
                            <details>
                              <summary className="cursor-pointer">{changes.length} change(s)</summary>
                              <ul className="mt-[10px] flex list-none flex-col gap-[10px] break-words p-0 text-sm">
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
            <div className="mt-[26px] flex flex-wrap items-center justify-between gap-[16px] text-base">
              {data.page > 1 ? (
                <Link href={pageHref(data.page - 1)} className={linkCls}>← Newer</Link>
              ) : (
                <span className="text-black/60">← Newer</span>
              )}
              <span className="text-sm text-black/60">
                Page {data.page} of {data.totalPages}
              </span>
              {data.page < data.totalPages ? (
                <Link href={pageHref(data.page + 1)} className={linkCls}>Older →</Link>
              ) : (
                <span className="text-black/60">Older →</span>
              )}
            </div>
          )}
        </motion.section>
      </MotionConfig>
    </div>
  );
}