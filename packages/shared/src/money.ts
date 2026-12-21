export type Paise = number;

export function assertPaise(value: number, label = "amount"): void {
  if (!Number.isSafeInteger(value)) {
    throw new TypeError(`${label} must be an integer number of paise, got ${value}`);
  }
}

export function rupeesToPaise(rupees: number): Paise {
  if (!Number.isFinite(rupees)) throw new TypeError(`Invalid rupee amount: ${rupees}`);
  return Math.round(rupees * 100);
}

export function addPaise(...values: Paise[]): Paise {
  values.forEach((v, i) => assertPaise(v, `value[${i}]`));
  const sum = values.reduce((acc, v) => acc + v, 0);
  assertPaise(sum, "sum");
  return sum;
}

export function multiplyPaise(amount: Paise, qty: number): Paise {
  assertPaise(amount);
  if (!Number.isSafeInteger(qty) || qty < 0) {
    throw new TypeError(`qty must be a non-negative integer, got ${qty}`);
  }
  const result = amount * qty;
  assertPaise(result, "product");
  return result;
}

const inrWhole = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const inrDecimal = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatInr(paise: Paise): string {
  assertPaise(paise);
  return paise % 100 === 0 ? inrWhole.format(paise / 100) : inrDecimal.format(paise / 100);
}