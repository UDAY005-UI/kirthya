"use client";

import { useAuth } from "@clerk/nextjs";
import type { CartQuoteResponse } from "@repo/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { ApiError, apiFetch } from "../../lib/api-client";
import { STATUS_LABEL, isUsable, type Customization } from "../../lib/customization";
import { cloudinaryImage, formatInr } from "../../lib/format";
import { formatOrderDate } from "../../lib/order-status";
import { SERVER_CART_KEY, itemsFromQuote, useApi, useCart } from "../../lib/queries";
import type { StoreProduct } from "../../lib/store-types";
import type { Paginated } from "../../lib/types";
import { useCartDrawer } from "../shop/cart-ui";
import styles from "./customization.module.css";

const LIMIT = { account: 10, cart: 50 } as const;

const PILL: Record<Customization["status"], string> = {
  PENDING: styles.pillPending ?? "",
  APPROVED: styles.pillApproved ?? "",
  REJECTED: styles.pillRejected ?? "",
  EXPIRED: "",
};

function AddToCartRow({ request }: { request: Customization }) {
  const api = useApi();
  const qc = useQueryClient();
  const drawer = useCartDrawer();
  const [variantId, setVariantId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const product = useQuery({
    queryKey: ["product", request.product.slug],
    queryFn: () => apiFetch<StoreProduct>(`/products/${encodeURIComponent(request.product.slug)}`),
    staleTime: 60_000,
  });

  const sizes = (product.data?.variants ?? []).filter((v) => v.isActive && v.inStock);
  const chosen = variantId || sizes[0]?.id || "";

  async function add(): Promise<void> {
    if (!chosen) return;
    setError(null);
    setBusy(true);
    try {
      const current = await api<CartQuoteResponse>("/cart");
      const items = [...itemsFromQuote(current), { variantId: chosen, qty: 1, customizationId: request.id }];
      await api("/cart", { method: "PUT", body: { items } });
      await qc.invalidateQueries({ queryKey: SERVER_CART_KEY });
      drawer.open();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not add to your cart");
    } finally {
      setBusy(false);
    }
  }

  if (product.isPending) return <p className={styles.muted}>Loading sizes…</p>;
  if (product.isError) return <p className={styles.muted}>This product is no longer available.</p>;
  if (sizes.length === 0) return <p className={styles.muted}>Every size is sold out right now.</p>;

  return (
    <div>
      <div className={styles.addRow}>
        <label>
          <span className={styles.muted}>Size </span>
          <select aria-label="Size" className={styles.input} value={chosen} onChange={(e) => setVariantId(e.target.value)}>
            {sizes.map((v) => (
              <option key={v.id} value={v.id}>
                {v.size === "FREE_SIZE" ? "Free size" : v.size}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={styles.button} disabled={busy} onClick={() => void add()}>
          {busy ? "Adding…" : "Add to cart"}
        </button>
      </div>
      {error && (
        <p role="alert" className={styles.error} style={{ marginTop: 8 }}>
          {error}
        </p>
      )}
    </div>
  );
}

function RequestCard({ request, inCart }: { request: Customization; inCart: boolean }) {
  const usable = isUsable(request);

  return (
    <li className={styles.card}>
      <div className={styles.cardHeader}>
        <Link href={`/p/${request.product.slug}`}>{request.product.name}</Link>
        <span className={`${styles.pill} ${PILL[request.status]}`}>{STATUS_LABEL[request.status]}</span>
      </div>
      <p className={styles.muted}>Requested {formatOrderDate(request.createdAt)}</p>

      <p className={styles.notes}>{request.notes}</p>

      {request.images.length > 0 && (
        <div className={styles.thumbs}>
          {request.images.map((publicId, i) => {
            const src = cloudinaryImage(publicId, 160, 160);
            return src ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={publicId} src={src} alt={`Reference image ${i + 1}`} width={80} height={80} style={{ borderRadius: 6, objectFit: "cover" }} />
            ) : null;
          })}
        </div>
      )}

      {request.status === "PENDING" && <p className={styles.muted}>We are reviewing your request and will email you when we reply.</p>}

      {request.status === "APPROVED" && request.finalPrice !== null && (
        <>
          <div className={styles.quote}>
            <strong>{formatInr(request.finalPrice)} for one piece</strong>
            {request.leadTime !== null && <span>Made in about {request.leadTime} days</span>}
            {request.expiresAt && <span>{usable ? `Price valid until ${formatOrderDate(request.expiresAt)}` : "This price is no longer open"}</span>}
            {request.adminNotes && <span>Note from us: {request.adminNotes}</span>}
          </div>
          {usable &&
            (inCart ? (
              <p className={styles.muted}>
                In your cart. <Link href="/cart">View cart</Link>
              </p>
            ) : (
              <AddToCartRow request={request} />
            ))}
          {!usable && <p className={styles.muted}>This quote has been used in an order or has run out of time.</p>}
        </>
      )}

      {request.status === "EXPIRED" && (
        <p className={styles.muted}>
          This quote expired before it was bought. <Link href={`/p/${request.product.slug}`}>Send a new request</Link> from the product page.
        </p>
      )}

      {request.status === "REJECTED" && (
        <p className={styles.muted}>
          We could not take this request{request.adminNotes ? `: ${request.adminNotes}` : "."} You are welcome to{" "}
          <Link href={`/p/${request.product.slug}`}>send a new one</Link>.
        </p>
      )}
    </li>
  );
}

export default function CustomizationList({ variant }: { variant: "account" | "cart" }) {
  const api = useApi();
  const { isLoaded, isSignedIn } = useAuth();
  const { quote } = useCart();
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ["customizations", variant, page],
    queryFn: () => api<Paginated<Customization>>("/customizations", { query: { page: variant === "cart" ? 1 : page, limit: LIMIT[variant] } }),
    enabled: isLoaded && Boolean(isSignedIn),
  });

  if (!isLoaded || !isSignedIn) return null;

  const inCart = new Set(quote.lines.flatMap((l) => (l.customizationId ? [l.customizationId] : [])));

  if (query.isPending) return variant === "cart" ? null : <p className={styles.muted}>Loading your requests…</p>;

  if (query.isError) {
    return variant === "cart" ? null : (
      <div>
        <p role="alert" className={styles.error}>
          We could not load your requests.
        </p>
        <button type="button" className={styles.button} style={{ marginTop: 12 }} onClick={() => void query.refetch()}>
          Try again
        </button>
      </div>
    );
  }

  const data = query.data;
  const items = variant === "cart" ? data.items.filter((c) => c.status === "PENDING" || isUsable(c)) : data.items;

  if (items.length === 0) {
    return variant === "cart" ? null : (
      <p className={styles.empty}>
        You have not sent any customization requests yet. Open a customizable product and choose &quot;Request a quote&quot;. <Link href="/">Browse products</Link>
      </p>
    );
  }

  return (
    <section aria-label="Customization requests">
      {variant === "cart" && <h2>Your customization requests</h2>}
      <ul className={styles.list}>
        {items.map((c) => (
          <RequestCard key={c.id} request={c} inCart={inCart.has(c.id)} />
        ))}
      </ul>

      {variant === "account" && data.totalPages > 1 && (
        <div className={styles.pager}>
          <button type="button" className={styles.linkButton} disabled={data.page <= 1} onClick={() => setPage((p) => p - 1)}>
            ← Newer
          </button>
          <span className={styles.muted}>
            Page {data.page} of {data.totalPages}
          </span>
          <button type="button" className={styles.linkButton} disabled={data.page >= data.totalPages} onClick={() => setPage((p) => p + 1)}>
            Older →
          </button>
        </div>
      )}
    </section>
  );
}