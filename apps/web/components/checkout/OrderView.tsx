"use client";

import type { CheckoutResponse, OrderResponse, OrderStatus, OrderStatusResponse } from "@repo/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MotionConfig, motion } from "framer-motion";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError } from "../../lib/api-client";
import { formatInr } from "../../lib/format";
import { ORDER_STATUS_LABEL, STATUS_MESSAGE, formatOrderDate, snapshotAddressLines, statusTone } from "../../lib/order-status";
import { SERVER_CART_KEY, useApi } from "../../lib/queries";
import InvoiceButton from "../orders/InvoiceButton";
import OrderActions from "../orders/OrderActions";
import TrackingTimeline from "../orders/TrackingTimeline";
import RazorpayButton from "./RazorpayButton";

const POLL_MS = 2_000;
const POLL_WINDOW_MS = 120_000;
const NO_INVOICE: OrderStatus[] = ["PENDING_PAYMENT", "CANCELLED", "REFUNDED"];

const headingFont = "font-[family-name:var(--font-joan)] font-normal";
const cardCls = "rounded-2xl border border-black/10 bg-white p-[26px]";
const buttonCls = "rounded-lg bg-black px-[26px] py-2 text-sm font-semibold text-white transition-colors hover:bg-black/80";
const linkCls = "font-semibold underline underline-offset-4";

const TONE_CLS = {
  good: "bg-green-100 text-green-800",
  progress: "bg-blue-100 text-blue-800",
  warn: "bg-amber-100 text-amber-800",
  bad: "bg-red-100 text-red-800",
};

const fade = (delay = 0) => ({
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.618, delay },
});

const isClientError = (err: unknown) => err instanceof ApiError && err.status >= 400 && err.status < 500;
const retry = (count: number, err: Error) => count < 2 && !isClientError(err);

