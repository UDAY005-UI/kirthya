"use client";

import { useState } from "react";
import { useCartActions } from "../../lib/queries";
import { SITE_URL } from "../../lib/site";
import type { StoreProduct } from "../../lib/store-types";
import { customizeLink } from "../../lib/whatsapp";
import { useCartDrawer } from "./cart-ui";
import PincodeCheck from "./PincodeCheck";
import PriceDisplay from "./PriceDisplay";
import SizeSelector from "./SizeSelector";

const MAX_QTY = 10;

const fieldLabel = "text-[10px] font-bold uppercase tracking-[0.18em]";
const stepButton = "size-8 cursor-pointer text-sm disabled:cursor-default disabled:opacity-35";
const cta = "w-full cursor-pointer rounded-xs border border-[#292929] px-4 py-3 text-[11px] uppercase tracking-[0.22em] disabled:cursor-default disabled:opacity-50";

export default function ProductPurchase({ product }: { product: StoreProduct }) {
  const sellable = product.variants.filter((v) => v.isActive);
  const [variantId, setVariantId] = useState((sellable.find((v) => v.inStock) ?? sellable[0])?.id ?? "");
  const [qty, setQty] = useState(1);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { add } = useCartActions();
  const drawer = useCartDrawer();

  const selected = sellable.find((v) => v.id === variantId);
  const canBuy = Boolean(selected?.inStock);
  const sizeName = selected ? (selected.size === "FREE_SIZE" ? "Free size" : selected.size) : undefined;

  async function onAdd(): Promise<void> {
    if (!selected || !selected.inStock) return;
    setError(null);
    setAdding(true);
    try {
      await add(selected.id, qty);
      drawer.open();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add to cart");
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="flex flex-col gap-[18px]">
      <div className="flex flex-col gap-1">
        <PriceDisplay paise={selected?.unitPrice ?? product.priceFrom} className="text-[13px] font-semibold tracking-[0.14em]" testId="price" />
        <span className="text-[10px] tracking-widest opacity-70">Tax included</span>
      </div>

      <div>
        <div className="mb-2 flex items-baseline justify-between">
          <p className={fieldLabel}>Size</p>
          {product.sizeChart ? (
            <a href="#size-chart" className="text-[10px] uppercase tracking-[0.14em] text-inherit">
              Size chart
            </a>
          ) : null}
        </div>
        <div className="[&_button]:min-w-9 [&_button]:rounded-xs [&_button]:border [&_button]:border-[#292929]/45 [&_button]:bg-transparent [&_button]:px-2.5 [&_button]:py-1.5 [&_button]:text-[11px] [&_button]:tracking-widest">
          <SizeSelector variants={sellable} value={variantId} onChange={setVariantId} />
        </div>
      </div>

      <div>
        <p className={`${fieldLabel} mb-2`}>Quantity</p>
        <div className="inline-flex items-center rounded-xs border border-[#292929]/35">
          <button type="button" className={stepButton} onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="Decrease quantity">
            −
          </button>
          <span className="min-w-8 text-center text-xs" aria-live="polite">
            {qty}
          </span>
          <button type="button" className={stepButton} onClick={() => setQty((q) => Math.min(MAX_QTY, q + 1))} disabled={qty >= MAX_QTY} aria-label="Increase quantity">
            +
          </button>
        </div>
      </div>

      <button type="button" className={`${cta} bg-transparent text-[#292929]`} disabled={!canBuy || adding} onClick={() => void onAdd()}>
        {adding ? "Adding…" : canBuy ? "Add to cart" : "Sold out"}
      </button>

      {error && (
        <p role="alert" className="m-0 rounded bg-[#fdecea] px-3 py-2.5 text-[13px] text-[#b71c1c]">
          {error}
        </p>
      )}

      <PincodeCheck extraDays={product.fulfillmentType === "MADE_TO_ORDER" ? product.leadTimeDays : 0} />

      {product.isCustomizable && (
        <div className="flex flex-col gap-2">
          <a
            href={customizeLink({ productName: product.name, productUrl: `${SITE_URL}/p/${product.slug}`, size: sizeName })}
            target="_blank"
            rel="noopener noreferrer"
            className={`${cta} box-border block bg-[#292929] text-center text-[#EBE9DF]! no-underline`}
          >
            Customize on WhatsApp
          </a>
          <p className="m-0 text-[10px] tracking-widest opacity-70">Want changes to this piece? Chat with us directly on WhatsApp.</p>
        </div>
      )}
    </div>
  );
}