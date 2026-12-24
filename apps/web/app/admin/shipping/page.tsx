import { MotionConfig } from "framer-motion";
import * as motion from "framer-motion/client";
import type { Metadata } from "next";
import { Mooli } from "next/font/google";
import Link from "next/link";
import RetryShipmentButton from "../../../components/admin/RetryShipmentButton";
import { ApiError } from "../../../lib/api-client";
import { serverApi } from "../../../lib/api-server";
import type { PendingShipment } from "../../../lib/admin-types";
import { formatInr } from "../../../lib/format";
import { SHIPMENT_STATUS_LABEL, formatOrderDate } from "../../../lib/order-status";

export const metadata: Metadata = { title: "Shipping · Admin", robots: { index: false, follow: false } };

const mooli = Mooli({ subsets: ["latin"], weight: "400", display: "swap" });

const LOW_WALLET_INR = 500;

const cellCls = "px-4 py-3";
const alertCls = "rounded-lg bg-red-100 px-4 py-3 text-base text-red-800";

function fade(delay: number) {
  return {
    initial: { opacity: 0, y: 16 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.618, delay: delay },
  };
}

export default async function AdminShippingPage() {
  const [pendingResult, walletResult] = await Promise.allSettled([
    serverApi<PendingShipment[]>("/admin/shipments/pending"),
    serverApi<{ balanceInr: number }>("/admin/shipping/wallet"),
  ]);

  const pending = pendingResult.status === "fulfilled" ? pendingResult.value : null;
  const balance = walletResult.status === "fulfilled" ? walletResult.value.balanceInr : null;
  const pendingError = pendingResult.status === "rejected" ? (pendingResult.reason instanceof ApiError ? pendingResult.reason.message : "Could not load shipments") : null;
  const walletLow = balance !== null && balance < LOW_WALLET_INR;

  return (
    <div className="w-full font-[family-name:var(--yaldevi-font)] font-light text-black">
      <MotionConfig reducedMotion="user">
        <motion.div {...fade(0)}>
          <h1 className={`${mooli.className} text-[1.618rem] font-normal leading-tight sm:text-[2.058rem] lg:text-[2.618rem]`}>Shipping</h1>
          <p className="mt-[10px] text-base text-black/60">
            {balance !== null ? `Shiprocket wallet: ${formatInr(Math.round(balance * 100))}` : "Wallet balance unavailable"}
          </p>
        </motion.div>

        {walletLow && (
          <p role="alert" className={`${alertCls} mt-[26px]`}>
            The Shiprocket wallet is low. Shipments fail with an empty wallet, so recharge it in the Shiprocket panel.
          </p>
        )}

        <motion.section className="mt-[42px] rounded-2xl border border-black/10 bg-white p-[26px]" {...fade(0.1)}>
          <h2 className={`${mooli.className} text-[1.272rem] font-normal sm:text-[1.618rem]`}>Waiting to be booked</h2>
          <p className="mt-[10px] text-base text-black/60">Paid orders (or return pickups) that are not booked with the courier yet. The system keeps retrying; this is the manual retry.</p>

          {pendingError && (
            <p role="alert" className={`${alertCls} mt-[26px]`}>
              {pendingError}
            </p>
          )}

          {pending && pending.length === 0 && <p className="mt-[26px] text-base text-black/60">Nothing is waiting. Every shipment is booked.</p>}

          {pending && pending.length > 0 && (
            <div className="mt-[26px] overflow-x-auto">
              <table className="w-full min-w-[800px] text-left text-base">
                <thead>
                  <tr className="border-b border-black/10">
                    <th className={cellCls}>Order</th>
                    <th className={cellCls}>Type</th>
                    <th className={cellCls}>Status</th>
                    <th className={cellCls}>Attempts</th>
                    <th className={cellCls}>Last error</th>
                    <th className={cellCls}>Waiting since</th>
                    <th className={cellCls} />
                  </tr>
                </thead>
                <tbody>
                  {pending.map((s) => (
                    <tr key={s.id} className="border-b border-black/5">
                      <td className={cellCls}>
                        <Link href={`/admin/orders/${s.orderId}`} className="font-semibold underline underline-offset-4">
                          {s.order.orderNumber}
                        </Link>
                      </td>
                      <td className={cellCls}>{s.isReturn ? "Return pickup" : "Delivery"}</td>
                      <td className={cellCls}>{SHIPMENT_STATUS_LABEL[s.status]}</td>
                      <td className={cellCls}>{s.attempts}</td>
                      <td className={`${cellCls} max-w-[320px] break-words`}>{s.lastError ?? "—"}</td>
                      <td className={cellCls}>{formatOrderDate(s.createdAt)}</td>
                      <td className={cellCls}>
                        <RetryShipmentButton orderId={s.orderId} isReturn={s.isReturn} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </motion.section>
      </MotionConfig>
    </div>
  );
}