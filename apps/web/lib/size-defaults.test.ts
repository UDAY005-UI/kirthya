import { beforeEach, describe, expect, it } from "vitest";
import { emptyVariantRows } from "./product-form";
import { applySizeDefaults, clearSizeDefaults, loadSizeDefaults, sanitizeDefaults, saveSizeDefaults, SIZE_DEFAULTS_KEY } from "./size-defaults";

beforeEach(() => {
  window.localStorage.clear();
});

const rows = (...patches: [string, object][]) =>
  emptyVariantRows().map((r) => {
    const hit = patches.find(([size]) => size === r.size);
    return hit ? { ...r, ...hit[1] } : r;
  });

describe("saveSizeDefaults and loadSizeDefaults", () => {
  it("remembers the sizes that are on with their extra charge, and the stock number, but never a SKU", () => {
    saveSizeDefaults(rows(["XL", { enabled: true, sku: "SECRET-XL", priceDelta: "2700" }], ["M", { enabled: false, priceDelta: "100" }]), "12");

    expect(loadSizeDefaults()).toEqual({ sizes: [{ size: "XL", priceDelta: "2700" }], stock: "12" });
    expect(window.localStorage.getItem(SIZE_DEFAULTS_KEY)).not.toContain("SECRET-XL");
  });

  it("keeps a negative extra charge and decimals", () => {
    saveSizeDefaults(rows(["S", { enabled: true, priceDelta: "-250.5" }]), "");
    expect(loadSizeDefaults().sizes).toEqual([{ size: "S", priceDelta: "-250.5" }]);
  });

  it("forgets everything when there are no sizes and no stock", () => {
    saveSizeDefaults(rows(["M", { enabled: true }]), "5");
    saveSizeDefaults(rows(), "");

    expect(window.localStorage.getItem(SIZE_DEFAULTS_KEY)).toBeNull();
    expect(loadSizeDefaults()).toEqual({ sizes: [], stock: "" });
  });

  it("clears on request", () => {
    saveSizeDefaults(rows(["M", { enabled: true }]), "5");
    clearSizeDefaults();
    expect(loadSizeDefaults()).toEqual({ sizes: [], stock: "" });
  });

  it("treats corrupt storage as nothing remembered", () => {
    window.localStorage.setItem(SIZE_DEFAULTS_KEY, "{not json");
    expect(loadSizeDefaults()).toEqual({ sizes: [], stock: "" });
  });
});

describe("sanitizeDefaults", () => {
  it("drops unknown and repeated sizes and unreadable numbers", () => {
    expect(
      sanitizeDefaults({
        sizes: [
          { size: "M", priceDelta: "0" },
          { size: "M", priceDelta: "9" },
          { size: "XXXL", priceDelta: "1" },
          { size: "L", priceDelta: "<script>" },
          null,
        ],
        stock: "lots",
      }),
    ).toEqual({ sizes: [{ size: "M", priceDelta: "0" }, { size: "L", priceDelta: "0" }], stock: "" });
  });
});

describe("applySizeDefaults", () => {
  it("switches on the remembered sizes and fills their extra charge, leaving the others alone", () => {
    const result = applySizeDefaults(emptyVariantRows(), [
      { size: "XL", priceDelta: "2700" },
      { size: "XXL", priceDelta: "4500" },
    ]);

    expect(result.find((r) => r.size === "XL")).toMatchObject({ enabled: true, priceDelta: "2700", sku: "" });
    expect(result.find((r) => r.size === "XXL")).toMatchObject({ enabled: true, priceDelta: "4500" });
    expect(result.find((r) => r.size === "M")).toMatchObject({ enabled: false });
  });
});