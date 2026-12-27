import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Queue } from 'bullmq';
import type { AppConfigService } from '../../common/config/config.module';
import { UnauthorizedError } from '../../common/errors/domain-errors';
import {
  createShippingHarness,
  type ShippingHarness,
} from './shipping.test-utils';
import { ShiprocketWebhookController } from './shiprocket-webhook.controller';
import { ShiprocketWebhookProcessor } from './shiprocket-webhook.processor';

const FIXTURES = path.resolve(__dirname, '../../../test/fixtures/shiprocket');
const KEY = 'test-webhook-key';

const fixture = (name: string, awb: string): Record<string, unknown> => ({
  ...(JSON.parse(
    readFileSync(path.join(FIXTURES, `${name}.json`), 'utf8'),
  ) as Record<string, unknown>),
  awb,
});

describe('shiprocket tracking webhook (integration, real Postgres + Redis)', () => {
  let h: ShippingHarness;
  let controller: ShiprocketWebhookController;
  let processor: ShiprocketWebhookProcessor;
  const webhookQueue = { add: jest.fn() };

  async function deliver(body: Record<string, unknown>) {
    webhookQueue.add.mockClear();
    await controller.handle(KEY, body);
    const [, data, opts] = webhookQueue.add.mock.calls[0] as [
      string,
      Record<string, unknown>,
      { jobId: string },
    ];
    await processor.process({ data } as unknown as Parameters<
      ShiprocketWebhookProcessor['process']
    >[0]);
    return opts.jobId;
  }

  beforeAll(async () => {
    h = await createShippingHarness();
    const config = {
      get: (k: string) => (k === 'SHIPROCKET_WEBHOOK_TOKEN' ? KEY : undefined),
    } as unknown as AppConfigService;
    controller = new ShiprocketWebhookController(
      config,
      webhookQueue as unknown as Queue,
    );
    processor = new ShiprocketWebhookProcessor(h.tracking);
  }, 60_000);

  afterAll(async () => {
    await h.cleanup();
  }, 60_000);

  it('rejects a wrong or missing x-api-key and queues nothing', async () => {
    const body = fixture('webhook.picked-up', 'AWB-ANY');
    webhookQueue.add.mockClear();

    await expect(controller.handle('wrong-key', body)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
    await expect(controller.handle(undefined, body)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
    expect(webhookQueue.add).not.toHaveBeenCalled();
  });

  it("acknowledges Shiprocket's empty test ping without queueing", async () => {
    webhookQueue.add.mockClear();
    await expect(controller.handle(KEY, {})).resolves.toEqual({
      received: true,
    });
    expect(webhookQueue.add).not.toHaveBeenCalled();
  });

  it('a duplicate webhook has the same job id and changes nothing the second time', async () => {
    const { order, shipment, awb } = await h.seed({
      orderStatus: 'READY_TO_SHIP',
      shipmentStatus: 'PICKUP_SCHEDULED',
    });
    const body = fixture('webhook.picked-up', awb);

    const ids = [await deliver(body), await deliver(body), await deliver(body)];

    expect(new Set(ids).size).toBe(1);
    expect((await h.shipmentOf(shipment.id)).status).toBe('SHIPPED');
    expect(await h.orderStatus(order.id)).toBe('SHIPPED');
    expect(await h.eventCount(shipment.id)).toBe(1);
    expect(await h.outboxCount(shipment.id)).toBe(1);
  });

  it('out-of-order events keep every event on the timeline and never move the status back', async () => {
    const { order, shipment, awb } = await h.seed({
      orderStatus: 'READY_TO_SHIP',
      shipmentStatus: 'PICKUP_SCHEDULED',
    });

    await deliver(fixture('webhook.delivered', awb));
    await deliver(fixture('webhook.in-transit', awb));
    await deliver(fixture('webhook.picked-up', awb));

    const row = await h.shipmentOf(shipment.id);
    expect(row.status).toBe('DELIVERED');
    expect(row.lastEventAt?.toISOString()).toBe('2026-12-14T07:50:00.000Z');
    expect(await h.orderStatus(order.id)).toBe('DELIVERED');
    expect(await h.eventCount(shipment.id)).toBe(3);
    expect(await h.outboxCount(shipment.id)).toBe(1);
  });

  it('a missed event does not strand the order: it passes through every step', async () => {
    const { order, awb } = await h.seed({
      orderStatus: 'READY_TO_SHIP',
      shipmentStatus: 'PICKUP_SCHEDULED',
    });

    await deliver(fixture('webhook.delivered', awb));

    expect(await h.orderStatus(order.id)).toBe('DELIVERED');
    const steps = await h.prisma.auditLog.findMany({
      where: { entityId: order.id, action: 'order.status' },
      orderBy: { createdAt: 'asc' },
    });
    expect(steps.map((s) => (s.after as { status: string }).status)).toEqual([
      'SHIPPED',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
    ]);
  });

  it('RTO after pickup moves the shipment and the order to RTO', async () => {
    const { order, shipment, awb } = await h.seed({
      orderStatus: 'READY_TO_SHIP',
      shipmentStatus: 'PICKUP_SCHEDULED',
    });

    await deliver(fixture('webhook.in-transit', awb));
    await deliver(fixture('webhook.rto', awb));

    expect((await h.shipmentOf(shipment.id)).status).toBe('RTO');
    expect(await h.orderStatus(order.id)).toBe('RTO');
  });

  it('a webhook for an unknown AWB is ignored without an error', async () => {
    await expect(
      h.tracking.applyWebhook(
        fixture('webhook.delivered', 'AWB-NOBODY') as never,
      ),
    ).resolves.toMatchObject({
      applied: false,
      reason: 'unknown_shipment',
    });
  });
});
