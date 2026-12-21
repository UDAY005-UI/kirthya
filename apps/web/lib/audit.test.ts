import { describe, expect, it } from "vitest";
import { describeChanges, diffValues, entityHref, formatChangeValue } from "./audit";

describe("diffValues", () => {
  it("lists only what changed, with the full path", () => {
    expect(diffValues({ a: 1, b: { c: 2, d: 5 } }, { a: 1, b: { c: 3, d: 5 } })).toEqual([{ path: "b.c", from: 2, to: 3 }]);
  });

  it("compares lists as a whole", () => {
    const before = { variants: [{ size: "M", stock: 5 }] };
    expect(diffValues(before, { variants: [{ size: "M", stock: 4 }] })).toEqual([
      { path: "variants", from: [{ size: "M", stock: 5 }], to: [{ size: "M", stock: 4 }] },
    ]);
    expect(diffValues(before, { variants: [{ size: "M", stock: 5 }] })).toEqual([]);
  });

  it("is empty when nothing changed", () => {
    expect(diffValues({ a: 1 }, { a: 1 })).toEqual([]);
  });
});

describe("describeChanges", () => {
  it("shows every field of a create, and every field of a removal", () => {
    expect(describeChanges(null, { status: "PAID" })).toEqual([{ path: "status", from: undefined, to: "PAID" }]);
    expect(describeChanges({ status: "PAID" }, null)).toEqual([{ path: "status", from: "PAID", to: undefined }]);
  });
});

describe("formatChangeValue", () => {
  it("shows prices as rupees and everything else as it is", () => {
    expect(formatChangeValue("basePrice", 899900)).toBe("₹8,999");
    expect(formatChangeValue("variants.0.priceDelta", 270000)).toBe("₹2,700");
    expect(formatChangeValue("stock", 5)).toBe("5");
    expect(formatChangeValue("isActive", false)).toBe("false");
    expect(formatChangeValue("status", "PAID")).toBe("PAID");
  });

  it("shows a dash for missing values and cuts very long ones", () => {
    expect(formatChangeValue("x", undefined)).toBe("—");
    expect(formatChangeValue("x", null)).toBe("—");
    expect(formatChangeValue("x", "a".repeat(200))).toHaveLength(121);
  });
});

describe("entityHref", () => {
  it("links to the page for the thing, when there is one", () => {
    expect(entityHref("Order", "o1")).toBe("/admin/orders/o1");
    expect(entityHref("Product", "p1")).toBe("/admin/products/p1");
    expect(entityHref("CustomizationRequest", "c1")).toBe("/admin/customizations/c1");
    expect(entityHref("Refund", "r1")).toBeNull();
    expect(entityHref("FeatureFlag", "auto_ship")).toBeNull();
  });
});