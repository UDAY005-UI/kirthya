import { auth } from "@clerk/nextjs/server";
import type { OrderSummary } from "@repo/shared";
import { MotionConfig } from "framer-motion";
import * as motion from "framer-motion/client";
import type { Metadata } from "next";
import { Mooli } from "next/font/google";
import Link from "next/link";
import ProfileEditor from "../../components/account/ProfileEditor";
import { StatusBadge } from "../../components/checkout/OrderView";
import Navbar from "../../components/layout/Navbar";
import { serverApi } from "../../lib/api-server";
import { formatInr } from "../../lib/format";
import { formatOrderDate } from "../../lib/order-status";
import type { Profile } from "../../lib/profile";
import type { Paginated } from "../../lib/types";

export const metadata: Metadata = {
  title: "My account · Kirthya",
  robots: { index: false, follow: false },
};

const mooli = Mooli({ subsets: ["latin"], weight: "400", display: "swap" });

const LINKS = [
  { href: "/orders", title: "My orders", text: "Track orders, download invoices, cancel or return" },
  { href: "/account/addresses", title: "Saved addresses", text: "Add, edit or delete delivery addresses" },
  { href: "/account/customizations", title: "Customization requests", text: "Your quotes, and what is waiting for approval" },
];
const ADMIN_LINK = { href: "/admin", title: "Admin dashboard", text: "Products, orders, customizations and shipping" };

const pageCls = "mx-auto w-full max-w-7xl px-4 pb-8 pt-36 font-[family-name:var(--yaldevi-font)] font-light text-black sm:px-6 lg:px-8";
const headingCls = `${mooli.className} text-[1.272rem] font-normal sm:text-[1.618rem]`;
const cardCls = "rounded-2xl border border-black/10 bg-white";

const fade = (delay = 0) => ({
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.618, delay },
});

export default async function AccountPage() {
  const [{ sessionClaims }, profile, orders] = await Promise.all([
    auth(),
    serverApi<Profile>("/me").catch(() => null),
    serverApi<Paginated<OrderSummary>>("/orders", { query: { page: 1, limit: 5 } }).catch(() => null),
  ]);

  const role = (sessionClaims?.metadata as { role?: string } | undefined)?.role;
  const links = role?.toLowerCase() === "admin" ? [...LINKS, ADMIN_LINK] : LINKS;

  return (
    <main className={pageCls}>
      <Navbar theme="dark" />

      <MotionConfig reducedMotion="user">
        <motion.h1 className={`${mooli.className} break-words text-[1.618rem] font-normal leading-tight sm:text-[2.058rem] lg:text-[2.618rem]`} {...fade()}>
          {profile?.name ? `Hello, ${profile.name}` : "My account"}
        </motion.h1>

        {profile && !profile.phone && (
          <p role="status" className="mt-[26px] rounded-lg bg-red-100 px-4 py-3 text-base text-red-800">
            Add your mobile number below. You need it to place an order.
          </p>
        )}

        <motion.ul className="mt-[42px] grid list-none gap-[16px] p-0 sm:grid-cols-2 lg:grid-cols-4" {...fade(0.1)}>
          {links.map((link) => (
            <motion.li key={link.href} whileHover={{ y: -6 }}>
              <Link href={link.href} className={`${cardCls} flex h-full flex-col gap-[10px] p-[26px] transition-colors hover:border-black`}>
                <span className={`${mooli.className} text-lg`}>{link.title}</span>
                <span className="text-base text-black/60">{link.text}</span>
              </Link>
            </motion.li>
          ))}
        </motion.ul>

        <motion.section id="profile" aria-labelledby="profile-heading" className="mt-[68px] scroll-mt-36" {...fade(0.2)}>
          <h2 id="profile-heading" className={headingCls}>
            Your details
          </h2>
          <div className={`${cardCls} mt-[26px] p-[26px]`}>
            <ProfileEditor />
          </div>
        </motion.section>

        <motion.section aria-labelledby="orders-heading" className="mt-[68px]" {...fade(0.3)}>
          <h2 id="orders-heading" className={headingCls}>
            Recent orders
          </h2>

          {orders === null && <p className="mt-[26px] text-base text-black/60">We could not load your orders right now.</p>}

          {orders?.items.length === 0 && (
            <p className="mt-[26px] text-base text-black/60">
              You have not placed any orders yet.{" "}
              <Link href="/" className="font-semibold text-black underline underline-offset-4">
                Start shopping
              </Link>
            </p>
          )}

          {orders && orders.items.length > 0 && (
            <>
              <ul className="mt-[26px] flex list-none flex-col gap-[10px] p-0">
                {orders.items.map((order) => (
                  <li key={order.id} className={`${cardCls} flex flex-wrap items-center justify-between gap-[16px] px-[26px] py-4`}>
                    <div>
                      <p className="font-semibold">{order.orderNumber}</p>
                      <p className="text-sm text-black/60">{formatOrderDate(order.createdAt)}</p>
                    </div>
                    <StatusBadge status={order.status} />
                    <p className="font-semibold">{formatInr(order.total)}</p>
                    <Link href={`/orders/${order.id}`} className="rounded-lg bg-black px-[26px] py-2 text-sm font-semibold !text-white transition-colors hover:bg-black/80">
                      View
                    </Link>
                  </li>
                ))}
              </ul>

              {orders.total > orders.items.length && (
                <Link href="/orders" className="mt-[26px] inline-block text-base font-semibold underline underline-offset-4">
                  View all {orders.total} orders →
                </Link>
              )}
            </>
          )}
        </motion.section>
      </MotionConfig>
    </main>
  );
}