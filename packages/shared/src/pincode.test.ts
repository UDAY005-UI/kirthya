import { describe, expect, it } from "vitest";
import { isValidPincode, normalizePincode } from "./pincode.js";
import { pincodeSchema } from "./schemas/address.schema.js";

describe("pincode", () => {
  it("accepts valid pincodes", () => {
    for (const p of ["700001", "110001", "560034", "999999"]) expect(isValidPincode(p)).toBe(true);
  });

  it("rejects invalid pincodes", () => {
    for (const p of ["012345", "70001", "7000011", "70000a", "", " 700001", 700001]) {
      expect(isValidPincode(p)).toBe(false);
    }
  });

  it("normalizes whitespace", () => {
    expect(normalizePincode(" 700 001 ")).toBe("700001");
    expect(pincodeSchema.parse("700 001")).toBe("700001");
  });
});