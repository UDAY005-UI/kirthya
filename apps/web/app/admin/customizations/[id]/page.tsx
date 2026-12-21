import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import CustomizationReview from "../../../../components/admin/CustomizationReview";
import { ApiError, apiFetch } from "../../../../lib/api-client";
import { serverApi } from "../../../../lib/api-server";
import { STATUS_LABEL, type AdminCustomization } from "../../../../lib/customization";
import { cloudinaryImage, formatInr } from "../../../../lib/format";
import { formatOrderDate } from "../../../../lib/order-status";
import adminStyles from "../../admin.module.css";
import styles from "../../orders/orders.module.css";

export const metadata: Metadata = { title: "Customization · Admin", robots: { index: false, follow: false } };

interface ProductHint {
  priceFrom: number;
  customizationFee: number;
}

export default async function AdminCustomizationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let request: AdminCustomization | null = null;
  let error: string | null = null;
  try {
    request = await serverApi<AdminCustomization>(`/admin/customizations/${encodeURIComponent(id)}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    error = err instanceof ApiError ? err.message : "Could not load this request";
  }

  if (error || !request) {
    return (
      <p role="alert" className={adminStyles.error}>
        {error ?? "Could not load this request"}
      </p>
    );
  }

  const product = await apiFetch<ProductHint>(`/products/${encodeURIComponent(request.product.slug)}`).catch(() => null);

  return (
    <>
      <div className={adminStyles.header}>
        <div>
          <h1 className={adminStyles.title}>Customization for {request.product.name}</h1>
          <span className={adminStyles.muted}>
            Requested {formatOrderDate(request.createdAt)} · {STATUS_LABEL[request.status]}
          </span>
        </div>
        <Link href="/admin/customizations">← All requests</Link>
      </div>

      <div className={styles.layout}>
        <div className={styles.column}>
          <section className={styles.card}>
            <h2>What the customer wants</h2>
            <p style={{ whiteSpace: "pre-line" }}>{request.notes}</p>
            {request.images.length > 0 && (
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {request.images.map((publicId, i) => {
                  const thumb = cloudinaryImage(publicId, 240, 240);
                  const full = cloudinaryImage(publicId, 1600);
                  return thumb && full ? (
                    <a key={publicId} href={full} target="_blank" rel="noopener noreferrer">
                      <img src={thumb} alt={`Reference image ${i + 1}`} width={120} height={120} style={{ borderRadius: 6, objectFit: "cover" }} />
                    </a>
                  ) : null;
                })}
              </div>
            )}
          </section>

          {request.status !== "PENDING" && (
            <section className={styles.card}>
              <h2>Decision</h2>
              <div className={styles.kv}>
                <span>Status</span>
                <span>{STATUS_LABEL[request.status]}</span>
              </div>
              {request.finalPrice !== null && (
                <div className={styles.kv}>
                  <span>Price</span>
                  <span>{formatInr(request.finalPrice)}</span>
                </div>
              )}
              {request.leadTime !== null && (
                <div className={styles.kv}>
                  <span>Time to make</span>
                  <span>about {request.leadTime} days</span>
                </div>
              )}
              {request.expiresAt && (
                <div className={styles.kv}>
                  <span>Price open until</span>
                  <span>{formatOrderDate(request.expiresAt)}</span>
                </div>
              )}
              {request.decidedAt && (
                <div className={styles.kv}>
                  <span>Decided</span>
                  <span>{formatOrderDate(request.decidedAt)}</span>
                </div>
              )}
              {request.adminNotes && <p>Note to the customer: {request.adminNotes}</p>}
            </section>
          )}
        </div>

        <div className={styles.column}>
          <section className={styles.card}>
            <h2>Customer</h2>
            <p>{request.user.name ?? "No name"}</p>
            <p className={styles.small}>{request.user.email}</p>
            {request.user.phone && <p className={styles.small}>{request.user.phone}</p>}
            <p className={styles.small}>
              <Link href={`/p/${request.product.slug}`} target="_blank">
                View the product
              </Link>
            </p>
          </section>

          {request.status === "PENDING" && (
            <CustomizationReview id={request.id} listedFrom={product?.priceFrom} customizationFee={product?.customizationFee} />
          )}
        </div>
      </div>
    </>
  );
}