import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaClient } from '@repo/db';
import { RedisService } from '../../common/redis/redis.service';
import { SHIPMENT_GATEWAY, type ShipmentGateway } from './shipment-gateway';
import {
  ACTIVE_SHIPMENT_STATUSES,
  INCOMPLETE_SHIPMENT_STATUSES,
} from './shipment-status';
import { ShippingService } from './shipping.service';
import { TrackingService } from './tracking.service';

const STALE_TRACKING_MS = 2 * 3600_000;
const STALE_INCOMPLETE_MS = 15 * 60_000;

@Injectable()
export class ShipmentReconcileService {
  private readonly logger = new Logger(ShipmentReconcileService.name);

  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    @Inject(SHIPMENT_GATEWAY) private readonly gateway: ShipmentGateway,
    private readonly tracking: TrackingService,
    private readonly shipping: ShippingService,
    private readonly redis: RedisService,
  ) {}

  @Cron('0 */3 * * *')
  async runTracking(): Promise<void> {
    if (!(await this.lock('shipment-track', 900))) return;
    try {
      const { checked, updated } = await this.reconcileTracking();
      if (checked > 0)
        this.logger.log(
          `Tracking reconcile: ${checked} checked, ${updated} updated`,
        );
    } catch (err) {
      this.logger.error(`Tracking reconcile failed: ${(err as Error).message}`);
    }
  }

  @Cron(CronExpression.EVERY_10_MINUTES)
  async runRetries(): Promise<void> {
    if (!(await this.lock('shipment-requeue', 240))) return;
    try {
      const queued = await this.requeueIncomplete();
      if (queued > 0)
        this.logger.log(`Re-queued ${queued} incomplete shipments`);
    } catch (err) {
      this.logger.error(`Shipment requeue failed: ${(err as Error).message}`);
    }
  }

  async reconcileTracking(
    now: Date = new Date(),
    batchSize = 100,
  ): Promise<{ checked: number; updated: number }> {
    const shipments = await this.prisma.shipment.findMany({
      where: {
        awb: { not: null },
        status: { in: [...ACTIVE_SHIPMENT_STATUSES] },
        updatedAt: { lt: new Date(now.getTime() - STALE_TRACKING_MS) },
      },
      orderBy: { updatedAt: 'asc' },
      take: batchSize,
      select: { id: true, awb: true },
    });

    let updated = 0;
    for (const shipment of shipments) {
      const awb = shipment.awb as string;
      try {
        const snapshot = await this.gateway.track(awb);
        const result = await this.tracking.applySnapshot(
          shipment.id,
          awb,
          snapshot,
        );
        if (result.applied) updated++;
        else
          await this.prisma.shipment.update({
            where: { id: shipment.id },
            data: { updatedAt: new Date() },
          });
      } catch (err) {
        this.logger.warn(
          `Tracking check failed for ${awb}: ${(err as Error).message}`,
        );
      }
    }
    return { checked: shipments.length, updated };
  }

  async requeueIncomplete(
    now: Date = new Date(),
    batchSize = 50,
  ): Promise<number> {
    const stuck = await this.prisma.shipment.findMany({
      where: {
        isReturn: false,
        status: { in: [...INCOMPLETE_SHIPMENT_STATUSES] },
        updatedAt: { lt: new Date(now.getTime() - STALE_INCOMPLETE_MS) },
        order: { status: { in: ['PAID', 'IN_PRODUCTION', 'READY_TO_SHIP'] } },
      },
      orderBy: { updatedAt: 'asc' },
      take: batchSize,
      select: { orderId: true },
    });

    for (const { orderId } of stuck) await this.shipping.enqueueCreate(orderId);
    return stuck.length;
  }

  private async lock(name: string, ttlSeconds: number): Promise<boolean> {
    try {
      return (
        (await this.redis.client.set(
          this.redis.key('lock', name),
          '1',
          'EX',
          ttlSeconds,
          'NX',
        )) === 'OK'
      );
    } catch {
      return false;
    }
  }
}
