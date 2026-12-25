import { SIZES, type Size } from "@repo/shared";
import type { VariantRow } from "./product-form";

export const SIZE_DEFAULTS_KEY = "kirthya:admin:size-defaults:v2";

export interface StoredSize {
  size: Size;
  priceDelta: string;
}

export interface SizeDefaults {
  sizes: StoredSize[];
  stock: string;
}

const STOCK = /^\d{1,7}$/;
const DELTA = /^-?\d{1,7}(\.\d{1,2})?$/;

const empty = (): SizeDefaults => ({ sizes: [], stock: "" });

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
    const { size, priceDelta } = entry as Record<string, unknown>;
    if (typeof size !== "string" || !(SIZES as readonly string[]).includes(size) || seen.has(size)) continue;
    seen.add(size);

    const deltaText = typeof priceDelta === "string" ? priceDelta.trim() : "";
    result.push({ size: size as Size, priceDelta: DELTA.test(deltaText) ? deltaText : "0" });
  }
  return result;
}

export function sanitizeDefaults(input: unknown): SizeDefaults {
  if (!input || typeof input !== "object") return empty();
  const { sizes, stock } = input as Record<string, unknown>;
  const stockText = typeof stock === "string" ? stock.trim() : "";
  return { sizes: sanitizeSizes(sizes), stock: STOCK.test(stockText) ? stockText : "" };
}

export function loadSizeDefaults(): SizeDefaults {
  try {
    const raw = storage()?.getItem(SIZE_DEFAULTS_KEY);
    return raw ? sanitizeDefaults(JSON.parse(raw)) : empty();
  } catch {
    return empty();
  }
}

export function saveSizeDefaults(rows: readonly VariantRow[], stock: string): void {
  const clean = sanitizeDefaults({
    sizes: rows.filter((r) => r.enabled).map((r) => ({ size: r.size, priceDelta: r.priceDelta })),
    stock,
  });
  try {
    if (clean.sizes.length === 0 && !clean.stock) storage()?.removeItem(SIZE_DEFAULTS_KEY);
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
    return s ? { ...row, enabled: true, priceDelta: s.priceDelta } : row;
  });
}