import type { ShipmentStatus } from '@repo/shared';
import {
  advanceShipmentStatus,
  buildEventKey,
  mapShiprocketStatus,
  parseShiprocketDate,
} from './shipment-status';

describe('mapShiprocketStatus', () => {
  it.each([
    ['PICKUP SCHEDULED', 'PICKUP_SCHEDULED'],
    ['Out For Pickup', 'PICKUP_SCHEDULED'],
    ['PICKED UP', 'SHIPPED'],
    ['SHIPPED', 'SHIPPED'],
    ['IN TRANSIT', 'IN_TRANSIT'],
    ['REACHED AT DESTINATION HUB', 'IN_TRANSIT'],
    ['OUT FOR DELIVERY', 'OUT_FOR_DELIVERY'],
    ['DELIVERED', 'DELIVERED'],
    ['RTO INITIATED', 'RTO'],
    ['RTO DELIVERED', 'RTO'],
    ['CANCELED', 'CANCELLED'],
    ['UNDELIVERED-1st Attempt', null],
    ['something new', null],
    ['', null],
  ])('%s -> %s', (raw, expected) => {
    expect(mapShiprocketStatus(raw)).toBe(expected);
  });
});

describe('advanceShipmentStatus', () => {
  it('moves forward and skips ahead when an event was missed', () => {
    expect(advanceShipmentStatus('PICKUP_SCHEDULED', 'SHIPPED')).toBe(
      'SHIPPED',
    );
    expect(advanceShipmentStatus('PICKUP_SCHEDULED', 'DELIVERED')).toBe(
      'DELIVERED',
    );
  });

  it('never moves backward or sideways', () => {
    expect(advanceShipmentStatus('IN_TRANSIT', 'SHIPPED')).toBe('IN_TRANSIT');
    expect(advanceShipmentStatus('OUT_FOR_DELIVERY', 'IN_TRANSIT')).toBe(
      'OUT_FOR_DELIVERY',
    );
    expect(advanceShipmentStatus('SHIPPED', 'SHIPPED')).toBe('SHIPPED');
  });

  it('treats DELIVERED, RTO and CANCELLED as final', () => {
    for (const final of ['DELIVERED', 'RTO', 'CANCELLED'] as ShipmentStatus[]) {
      expect(advanceShipmentStatus(final, 'IN_TRANSIT')).toBe(final);
      expect(advanceShipmentStatus(final, 'RTO')).toBe(final);
    }
  });

  it('allows RTO only once the courier has the parcel, and cancel only before pickup', () => {
    expect(advanceShipmentStatus('PICKUP_SCHEDULED', 'RTO')).toBe(
      'PICKUP_SCHEDULED',
    );
    expect(advanceShipmentStatus('IN_TRANSIT', 'RTO')).toBe('RTO');
    expect(advanceShipmentStatus('AWB_ASSIGNED', 'CANCELLED')).toBe(
      'CANCELLED',
    );
    expect(advanceShipmentStatus('SHIPPED', 'CANCELLED')).toBe('SHIPPED');
  });
});

describe('parseShiprocketDate', () => {
  it('reads both Shiprocket formats as Indian time', () => {
    expect(parseShiprocketDate('14 12 2026 13:20:00')?.toISOString()).toBe(
      '2026-12-14T07:50:00.000Z',
    );
    expect(parseShiprocketDate('2026-12-14 13:20:00')?.toISOString()).toBe(
      '2026-12-14T07:50:00.000Z',
    );
  });

  it('passes ISO strings through and rejects junk', () => {
    expect(parseShiprocketDate('2026-12-14T07:50:00.000Z')?.toISOString()).toBe(
      '2026-12-14T07:50:00.000Z',
    );
    expect(parseShiprocketDate('not a date')).toBeNull();
    expect(parseShiprocketDate('')).toBeNull();
    expect(parseShiprocketDate(undefined)).toBeNull();
  });
});

describe('buildEventKey', () => {
  it('is the same for the same event however it is written', () => {
    const at = new Date('2026-12-14T07:50:00.000Z');
    expect(buildEventKey('AWB1', 'delivered ', at)).toBe(
      buildEventKey('AWB1', 'DELIVERED', at),
    );
    expect(buildEventKey('AWB1', 'DELIVERED', at)).not.toBe(
      buildEventKey('AWB2', 'DELIVERED', at),
    );
  });
});
