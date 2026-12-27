import {
  estimateDeliveryDate,
  notServiceable,
  type ServiceabilityResult,
  type ShippingProvider,
} from './shipping-provider';

export const FAKE_NON_SERVICEABLE_SUFFIX = '000';

const METRO_PREFIXES = new Set(['11', '40', '50', '56', '60', '70']);

export class FakeShippingProvider implements ShippingProvider {
  readonly calls: string[] = [];

  // eslint-disable-next-line @typescript-eslint/require-await
  async checkServiceability(pincode: string): Promise<ServiceabilityResult> {
    this.calls.push(pincode);
    if (pincode.endsWith(FAKE_NON_SERVICEABLE_SUFFIX))
      return notServiceable(pincode);

    const days = METRO_PREFIXES.has(pincode.slice(0, 2)) ? 3 : 6;
    return {
      pincode,
      serviceable: true,
      estimatedDays: days,
      estimatedDeliveryDate: estimateDeliveryDate(days),
    };
  }
}
