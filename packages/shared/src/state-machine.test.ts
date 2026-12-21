import { describe, expect, it } from "vitest";
import { IllegalTransitionError, canTransition, isTerminal, transition } from "./state-machine.js";
import {
  CUSTOMIZATION_STATUSES,
  CUSTOMIZATION_TRANSITIONS,
  ORDER_STATUSES,
  ORDER_TRANSITIONS,
  PAYMENT_STATUSES,
  PAYMENT_TRANSITIONS,
  SHIPMENT_STATUSES,
  SHIPMENT_TRANSITIONS,
  type TransitionMap,
} from "./statuses.js";

const maps: [string, readonly string[], TransitionMap<string>][] = [
  ["order", ORDER_STATUSES, ORDER_TRANSITIONS],
  ["payment", PAYMENT_STATUSES, PAYMENT_TRANSITIONS],
  ["shipment", SHIPMENT_STATUSES, SHIPMENT_TRANSITIONS],
  ["customization", CUSTOMIZATION_STATUSES, CUSTOMIZATION_TRANSITIONS],
];

describe("state machine", () => {
  it("allows legal moves", () => {
    expect(transition("PENDING_PAYMENT", "PAID", ORDER_TRANSITIONS)).toBe("PAID");
    expect(transition("PENDING", "APPROVED", CUSTOMIZATION_TRANSITIONS)).toBe("APPROVED");
  });

  it("throws on illegal and backward moves", () => {
    expect(() => transition("PAID", "PENDING_PAYMENT", ORDER_TRANSITIONS)).toThrow(IllegalTransitionError);
    expect(() => transition("DELIVERED", "SHIPPED", SHIPMENT_TRANSITIONS)).toThrow(IllegalTransitionError);
    expect(() => transition("REJECTED", "APPROVED", CUSTOMIZATION_TRANSITIONS)).toThrow(IllegalTransitionError);
  });

  it("throws on same-state moves", () => {
    expect(() => transition("PAID", "PAID", ORDER_TRANSITIONS)).toThrow(IllegalTransitionError);
  });

  it("marks terminal states", () => {
    expect(isTerminal("REFUNDED", ORDER_TRANSITIONS)).toBe(true);
    expect(isTerminal("PAID", ORDER_TRANSITIONS)).toBe(false);
  });

  describe.each(maps)("%s map", (_name, statuses, map) => {
    it("has an entry for every status", () => {
      for (const s of statuses) expect(map[s]).toBeDefined();
    });

    it("only targets known statuses and never itself", () => {
      for (const s of statuses) {
        for (const next of map[s]) {
          expect(statuses).toContain(next);
          expect(next).not.toBe(s);
          expect(canTransition(s, next, map)).toBe(true);
        }
      }
    });
  });
});