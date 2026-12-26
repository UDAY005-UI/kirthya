"use client";

import { useUser } from "@clerk/nextjs";
import type { AddressInput, CheckoutResponse } from "@repo/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { Mooli } from "next/font/google";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { SavedAddress } from "../../lib/address-form";
import { ApiError } from "../../lib/api-client";
import { formatInr } from "../../lib/format";
import { useApi, useCart } from "../../lib/queries";
import AddressForm from "../address/AddressForm";
import RazorpayButton, { StartHandledError } from "./RazorpayButton";

const ADDRESSES_KEY = ["addresses"] as const;
const KEY_STORE = "kirthya:checkout-key";

const mooli = Mooli({ subsets: ["latin"], weight: "400", display: "swap" });

const headingCls = `${mooli.className} m-0 text-[1.272rem] font-normal sm:text-[1.618rem]`;
const cardCls = "rounded-2xl border border-black/10 bg-white p-[26px]";
const buttonBase =
  "cursor-pointer rounded-full px-[26px] py-3 text-center text-sm font-semibold transition-opacity hover:opacity-85 disabled:cursor-default disabled:opacity-50";
const primary = `${buttonBase} bg-black text-white`;
const secondary = `${buttonBase} border border-black/10 bg-white text-black`;
const linkButton = "cursor-pointer self-start bg-transparent p-0 text-base font-semibold underline underline-offset-4";
const muted = "m-0 text-base text-black/60";
const errorBox = "m-0 rounded-lg bg-red-100 px-4 py-3 text-base text-red-800";
const row = "flex justify-between gap-4";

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
    // Storage can be unavailable; nothing to clean up then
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
      <ol className="m-0 flex list-none flex-wrap gap-[10px] p-0" aria-label="Checkout steps">
        {STEPS.map(([key, label], i) => (
          <li
            key={key}
            className={`rounded-full px-[26px] py-2 text-sm font-semibold transition-colors ${
              i === currentIndex ? "bg-black text-white" : i < currentIndex ? "bg-white text-black" : "bg-white text-black/40"
            }`}
            aria-current={i === currentIndex ? "step" : undefined}
          >
            {i + 1}. {label}
          </li>
        ))}
      </ol>

      <AnimatePresence mode="wait">
        <motion.div
          key={step}
          className="mt-[42px]"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -16 }}
          transition={{ duration: 0.382 }}
        >
          {step === "address" && (
            <section className="flex flex-col gap-[26px]" aria-labelledby="step-address">
              <h2 id="step-address" className={headingCls}>
                Delivery address
              </h2>

              {addresses.isPending && <p className={`${muted} animate-pulse`}>Loading your addresses…</p>}
              {addresses.isError && (
                <div className="flex flex-col items-start gap-[16px]">
                  <p role="alert" className={errorBox}>
                    We could not load your addresses.
                  </p>
                  <button type="button" className={primary} onClick={() => void addresses.refetch()}>
                    Try again
                  </button>
                </div>
              )}

              {showForm && (
                <div className={cardCls}>
                  <AddressForm
                    submitLabel="Save and use this address"
                    onSubmit={saveNewAddress}
                    onCancel={list.length > 0 ? () => setAdding(false) : undefined}
                  />
                </div>
              )}

              {addresses.isSuccess && !showForm && (
                <>
                  <div role="radiogroup" aria-label="Delivery address" className="flex flex-col gap-[16px]">
                    {list.map((a) => (
                      <motion.label
                        key={a.id}
                        whileHover={{ y: -4 }}
                        className={`flex cursor-pointer items-start gap-[16px] rounded-2xl border bg-white p-[26px] text-base transition-colors hover:border-black ${
                          a.id === selectedId ? "border-black" : "border-black/10"
                        }`}
                      >
                        <input type="radio" name="address" className="mt-1 accent-black" checked={a.id === selectedId} onChange={() => setSelectedId(a.id)} />
                        <span>
                          <span className={`${mooli.className} text-lg`}>{a.receiverName}</span> · {a.receiverPhone}
                          {a.isDefault && <em> · Default</em>}
                          <span className="block text-black/60">{streetLine(a)}</span>
                          <span className="block text-black/60">
                            {a.city}, {a.state} {a.pincode}
                          </span>
                        </span>
                      </motion.label>
                    ))}
                  </div>
                  <div className="flex flex-col gap-[10px] sm:flex-row">
                    <button type="button" className={primary} disabled={!selected} onClick={() => setStep("review")}>
                      Deliver to this address
                    </button>
                    <button type="button" className={secondary} onClick={() => setAdding(true)}>
                      Add a new address
                    </button>
                  </div>
                </>
              )}
            </section>
          )}

          {step === "review" && selected && (
            <section className="flex flex-col gap-[26px]" aria-labelledby="step-review">
              <h2 id="step-review" className={headingCls}>
                Review your order
              </h2>

              <div className={`${cardCls} flex flex-col gap-[10px] text-base`}>
                <span className={`${mooli.className} text-lg`}>Delivering to {selected.receiverName}</span>
                <span className="text-black/60">
                  {streetLine(selected)}, {selected.city}, {selected.state} {selected.pincode}
                </span>
                <button type="button" className={linkButton} onClick={() => setStep("address")}>
                  Change address
                </button>
              </div>

              {cartLoading && quote.lines.length === 0 && <p className={`${muted} animate-pulse`}>Loading your cart…</p>}
              {cartError && quote.lines.length === 0 && (
                <p role="alert" className={errorBox}>
                  We could not load your cart. Please refresh the page.
                </p>
              )}

              {!cartLoading && quote.lines.length === 0 && quote.issues.length === 0 && !cartError && (
                <p className={muted}>
                  Your cart is empty.{" "}
                  <Link href="/" className="underline underline-offset-4">
                    Continue shopping
                  </Link>
                </p>
              )}

              {quote.issues.length > 0 && (
                <div className="rounded-lg bg-amber-100 px-4 py-3 text-base text-amber-900" role="status">
                  <ul className="m-0 list-disc pl-5">
                    {quote.issues.map((issue, i) => (
                      <li key={`${issue.variantId}-${i}`}>{issue.message}</li>
                    ))}
                  </ul>
                  <Link href="/cart" className="mt-2 inline-block font-semibold underline underline-offset-4">
                    Fix this in your cart
                  </Link>
                </div>
              )}

              {quote.lines.length > 0 && (
                <div className={`${cardCls} text-base`}>
                  <ul className="m-0 list-none divide-y divide-black/5 border-b border-black/10 p-0">
                    {quote.lines.map((line) => (
                      <li key={line.variantId} className={`${row} py-3`}>
                        <span>
                          {line.productName}
                          <span className="text-black/60">
                            {" "}
                            · Size {line.size === "FREE_SIZE" ? "Free size" : line.size} · Qty {line.qty}
                          </span>
                        </span>
                        <span className="shrink-0 font-semibold">{formatInr(line.lineTotal)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-[16px] flex flex-col gap-[10px]">
                    <div className={row}>
                      <span>Subtotal</span>
                      <span>{formatInr(quote.subtotal)}</span>
                    </div>
                    <div className={row}>
                      <span>Shipping</span>
                      <span>{quote.shippingFee > 0 ? formatInr(quote.shippingFee) : "Free"}</span>
                    </div>
                    <div className={`${row} border-t border-black/10 pt-3 text-xl font-semibold`}>
                      <span>Total</span>
                      <span>{formatInr(quote.total)}</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-[10px] sm:flex-row">
                <button type="button" className={primary} disabled={blocked} onClick={() => setStep("pay")}>
                  Continue to payment
                </button>
                <Link href="/cart" className={secondary}>
                  Edit cart
                </Link>
              </div>
            </section>
          )}

          {step === "pay" && selected && (
            <section className="flex flex-col gap-[26px]" aria-labelledby="step-pay">
              <h2 id="step-pay" className={headingCls}>
                Pay
              </h2>
              <div className={`${cardCls} flex flex-col gap-[10px]`}>
                <span className="text-3xl font-semibold">{formatInr(quote.total)}</span>
                <span className="text-sm text-black/60">
                  {quote.lines.reduce((n, l) => n + l.qty, 0)} item(s), delivering to {selected.receiverName}, {selected.city} {selected.pincode}
                </span>
              </div>
              <p className={muted}>You will pay securely with Razorpay: UPI, cards, netbanking and wallets.</p>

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

              <button type="button" className={linkButton} onClick={() => setStep("review")}>
                Back to review
              </button>
            </section>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}