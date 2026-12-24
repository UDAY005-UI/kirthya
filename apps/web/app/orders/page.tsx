import type { OrderSummary } from "@repo/shared";
import { MotionConfig } from "framer-motion";
import * as motion from "framer-motion/client";
import type { Metadata } from "next";
import { Mooli } from "next/font/google";
import Link from "next/link";
import { StatusBadge } from "../../components/checkout/OrderView";
import Navbar from "../../components/layout/Navbar";
import { serverApi } from "../../lib/api-server";
import { formatInr } from "../../lib/format";
import { formatOrderDate } from "../../lib/order-status";
import type { Paginated } from "../../lib/types";

export const metadata: Metadata = {
  title: "Your orders · Kirthya",
  robots: { index: false, follow: false },
};

const mooli = Mooli({ subsets: ["latin"], weight: "400", display: "swap" });

const PAGE_SIZE = 10;

const pageCls = "mx-auto w-full max-w-7xl px-4 pb-8 pt-36 font-[family-name:var(--yaldevi-font)] font-light text-black sm:px-6 lg:px-8";
const cardCls = "rounded-2xl border border-black/10 bg-white";
const messageCls = "mt-[26px] text-base text-black/60";
const pagerLinkCls = "font-semibold underline underline-offset-4";

// Fade-in and slide-up animation
function fade(delay: number) {
  return {
    initial: { opacity: 0, y: 16 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.618, delay: delay },
  };
}

type Props = {
  searchParams: Promise<{ page?: string }>;
};

export default async function OrdersPage({ searchParams }: Props) {
  const params = await searchParams;
  const page = Math.max(1, parseInt(params.page || "1", 10) || 1);

  const data = await serverApi<Paginated<OrderSummary>>("/orders", {
    query: { page: page, limit: PAGE_SIZE },
  }).catch(() => null);

  return (
    <main className={pageCls}>
      <Navbar theme="dark" />

      <MotionConfig reducedMotion="user">
        <motion.h1 className={`${mooli.className} text-[1.618rem] font-normal leading-tight sm:text-[2.058rem] lg:text-[2.618rem]`} {...fade(0)}>
          Your orders
        </motion.h1>

        {data === null && (
          <p role="alert" className="mt-[26px] rounded-lg bg-red-100 px-4 py-3 text-base text-red-800">
            We could not load your orders right now.
          </p>
        )}

        {data && data.items.length === 0 && (
          <p className={messageCls}>
            You have not placed any orders yet.{" "}
            <Link href="/" className="font-semibold text-black underline underline-offset-4">
              Start shopping
            </Link>
          </p>
        )}

        {data && data.items.length > 0 && (
          <motion.ul className="mt-[42px] flex list-none flex-col gap-[10px] p-0" {...fade(0.1)}>
            {data.items.map((order) => (
              <motion.li key={order.id} whileHover={{ y: -4 }} className={`${cardCls} flex flex-wrap items-center justify-between gap-[16px] px-[26px] py-4 transition-colors hover:border-black`}>
                <div>
                  <p className="font-semibold">{order.orderNumber}</p>
                  <p className="text-sm text-black/60">{formatOrderDate(order.createdAt)}</p>
                </div>
                <StatusBadge status={order.status} />
                <p className="font-semibold">{formatInr(order.total)}</p>
                <Link href={`/orders/${order.id}`} className="rounded-lg bg-black px-[26px] py-2 text-sm font-semibold !text-white transition-colors hover:bg-black/80">
                  View
                </Link>
              </motion.li>
            ))}
          </motion.ul>
        )}

        {data && data.totalPages > 1 && (
          <motion.div className="mt-[42px] flex items-center justify-between gap-[16px] text-base" {...fade(0.2)}>
            {data.page > 1 && (
              <Link href={`/orders?page=${data.page - 1}`} className={pagerLinkCls}>
                ← Newer
              </Link>
            )}
            {data.page <= 1 && <span className="text-black/30">← Newer</span>}

            <span className="text-black/60">
              Page {data.page} of {data.totalPages}
            </span>

            {data.page < data.totalPages && (
              <Link href={`/orders?page=${data.page + 1}`} className={pagerLinkCls}>
                Older →
              </Link>
            )}
            {data.page >= data.totalPages && <span className="text-black/30">Older →</span>}
          </motion.div>
        )}
      </MotionConfig>
    </main>
  );
}