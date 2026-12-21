"use client";

import { formatInr } from "../../lib/format";
import type { StoreVariant } from "../../lib/store-types";
import styles from "./shop.module.css";

interface Props {
  variants: StoreVariant[];
  value: string;
  onChange: (variantId: string) => void;
}

const sizeLabel = (size: string): string => (size === "FREE_SIZE" ? "Free size" : size);
const extraLabel = (delta: number): string => `${delta > 0 ? "+" : "−"}${formatInr(Math.abs(delta))}`;

export default function SizeSelector({ variants, value, onChange }: Props) {
  return (
    <div role="radiogroup" aria-label="Size" className={styles.sizes}>
      {variants.map((v) => {
        const selected = v.id === value;
        return (
          <button
            key={v.id}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={!v.inStock}
            onClick={() => onChange(v.id)}
            className={`${styles.sizeButton} ${selected ? styles.sizeSelected : ""} ${!v.inStock ? styles.sizeSoldOut : ""}`}
          >
            {sizeLabel(v.size)}
            {!v.inStock ? (
              <span className={styles.sizeExtra}> Sold out</span>
            ) : v.priceDelta !== 0 ? (
              <span className={styles.sizeExtra}> {extraLabel(v.priceDelta)}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}