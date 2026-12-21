export const PINCODE_REGEX = /^[1-9][0-9]{5}$/;

export function normalizePincode(value: string): string {
  return value.replace(/\s+/g, "");
}

export function isValidPincode(value: unknown): value is string {
  return typeof value === "string" && PINCODE_REGEX.test(value);
}