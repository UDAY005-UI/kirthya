"use client";

import Link from "next/link";
import { useState } from "react";
import { MAX_QTY } from "../../lib/cart-store";
import { formatInr } from "../../lib/format";
import { useCart, useCartActions } from "../../lib/queries";
import { useCartDrawer } from "./cart-ui";

const stepCls = "h-8 w-8 rounded-full bg-black/5 text-lg hover:bg-black/10 disabled:opacity-30";

export default function CartLines({ layout }: { layout: "drawer" | "page" }) {
  const { quote, isLoading, isError, refetch, signedIn } = useCart();
  const actions = useCartActions();
  const drawer = useCartDrawer();
  const [error, setError] = useState<string | null>(null);

  async function run(task: () => Promise<void>): Promise<void> {
    setError(null);
    try {
      await task();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update your cart");
    }
  }

  const closeDrawer = layout === "drawer" ? drawer.close : undefined;

  if (isLoading && quote.lines.length === 0) return <p className="text-sm text-black/60">Loading your cart…</p>;

  if (isError && quote.lines.length === 0) {
    return (
      <div className="flex flex-col gap-[16px]">
        <p role="alert" className="rounded-lg bg-red-100 px-4 py-3 text-base text-red-800">
          We could not load your cart.
        </p>
        <button type="button" className="self-start rounded-full bg-black px-[26px] py-2 text-center text-sm font-semibold !text-white transition-colors hover:bg-black/80 disabled:opacity-40" onClick={() => void refetch()}>
          Try again
        </button>
      </div>
    );
  }

  if (quote.lines.length === 0 && quote.issues.length === 0) {
    return (
      <div className="flex flex-col items-start gap-[10px] rounded-2xl border border-black/10 bg-white p-[26px] text-base">
        <p>Your cart is empty.</p>
        <Link href="/" onClick={closeDrawer} className="font-semibold underline underline-offset-4 disabled:opacity-30">
          Continue shopping
        </Link>
      </div>
    );
  }

  const blocked = quote.issues.length > 0;

  return (
    <div className="font-[family-name:var(--yaldevi-font)] font-light text-black">
      {blocked && (
        <div className="mb-[16px] flex flex-col gap-[10px] rounded-2xl bg-amber-100 p-[16px] text-base text-amber-900" role="status">
          <ul className="m-0 list-disc pl-5">
            {quote.issues.map((issue, i) => (
              <li key={`${issue.variantId}-${i}`}>{issue.message}</li>
            ))}
          </ul>
          <button type="button" className="self-start rounded-full bg-black px-[26px] py-2 text-center text-sm font-semibold !text-white transition-colors hover:bg-black/80 disabled:opacity-40" disabled={actions.pending} onClick={() => void run(() => actions.syncToQuote(quote))}>
            Update my cart
          </button>
        </div>
      )}

      <ul className="m-0 flex list-none flex-col gap-[10px] p-0">
        {quote.lines.map((line) => {
          const max = Math.min(MAX_QTY, line.customizationId ? 1 : line.availableStock);
          const ref = { variantId: line.variantId, customizationId: line.customizationId };
          return (
            <li key={`${line.variantId}|${line.customizationId ?? ""}`} className="flex items-start justify-between gap-[16px] rounded-2xl border border-black/10 bg-white p-[26px]">
              <div>
                <Link href={`/p/${line.slug}`} onClick={closeDrawer} className="text-base font-semibold">
                  {line.productName}
                </Link>
                <div className="text-sm text-black/60">
                  Size {line.size === "FREE_SIZE" ? "Free size" : line.size} · {formatInr(line.unitPrice)} each
                </div>
                <div className="mt-[10px] flex items-center gap-[10px]">
                  <button type="button" className={stepCls} aria-label={`Decrease quantity of ${line.productName}`} disabled={line.qty <= 1} onClick={() => void run(() => actions.setQty(ref, line.qty - 1))}>
                    −
                  </button>
                  <span aria-label="Quantity">{line.qty}</span>
                  <button type="button" className={stepCls} aria-label={`Increase quantity of ${line.productName}`} disabled={line.qty >= max} onClick={() => void run(() => actions.setQty(ref, line.qty + 1))}>
                    +
                  </button>
                  <button
                    type="button"
                    className="ml-[10px] text-sm font-semibold underline underline-offset-4"
                    onClick={() => void run(() => actions.remove(ref))}
                  >
                    Remove
                  </button>
                </div>
              </div>
              <strong>{formatInr(line.lineTotal)}</strong>
            </li>
          );
        })}
      </ul>

      {error && (
        <p role="alert" className="rounded-lg bg-red-100 px-4 py-3 text-base text-red-800">
          {error}
        </p>
      )}

      <div className="mt-[16px] flex flex-col gap-[10px] rounded-2xl border border-black/10 bg-white p-[26px] text-base">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span>{formatInr(quote.subtotal)}</span>
        </div>
        <div className="flex justify-between">
          <span>Shipping</span>
          <span>{quote.shippingFee > 0 ? formatInr(quote.shippingFee) : "Calculated at checkout"}</span>
        </div>
        <div className="flex justify-between border-t border-black/10 pt-[10px] text-lg font-semibold">
          <span>Total</span>
          <span>{formatInr(quote.total)}</span>
        </div>
      </div>

      <div className="mt-[16px] flex flex-col items-start gap-[10px]">
        {blocked || quote.lines.length === 0 ? (
          <button type="button" className="self-start rounded-full bg-black px-[26px] py-2 text-center text-sm font-semibold !text-white transition-colors hover:bg-black/80 disabled:opacity-40" disabled>
            Checkout
          </button>
        ) : (
          <Link href="/checkout" className="self-start rounded-full bg-black px-[26px] py-2 text-center text-sm font-semibold !text-white transition-colors hover:bg-black/80 disabled:opacity-40" onClick={closeDrawer}>
            Checkout
          </Link>
        )}
        {!signedIn && <span className="text-sm text-black/60">You will be asked to sign in or sign up first. Your cart is kept.</span>}
        {layout === "drawer" && (
          <Link href="/cart" onClick={closeDrawer} className="font-semibold underline underline-offset-4 disabled:opacity-30">
            View full cart
          </Link>
        )}
      </div>
    </div>
  );
}