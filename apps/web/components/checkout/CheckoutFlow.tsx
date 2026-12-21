"use client";

import { useUser } from "@clerk/nextjs";
import type { AddressInput, CheckoutResponse } from "@repo/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { SavedAddress } from "../../lib/address-form";
import { ApiError } from "../../lib/api-client";
import { formatInr } from "../../lib/format";
import { useApi, useCart } from "../../lib/queries";
import AddressForm from "../address/AddressForm";
import styles from "./checkout.module.css";
import RazorpayButton, { StartHandledError } from "./RazorpayButton";

const ADDRESSES_KEY = ["addresses"] as const;
const KEY_STORE = "kirthya:checkout-key";

type Step = "address" | "review" | "pay";
const STEPS: [Step, string][] = [
  ["address", "Address"],
  ["review", "Review"],
  ["pay", "Pay"],
];

function checkoutKey(addressId: string): string {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY_STORE) ?? "null") as { addressId?: string; key?: string } | null;
    if (saved?.addressId === addressId && saved.key) return saved.key;
    const key = crypto.randomUUID();
    sessionStorage.setItem(KEY_STORE, JSON.stringify({ addressId, key }));
    return key;
  } catch {
    return crypto.randomUUID();
  }
}

function forgetCheckoutKey(): void {
  try {
    sessionStorage.removeItem(KEY_STORE);
  } catch {
  }
}

const streetLine = (a: SavedAddress): string => [a.house, a.street, a.area, a.landmark].filter(Boolean).join(", ");

