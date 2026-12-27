import { randomUUID } from 'node:crypto';
import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Prisma, PrismaClient, type Shipment } from '@repo/db';
import type { Queue } from 'bullmq';
import { AppConfigService } from '../../common/config/config.module';
import {
  ConflictError,
  ExternalServiceError,
  IllegalStateTransitionError,
  NotFoundError,
} from '../../common/errors/domain-errors';
import { QUEUES } from '../../common/queue/queue.module';
import { RedisService } from '../../common/redis/redis.service';
import type { AddressSnapshot } from '../addresses/addresses.service';
import { OutboxService } from '../outbox/outbox.service';
import { OrdersService } from '../orders/orders.service';
import {
  SHIPMENT_GATEWAY,
  type ShipmentGateway,
  type ShipmentOrderInput,
} from './shipment-gateway';
import { INCOMPLETE_SHIPMENT_STATUSES, shipmentRank } from './shipment-status';

const orderInclude = {
  user: true,
  items: { include: { variant: { include: { product: true } } } },
} satisfies Prisma.OrderInclude;

type OrderCtx = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

const CREATABLE_ORDER_STATUSES = ['PAID', 'IN_PRODUCTION', 'READY_TO_SHIP'];
const LOCK_TTL_SECONDS = 120;

export interface ParcelItem {
  qty: number;
  weightGrams: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
}

export function computeParcel(
  items: ParcelItem[],
): ShipmentOrderInput['parcel'] {
  const weightGrams = items.reduce((sum, i) => sum + i.weightGrams * i.qty, 0);
  return {
    lengthCm: Math.max(1, ...items.map((i) => i.lengthCm)),
    breadthCm: Math.max(1, ...items.map((i) => i.widthCm)),
    heightCm: Math.max(
      1,
      items.reduce((sum, i) => sum + i.heightCm * i.qty, 0),
    ),
    weightKg: Math.max(weightGrams, 50) / 1000,
  };
}

function describeError(err: unknown): string {
  const raw =
    err instanceof ExternalServiceError
      ? // eslint-disable-next-line @typescript-eslint/no-base-to-string
        String(err.cause ?? err.message)
      : err instanceof Error
        ? err.message
        : String(err);
  return raw.slice(0, 500);
}

export interface CreateShipmentOptions {
  actorId?: string | null;
  enqueueRetry?: boolean;
}

