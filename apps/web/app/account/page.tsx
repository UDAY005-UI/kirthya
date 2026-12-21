import { auth } from "@clerk/nextjs/server";
import type { OrderSummary } from "@repo/shared";
import type { Metadata } from "next";
import Link from "next/link";
import ProfileEditor from "../../components/account/ProfileEditor";
import styles from "../../components/account/account.module.css";
import { StatusBadge } from "../../components/checkout/OrderView";
import checkout from "../../components/checkout/checkout.module.css";
import { serverApi } from "../../lib/api-server";
import { formatInr } from "../../lib/format";
import { formatOrderDate } from "../../lib/order-status";
import type { Profile } from "../../lib/profile";
import type { Paginated } from "../../lib/types";

export const metadata: Metadata = {
  title: "My account · Kirthya",
  robots: { index: false, follow: false },
};

const LINKS = [
  { href: "/orders", title: "My orders", text: "Track orders, download invoices, cancel or return" },
  { href: "/account/addresses", title: "Saved addresses", text: "Add, edit or delete delivery addresses" },
  { href: "/account/customizations", title: "Customization requests", text: "Your quotes, and what is waiting for approval" },
] as const;

export default async function AccountPage() {
  const [{ sessionClaims }, profile, orders] = await Promise.all([
    auth(),
    serverApi<Profile>("/me").catch(() => null),
    serverApi<Paginated<OrderSummary>>("/orders", { query: { page: 1, limit: 5 } }).catch(() => null),
  ]);
  const isAdmin = ((sessionClaims?.metadata as { role?: string } | undefined)?.role ?? "").toLowerCase() === "admin";

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>{profile?.name ? `Hello, ${profile.name}` : "My account"}</h1>

      {profile && !profile.phone && (
        <p className={styles.notice} role="status">
          Add your mobile number below. You need it to place an order.
        </p>
      )}

      <ul className={styles.links}>
        {LINKS.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className={styles.link}>
              <span className={styles.linkTitle}>{l.title}</span>
              <span className={styles.muted}>{l.text}</span>
            </Link>
          </li>
        ))}
        {isAdmin && (
          <li>
            <Link href="/admin" className={styles.link}>
              <span className={styles.linkTitle}>Admin dashboard</span>
              <span className={styles.muted}>Products, orders, customizations and shipping</span>
            </Link>
          </li>
        )}
      </ul>

      <section id="profile" className={styles.section} aria-labelledby="profile-heading">
        <h2 id="profile-heading">Your details</h2>
        <ProfileEditor />
      </section>

      <section className={styles.section} aria-labelledby="orders-heading">
        <h2 id="orders-heading">Recent orders</h2>

        {orders === null && <p className={styles.muted}>We could not load your orders right now.</p>}

        {orders && orders.items.length === 0 && (
          <p className={styles.muted}>
            You have not placed any orders yet. <Link href="/">Start shopping</Link>
          </p>
        )}

        {orders && orders.items.length > 0 && (
          <>
            <ul className={checkout.orderList}>
              {orders.items.map((order) => (
                <li key={order.id} className={checkout.orderRow}>
                  <div>
                    <strong>{order.orderNumber}</strong>
                    <div className={checkout.muted}>{formatOrderDate(order.createdAt)}</div>
                  </div>
                  <StatusBadge status={order.status} />
                  <strong>{formatInr(order.total)}</strong>
                  <Link href={`/orders/${order.id}`}>View</Link>
                </li>
              ))}
            </ul>
            {orders.total > orders.items.length && <Link href="/orders">View all {orders.total} orders →</Link>}
          </>
        )}
      </section>
    </main>
  );
}