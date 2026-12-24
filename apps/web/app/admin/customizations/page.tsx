import { MotionConfig } from "framer-motion";
import * as motion from "framer-motion/client";
import type { Metadata } from "next";
import { Mooli } from "next/font/google";
import Link from "next/link";
import { ApiError } from "../../../lib/api-client";
import { serverApi } from "../../../lib/api-server";
import { STATUS_LABEL, type AdminCustomization } from "../../../lib/customization";
import { formatOrderDate } from "../../../lib/order-status";
import type { Paginated } from "../../../lib/types";

export const metadata: Metadata = { title: "Customizations · Admin", robots: { index: false, follow: false } };

const mooli = Mooli({ subsets: ["latin"], weight: "400", display: "swap" });

const FILTERS = [
  ["PENDING", "Waiting for review"],
  ["APPROVED", "Approved"],
  ["REJECTED", "Not accepted"],
  ["EXPIRED", "Expired"],
  ["all", "All"],
] as const;
const PAGE_SIZE = 20;

const cellCls = "px-4 py-3";
const linkCls = "font-semibold underline underline-offset-4";

function fade(delay: number) {
  return {
    initial: { opacity: 0, y: 16 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.618, delay: delay },
  };
}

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
    <div className="w-full font-[family-name:var(--yaldevi-font)] font-light text-black">
      <MotionConfig reducedMotion="user">
        <motion.div {...fade(0)}>
          <h1 className={`${mooli.className} text-[1.618rem] font-normal leading-tight sm:text-[2.058rem] lg:text-[2.618rem]`}>Customization requests</h1>
          {data && <p className="mt-[10px] text-base text-black/60">{data.total} request(s)</p>}
        </motion.div>

        <div className="mt-[26px] flex flex-wrap gap-[10px]">
          {FILTERS.map(([value, label]) => (
            <Link
              key={value}
              href={href(value)}
              className={`rounded-full px-[26px] py-2 text-sm ${filter === value ? "bg-black font-semibold !text-white" : "bg-white text-black"}`}
            >
              {label}
            </Link>
          ))}
        </div>

        <motion.div className="mt-[42px]" {...fade(0.1)}>
          {error && (
            <p role="alert" className="rounded-lg bg-red-100 px-4 py-3 text-base text-red-800">
              {error}
            </p>
          )}

          {data && data.items.length === 0 && !error && (
            <p className="text-base text-black/60">{filter === "PENDING" ? "Nothing is waiting for review." : "No requests here."}</p>
          )}

          {data && data.items.length > 0 && (
            <div className="overflow-x-auto rounded-2xl border border-black/10 bg-white p-[26px]">
              <table className="w-full min-w-[720px] text-left text-base">
                <thead>
                  <tr className="border-b border-black/10">
                    <th className={cellCls}>Requested</th>
                    <th className={cellCls}>Customer</th>
                    <th className={cellCls}>Product</th>
                    <th className={cellCls}>Request</th>
                    <th className={cellCls}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((c) => {
                    const preview = c.notes.replace(/\s+/g, " ").trim();
                    return (
                      <tr key={c.id} className="border-b border-black/5">
                        <td className={cellCls}>{formatOrderDate(c.createdAt)}</td>
                        <td className={cellCls}>{c.user.name ?? c.user.email}</td>
                        <td className={cellCls}>{c.product.name}</td>
                        <td className={`${cellCls} max-w-[360px]`}>
                          <Link href={`/admin/customizations/${c.id}`} className="underline underline-offset-4">
                            {preview.length > 60 ? `${preview.slice(0, 60)}…` : preview}
                          </Link>
                        </td>
                        <td className={cellCls}>{STATUS_LABEL[c.status]}</td>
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
                <Link href={href(filter, data.page - 1)} className={linkCls}>← Previous</Link>
              ) : (
                <span className="text-black/60">← Previous</span>
              )}
              <span className="text-sm text-black/60">
                Page {data.page} of {data.totalPages}
              </span>
              {data.page < data.totalPages ? (
                <Link href={href(filter, data.page + 1)} className={linkCls}>Next →</Link>
              ) : (
                <span className="text-black/60">Next →</span>
              )}
            </div>
          )}
        </motion.div>
      </MotionConfig>
    </div>
  );
}