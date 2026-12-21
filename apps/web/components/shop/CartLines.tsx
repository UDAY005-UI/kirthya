"use client";

import Link from "next/link";
import { useState } from "react";
import { MAX_QTY } from "../../lib/cart-store";
import { formatInr } from "../../lib/format";
import { useCart, useCartActions } from "../../lib/queries";
import { useCartDrawer } from "./cart-ui";
import styles from "./shop.module.css";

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

  if (isLoading && quote.lines.length === 0) return <p className={styles.muted}>Loading your cart…</p>;

  if (isError && quote.lines.length === 0) {
    return (
      <div>
        <p role="alert" className={styles.error}>
          We could not load your cart.
        </p>
        <button type="button" className={styles.button} onClick={() => void refetch()}>
          Try again
        </button>
      </div>
    );
  }

  if (quote.lines.length === 0 && quote.issues.length === 0) {
    return (
      <div className={styles.empty}>
        <p>Your cart is empty.</p>
        <Link href="/" onClick={closeDrawer}>
          Continue shopping
        </Link>
      </div>
    );
  }

  const blocked = quote.issues.length > 0;

  return (
    <div>
      {blocked && (
        <div className={styles.notice} role="status">
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {quote.issues.map((issue, i) => (
              <li key={`${issue.variantId}-${i}`}>{issue.message}</li>
            ))}
          </ul>
          <button type="button" className={styles.button} style={{ marginTop: 8 }} disabled={actions.pending} onClick={() => void run(() => actions.syncToQuote(quote))}>
            Update my cart
          </button>
        </div>
      )}

      <ul className={styles.cartList}>
        {quote.lines.map((line) => {
          const max = Math.min(MAX_QTY, line.customizationId ? 1 : line.availableStock);
          const ref = { variantId: line.variantId, customizationId: line.customizationId };
          return (
            <li key={`${line.variantId}|${line.customizationId ?? ""}`} className={styles.cartLine}>
              <div>
                <Link href={`/p/${line.slug}`} onClick={closeDrawer}>
                  {line.productName}
                </Link>
                <div className={styles.muted}>
                  Size {line.size === "FREE_SIZE" ? "Free size" : line.size} · {formatInr(line.unitPrice)} each
                </div>
                <div className={styles.stepper}>
                  <button type="button" aria-label={`Decrease quantity of ${line.productName}`} disabled={line.qty <= 1} onClick={() => void run(() => actions.setQty(ref, line.qty - 1))}>
                    −
                  </button>
                  <span aria-label="Quantity">{line.qty}</span>
                  <button type="button" aria-label={`Increase quantity of ${line.productName}`} disabled={line.qty >= max} onClick={() => void run(() => actions.setQty(ref, line.qty + 1))}>
                    +
                  </button>
                  <button
                    type="button"
                    className={styles.linkButton}
                    style={{ width: "auto", height: "auto", minWidth: 0, padding: "0 4px", background: "none", border: "none" }}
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
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}

      <div className={styles.totals} style={{ marginTop: 16 }}>
        <div className={styles.totalRow}>
          <span>Subtotal</span>
          <span>{formatInr(quote.subtotal)}</span>
        </div>
        <div className={styles.totalRow}>
          <span>Shipping</span>
          <span>{quote.shippingFee > 0 ? formatInr(quote.shippingFee) : "Calculated at checkout"}</span>
        </div>
        <div className={`${styles.totalRow} ${styles.grandTotal}`}>
          <span>Total</span>
          <span>{formatInr(quote.total)}</span>
        </div>
      </div>

      <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 8 }}>
        {blocked || quote.lines.length === 0 ? (
          <button type="button" className={styles.button} disabled>
            Checkout
          </button>
        ) : (
          <Link href="/checkout" className={styles.button} onClick={closeDrawer}>
            Checkout
          </Link>
        )}
        {!signedIn && <span className={styles.muted}>You will be asked to sign in or sign up first. Your cart is kept.</span>}
        {layout === "drawer" && (
          <Link href="/cart" onClick={closeDrawer}>
            View full cart
          </Link>
        )}
      </div>
    </div>
  );
}