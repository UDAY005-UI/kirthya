import { MAX_CART_LINES, MAX_QTY_PER_LINE } from "@repo/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addLine,
  CART_KEY,
  CartFullError,
  clearCart,
  EMPTY_CART,
  getCartSnapshot,
  MAX_LINES,
  MAX_QTY,
  mergePayload,
  readCart,
  removeLine,
  sanitizeLines,
  setLineQty,
  subscribeToCart,
  writeCart,
} from "./cart-store";

beforeEach(() => {
  window.localStorage.clear();
});

describe("list operations", () => {
  it("adds a new line and adds up quantities for the same variant", () => {
    const once = addLine([], "v1", 2);
    expect(once).toEqual([{ variantId: "v1", qty: 2 }]);
    expect(addLine(once, "v1", 3)).toEqual([{ variantId: "v1", qty: 5 }]);
  });

  it("never lets one line go past the quantity limit", () => {
    expect(addLine([{ variantId: "v1", qty: 8 }], "v1", 8)).toEqual([{ variantId: "v1", qty: MAX_QTY }]);
  });

  it("refuses a 21st line", () => {
    const full = Array.from({ length: MAX_LINES }, (_, i) => ({ variantId: `v${i}`, qty: 1 }));
    expect(() => addLine(full, "extra", 1)).toThrow(CartFullError);
    expect(addLine(full, "v3", 1)[3]!.qty).toBe(2); // an existing line can still grow
  });

  it("sets a quantity, and a quantity of zero removes the line", () => {
    const lines = [{ variantId: "v1", qty: 2 }, { variantId: "v2", qty: 1 }];
    expect(setLineQty(lines, "v1", 5)).toEqual([{ variantId: "v1", qty: 5 }, { variantId: "v2", qty: 1 }]);
    expect(setLineQty(lines, "v1", 0)).toEqual([{ variantId: "v2", qty: 1 }]);
    expect(setLineQty(lines, "v1", 99)[0]!.qty).toBe(MAX_QTY);
  });

  it("treats a customized line as separate from a plain line of the same variant", () => {
    const lines = [{ variantId: "v1", qty: 1, customizationId: "c1" }, { variantId: "v1", qty: 1 }];
    expect(removeLine(lines, "v1")).toEqual([{ variantId: "v1", qty: 1, customizationId: "c1" }]);
    expect(setLineQty(lines, "v1", 3, "c1")[0]!.qty).toBe(3);
  });

  it("keeps the same limits as the API", () => {
    expect(MAX_QTY).toBe(MAX_QTY_PER_LINE);
    expect(MAX_LINES).toBe(MAX_CART_LINES);
  });
});

describe("localStorage", () => {
  it("persists the cart and reads it back", () => {
    writeCart([{ variantId: "v1", qty: 2 }, { variantId: "v2", qty: 1 }]);

    expect(readCart()).toEqual([{ variantId: "v1", qty: 2 }, { variantId: "v2", qty: 1 }]);
    expect(JSON.parse(window.localStorage.getItem(CART_KEY) as string)).toHaveLength(2);
  });

  it("stores only variantId and qty, never a price or anything else", () => {
    const sneaky = [{ variantId: "v1", qty: 1, price: 1, unitPrice: 1, total: 1, customizationId: "c1" }];
    writeCart(sneaky as never);

    expect(JSON.parse(window.localStorage.getItem(CART_KEY) as string)).toEqual([{ variantId: "v1", qty: 1 }]);
  });

  it("treats corrupt or foreign data as an empty cart", () => {
    window.localStorage.setItem(CART_KEY, "{not json");
    expect(readCart()).toEqual([]);

    window.localStorage.setItem(CART_KEY, JSON.stringify({ variantId: "v1", qty: 1 }));
    expect(readCart()).toEqual([]);
  });

  it("cleans up what it reads: repeats merged, bad rows dropped, quantity capped", () => {
    window.localStorage.setItem(
      CART_KEY,
      JSON.stringify([
        { variantId: "a", qty: 2 },
        { variantId: "a", qty: 3 },
        { variantId: "", qty: 1 },
        { variantId: "b", qty: 0 },
        { variantId: "c", qty: 99 },
        { variantId: "d", qty: "x" },
        null,
        "junk",
      ]),
    );

    expect(readCart()).toEqual([{ variantId: "a", qty: 5 }, { variantId: "c", qty: MAX_QTY }]);
  });

  it("returns the very same array until the cart changes", () => {
    expect(getCartSnapshot()).toBe(EMPTY_CART);
    writeCart([{ variantId: "v1", qty: 1 }]);

    const first = getCartSnapshot();
    expect(getCartSnapshot()).toBe(first);

    writeCart([{ variantId: "v1", qty: 2 }]);
    expect(getCartSnapshot()).not.toBe(first);
  });

  it("clears the cart", () => {
    writeCart([{ variantId: "v1", qty: 1 }]);
    clearCart();

    expect(readCart()).toEqual([]);
    expect(window.localStorage.getItem(CART_KEY)).toBeNull();
  });
});

describe("subscribeToCart", () => {
  it("tells listeners about changes made in this tab and in other tabs, until they unsubscribe", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToCart(listener);

    writeCart([{ variantId: "v1", qty: 1 }]);
    expect(listener).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new StorageEvent("storage", { key: CART_KEY }));
    expect(listener).toHaveBeenCalledTimes(2);

    window.dispatchEvent(new StorageEvent("storage", { key: "something-else" }));
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    writeCart([]);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe("merge payload", () => {
  it("is what POST /cart/merge expects, with ids and quantities only", () => {
    const payload = mergePayload([{ variantId: "v1", qty: 2, customizationId: "c1" }, { variantId: "v1", qty: 1 }, { variantId: "v2", qty: 3 }]);

    expect(payload).toEqual({ items: [{ variantId: "v1", qty: 3 }, { variantId: "v2", qty: 3 }] });
  });

  it("is empty for an empty cart", () => {
    expect(mergePayload([])).toEqual({ items: [] });
    expect(sanitizeLines(undefined)).toEqual([]);
  });
});