export default function CheckoutFlow() {
  const router = useRouter();
  const api = useApi();
  const qc = useQueryClient();
  const { user } = useUser();
  const { quote, isLoading: cartLoading, isError: cartError, refetch: refetchCart } = useCart();
  const addresses = useQuery({ queryKey: ADDRESSES_KEY, queryFn: () => api<SavedAddress[]>("/addresses") });

  const [step, setStep] = useState<Step>("address");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const list = addresses.data ?? [];
  const selected = list.find((a) => a.id === selectedId) ?? null;
  const showForm = adding || (addresses.isSuccess && list.length === 0);

  useEffect(() => {
    if (list.length === 0 || (selectedId && list.some((a) => a.id === selectedId))) return;
    const first = list.find((a) => a.isDefault) ?? list[0];
    if (first) setSelectedId(first.id);
  }, [list, selectedId]);

  async function saveNewAddress(data: AddressInput): Promise<string | null> {
    try {
      const created = await api<SavedAddress>("/addresses", { method: "POST", body: data });
      await qc.invalidateQueries({ queryKey: ADDRESSES_KEY });
      setSelectedId(created.id);
      setAdding(false);
      return null;
    } catch (err) {
      return err instanceof ApiError ? err.message : "Could not save the address";
    }
  }

  async function startCheckout(): Promise<CheckoutResponse> {
    if (!selected) throw new Error("Choose a delivery address first");
    try {
      return await api<CheckoutResponse>("/checkout", {
        method: "POST",
        body: { addressId: selected.id },
        idempotencyKey: checkoutKey(selected.id),
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const details = err.details as { orderId?: string; issues?: unknown } | undefined;
        if (details?.orderId) {
          forgetCheckoutKey();
          router.push(`/orders/${details.orderId}`);
          throw new StartHandledError();
        }
        if (details?.issues) {
          void refetchCart();
          setStep("review");
        }
      }
      throw err;
    }
  }

  const blocked = quote.issues.length > 0 || quote.lines.length === 0;
  const currentIndex = STEPS.findIndex(([key]) => key === step);

  return (
    <div>
      <ol className={styles.steps} aria-label="Checkout steps">
        {STEPS.map(([key, label], i) => (
          <li key={key} className={`${styles.step} ${i === currentIndex ? styles.stepActive : i < currentIndex ? styles.stepDone : ""}`} aria-current={i === currentIndex ? "step" : undefined}>
            {i + 1}. {label}
          </li>
        ))}
      </ol>

      {step === "address" && (
        <section className={styles.section} aria-labelledby="step-address">
          <h2 id="step-address">Delivery address</h2>

          {addresses.isPending && <p className={styles.muted}>Loading your addresses…</p>}
          {addresses.isError && (
            <div>
              <p role="alert" className={styles.error}>
                We could not load your addresses.
              </p>
              <button type="button" className={styles.button} style={{ marginTop: 12 }} onClick={() => void addresses.refetch()}>
                Try again
              </button>
            </div>
          )}

          {showForm && (
            <AddressForm
              submitLabel="Save and use this address"
              onSubmit={saveNewAddress}
              onCancel={list.length > 0 ? () => setAdding(false) : undefined}
            />
          )}

          {addresses.isSuccess && !showForm && (
            <>
              <div role="radiogroup" aria-label="Delivery address" className={styles.section}>
                {list.map((a) => (
                  <label key={a.id} className={`${styles.option} ${a.id === selectedId ? styles.optionSelected : ""}`}>
                    <input type="radio" name="address" checked={a.id === selectedId} onChange={() => setSelectedId(a.id)} />
                    <span>
                      <strong>{a.receiverName}</strong> · {a.receiverPhone}
                      {a.isDefault && <em> · Default</em>}
                      <br />
                      {streetLine(a)}
                      <br />
                      {a.city}, {a.state} {a.pincode}
                    </span>
                  </label>
                ))}
              </div>
              <div className={styles.actions}>
                <button type="button" className={styles.button} disabled={!selected} onClick={() => setStep("review")}>
                  Deliver to this address
                </button>
                <button type="button" className={styles.secondary} onClick={() => setAdding(true)}>
                  Add a new address
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {step === "review" && selected && (
        <section className={styles.section} aria-labelledby="step-review">
          <h2 id="step-review">Review your order</h2>

          <div className={styles.card}>
            <p>
              <strong>Delivering to {selected.receiverName}</strong>
            </p>
            <p>
              {streetLine(selected)}, {selected.city}, {selected.state} {selected.pincode}
            </p>
            <div>
              <button type="button" className={styles.linkButton} onClick={() => setStep("address")}>
                Change address
              </button>
            </div>
          </div>

          {cartLoading && quote.lines.length === 0 && <p className={styles.muted}>Loading your cart…</p>}
          {cartError && quote.lines.length === 0 && (
            <p role="alert" className={styles.error}>
              We could not load your cart. Please refresh the page.
            </p>
          )}

          {!cartLoading && quote.lines.length === 0 && quote.issues.length === 0 && !cartError && (
            <p className={styles.empty}>
              Your cart is empty. <Link href="/">Continue shopping</Link>
            </p>
          )}

          {quote.issues.length > 0 && (
            <div className={styles.notice} role="status">
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {quote.issues.map((issue, i) => (
                  <li key={`${issue.variantId}-${i}`}>{issue.message}</li>
                ))}
              </ul>
              <p style={{ margin: "8px 0 0" }}>
                <Link href="/cart">Fix this in your cart</Link>
              </p>
            </div>
          )}

          {quote.lines.length > 0 && (
            <>
              <ul className={styles.lines}>
                {quote.lines.map((line) => (
                  <li key={`${line.variantId}|${line.customizationId ?? ""}`} className={styles.line}>
                    <span>
                      {line.productName}
                      <span className={styles.muted}>
                        {" "}
                        · Size {line.size === "FREE_SIZE" ? "Free size" : line.size} · Qty {line.qty}
                      </span>
                    </span>
                    <strong>{formatInr(line.lineTotal)}</strong>
                  </li>
                ))}
              </ul>
              <div className={styles.totals}>
                <div className={styles.totalRow}>
                  <span>Subtotal</span>
                  <span>{formatInr(quote.subtotal)}</span>
                </div>
                <div className={styles.totalRow}>
                  <span>Shipping</span>
                  <span>{quote.shippingFee > 0 ? formatInr(quote.shippingFee) : "Free"}</span>
                </div>
                <div className={`${styles.totalRow} ${styles.grandTotal}`}>
                  <span>Total</span>
                  <span>{formatInr(quote.total)}</span>
                </div>
              </div>
            </>
          )}

          <div className={styles.actions}>
            <button type="button" className={styles.button} disabled={blocked} onClick={() => setStep("pay")}>
              Continue to payment
            </button>
            <Link href="/cart" className={styles.secondary}>
              Edit cart
            </Link>
          </div>
        </section>
      )}

      {step === "pay" && selected && (
        <section className={styles.section} aria-labelledby="step-pay">
          <h2 id="step-pay">Pay</h2>
          <div className={styles.card}>
            <p>
              <strong>{formatInr(quote.total)}</strong> to pay · {quote.lines.reduce((n, l) => n + l.qty, 0)} item(s)
            </p>
            <p className={styles.muted}>
              Deliver to {selected.receiverName}, {selected.city} {selected.pincode}
            </p>
          </div>
          <p className={styles.muted}>You will pay securely with Razorpay: UPI, cards, netbanking and wallets.</p>

          <RazorpayButton
            label={`Pay ${formatInr(quote.total)}`}
            disabled={blocked}
            prefill={{ name: selected.receiverName, email: user?.primaryEmailAddress?.emailAddress, contact: selected.receiverPhone }}
            start={startCheckout}
            onPaid={(orderId) => {
              forgetCheckoutKey();
              router.push(`/orders/${orderId}`);
            }}
          />

          <div>
            <button type="button" className={styles.linkButton} onClick={() => setStep("review")}>
              Back to review
            </button>
          </div>
        </section>
      )}
    </div>
  );
}