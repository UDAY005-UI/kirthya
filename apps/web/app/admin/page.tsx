import type { Metadata } from "next";
import Link from "next/link";
import ProfileEditor from "../../components/account/ProfileEditor";
import { ApiError } from "../../lib/api-client";
import { serverApi } from "../../lib/api-server";
import { formatInr } from "../../lib/format";
import { barHeights, formatHours, formatPercent, type DashboardStats } from "../../lib/stats";
import adminStyles from "./admin.module.css";
import styles from "./dashboard.module.css";

export const metadata: Metadata = { title: "Dashboard · Admin", robots: { index: false, follow: false } };

const RANGES = [7, 30, 90] as const;
const dayLabel = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const label = (day: string): string => dayLabel.format(new Date(`${day}T00:00:00Z`));

export default async function AdminDashboardPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const requested = Number((await searchParams).days);
  const days = RANGES.find((r) => r === requested) ?? 30;

  let stats: DashboardStats | null = null;
  let error: string | null = null;
  try {
    stats = await serverApi<DashboardStats>("/admin/stats", { query: { days } });
  } catch (err) {
    error = err instanceof ApiError ? err.message : "Could not load the dashboard";
  }

  const heights = stats ? barHeights(stats.orders.perDay.map((d) => d.orders)) : [];

  return (
    <>
      <div className={adminStyles.header}>
        <div>
          <h1 className={adminStyles.title}>Dashboard</h1>
          {stats && (
            <span className={adminStyles.muted}>
              {label(stats.from)} to {label(stats.to)} (Indian time)
            </span>
          )}
        </div>
        <Link href="/account">My account and orders</Link>
      </div>

      <div className={adminStyles.chips}>
        {RANGES.map((r) => (
          <Link key={r} href={r === 30 ? "/admin" : `/admin?days=${r}`} className={`${adminStyles.chip} ${r === days ? adminStyles.chipActive : ""}`}>
            Last {r} days
          </Link>
        ))}
      </div>

      {error && (
        <p role="alert" className={adminStyles.error}>
          {error}
        </p>
      )}

      {stats && (
        <>
          <div className={styles.kpis}>
            <div className={styles.kpi}>
              <span className={styles.kpiLabel}>Paid orders</span>
              <span className={styles.kpiValue}>{stats.orders.total}</span>
              <span className={styles.kpiNote}>{formatInr(stats.orders.revenue)} in sales</span>
            </div>
            <div className={styles.kpi}>
              <span className={styles.kpiLabel}>Payment success rate</span>
              <span className={styles.kpiValue}>{formatPercent(stats.payments.successRate)}</span>
              <span className={styles.kpiNote}>
                {stats.payments.succeeded} of {stats.payments.attempts} payment attempts
              </span>
            </div>
            <div className={styles.kpi}>
              <span className={styles.kpiLabel}>Paid to shipped</span>
              <span className={styles.kpiValue}>{formatHours(stats.fulfilment.medianHoursToShip)}</span>
              <span className={styles.kpiNote}>Typical time (median) for {stats.fulfilment.orders} ready-stock order(s), until the courier picks up</span>
            </div>
            <div className={styles.kpi}>
              <span className={styles.kpiLabel}>Refund rate</span>
              <span className={styles.kpiValue}>{formatPercent(stats.refunds.rate)}</span>
              <span className={styles.kpiNote}>
                {formatInr(stats.refunds.amount)} refunded ({stats.refunds.count}) of {formatInr(stats.refunds.captured)} collected
              </span>
            </div>
          </div>

          <section className={styles.chart} aria-labelledby="orders-per-day">
            <h2 id="orders-per-day">Orders per day</h2>
            <ol className={styles.bars} aria-hidden="true">
              {stats.orders.perDay.map((d, i) => (
                <li key={d.day} className={styles.barCol} title={`${label(d.day)}: ${d.orders} order(s), ${formatInr(d.revenue)}`}>
                  <span className={styles.bar} style={{ height: `${heights[i]}%` }} />
                </li>
              ))}
            </ol>
            <div className={styles.axis} aria-hidden="true">
              <span>{label(stats.from)}</span>
              <span>{label(stats.to)}</span>
            </div>

            <details className={styles.details}>
              <summary>Show as a table</summary>
              <table className={adminStyles.table}>
                <thead>
                  <tr>
                    <th>Day</th>
                    <th>Orders</th>
                    <th>Sales</th>
                  </tr>
                </thead>
                <tbody>
                  {[...stats.orders.perDay].reverse().map((d) => (
                    <tr key={d.day}>
                      <td>{label(d.day)}</td>
                      <td>{d.orders}</td>
                      <td>{formatInr(d.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </section>
        </>
      )}

      <details className={styles.details} style={{ marginTop: 32 }}>
        <summary>Your profile: name, email, mobile number and password</summary>
        <div style={{ marginTop: 12 }}>
          <ProfileEditor />
        </div>
      </details>
    </>
  );
}