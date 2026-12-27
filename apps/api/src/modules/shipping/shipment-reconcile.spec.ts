import { ShipmentReconcileService } from './shipment-reconcile.service';
import {
  createShippingHarness,
  type ShippingHarness,
} from './shipping.test-utils';

const hoursAgo = (h: number): Date => new Date(Date.now() - h * 3600_000);

describe('ShipmentReconcileService (integration, real Postgres + Redis)', () => {
  let h: ShippingHarness;
  let service: ShipmentReconcileService;

  beforeAll(async () => {
    h = await createShippingHarness();
    service = new ShipmentReconcileService(
      h.prisma,
      h.gateway,
      h.tracking,
      h.shipping,
      h.redis,
    );
  }, 60_000);

  afterAll(async () => {
    await h.cleanup();
  }, 60_000);

  beforeEach(() => {
    h.gateway.calls.length = 0;
    h.gateway.failures.clear();
    h.queue.add.mockClear();
  });

  const makeStale = (shipmentId: string, hours = 5) =>
    h.prisma.shipment.update({
      where: { id: shipmentId },
      data: { updatedAt: hoursAgo(hours) },
    });

  it('recovers a delivery whose webhook never arrived', async () => {
    const { order, shipment, awb } = await h.seed({
      orderStatus: 'SHIPPED',
      shipmentStatus: 'SHIPPED',
    });
    await makeStale(shipment.id);
    h.gateway.snapshots.set(awb, {
      currentStatus: 'DELIVERED',
      trackUrl: 'https://track.test/x',
      etd: null,
      scans: [
        {
          label: 'IN TRANSIT',
          activity: null,
          location: 'Hub',
          occurredAt: new Date('2026-12-13T10:00:00Z'),
        },
        {
          label: 'DELIVERED',
          activity: 'Delivered',
          location: 'Kolkata',
          occurredAt: new Date('2026-12-14T07:50:00Z'),
        },
      ],
    });

    const result = await service.reconcileTracking();

    expect(result.updated).toBeGreaterThanOrEqual(1);
    expect((await h.shipmentOf(shipment.id)).status).toBe('DELIVERED');
    expect(await h.orderStatus(order.id)).toBe('DELIVERED');
    expect(await h.eventCount(shipment.id)).toBe(2);
    expect(await h.outboxCount(shipment.id)).toBe(1);
  });

  it('running it again changes nothing', async () => {
    const { shipment, awb } = await h.seed({
      orderStatus: 'SHIPPED',
      shipmentStatus: 'SHIPPED',
    });
    await makeStale(shipment.id);
    h.gateway.snapshots.set(awb, {
      currentStatus: 'DELIVERED',
      trackUrl: null,
      etd: null,
      scans: [
        {
          label: 'DELIVERED',
          activity: null,
          location: null,
          occurredAt: new Date('2026-12-14T07:50:00Z'),
        },
      ],
    });

    await service.reconcileTracking();
    await makeStale(shipment.id);
    await service.reconcileTracking();

    expect(await h.eventCount(shipment.id)).toBe(1);
    expect(await h.outboxCount(shipment.id)).toBe(1);
  });

  it('skips shipments that were updated recently or are already finished', async () => {
    const fresh = await h.seed({
      orderStatus: 'SHIPPED',
      shipmentStatus: 'SHIPPED',
    });
    const done = await h.seed({
      orderStatus: 'DELIVERED',
      shipmentStatus: 'DELIVERED',
    });
    await makeStale(done.shipment.id);

    await service.reconcileTracking();

    const tracked = h.gateway.calls
      .filter((c) => c.step === 'track')
      .map((c) => c.arg);
    expect(tracked).not.toContain(fresh.awb);
    expect(tracked).not.toContain(done.awb);
  });

  it('keeps going when one shipment cannot be checked', async () => {
    const broken = await h.seed({
      orderStatus: 'SHIPPED',
      shipmentStatus: 'SHIPPED',
      awb: `AWB-BROKEN-${h.suffix}`,
    });
    const ok = await h.seed({
      orderStatus: 'SHIPPED',
      shipmentStatus: 'SHIPPED',
    });
    await makeStale(broken.shipment.id, 6);
    await makeStale(ok.shipment.id, 5);

    const real = h.gateway.track.bind(h.gateway) as typeof h.gateway.track;

    jest.spyOn(h.gateway, 'track').mockImplementation(async (awb: string) => {
      if (awb === broken.awb) throw new Error('Shiprocket down');
      return real(awb);
    });
    h.gateway.snapshots.set(ok.awb, {
      currentStatus: 'DELIVERED',
      trackUrl: null,
      etd: null,
      scans: [
        {
          label: 'DELIVERED',
          activity: null,
          location: null,
          occurredAt: new Date('2026-12-14T07:50:00Z'),
        },
      ],
    });

    await service.reconcileTracking();

    expect((await h.shipmentOf(ok.shipment.id)).status).toBe('DELIVERED');
    expect((await h.shipmentOf(broken.shipment.id)).status).toBe('SHIPPED');
    jest.restoreAllMocks();
  });

  it('queues shipments left half-created, and ignores recent ones', async () => {
    const stuck = await h.seed({
      orderStatus: 'PAID',
      shipmentStatus: 'PENDING_CREATION',
      awb: null,
    });
    const recent = await h.seed({
      orderStatus: 'PAID',
      shipmentStatus: 'PENDING_CREATION',
      awb: null,
    });
    await makeStale(stuck.shipment.id, 1);

    await service.requeueIncomplete();

    const orderIds = h.queue.add.mock.calls
      .filter(([name]) => name === 'create')
      .map(([, data]) => (data as { orderId: string }).orderId);
    expect(orderIds).toContain(stuck.order.id);
    expect(orderIds).not.toContain(recent.order.id);
  });
});
