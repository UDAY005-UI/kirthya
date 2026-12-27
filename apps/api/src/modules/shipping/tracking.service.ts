import { Inject, Injectable, Logger } from '@nestjs/common';
import { Prisma, PrismaClient } from '@repo/db';
import type { OrderStatus, ShipmentStatus } from '@repo/shared';
import { OutboxService } from '../outbox/outbox.service';
import { OrdersService } from '../orders/orders.service';
import type { TrackingSnapshot } from './shipment-gateway';
import {
  advanceShipmentStatus,
  buildEventKey,
  mapShiprocketStatus,
  parseShiprocketDate,
} from './shipment-status';

export interface ShiprocketWebhookPayload {
  awb?: string | number;
  sr_order_id?: string | number;
  order_id?: string;
  courier_name?: string;
  current_status?: string;
  shipment_status?: string;
  current_timestamp?: string;
  etd?: string;
  scans?: {
    date?: string;
    status?: string;
    activity?: string;
    location?: string;
    'sr-status-label'?: string;
  }[];
}

export interface TrackingEvent {
  key: string;
  rawStatus: string;
  status: ShipmentStatus | null;
  location: string | null;
  occurredAt: Date;
  payload: unknown;
}

export interface TrackingResult {
  applied: boolean;
  status?: ShipmentStatus;
  reason?: string;
}

interface ApplyMeta {
  awb?: string | null;
  courier?: string | null;
  edd?: Date | null;
  trackingUrl?: string | null;
}

const ORDER_CHAIN: OrderStatus[] = [
  'READY_TO_SHIP',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

const ORDER_TARGET: Partial<Record<ShipmentStatus, OrderStatus>> = {
  SHIPPED: 'SHIPPED',
  IN_TRANSIT: 'SHIPPED',
  OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED',
  RTO: 'RTO',
};

@Injectable()
export class TrackingService {
  private readonly logger = new Logger(TrackingService.name);

  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly orders: OrdersService,
    private readonly outbox: OutboxService,
  ) {}

  async applyWebhook(p: ShiprocketWebhookPayload): Promise<TrackingResult> {
    const awb = p.awb ? String(p.awb) : null;
    const shipment = awb
      ? await this.prisma.shipment.findUnique({ where: { awb } })
      : p.sr_order_id
        ? await this.prisma.shipment.findUnique({
            where: { srOrderId: String(p.sr_order_id) },
          })
        : null;

    if (!shipment) {
      this.logger.warn(
        `Tracking webhook for unknown shipment (awb ${awb ?? 'none'}, order ${p.order_id ?? 'none'})`,
      );
      return { applied: false, reason: 'unknown_shipment' };
    }
    const key = shipment.awb ?? awb ?? shipment.id;

    const events: TrackingEvent[] = [];
    const label = p.current_status ?? p.shipment_status;
    const at = parseShiprocketDate(p.current_timestamp);
    if (label && at) events.push(this.toEvent(key, label, null, at, p));

    for (const scan of p.scans ?? []) {
      const scanAt = parseShiprocketDate(scan.date);
      const scanLabel = scan['sr-status-label'] || scan.status || '';
      if (scanAt && scanLabel)
        events.push(
          this.toEvent(key, scanLabel, scan.location ?? null, scanAt, scan),
        );
    }

    return this.apply(shipment.id, events, {
      awb,
      courier: p.courier_name,
      edd: parseShiprocketDate(p.etd),
    });
  }

  applySnapshot(
    shipmentId: string,
    awb: string,
    snapshot: TrackingSnapshot,
  ): Promise<TrackingResult> {
    const events = snapshot.scans.map((s) =>
      this.toEvent(awb, s.label, s.location, s.occurredAt, s),
    );
    return this.apply(shipmentId, events, {
      edd: snapshot.etd,
      trackingUrl: snapshot.trackUrl,
    });
  }

  private async apply(
    shipmentId: string,
    events: TrackingEvent[],
    meta: ApplyMeta,
  ): Promise<TrackingResult> {
    if (events.length === 0) return { applied: false, reason: 'no_events' };
    const ordered = [...events].sort(
      (a, b) => a.occurredAt.getTime() - b.occurredAt.getTime(),
    );

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Shipment" WHERE id = ${shipmentId} FOR UPDATE`;
      const shipment = await tx.shipment.findUniqueOrThrow({
        where: { id: shipmentId },
      });

      await tx.shipmentEvent.createMany({
        data: ordered.map((e) => ({
          shipmentId,
          eventKey: e.key,
          status: e.status ?? shipment.status,
          rawStatus: e.rawStatus,
          location: e.location,
          occurredAt: e.occurredAt,
          payload: e.payload as Prisma.InputJsonValue,
        })),
        skipDuplicates: true,
      });

      let status = shipment.status;
      for (const e of ordered)
        if (e.status) status = advanceShipmentStatus(status, e.status);

      const latest = ordered[ordered.length - 1].occurredAt;
      await tx.shipment.update({
        where: { id: shipmentId },
        data: {
          status,
          lastEventAt:
            shipment.lastEventAt && shipment.lastEventAt > latest
              ? shipment.lastEventAt
              : latest,
          ...(meta.awb && !shipment.awb ? { awb: meta.awb } : {}),
          ...(meta.courier && !shipment.courier
            ? { courier: meta.courier }
            : {}),
          ...(meta.trackingUrl ? { trackingUrl: meta.trackingUrl } : {}),
          ...(meta.edd ? { edd: meta.edd } : {}),
        },
      });

      if (status === shipment.status)
        return { applied: false, status, reason: 'no_status_change' };

      await this.outbox.add(tx, 'shipment.updated', shipmentId, {
        shipmentId,
        orderId: shipment.orderId,
        status,
        isReturn: shipment.isReturn,
        awb: shipment.awb ?? meta.awb ?? null,
      });
      if (!shipment.isReturn)
        await this.advanceOrder(tx, shipment.orderId, status);

      return { applied: true, status };
    });
  }

  private async advanceOrder(
    tx: Prisma.TransactionClient,
    orderId: string,
    shipmentStatus: ShipmentStatus,
  ): Promise<void> {
    const target = ORDER_TARGET[shipmentStatus];
    if (!target) return;

    const order = await tx.order.findUnique({
      where: { id: orderId },
      select: { status: true },
    });
    if (!order) return;
    let current = order.status;

    const step = async (next: OrderStatus): Promise<void> => {
      await this.orders.transition(orderId, next, { reason: 'tracking' }, tx);
      current = next;
    };

    if (current === 'PAID' || current === 'IN_PRODUCTION')
      await step('READY_TO_SHIP');

    if (target === 'RTO') {
      if (current === 'READY_TO_SHIP') await step('SHIPPED');
      if (current === 'SHIPPED' || current === 'OUT_FOR_DELIVERY')
        await step('RTO');
      return;
    }

    const from = ORDER_CHAIN.indexOf(current);
    const to = ORDER_CHAIN.indexOf(target);
    if (from === -1 || to <= from) return;
    for (let i = from + 1; i <= to; i++) await step(ORDER_CHAIN[i]);
  }

  private toEvent(
    awb: string,
    label: string,
    location: string | null,
    at: Date,
    payload: unknown,
  ): TrackingEvent {
    return {
      key: buildEventKey(awb, label, at),
      rawStatus: label,
      status: mapShiprocketStatus(label),
      location,
      occurredAt: at,
      payload,
    };
  }
}
