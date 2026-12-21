import { describe, expect, it } from "vitest";
import { deliveryEstimate, type ServiceabilityResult } from "./serviceability";

const result = (over: Partial<ServiceabilityResult> = {}): ServiceabilityResult => ({
  pincode: "700016",
  serviceable: true,
  estimatedDays: 3,
  estimatedDeliveryDate: "2026-12-18",
  ...over,
});

describe("deliveryEstimate", () => {
  it("gives the delivery date", () => {
    expect(deliveryEstimate(result())).toMatch(/^by .*18 Dec/);
  });

  it("adds the lead time of a made-to-order item", () => {
    expect(deliveryEstimate(result(), 14)).toMatch(/^by .*1 Jan/);
  });

  it("falls back to the number of days, then to nothing", () => {
    expect(deliveryEstimate(result({ estimatedDeliveryDate: null }))).toBe("about 3 days");
    expect(deliveryEstimate(result({ estimatedDeliveryDate: null }), 10)).toBe("about 13 days");
    expect(deliveryEstimate(result({ estimatedDeliveryDate: null, estimatedDays: null }))).toBeNull();
  });
});