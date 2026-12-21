import { addPaise, assertPaise, multiplyPaise, type Paise } from "./money.js";

export type CustomizationPricing =
  | { type: "none" }
  | { type: "fee"; fee: Paise }
  | { type: "quoted"; finalPrice: Paise };

export interface UnitPriceInput {
  basePrice: Paise;
  variantDelta: Paise;
  customization?: CustomizationPricing;
}

export function computeUnitPrice({
  basePrice,
  variantDelta,
  customization = { type: "none" },
}: UnitPriceInput): Paise {
  assertPaise(basePrice, "basePrice");
  assertPaise(variantDelta, "variantDelta");

  let price: Paise;
  switch (customization.type) {
    case "none":
      price = addPaise(basePrice, variantDelta);
      break;
    case "fee":
      assertPaise(customization.fee, "customizationFee");
      if (customization.fee < 0) throw new RangeError("customizationFee cannot be negative");
      price = addPaise(basePrice, variantDelta, customization.fee);
      break;
    case "quoted":
      assertPaise(customization.finalPrice, "finalPrice");
      price = customization.finalPrice;
      break;
  }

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