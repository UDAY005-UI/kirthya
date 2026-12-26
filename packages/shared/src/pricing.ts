import { addPaise, assertPaise, multiplyPaise, type Paise } from "./money.js";

export interface UnitPriceInput {
  basePrice: Paise;
  variantDelta: Paise;
}

export function computeUnitPrice({ basePrice, variantDelta }: UnitPriceInput): Paise {
  assertPaise(basePrice, "basePrice");
  assertPaise(variantDelta, "variantDelta");

  const price = addPaise(basePrice, variantDelta);
  if (price < 0) throw new RangeError(`Unit price cannot be negative: ${price}`);
  return price;
}

export function computeLineTotal(unitPrice: Paise, qty: number): Paise {
  if (qty < 1) throw new RangeError(`qty must be at least 1, got ${qty}`);
  return multiplyPaise(unitPrice, qty);
}

export function computeSubtotal(lineTotals: Paise[]): Paise {
  return lineTotals.length === 0 ? 0 : addPaise(...lineTotals);
}