@Injectable()
export class ShippingService {
  private readonly logger = new Logger(ShippingService.name);

  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    @Inject(SHIPMENT_GATEWAY) private readonly gateway: ShipmentGateway,
    private readonly orders: OrdersService,
    private readonly outbox: OutboxService,
    private readonly redis: RedisService,
    @InjectQueue(QUEUES.SHIPMENTS) private readonly queue: Queue,
    private readonly config: AppConfigService,
  ) {}

  async createShipment(
    orderId: string,
    opts: CreateShipmentOptions = {},
  ): Promise<Shipment> {
    const release = await this.acquire(`fwd:${orderId}`);
    try {
      const order = await this.loadOrder(orderId);
      if (!CREATABLE_ORDER_STATUSES.includes(order.status)) {
        throw new IllegalStateTransitionError('Order', order.status, 'SHIPPED');
      }

      let shipment = await this.findOrCreate(orderId);

      if (shipmentRank(shipment.status) < shipmentRank('PICKUP_SCHEDULED')) {
        try {
          shipment = await this.runPipeline(shipment, order);
        } catch (err) {
          await this.recordFailure(shipment.id, err);
          if (opts.enqueueRetry ?? true) await this.enqueueCreate(orderId);
          throw err;
        }
      }

      await this.ensureReady(order, shipment, opts.actorId ?? null);
      return shipment;
    } finally {
      await release();
    }
  }

  async startProduction(orderId: string, actorId: string): Promise<void> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { status: true },
    });
    if (!order) throw new NotFoundError('Order', orderId);
    if (order.status !== 'PAID')
      throw new IllegalStateTransitionError(
        'Order',
        order.status,
        'IN_PRODUCTION',
      );
    await this.orders.transition(orderId, 'IN_PRODUCTION', {
      actorId,
      reason: 'production_started',
    });
  }

  async cancelShipment(shipmentId: string): Promise<void> {
    const shipment = await this.prisma.shipment.findUnique({
      where: { id: shipmentId },
    });
    if (!shipment) throw new NotFoundError('Shipment', shipmentId);
    if (shipment.status === 'CANCELLED') return;
    if (shipmentRank(shipment.status) >= shipmentRank('SHIPPED')) {
      throw new ConflictError('This shipment is already with the courier');
    }

    if (shipment.srOrderId) await this.gateway.cancelOrder(shipment.srOrderId);
    await this.prisma.shipment.update({
      where: { id: shipmentId },
      data: { status: 'CANCELLED' },
    });
  }

  async getLabelUrl(shipmentId: string): Promise<string> {
    const shipment = await this.requireShipment(shipmentId);
    if (shipment.labelUrl) return shipment.labelUrl;

    const { labelUrl } = await this.gateway.generateLabel(
      shipment.srShipmentId as string,
    );
    await this.prisma.shipment.update({
      where: { id: shipmentId },
      data: { labelUrl },
    });
    return labelUrl;
  }

  async getManifestUrl(shipmentId: string): Promise<string> {
    const shipment = await this.requireShipment(shipmentId);
    return (
      await this.gateway.generateManifest(shipment.srShipmentId as string)
    ).manifestUrl;
  }

  getWalletBalance(): Promise<number> {
    return this.gateway.getWalletBalance();
  }

  listIncomplete() {
    return this.prisma.shipment.findMany({
      where: { status: { in: [...INCOMPLETE_SHIPMENT_STATUSES] } },
      orderBy: { createdAt: 'asc' },
      take: 100,
      select: {
        id: true,
        orderId: true,
        isReturn: true,
        status: true,
        attempts: true,
        lastError: true,
        createdAt: true,
        order: { select: { orderNumber: true } },
      },
    });
  }

  async enqueueCreate(orderId: string): Promise<void> {
    await this.queue.add(
      'create',
      { orderId },
      this.retryOptions(`ship-${orderId}`),
    );
  }

  private retryOptions(prefix: string) {
    return {
      jobId: `${prefix}-${Math.floor(Date.now() / 3_600_000)}`,
      attempts: 8,
      backoff: { type: 'exponential', delay: 30_000 },
    };
  }

  private async runPipeline(
    shipment: Shipment,
    order: OrderCtx,
  ): Promise<Shipment> {
    let s = shipment;

    if (!s.srOrderId || !s.srShipmentId) {
      const created = await this.gateway.createOrder(
        this.buildOrderInput(order),
      );
      s = await this.save(s.id, {
        srOrderId: created.srOrderId,
        srShipmentId: created.srShipmentId,
        status: 'CREATED',
      });
    }

    if (!s.awb) {
      const awb = await this.gateway.assignAwb(s.srShipmentId as string, {
        isReturn: false,
      });
      s = await this.save(s.id, {
        awb: awb.awb,
        courier: awb.courier,
        trackingUrl: awb.trackingUrl,
        status: 'AWB_ASSIGNED',
      });
    }

    if (shipmentRank(s.status) < shipmentRank('PICKUP_SCHEDULED')) {
      await this.gateway.schedulePickup(s.srShipmentId as string);
      s = await this.save(s.id, {
        status: 'PICKUP_SCHEDULED',
        lastError: null,
      });
    }

    if (!s.labelUrl) {
      try {
        const { labelUrl } = await this.gateway.generateLabel(
          s.srShipmentId as string,
        );
        s = await this.save(s.id, { labelUrl });
      } catch (err) {
        this.logger.warn(
          `Label for shipment ${s.id} not generated yet: ${describeError(err)}`,
        );
      }
    }
    return s;
  }

  private async ensureReady(
    order: OrderCtx,
    shipment: Shipment,
    actorId: string | null,
  ): Promise<void> {
    if (order.status !== 'PAID' && order.status !== 'IN_PRODUCTION') return;

    await this.prisma.$transaction(async (tx) => {
      await this.orders.transition(
        order.id,
        'READY_TO_SHIP',
        { actorId, reason: 'shipment_created' },
        tx,
      );
      await this.outbox.add(tx, 'shipment.created', shipment.id, {
        shipmentId: shipment.id,
        orderId: order.id,
        orderNumber: order.orderNumber,
        awb: shipment.awb,
        courier: shipment.courier,
        isReturn: false,
      });
    });
  }

  private buildOrderInput(order: OrderCtx): ShipmentOrderInput {
    const a = order.addressSnapshot as unknown as AddressSnapshot;

    return {
      channelOrderId: order.orderNumber,
      orderDate: order.paidAt ?? order.createdAt,
      pickupLocation:
        this.config.get('SHIPROCKET_PICKUP_LOCATION') ?? 'Primary',
      customer: {
        name: a.receiverName,
        email: order.user.email,
        phone: a.receiverPhone,
        address: [a.house, a.street, a.area].filter(Boolean).join(', '),
        address2: a.landmark,
        city: a.city,
        state: a.state,
        pincode: a.pincode,
      },
      items: order.items.map((i) => ({
        name: i.productName,
        sku: i.sku,
        units: i.qty,
        sellingPriceInr: i.unitPrice / 100,
        hsn: i.hsnCode,
      })),
      shippingChargesInr: order.shippingFee / 100,
      subTotalInr: order.items.reduce((sum, i) => sum + i.lineTotal, 0) / 100,
      parcel: computeParcel(
        order.items.map((i) => ({ qty: i.qty, ...i.variant.product })),
      ),
    };
  }

  private async loadOrder(orderId: string): Promise<OrderCtx> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: orderInclude,
    });
    if (!order) throw new NotFoundError('Order', orderId);
    return order;
  }

  private async findOrCreate(orderId: string): Promise<Shipment> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
      const existing = await tx.shipment.findFirst({
        where: { orderId, isReturn: false, status: { not: 'CANCELLED' } },
        orderBy: { createdAt: 'desc' },
      });
      return (
        existing ?? tx.shipment.create({ data: { orderId, isReturn: false } })
      );
    });
  }

  private async requireShipment(id: string): Promise<Shipment> {
    const shipment = await this.prisma.shipment.findUnique({ where: { id } });
    if (!shipment) throw new NotFoundError('Shipment', id);
    if (!shipment.srShipmentId)
      throw new ConflictError(
        'This shipment has not been created at Shiprocket yet',
      );
    return shipment;
  }

  private save(
    id: string,
    data: Prisma.ShipmentUpdateInput,
  ): Promise<Shipment> {
    return this.prisma.shipment.update({ where: { id }, data });
  }

  private async recordFailure(shipmentId: string, err: unknown): Promise<void> {
    this.logger.warn(`Shipment ${shipmentId} failed: ${describeError(err)}`);
    await this.prisma.shipment
      .update({
        where: { id: shipmentId },
        data: { attempts: { increment: 1 }, lastError: describeError(err) },
      })
      .catch(() => undefined);
  }

  private async acquire(key: string): Promise<() => Promise<void>> {
    const lockKey = this.redis.key('lock', 'shipment', key);
    const token = randomUUID();
    const ok = await this.redis.client.set(
      lockKey,
      token,
      'EX',
      LOCK_TTL_SECONDS,
      'NX',
    );
    if (ok !== 'OK')
      throw new ConflictError(
        'A shipment is already being created for this order. Try again shortly.',
      );

    return async () => {
      try {
        if ((await this.redis.client.get(lockKey)) === token)
          await this.redis.client.del(lockKey);
      } catch {
        // Ignore release errors: the lock expires on its own.
      }
    };
  }
}
