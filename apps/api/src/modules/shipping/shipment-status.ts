import { createHash } from 'node:crypto';
import type { ShipmentStatus } from '@repo/shared';

const RANK: Record<ShipmentStatus, number> = {
  PENDING_CREATION: 0,
  CREATED: 1,
  AWB_ASSIGNED: 2,
  PICKUP_SCHEDULED: 3,
  SHIPPED: 4,
  IN_TRANSIT: 5,
  OUT_FOR_DELIVERY: 6,
  DELIVERED: 7,
  RTO: 7,
  CANCELLED: 7,
};

export const INCOMPLETE_SHIPMENT_STATUSES = [
  'PENDING_CREATION',
  'CREATED',
  'AWB_ASSIGNED',
] as const;
export const ACTIVE_SHIPMENT_STATUSES = [
  'PICKUP_SCHEDULED',
  'SHIPPED',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
] as const;

export const shipmentRank = (status: ShipmentStatus): number => RANK[status];

export const isTerminalShipmentStatus = (s: ShipmentStatus): boolean =>
  s === 'DELIVERED' || s === 'RTO' || s === 'CANCELLED';

export function advanceShipmentStatus(
  current: ShipmentStatus,
  incoming: ShipmentStatus,
): ShipmentStatus {
  if (isTerminalShipmentStatus(current)) return current;
  if (incoming === 'CANCELLED')
    return RANK[current] < RANK.SHIPPED ? 'CANCELLED' : current;
  if (incoming === 'RTO')
    return RANK[current] >= RANK.SHIPPED ? 'RTO' : current;
  return RANK[incoming] > RANK[current] ? incoming : current;
}

export function mapShiprocketStatus(raw: string): ShipmentStatus | null {
  const s = raw
    .toUpperCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return null;
  if (s.includes('RTO')) return 'RTO';
  if (s.includes('CANCEL')) return 'CANCELLED';
  if (s.includes('UNDELIVERED') || s.includes('NOT DELIVERED')) return null;
  if (s.includes('OUT FOR DELIVERY')) return 'OUT_FOR_DELIVERY';
  if (s.includes('DELIVERED')) return 'DELIVERED';
  if (
    s.includes('IN TRANSIT') ||
    s.includes('REACHED') ||
    s.includes('MISROUTED')
  )
    return 'IN_TRANSIT';
  if (s.includes('PICKED UP') || s === 'SHIPPED') return 'SHIPPED';
  if (s.includes('PICKUP')) return 'PICKUP_SCHEDULED';
  if (s.includes('AWB')) return 'AWB_ASSIGNED';
  if (s === 'NEW') return 'CREATED';
  return null;
}

const IST_OFFSET_MS = 5.5 * 3600 * 1000;

export function parseShiprocketDate(value: unknown): Date | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const v = value.trim();

  const dmy = /^(\d{2}) (\d{2}) (\d{4}) (\d{2}):(\d{2}):(\d{2})$/.exec(v);
  if (dmy) {
    const [, d, m, y, h, mi, s] = dmy.map(Number);
    return new Date(Date.UTC(y, m - 1, d, h, mi, s) - IST_OFFSET_MS);
  }
  const ymd = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(
    v,
  );
  if (ymd) {
    const [, y, m, d, h, mi, s] = ymd.map((x) => Number(x ?? 0));
    return new Date(Date.UTC(y, m - 1, d, h, mi, s) - IST_OFFSET_MS);
  }
  const parsed = new Date(v);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function buildEventKey(awb: string, label: string, at: Date): string {
  return `${awb}|${label.toUpperCase().trim()}|${at.toISOString()}`;
}

export const hashKey = (key: string): string =>
  createHash('sha1').update(key).digest('hex');
