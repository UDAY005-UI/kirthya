import type { OrderResponse } from "@repo/shared";
import { SHIPMENT_STATUS_LABEL, formatOrderDate } from "../../lib/order-status";
import checkout from "../checkout/checkout.module.css";
import styles from "./orders.module.css";

type Shipment = OrderResponse["shipments"][number];

export default function TrackingTimeline({ shipment }: { shipment: Shipment }) {
  const events = [...shipment.events].sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
  const title = shipment.isReturn ? "Return pickup" : "Shipment";

  return (
    <section className={checkout.card} aria-label={title}>
      <p>
        <strong>{title}</strong>
        {shipment.courier ? ` · ${shipment.courier}` : ""}
        {shipment.awb ? ` · AWB ${shipment.awb}` : ""}
      </p>
      {shipment.edd && !shipment.isReturn && shipment.status !== "DELIVERED" && (
        <p className={checkout.muted}>Expected by {formatOrderDate(shipment.edd).split(",")[0]}</p>
      )}
      {shipment.trackingUrl && (
        <p>
          <a href={shipment.trackingUrl} target="_blank" rel="noopener noreferrer">
            Track on the courier&apos;s site
          </a>
        </p>
      )}

      <ol className={styles.timeline}>
        {events.length === 0 ? (
          <li className={`${styles.event} ${styles.eventLatest}`}>
            <div className={styles.eventTitle}>{SHIPMENT_STATUS_LABEL[shipment.status]}</div>
            <div className={styles.eventMeta}>Updates will appear here as the courier scans your parcel.</div>
          </li>
        ) : (
          events.map((event, i) => (
            <li key={`${event.occurredAt}-${event.status}-${i}`} className={`${styles.event} ${i === 0 ? styles.eventLatest : ""}`}>
              <div className={styles.eventTitle}>{SHIPMENT_STATUS_LABEL[event.status]}</div>
              <div className={styles.eventMeta}>
                {formatOrderDate(event.occurredAt)}
                {event.location ? ` · ${event.location}` : ""}
              </div>
            </li>
          ))
        )}
      </ol>
    </section>
  );
}