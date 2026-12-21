import { describe, expect, it } from "vitest";
import { computeLineTotal, computeSubtotal, computeUnitPrice } from "./pricing.js";

describe("pricing", () => {
  it("applies size delta", () => {
    expect(computeUnitPrice({ basePrice: 899900, variantDelta: 270000 })).toBe(1169900);
    expect(computeUnitPrice({ basePrice: 899900, variantDelta: 450000 })).toBe(1349900);
  });

  it("adds customization fee", () => {
    expect(
      computeUnitPrice({ basePrice: 100000, variantDelta: 0, customization: { type: "fee", fee: 30000 } }),
    ).toBe(130000);
  });

  it("uses admin-quoted price as the full unit price", () => {
    expect(
      computeUnitPrice({
        basePrice: 100000,
        variantDelta: 270000,
        customization: { type: "quoted", finalPrice: 555500 },
      }),
    ).toBe(555500);
  });

  it("rejects non-integer inputs and negative totals", () => {
    expect(() => computeUnitPrice({ basePrice: 100.5, variantDelta: 0 })).toThrow();
    expect(() => computeUnitPrice({ basePrice: 1000, variantDelta: -2000 })).toThrow(RangeError);
  });

  it("handles zero and large values", () => {
    expect(computeUnitPrice({ basePrice: 0, variantDelta: 0 })).toBe(0);
    expect(computeLineTotal(8999900, 10)).toBe(89999000);
    expect(() => computeLineTotal(Number.MAX_SAFE_INTEGER, 2)).toThrow();
  });

  it("computes line totals and subtotal", () => {
    expect(computeLineTotal(299900, 2)).toBe(599800);
    expect(() => computeLineTotal(299900, 0)).toThrow(RangeError);
    expect(computeSubtotal([599800, 1169900])).toBe(1769700);
    expect(computeSubtotal([])).toBe(0);
  });
});