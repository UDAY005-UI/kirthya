import { SIZES, type Size } from "@repo/shared";
import type { VariantRow } from "./product-form";

export const SIZE_DEFAULTS_KEY = "kirthya:admin:size-defaults:v1";

export interface StoredSize {
  size: Size;
  stock: string;
  priceDelta: string;
}

const STOCK = /^\d{1,7}$/;
const DELTA = /^-?\d{1,7}(\.\d{1,2})?$/;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function sanitizeSizes(input: unknown): StoredSize[] {
  if (!Array.isArray(input)) return [];

  const seen = new Set<string>();
  const result: StoredSize[] = [];
  for (const entry of input) {
    if (!entry || typeof entry !== "object") continue;
    const { size, stock, priceDelta } = entry as Record<string, unknown>;
    if (typeof size !== "string" || !(SIZES as readonly string[]).includes(size) || seen.has(size)) continue;
    seen.add(size);

    const stockText = typeof stock === "string" ? stock.trim() : "";
    const deltaText = typeof priceDelta === "string" ? priceDelta.trim() : "";
    result.push({
      size: size as Size,
      stock: STOCK.test(stockText) ? stockText : "0",
      priceDelta: DELTA.test(deltaText) ? deltaText : "0",
    });
  }
  return result;
}

export function loadSizeDefaults(): StoredSize[] {
  try {
    const raw = storage()?.getItem(SIZE_DEFAULTS_KEY);
    return raw ? sanitizeSizes(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export function saveSizeDefaults(rows: readonly VariantRow[]): void {
  const clean = sanitizeSizes(rows.filter((r) => r.enabled).map((r) => ({ size: r.size, stock: r.stock, priceDelta: r.priceDelta })));
  try {
    if (clean.length === 0) storage()?.removeItem(SIZE_DEFAULTS_KEY);
    else storage()?.setItem(SIZE_DEFAULTS_KEY, JSON.stringify(clean));
  } catch {
  }
}

export function clearSizeDefaults(): void {
  try {
    storage()?.removeItem(SIZE_DEFAULTS_KEY);
  } catch {
  }
}

export function applySizeDefaults(rows: VariantRow[], stored: StoredSize[]): VariantRow[] {
  const bySize = new Map(stored.map((s) => [s.size, s]));
  return rows.map((row) => {
    const s = bySize.get(row.size);
    return s ? { ...row, enabled: true, stock: s.stock, priceDelta: s.priceDelta } : row;
  });
}