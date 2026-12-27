export const SHIPPING_PROVIDER = Symbol('SHIPPING_PROVIDER');

export interface ServiceabilityResult {
  pincode: string;
  serviceable: boolean;
  estimatedDays: number | null;
  estimatedDeliveryDate: string | null;
}

export interface ShippingProvider {
  checkServiceability(
    pincode: string,
    weightGrams: number,
  ): Promise<ServiceabilityResult>;
}

export function estimateDeliveryDate(
  days: number,
  from: Date = new Date(),
): string {
  const d = new Date(
    Date.UTC(
      from.getUTCFullYear(),
      from.getUTCMonth(),
      from.getUTCDate() + days,
    ),
  );
  return d.toISOString().slice(0, 10);
}

export const notServiceable = (pincode: string): ServiceabilityResult => ({
  pincode,
  serviceable: false,
  estimatedDays: null,
  estimatedDeliveryDate: null,
});
