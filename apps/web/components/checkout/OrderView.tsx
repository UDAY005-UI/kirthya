"use client";

import type { CheckoutResponse, OrderResponse, OrderStatus, OrderStatusResponse } from "@repo/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../lib/api-client";
import { formatInr } from "../../lib/format";
import { ORDER_STATUS_LABEL, STATUS_MESSAGE, formatOrderDate, snapshotAddressLines, statusTone } from "../../lib/order-status";
import { SERVER_CART_KEY, useApi } from "../../lib/queries";
import InvoiceButton from "../orders/InvoiceButton";
import OrderActions from "../orders/OrderActions";
import TrackingTimeline from "../orders/TrackingTimeline";
import styles from "./checkout.module.css";
import RazorpayButton from "./RazorpayButton";

const POLL_MS = 2_000;
const POLL_WINDOW_MS = 120_000;
const NO_INVOICE: OrderStatus[] = ["PENDING_PAYMENT", "CANCELLED", "REFUNDED"];

const TONE_CLASS = { good: styles.toneGood, progress: styles.toneProgress, warn: styles.toneWarn, bad: styles.toneBad } as const;

const clientError = (err: unknown): boolean => err instanceof ApiError && err.status >= 400 && err.status < 500;

export function StatusBadge({ status }: { status: OrderStatus }) {
  return <span className={`${styles.badge} ${TONE_CLASS[statusTone(status)]}`}>{ORDER_STATUS_LABEL[status]}</span>;
}

export default function OrderView({ id }: { id: string }) {
  const api = useApi();
  const qc = useQueryClient();
  const startedAt = useRef(Date.now());
  const [cycle, setCycle] = useState(0);
  const [timedOut, setTimedOut] = useState(false);
  const statusQuery = useQuery<OrderStatusResponse>({
    queryKey: ["order-status", id],
    queryFn: () => api<OrderStatusResponse>(`/orders/${id}/status`),
    retry: (count, err) => count < 2 && !clientError(err),
    refetchInterval: (query) => {
      const current = query.state.data?.status;
      if (current && current !== "PENDING_PAYMENT") return false;
      return Date.now() - startedAt.current < POLL_WINDOW_MS ? POLL_MS : false;
    },
  });

  const orderQuery = useQuery<OrderResponse>({
    queryKey: ["order", id],
    queryFn: () => api<OrderResponse>(`/orders/${id}`),
    retry: (count, err) => count < 2 && !clientError(err),
  });

  const status = statusQuery.data?.status;

  useEffect(() => {
    setTimedOut(false);
    const timer = setTimeout(() => setTimedOut(true), POLL_WINDOW_MS);
    return () => clearTimeout(timer);
  }, [cycle]);

  useEffect(() => {
    if (!status || status === "PENDING_PAYMENT") return;
    void qc.invalidateQueries({ queryKey: ["order", id] });
    void qc.invalidateQueries({ queryKey: SERVER_CART_KEY });
  }, [status, id, qc]);

  function reload(): void {
    void qc.invalidateQueries({ queryKey: ["order-status", id] });
    void qc.invalidateQueries({ queryKey: ["order", id] });
  }

  const notFound = [statusQuery.error, orderQuery.error].some((e) => e instanceof ApiError && e.status === 404);
  if (notFound) {
    return (
      <div className={styles.empty}>
        <p>We could not find this order.</p>
        <Link href="/orders">Back to your orders</Link>
      </div>
    );
  }

  if (statusQuery.isPending && orderQuery.isPending) return <p className={styles.muted}>Loading your order…</p>;

  if (statusQuery.isError && !statusQuery.data) {
    return (
      <div>
        <p role="alert" className={styles.error}>
          We could not load this order.
        </p>
        <button type="button" className={styles.button} style={{ marginTop: 12 }} onClick={() => void statusQuery.refetch()}>
          Try again
        </button>
      </div>
    );
  }

  const order = orderQuery.data;
  const orderNumber = statusQuery.data?.orderNumber ?? order?.orderNumber ?? "";
  const waiting = status === "PENDING_PAYMENT" && !timedOut;
  const gaveUp = status === "PENDING_PAYMENT" && timedOut;
  const booked = order?.shipments.filter((s) => s.awb) ?? [];

  return (
    <div className={styles.section}>
      <div className={styles.actions} style={{ justifyContent: "space-between" }}>
        <div>
          <h1 className={styles.title} style={{ marginBottom: 4 }}>
            Order {orderNumber}
          </h1>
          {order && <span className={styles.muted}>Placed {formatOrderDate(order.createdAt)}</span>}
        </div>
        {status && !waiting && <StatusBadge status={status} />}
      </div>

      {waiting && (
        <p role="status" className={styles.info}>
          Confirming your payment… Please keep this page open and do not pay again. This usually takes a few seconds.
        </p>
      )}

      {gaveUp && (
        <div className={styles.notice} role="status">
          <p style={{ margin: "0 0 12px" }}>
            We have not received your payment yet. If you already paid, no need to do anything: we will email you as soon as it is confirmed. If you did not
            pay, you can try again below.
          </p>
          <RazorpayButton
            label="Pay again"
            start={() => api<CheckoutResponse>(`/payments/${id}/init`)}
            onPaid={() => {
              startedAt.current = Date.now();
              setCycle((n) => n + 1);
              void statusQuery.refetch();
            }}
          />
        </div>
      )}

      {status && status !== "PENDING_PAYMENT" && STATUS_MESSAGE[status] && <p className={styles.info}>{STATUS_MESSAGE[status]}</p>}

      {orderQuery.isError && !order && (
        <p role="alert" className={styles.error}>
          We could not load the order details.{" "}
          <button type="button" className={styles.linkButton} onClick={() => void orderQuery.refetch()}>
            Try again
          </button>
        </p>
      )}

      {order && (
        <>
          <ul className={styles.lines}>
            {order.items.map((item) => (
              <li key={item.id} className={styles.line}>
                <span>
                  {item.productName}
                  <span className={styles.muted}>
                    {" "}
                    · Size {item.size === "FREE_SIZE" ? "Free size" : item.size} · Qty {item.qty}
                  </span>
                </span>
                <strong>{formatInr(item.lineTotal)}</strong>
              </li>
            ))}
          </ul>

          <div className={styles.totals}>
            <div className={styles.totalRow}>
              <span>Subtotal</span>
              <span>{formatInr(order.subtotal)}</span>
            </div>
            <div className={styles.totalRow}>
              <span>Shipping</span>
              <span>{order.shippingFee > 0 ? formatInr(order.shippingFee) : "Free"}</span>
            </div>
            {order.discount > 0 && (
              <div className={styles.totalRow}>
                <span>Discount</span>
                <span>−{formatInr(order.discount)}</span>
              </div>
            )}
            <div className={`${styles.totalRow} ${styles.grandTotal}`}>
              <span>Total</span>
              <span>{formatInr(order.total)}</span>
            </div>
          </div>

          <div className={styles.card}>
            <p>
              <strong>Delivering to</strong>
            </p>
            {snapshotAddressLines(order.addressSnapshot).map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>

          {booked.map((shipment) => (
            <TrackingTimeline key={shipment.id} shipment={shipment} />
          ))}

          {order.paidAt && !NO_INVOICE.includes(order.status) && (
            <div>
              <InvoiceButton path={`/orders/${order.id}/invoice`} />
            </div>
          )}

          <OrderActions order={order} onChanged={reload} />
        </>
      )}

      <p>
        <Link href="/orders">← All orders</Link>
      </p>
    </div>
  );
}