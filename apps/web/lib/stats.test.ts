import { describe, expect, it } from "vitest";
import { barHeights, formatHours, formatPercent } from "./stats";

describe("formatPercent", () => {
  it("rounds to one decimal and shows a dash when there is no data", () => {
    expect(formatPercent(0.9)).toBe("90%");
    expect(formatPercent(0.1234)).toBe("12.3%");
    expect(formatPercent(0)).toBe("0%");
    expect(formatPercent(null)).toBe("—");
  });
});

describe("formatHours", () => {
  it("uses minutes, hours or days, whichever reads best", () => {
    expect(formatHours(0.5)).toBe("30 min");
    expect(formatHours(20.5)).toBe("20.5 hours");
    expect(formatHours(72)).toBe("3 days");
    expect(formatHours(null)).toBe("—");
  });
});

describe("barHeights", () => {
  it("scales to the biggest day and keeps small days visible", () => {
    expect(barHeights([0, 1, 100])).toEqual([0, 3, 100]);
    expect(barHeights([5, 10])).toEqual([50, 100]);
  });

  it("is flat when there are no orders", () => {
    expect(barHeights([0, 0, 0])).toEqual([0, 0, 0]);
    expect(barHeights([])).toEqual([]);
  });
});