export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${TONE_CLS[statusTone(status)]}`}>
      {ORDER_STATUS_LABEL[status]}
    </span>
  );
}

export default function OrderView({ id }: { id: string }) {
  const api = useApi();
  const qc = useQueryClient();
  const [timedOut, setTimedOut] = useState(false);

  const statusQuery = useQuery({
    queryKey: ["order-status", id],
    queryFn: () => api<OrderStatusResponse>(`/orders/${id}/status`),
    retry,
    refetchInterval: (query) => {
      const current = query.state.data?.status;
      const pending = !current || current === "PENDING_PAYMENT";
      return pending && !timedOut ? POLL_MS : false;
    },
  });

  const orderQuery = useQuery({
    queryKey: ["order", id],
    queryFn: () => api<OrderResponse>(`/orders/${id}`),
    retry,
  });

  const status = statusQuery.data?.status;
  const order = orderQuery.data;

  // Stop polling after 2 minutes. Restarts when timedOut is reset.
  useEffect(() => {
    if (timedOut) return;
    const timer = setTimeout(() => setTimedOut(true), POLL_WINDOW_MS);
    return () => clearTimeout(timer);
  }, [timedOut]);

  // Once payment settles, refresh the order and cart.
  useEffect(() => {
    if (!status || status === "PENDING_PAYMENT") return;
    void qc.invalidateQueries({ queryKey: ["order", id] });
    void qc.invalidateQueries({ queryKey: SERVER_CART_KEY });
  }, [status, id, qc]);

  function reload() {
    void qc.invalidateQueries({ queryKey: ["order-status", id] });
    void qc.invalidateQueries({ queryKey: ["order", id] });
  }

  const notFound = [statusQuery.error, orderQuery.error].some((e) => e instanceof ApiError && e.status === 404);

  if (notFound) {
    return (
      <div className={`${cardCls} text-center`}>
        <p>We could not find this order.</p>
        <Link href="/orders" className={`${linkCls} mt-[16px] inline-block`}>
          Back to your orders
        </Link>
      </div>
    );
  }

  if (statusQuery.isPending && orderQuery.isPending) {
    return <p className="text-base text-black/60">Loading your order…</p>;
  }

  if (statusQuery.isError && !statusQuery.data) {
    return (
      <div className={cardCls}>
        <p role="alert" className="text-red-800">
          We could not load this order.
        </p>
        <button type="button" className={`${buttonCls} mt-[16px]`} onClick={() => void statusQuery.refetch()}>
          Try again
        </button>
      </div>
    );
  }

  const pending = status === "PENDING_PAYMENT";
  const orderNumber = statusQuery.data?.orderNumber ?? order?.orderNumber ?? "";
  const message = status && !pending ? STATUS_MESSAGE[status] : null;

  return (
    <MotionConfig reducedMotion="user">
      <motion.header className="flex flex-wrap items-center justify-between gap-[16px]" {...fade()}>
        <div>
          <h1 className={`${headingFont} break-words text-[1.618rem] leading-tight sm:text-[2.058rem] lg:text-[2.618rem]`}>
            Order {orderNumber}
          </h1>
          {order && <p className="text-base text-black/60">Placed {formatOrderDate(order.createdAt)}</p>}
        </div>
        {status && !(pending && !timedOut) && <StatusBadge status={status} />}
      </motion.header>

      {pending && !timedOut && (
        <p role="status" className="mt-[26px] rounded-lg bg-blue-100 px-4 py-3 text-base text-blue-800">
          Confirming your payment… Please keep this page open and do not pay again. This usually takes a few seconds.
        </p>
      )}

      {pending && timedOut && (
        <div role="status" className="mt-[26px] rounded-lg bg-amber-100 px-4 py-3 text-base text-amber-900">
          <p className="mb-[16px]">
            We have not received your payment yet. If you already paid, no need to do anything: we will email you as soon as it is
            confirmed. If you did not pay, you can try again below.
          </p>
          <RazorpayButton
            label="Pay again"
            start={() => api<CheckoutResponse>(`/payments/${id}/init`)}
            onPaid={() => {
              setTimedOut(false);
              void statusQuery.refetch();
            }}
          />
        </div>
      )}

      {message && <p className="mt-[26px] rounded-lg bg-black/5 px-4 py-3 text-base">{message}</p>}

      {orderQuery.isError && !order && (
        <p role="alert" className="mt-[26px] text-base text-red-800">
          We could not load the order details.{" "}
          <button type="button" className={linkCls} onClick={() => void orderQuery.refetch()}>
            Try again
          </button>
        </p>
      )}

      {order && (
        <div className="mt-[42px] grid items-start gap-[26px] lg:grid-cols-[2fr_1fr]">
          <motion.div className="flex min-w-0 flex-col gap-[26px]" {...fade(0.1)}>
            <section className={cardCls}>
              <h2 className={`${headingFont} text-[1.272rem] sm:text-[1.618rem]`}>Items</h2>
              <ul className="mt-[16px] list-none divide-y divide-black/10 p-0">
                {order.items.map((item) => (
                  <li key={item.id} className="flex justify-between gap-[16px] py-4">
                    <div>
                      <p className="font-medium">{item.productName}</p>
                      <p className="text-sm text-black/60">
                        Size {item.size === "FREE_SIZE" ? "Free size" : item.size} · Qty {item.qty}
                      </p>
                    </div>
                    <p className="font-semibold">{formatInr(item.lineTotal)}</p>
                  </li>
                ))}
              </ul>
            </section>

            {order.shipments
              .filter((shipment) => shipment.awb)
              .map((shipment) => (
                <TrackingTimeline key={shipment.id} shipment={shipment} />
              ))}
          </motion.div>

          <motion.aside className="flex flex-col gap-[26px]" {...fade(0.2)}>
            <section className={cardCls}>
              <h2 className={`${headingFont} text-[1.272rem]`}>Summary</h2>
              <div className="mt-[16px] flex flex-col gap-[10px]">
                <Row label="Subtotal" value={formatInr(order.subtotal)} />
                <Row label="Shipping" value={order.shippingFee > 0 ? formatInr(order.shippingFee) : "Free"} />
                {order.discount > 0 && <Row label="Discount" value={`−${formatInr(order.discount)}`} />}
                <div className="border-t border-black/10 pt-[10px] text-lg font-semibold">
                  <Row label="Total" value={formatInr(order.total)} />
                </div>
              </div>
            </section>

            <section className={cardCls}>
              <h2 className={`${headingFont} text-[1.272rem]`}>Delivering to</h2>
              <div className="mt-[16px] text-black/60">
                {snapshotAddressLines(order.addressSnapshot).map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
            </section>

            {order.paidAt && !NO_INVOICE.includes(order.status) && <InvoiceButton path={`/orders/${order.id}/invoice`} />}

            <OrderActions order={order} onChanged={reload} />
          </motion.aside>
        </div>
      )}

      <Link href="/orders" className={`${linkCls} mt-[42px] inline-block`}>
        ← All orders
      </Link>
    </MotionConfig>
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