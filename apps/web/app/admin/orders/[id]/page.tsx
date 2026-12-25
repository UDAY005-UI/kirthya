import { MotionConfig } from "framer-motion";
import * as motion from "framer-motion/client";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import AdminOrderActions from "../../../../components/admin/AdminOrderActions";
import { StatusBadge } from "../../../../components/checkout/OrderView";
import type { AdminOrderDetail } from "../../../../lib/admin-types";
import { ApiError } from "../../../../lib/api-client";
import { serverApi } from "../../../../lib/api-server";
import { formatInr } from "../../../../lib/format";
import { PAYMENT_STATUS_LABEL, SHIPMENT_STATUS_LABEL, formatOrderDate, snapshotAddressLines } from "../../../../lib/order-status";

export const metadata: Metadata = { title: "Order · Admin", robots: { index: false, follow: false } };

const headingFont = "font-[family-name:var(--font-joan)] font-normal";
const cardCls = "rounded-2xl border border-black/10 bg-white p-[26px]";
const subCardCls = "mt-[16px] rounded-xl border border-black/10 p-4";
const titleCls = `${headingFont} text-[1.272rem] sm:text-[1.618rem]`;
const rowCls = "flex flex-wrap items-center justify-between gap-[10px]";
const mutedCls = "break-words text-sm text-black/60";

const PILL_CLS: Record<string, string> = {
  CAPTURED: "bg-green-100 text-green-800",
  PROCESSED: "bg-green-100 text-green-800",
  DELIVERED: "bg-green-100 text-green-800",
  FAILED: "bg-red-100 text-red-800",
  RTO: "bg-red-100 text-red-800",
  PENDING: "bg-amber-100 text-amber-800",
};

const fade = (delay = 0) => ({
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.618, delay },
});

