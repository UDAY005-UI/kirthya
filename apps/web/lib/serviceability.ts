import { apiFetch } from "./api-client";

export interface ServiceabilityResult {
  pincode: string;
  serviceable: boolean;
  estimatedDays: number | null;
  /** YYYY-MM-DD, transit time only */
  estimatedDeliveryDate: string | null;
}

export function checkServiceability(pincode: string, signal?: AbortSignal): Promise<ServiceabilityResult> {
  return apiFetch<ServiceabilityResult>("/serviceability", { query: { pincode }, signal });
}

const dateFormat = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export function deliveryEstimate(result: ServiceabilityResult, extraDays = 0): string | null {
  if (result.estimatedDeliveryDate) {
    const date = new Date(`${result.estimatedDeliveryDate}T00:00:00Z`);
    if (!Number.isNaN(date.getTime())) {
      date.setUTCDate(date.getUTCDate() + extraDays);
      return `by ${dateFormat.format(date)}`;
    }
  }
  return result.estimatedDays ? `about ${result.estimatedDays + extraDays} days` : null;
}