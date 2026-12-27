import { MotionConfig } from "framer-motion";
import * as motion from "framer-motion/client";
import type { Metadata } from "next";
import { Mooli } from "next/font/google";
import Link from "next/link";
import type { ReactNode } from "react";
import ProfileEditor from "../../components/account/ProfileEditor";
import { ApiError } from "../../lib/api-client";
import { serverApi } from "../../lib/api-server";
import { formatInr } from "../../lib/format";
import { barHeights, formatHours, formatPercent } from "../../lib/stats";
import type { DashboardStats } from "../../lib/stats";

export const metadata: Metadata = {
  title: "Dashboard · Admin",
  robots: { index: false, follow: false },
};

const mooli = Mooli({ subsets: ["latin"], weight: "400", display: "swap" });

const RANGES = [7, 30, 90];

const headingCls = `${mooli.className} text-[1.272rem] font-normal sm:text-[1.618rem]`;
const cardCls = "rounded-2xl border border-black/10 bg-white";
const cellCls = "px-4 py-3";

const dayFormat = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

function formatDay(day: string) {
  return dayFormat.format(new Date(`${day}T00:00:00Z`));
}

function fade(delay: number) {
  return {
    initial: { opacity: 0, y: 16 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.618, delay: delay },
  };
}

function StatCard({ title, value, note }: { title: string; value: ReactNode; note: ReactNode }) {
  return (
    <motion.div whileHover={{ y: -6 }} className={`${cardCls} flex flex-col gap-[10px] p-[26px] transition-colors hover:border-black`}>
      <span className={`${mooli.className} text-lg`}>{title}</span>
      <span className="text-3xl font-semibold">{value}</span>
      <span className="text-sm text-black/60">{note}</span>
    </motion.div>
  );
}

type Props = {
  searchParams: Promise<{ days?: string }>;
};

export default async function AdminDashboardPage({ searchParams }: Props) {
  const params = await searchParams;
  const requested = Number(params.days);
  const days = RANGES.includes(requested) ? requested : 30;

  let stats: DashboardStats | null = null;
  let error = "";
  try {
    stats = await serverApi<DashboardStats>("/admin/stats", { query: { days: days } });
  } catch (err) {
    error = err instanceof ApiError ? err.message : "Could not load the dashboard";
  }

  const heights = stats ? barHeights(stats.orders.perDay.map((d) => d.orders)) : [];
  const noOrders = stats ? stats.orders.perDay.every((d) => d.orders === 0) : false;

  return (
    <div className="w-full font-[family-name:var(--yaldevi-font)] font-light text-black">
      <MotionConfig reducedMotion="user">
        <motion.div className="flex flex-wrap items-end justify-between gap-[16px]" {...fade(0)}>
          <div>
            <h1 className={`${mooli.className} text-[1.618rem] font-normal leading-tight sm:text-[2.058rem] lg:text-[2.618rem]`}>Dashboard</h1>
            {stats && (
              <p className="mt-[10px] text-base text-black/60">
                {formatDay(stats.from)} to {formatDay(stats.to)} (Indian time)
              </p>
            )}
          </div>
          <Link href="/account" className="text-base font-semibold underline underline-offset-4">
            My account and orders
          </Link>
        </motion.div>

        <div className="mt-[26px] flex flex-wrap gap-[10px]">
          {RANGES.map((range, index) => (
            <motion.div
              key={range}
              {...fade(0.1 + index * 0.08)}
              whileHover={{ y: -4, transition: { duration: 0.2 } }}
              whileTap={{ scale: 0.94, transition: { duration: 0.1 } }}
            >
              <Link
                href={range === 30 ? "/admin" : `/admin?days=${range}`}
                className={`block rounded-full px-[26px] py-2 text-sm font-semibold transition-colors duration-300 ${
                  range === days ? "bg-black !text-white" : "bg-white text-black hover:bg-black/5"
                }`}
              >
                Last {range} days
              </Link>
            </motion.div>
          ))}
        </div>

        {error && (
          <p role="alert" className="mt-[26px] rounded-lg bg-red-100 px-4 py-3 text-base text-red-800">
            {error}
          </p>
        )}

        {stats && (
          <>
            <motion.div className="mt-[42px] grid gap-[16px] sm:grid-cols-3" {...fade(0.2)}>
              <StatCard title="Paid orders" value={stats.orders.total} note={`${formatInr(stats.orders.revenue)} in sales`} />
              <StatCard
                title="Payment success rate"
                value={formatPercent(stats.payments.successRate)}
                note={`${stats.payments.succeeded} of ${stats.payments.attempts} payment attempts`}
              />
              <StatCard
                title="Paid to shipped"
                value={formatHours(stats.fulfilment.medianHoursToShip)}
                note={`Typical time (median) for ${stats.fulfilment.orders} ready-stock order(s), until the courier picks up`}
              />
            </motion.div>

            <motion.section aria-labelledby="orders-per-day" className={`${cardCls} mt-[68px] p-[26px]`} {...fade(0.3)}>
              <h2 id="orders-per-day" className={headingCls}>
                Orders per day
              </h2>

              {noOrders && <p className="mt-[10px] text-base text-black/60">No orders in this period.</p>}

              <ol className="mt-[26px] flex h-40 list-none items-end gap-[2px] border-b border-black/20 p-0" aria-hidden="true">
                {stats.orders.perDay.map((d, i) => (
                  <li key={d.day} className="flex h-full flex-1 items-end" title={`${formatDay(d.day)}: ${d.orders} order(s), ${formatInr(d.revenue)}`}>
                    <motion.span
                      className="min-h-[4px] w-full origin-bottom rounded-t bg-black"
                      style={{ height: `${heights[i]}%` }}
                      initial={{ scaleY: 0 }}
                      animate={{ scaleY: 1 }}
                      transition={{ duration: 0.6, delay: 0.4 + i * 0.01 }}
                    />
                  </li>
                ))}
              </ol>
              <div className="mt-[10px] flex justify-between text-sm text-black/60" aria-hidden="true">
                <span>{formatDay(stats.from)}</span>
                <span>{formatDay(stats.to)}</span>
              </div>

              <div className="mt-[26px] overflow-x-auto">
                <table className="w-full text-left text-base">
                  <thead>
                    <tr className="border-b border-black/10">
                      <th className={cellCls}>Day</th>
                      <th className={cellCls}>Orders</th>
                      <th className={cellCls}>Sales</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.orders.perDay
                      .slice()
                      .reverse()
                      .map((d) => (
                        <tr key={d.day} className="border-b border-black/5">
                          <td className={cellCls}>{formatDay(d.day)}</td>
                          <td className={cellCls}>{d.orders}</td>
                          <td className={cellCls}>{formatInr(d.revenue)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </motion.section>
          </>
        )}

        <motion.section aria-labelledby="profile-heading" className="mt-[68px]" {...fade(0.4)}>
          <h2 id="profile-heading" className={headingCls}>
            Your profile
          </h2>
          <div className={`${cardCls} mt-[26px] p-[26px]`}>
            <ProfileEditor />
          </div>
        </motion.section>
      </MotionConfig>
    </div>
  );
}