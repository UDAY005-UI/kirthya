import { describe, expect, it } from "vitest";
import { addPaise, formatInr, multiplyPaise, rupeesToPaise } from "./money.js";

describe("money", () => {
  it("adds integer paise", () => {
    expect(addPaise(899900, 270000, 0)).toBe(1169900);
  });

  it("rejects floats", () => {
    expect(() => addPaise(100.5, 1)).toThrow(TypeError);
    expect(() => multiplyPaise(100, 1.5)).toThrow(TypeError);
  });

  it("multiplies by qty", () => {
    expect(multiplyPaise(299900, 3)).toBe(899700);
    expect(multiplyPaise(299900, 0)).toBe(0);
  });

  it("converts rupees without float drift", () => {
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30);
    expect(rupeesToPaise(2700)).toBe(270000);
  });

  it("formats INR with Indian grouping", () => {
    expect(formatInr(8999000)).toBe("₹89,990");
    expect(formatInr(10000000)).toBe("₹1,00,000");
    expect(formatInr(12345)).toBe("₹123.45");
    expect(formatInr(0)).toBe("₹0");
  });
});