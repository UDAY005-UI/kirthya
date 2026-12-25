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

const LIMIT = { account: 10, cart: 50 } as const;

const PILL: Record<Customization["status"], string> = {
  PENDING: "bg-amber-100 text-amber-900",
  APPROVED: "bg-green-100 text-green-800",
  REJECTED: "bg-red-100 text-red-800",
  EXPIRED: "bg-black/10 text-black/60",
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

  if (product.isPending) return <p className="text-sm text-black/60">Loading sizes…</p>;
  if (product.isError) return <p className="text-sm text-black/60">This product is no longer available.</p>;
  if (sizes.length === 0) return <p className="text-sm text-black/60">Every size is sold out right now.</p>;

  return (
    <div className="flex flex-col items-start gap-[10px]">
      <div className="flex flex-wrap items-center gap-[10px]">
        <span className="text-sm text-black/60">Size</span>
        {sizes.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-pressed={chosen === v.id}
            onClick={() => setVariantId(v.id)}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${chosen === v.id ? "bg-black text-white" : "bg-black/5 text-black"}`}
          >
            {v.size === "FREE_SIZE" ? "Free size" : v.size}
          </button>
        ))}
      </div>
      <button type="button" className="self-start rounded-full bg-black px-[26px] py-2 text-center text-sm font-semibold !text-white transition-colors hover:bg-black/80 disabled:opacity-40" disabled={busy} onClick={() => void add()}>
        {busy ? "Adding…" : "Add to cart"}
      </button>
      {error && (
        <p role="alert" className="rounded-lg bg-red-100 px-4 py-3 text-base text-red-800">
          {error}
        </p>
      )}
    </div>
  );
}

function RequestCard({ request, inCart }: { request: Customization; inCart: boolean }) {
  const usable = isUsable(request);

  return (
    <li className="flex flex-col gap-[10px] rounded-2xl border border-black/10 bg-white p-[26px]">
      <div className="flex flex-wrap items-center justify-between gap-[10px]">
        <Link href={`/p/${request.product.slug}`} className="text-lg font-semibold">{request.product.name}</Link>
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${PILL[request.status]}`}>{STATUS_LABEL[request.status]}</span>
      </div>
      <p className="text-sm text-black/60">Requested {formatOrderDate(request.createdAt)}</p>

      <p className="whitespace-pre-wrap text-base">{request.notes}</p>

      {request.images.length > 0 && (
        <div className="flex flex-wrap gap-[10px]">
          {request.images.map((publicId, i) => {
            const src = cloudinaryImage(publicId, 160, 160);
            return src ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={publicId} src={src} alt={`Reference image ${i + 1}`} width={80} height={80} className="rounded-lg object-cover" />
            ) : null;
          })}
        </div>
      )}

      {request.status === "PENDING" && <p className="text-sm text-black/60">We are reviewing your request and will email you when we reply.</p>}

      {request.status === "APPROVED" && request.finalPrice !== null && (
        <>
          <div className="flex flex-col gap-1 rounded-2xl bg-black/5 p-[16px] text-base">
            <strong>{formatInr(request.finalPrice)} for one piece</strong>
            {request.leadTime !== null && <span>Made in about {request.leadTime} days</span>}
            {request.expiresAt && <span>{usable ? `Price valid until ${formatOrderDate(request.expiresAt)}` : "This price is no longer open"}</span>}
            {request.adminNotes && <span>Note from us: {request.adminNotes}</span>}
          </div>
          {usable &&
            (inCart ? (
              <p className="text-sm text-black/60">
                In your cart. <Link href="/cart" className="font-semibold underline underline-offset-4 disabled:opacity-30">View cart</Link>
              </p>
            ) : (
              <AddToCartRow request={request} />
            ))}
          {!usable && <p className="text-sm text-black/60">This quote has been used in an order or has run out of time.</p>}
        </>
      )}

      {request.status === "EXPIRED" && (
        <p className="text-sm text-black/60">
          This quote expired before it was bought. <Link href={`/p/${request.product.slug}`} className="font-semibold underline underline-offset-4 disabled:opacity-30">Send a new request</Link> from the product page.
        </p>
      )}

      {request.status === "REJECTED" && (
        <p className="text-sm text-black/60">
          We could not take this request{request.adminNotes ? `: ${request.adminNotes}` : "."} You are welcome to{" "}
          <Link href={`/p/${request.product.slug}`} className="font-semibold underline underline-offset-4 disabled:opacity-30">send a new one</Link>.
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

  if (query.isPending) return variant === "cart" ? null : <p className="text-sm text-black/60">Loading your requests…</p>;

  if (query.isError) {
    return variant === "cart" ? null : (
      <div>
        <p role="alert" className="rounded-lg bg-red-100 px-4 py-3 text-base text-red-800">
          We could not load your requests.
        </p>
        <button type="button" className="self-start rounded-full bg-black px-[26px] py-2 text-center text-sm font-semibold !text-white transition-colors hover:bg-black/80 disabled:opacity-40" onClick={() => void query.refetch()}>
          Try again
        </button>
      </div>
    );
  }

  const data = query.data;
  const items = variant === "cart" ? data.items.filter((c) => c.status === "PENDING" || isUsable(c)) : data.items;

  if (items.length === 0) {
    return variant === "cart" ? null : (
      <p className="rounded-2xl border border-black/10 bg-white p-[26px] text-base text-black/60">
        You have not sent any customization requests yet. Open a customizable product and choose &quot;Request a quote&quot;. <Link href="/" className="font-semibold underline underline-offset-4 disabled:opacity-30">Browse products</Link>
      </p>
    );
  }

  return (
    <section aria-label="Customization requests" className="font-[family-name:var(--yaldevi-font)] font-light text-black">
      {variant === "cart" && <h2 className="mb-[26px] text-[1.618rem]">Your customization requests</h2>}
      <ul className="m-0 flex list-none flex-col gap-[16px] p-0">
        {items.map((c) => (
          <RequestCard key={c.id} request={c} inCart={inCart.has(c.id)} />
        ))}
      </ul>

      {variant === "account" && data.totalPages > 1 && (
        <div className="mt-[26px] flex items-center justify-between gap-[16px]">
          <button type="button" className="font-semibold underline underline-offset-4 disabled:opacity-30" disabled={data.page <= 1} onClick={() => setPage((p) => p - 1)}>
            ← Newer
          </button>
          <span className="text-sm text-black/60">
            Page {data.page} of {data.totalPages}
          </span>
          <button type="button" className="font-semibold underline underline-offset-4 disabled:opacity-30" disabled={data.page >= data.totalPages} onClick={() => setPage((p) => p + 1)}>
            Older →
          </button>
        </div>
      )}
    </section>
  );
}