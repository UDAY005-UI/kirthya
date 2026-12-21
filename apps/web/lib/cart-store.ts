export const MAX_QTY = 10;
export const MAX_LINES = 20;
export const CART_KEY = "kirthya:cart:v1";

const CART_EVENT = "kirthya:cart-changed";
const MAX_ID_LENGTH = 64;

export interface CartLine {
  variantId: string;
  qty: number;
  customizationId?: string;
}

export const EMPTY_CART: CartLine[] = [];

export class CartFullError extends Error {
  constructor() {
    super(`Your cart is full (${MAX_LINES} items). Remove something to add more.`);
    this.name = "CartFullError";
  }
}

const clampQty = (n: number): number => (Number.isFinite(n) ? Math.min(MAX_QTY, Math.max(0, Math.floor(n))) : 0);

const sameLine = (l: CartLine, variantId: string, customizationId?: string): boolean =>
  l.variantId === variantId && (l.customizationId ?? undefined) === (customizationId ?? undefined);

export function addLine<T extends CartLine>(lines: readonly T[], variantId: string, qty = 1): T[] {
  const add = clampQty(qty);
  if (add < 1) return [...lines];

  const index = lines.findIndex((l) => sameLine(l, variantId));
  if (index >= 0) return lines.map((l, i) => (i === index ? { ...l, qty: clampQty(l.qty + add) } : l));
  if (lines.length >= MAX_LINES) throw new CartFullError();
  return [...lines, { variantId, qty: add } as T];
}

export function removeLine<T extends CartLine>(lines: readonly T[], variantId: string, customizationId?: string): T[] {
  return lines.filter((l) => !sameLine(l, variantId, customizationId));
}

export function setLineQty<T extends CartLine>(lines: readonly T[], variantId: string, qty: number, customizationId?: string): T[] {
  const next = clampQty(qty);
  if (next < 1) return removeLine(lines, variantId, customizationId);
  return lines.map((l) => (sameLine(l, variantId, customizationId) ? { ...l, qty: next } : l));
}

export function sanitizeLines(input: unknown): CartLine[] {
  if (!Array.isArray(input)) return [];

  const merged = new Map<string, number>();
  for (const entry of input) {
    if (!entry || typeof entry !== "object") continue;
    const { variantId, qty } = entry as { variantId?: unknown; qty?: unknown };
    if (typeof variantId !== "string" || variantId === "" || variantId.length > MAX_ID_LENGTH) continue;
    const q = typeof qty === "number" ? clampQty(qty) : 0;
    if (q < 1) continue;
    merged.set(variantId, clampQty((merged.get(variantId) ?? 0) + q));
  }
  return [...merged.entries()].slice(0, MAX_LINES).map(([variantId, qty]) => ({ variantId, qty }));
}

export function mergePayload(lines: readonly CartLine[]): { items: CartLine[] } {
  return { items: sanitizeLines(lines) };
}


function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; 
  }
}

function rawCart(): string | null {
  try {
    return storage()?.getItem(CART_KEY) ?? null;
  } catch {
    return null;
  }
}

function parse(raw: string | null): CartLine[] {
  if (!raw) return EMPTY_CART;
  try {
    const lines = sanitizeLines(JSON.parse(raw));
    return lines.length > 0 ? lines : EMPTY_CART;
  } catch {
    return EMPTY_CART; 
  }
}

let cachedRaw: string | null = null;
let cachedLines: CartLine[] = EMPTY_CART;
export function getCartSnapshot(): CartLine[] {
  const raw = rawCart();
  if (raw === cachedRaw) return cachedLines;
  cachedRaw = raw;
  cachedLines = parse(raw);
  return cachedLines;
}

export const readCart = (): CartLine[] => [...getCartSnapshot()];

function notify(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CART_EVENT));
}

export function writeCart(lines: readonly CartLine[]): void {
  try {
    storage()?.setItem(CART_KEY, JSON.stringify(sanitizeLines(lines)));
  } catch {
  }
  notify();
}

export function clearCart(): void {
  try {
    storage()?.removeItem(CART_KEY);
  } catch {
  }
  notify();
}

export function subscribeToCart(listener: () => void): () => void {
  const onStorage = (e: StorageEvent): void => {
    if (e.key === null || e.key === CART_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CART_EVENT, listener);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CART_EVENT, listener);
  };
}