function Pill({ status, label }: { status: string; label: string }) {
  return (
    <span className={`mr-2 inline-block rounded-full px-3 py-1 text-xs font-semibold ${PILL_CLS[status] ?? "bg-black/5 text-black"}`}>
      {label}
    </span>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-[16px]">
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

export default async function AdminOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let order: AdminOrderDetail | null = null;
  let error = "Could not load this order";

  try {
    order = await serverApi<AdminOrderDetail>(`/admin/orders/${encodeURIComponent(id)}`);
  } catch (err) {
    if (err instanceof ApiError) {
      if (err.status === 404) notFound();
      error = err.message;
    }
  }

  if (!order) {
    return (
      <p role="alert" className="rounded-lg bg-red-100 px-4 py-3 text-base text-red-800">
        {error}
      </p>
    );
  }

  const mismatch = order.payments.find((p) => p.errorCode === "AMOUNT_MISMATCH");

  return (
    <div className="font-[family-name:var(--yaldevi-font)] font-light text-black">
      <MotionConfig reducedMotion="user">
        <motion.header className="flex flex-wrap items-center justify-between gap-[16px]" {...fade()}>
          <div>
            <h1 className={`${headingFont} break-words text-[1.618rem] leading-tight sm:text-[2.058rem] lg:text-[2.618rem]`}>
              Order {order.orderNumber}
            </h1>
            <p className="text-base text-black/60">Placed {formatOrderDate(order.createdAt)}</p>
          </div>
          <div className="flex items-center gap-[16px]">
            <StatusBadge status={order.status} />
            <Link href="/admin/orders" className="font-semibold underline underline-offset-4">
              ← All orders
            </Link>
          </div>
        </motion.header>

        {mismatch && (
          <p role="alert" className="mt-[26px] rounded-lg bg-red-100 px-4 py-3 text-base text-red-800">
            A payment of {formatInr(mismatch.amount)} was received that does not match this order ({formatInr(order.total)}). The order
            was not marked paid and nothing was refunded automatically. Check payment {mismatch.rpPaymentId ?? mismatch.rpOrderId} in the
            Razorpay dashboard.
          </p>
        )}

        <div className="mt-[42px] grid items-start gap-[26px] lg:grid-cols-[2fr_1fr]">
          <motion.div className="flex min-w-0 flex-col gap-[26px]" {...fade(0.1)}>
            <section className={cardCls}>
              <h2 className={titleCls}>Items</h2>
              <div className="mt-[16px] overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead className="text-sm text-black/60">
                    <tr>
                      {["Item", "Qty", "Price", "Total"].map((heading) => (
                        <th key={heading} className="py-2 pr-4 font-medium">
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {order.items.map((item) => (
                      <tr key={item.id} className="border-t border-black/10 align-top">
                        <td className="py-3 pr-4">
                          <p className="font-medium">{item.productName}</p>
                          <p className={mutedCls}>
                            {item.sku} · Size {item.size}
                            {item.fulfillmentType === "MADE_TO_ORDER" && " · Made to order"}
                            {item.customizationId && " · Customized"}
                          </p>
                        </td>
                        <td className="py-3 pr-4">{item.qty}</td>
                        <td className="py-3 pr-4">{formatInr(item.unitPrice)}</td>
                        <td className="py-3 pr-4">{formatInr(item.lineTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-[16px] flex flex-col gap-[10px] border-t border-black/10 pt-[16px]">
                <Row label="Subtotal" value={formatInr(order.subtotal)} />
                <Row label="Shipping" value={formatInr(order.shippingFee)} />
                {order.discount > 0 && <Row label="Discount" value={`−${formatInr(order.discount)}`} />}
                <div className="text-lg font-semibold">
                  <Row label="Total" value={formatInr(order.total)} />
                </div>
              </div>
            </section>

            <section className={cardCls}>
              <h2 className={titleCls}>Payments</h2>
              {order.payments.length === 0 && <p className={`${mutedCls} mt-[16px]`}>No payment attempts yet.</p>}
              {order.payments.map((p) => (
                <div key={p.id} className={subCardCls}>
                  <div className={rowCls}>
                    <span>
                      <Pill status={p.status} label={PAYMENT_STATUS_LABEL[p.status]} />
                      {formatInr(p.amount)}
                      {p.method && ` · ${p.method}`}
                    </span>
                    <span className={mutedCls}>{formatOrderDate(p.capturedAt ?? p.createdAt)}</span>
                  </div>
                  <p className={`${mutedCls} mt-2`}>
                    Razorpay order {p.rpOrderId}
                    {p.rpPaymentId && ` · payment ${p.rpPaymentId}`}
                  </p>
                  {p.errorCode && (
                    <p className="mt-2 break-words text-sm text-red-800">
                      {p.errorCode}
                      {p.errorReason && `: ${p.errorReason}`}
                    </p>
                  )}
                  {p.refunds.map((r) => (
                    <div key={r.id} className={`${rowCls} mt-[10px]`}>
                      <span>
                        <Pill status={r.status} label={`Refund ${r.status.toLowerCase()}`} />
                        {formatInr(r.amount)}
                        {r.reason && ` · ${r.reason}`}
                      </span>
                      <span className={mutedCls}>{formatOrderDate(r.createdAt)}</span>
                    </div>
                  ))}
                </div>
              ))}
            </section>

            <section className={cardCls}>
              <h2 className={titleCls}>Shipments</h2>
              {order.shipments.length === 0 && (
                <p className={`${mutedCls} mt-[16px]`}>Nothing has been booked with the courier yet.</p>
              )}
              {order.shipments.map((s) => (
                <div key={s.id} className={subCardCls}>
                  <div className={rowCls}>
                    <span>
                      <Pill status={s.status} label={SHIPMENT_STATUS_LABEL[s.status]} />
                      Delivery
                    </span>
                    <span className={mutedCls}>{formatOrderDate(s.createdAt)}</span>
                  </div>
                  <p className={`${mutedCls} mt-2`}>
                    {s.courier ?? "No courier yet"}
                    {s.awb && ` · AWB ${s.awb}`}
                    {s.edd && ` · expected ${formatOrderDate(s.edd).split(",")[0]}`}
                    {s.trackingUrl && (
                      <>
                        {" · "}
                        <a href={s.trackingUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-4">
                          Track
                        </a>
                      </>
                    )}
                  </p>
                  {s.lastError && (
                    <p className="mt-2 break-words text-sm text-red-800">
                      Attempt {s.attempts} failed: {s.lastError}
                    </p>
                  )}
                  {s.events.length > 0 && (
                    <ol className="mt-[16px] flex list-none flex-col gap-[10px] border-l border-black/10 pl-4 text-sm">
                      {s.events.map((e, i) => (
                        <li key={`${e.occurredAt}-${i}`}>
                          {formatOrderDate(e.occurredAt)} · {e.rawStatus}
                          {e.location && ` · ${e.location}`}
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              ))}
            </section>
          </motion.div>

          <motion.aside className="flex min-w-0 flex-col gap-[26px]" {...fade(0.2)}>
            <section className={cardCls}>
              <h2 className={titleCls}>Customer</h2>
              <p className="mt-[16px]">{order.customer.name ?? "No name"}</p>
              <p className={mutedCls}>{order.customer.email}</p>
              {order.customer.phone && <p className={mutedCls}>{order.customer.phone}</p>}
              <h3 className={`${headingFont} mt-[26px] text-lg`}>Deliver to</h3>
              {snapshotAddressLines(order.addressSnapshot).map((line) => (
                <p key={line} className="text-black/60">
                  {line}
                </p>
              ))}
            </section>

            <AdminOrderActions order={order} />
          </motion.aside>
        </div>
      </MotionConfig>
    </div>
  );
}