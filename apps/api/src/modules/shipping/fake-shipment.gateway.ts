/* eslint-disable @typescript-eslint/require-await */
import type {
  AssignedAwb,
  CreatedShipment,
  ShipmentGateway,
  ShipmentOrderInput,
  TrackingSnapshot,
} from './shipment-gateway';

export type GatewayStep =
  | 'createOrder'
  | 'createReturnOrder'
  | 'assignAwb'
  | 'schedulePickup'
  | 'generateLabel'
  | 'generateManifest'
  | 'cancelOrder'
  | 'track';

export class FakeShipmentGateway implements ShipmentGateway {
  readonly calls: { step: GatewayStep; arg: unknown }[] = [];
  readonly failures = new Map<GatewayStep, Error>();
  readonly snapshots = new Map<string, TrackingSnapshot>();
  walletBalance = 5000;
  private seq = 0;

  count(step: GatewayStep): number {
    return this.calls.filter((c) => c.step === step).length;
  }

  private enter(step: GatewayStep, arg: unknown): void {
    this.calls.push({ step, arg });
    const failure = this.failures.get(step);
    if (failure) throw failure;
  }

  async createOrder(input: ShipmentOrderInput): Promise<CreatedShipment> {
    this.enter('createOrder', input);
    this.seq++;
    return {
      srOrderId: `sr_order_${this.seq}`,
      srShipmentId: `sr_ship_${this.seq}`,
    };
  }

  async createReturnOrder(input: ShipmentOrderInput): Promise<CreatedShipment> {
    this.enter('createReturnOrder', input);
    this.seq++;
    return {
      srOrderId: `sr_order_${this.seq}`,
      srShipmentId: `sr_ship_${this.seq}`,
    };
  }

  async assignAwb(
    srShipmentId: string,
    opts?: { isReturn?: boolean },
  ): Promise<AssignedAwb> {
    this.enter('assignAwb', { srShipmentId, ...opts });
    const awb = `AWB${String(this.seq).padStart(8, '0')}${opts?.isReturn ? 'R' : ''}`;
    return {
      awb,
      courier: 'Fake Courier',
      trackingUrl: `https://track.test/${awb}`,
    };
  }

  async schedulePickup(srShipmentId: string): Promise<void> {
    this.enter('schedulePickup', srShipmentId);
  }

  async generateLabel(srShipmentId: string): Promise<{ labelUrl: string }> {
    this.enter('generateLabel', srShipmentId);
    return { labelUrl: `https://labels.test/${srShipmentId}.pdf` };
  }

  async generateManifest(
    srShipmentId: string,
  ): Promise<{ manifestUrl: string }> {
    this.enter('generateManifest', srShipmentId);
    return { manifestUrl: `https://manifests.test/${srShipmentId}.pdf` };
  }

  async track(awb: string): Promise<TrackingSnapshot> {
    this.enter('track', awb);
    return (
      this.snapshots.get(awb) ?? {
        currentStatus: '',
        trackUrl: null,
        etd: null,
        scans: [],
      }
    );
  }

  async cancelOrder(srOrderId: string): Promise<void> {
    this.enter('cancelOrder', srOrderId);
  }

  async getWalletBalance(): Promise<number> {
    return this.walletBalance;
  }
}
