export const SHIPMENT_GATEWAY = Symbol('SHIPMENT_GATEWAY');

export interface ShipmentParty {
  name: string;
  email: string;
  phone: string;
  address: string;
  address2: string | null;
  city: string;
  state: string;
  pincode: string;
}

export interface ShipmentOrderInput {
  channelOrderId: string;
  orderDate: Date;
  pickupLocation: string;
  customer: ShipmentParty;
  items: {
    name: string;
    sku: string;
    units: number;
    sellingPriceInr: number;
    hsn: string | null;
  }[];
  shippingChargesInr: number;
  subTotalInr: number;
  parcel: {
    lengthCm: number;
    breadthCm: number;
    heightCm: number;
    weightKg: number;
  };
}

export interface CreatedShipment {
  srOrderId: string;
  srShipmentId: string;
}

export interface AssignedAwb {
  awb: string;
  courier: string | null;
  trackingUrl: string;
}

export interface TrackingScan {
  label: string;
  activity: string | null;
  location: string | null;
  occurredAt: Date;
}

export interface TrackingSnapshot {
  currentStatus: string;
  trackUrl: string | null;
  etd: Date | null;
  scans: TrackingScan[];
}

export interface ShipmentGateway {
  createOrder(input: ShipmentOrderInput): Promise<CreatedShipment>;
  createReturnOrder(input: ShipmentOrderInput): Promise<CreatedShipment>;
  assignAwb(
    srShipmentId: string,
    opts?: { isReturn?: boolean },
  ): Promise<AssignedAwb>;
  schedulePickup(srShipmentId: string): Promise<void>;
  generateLabel(srShipmentId: string): Promise<{ labelUrl: string }>;
  generateManifest(srShipmentId: string): Promise<{ manifestUrl: string }>;
  track(awb: string): Promise<TrackingSnapshot>;
  cancelOrder(srOrderId: string): Promise<void>;
  getWalletBalance(): Promise<number>;
}
