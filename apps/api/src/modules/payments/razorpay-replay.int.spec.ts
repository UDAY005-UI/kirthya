import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { RawBodyRequest } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { Request } from 'express';
import type { AppConfigService } from '../../common/config/config.module';
import { createHarness, type Harness } from './payments.test-utils';
import { RazorpayWebhookController } from './razorpay-webhook.controller';
import { RazorpayWebhookProcessor } from './razorpay-webhook.processor';

const SECRET = 'whsec_replay_secret_value';
const FIXTURES = path.resolve(__dirname, '../../../test/fixtures/razorpay');

type Entity = Record<string, unknown>;
interface Fixture {
  event: string;
  payload: {
    payment?: { entity: Entity };
    order?: { entity: Entity };
    refund?: { entity: Entity };
  };
}

function replayBody(
  name: string,
  target: {
    rpOrderId: string;
    paymentId?: string;
    amount: number;
    refundId?: string;
  },
): string {
  const fixture = JSON.parse(
    readFileSync(path.join(FIXTURES, `${name}.json`), 'utf8'),
  ) as Fixture;
  const { payment, order, refund } = fixture.payload;

  if (payment) {
    payment.entity.order_id = target.rpOrderId;
    payment.entity.amount = target.amount;
    if (target.paymentId) payment.entity.id = target.paymentId;
  }
  if (order) {
    order.entity.id = target.rpOrderId;
    order.entity.amount = target.amount;
    order.entity.amount_paid = target.amount;
  }
  if (refund) {
    if (target.paymentId) refund.entity.payment_id = target.paymentId;
    if (target.refundId) refund.entity.id = target.refundId;
  }
  return JSON.stringify(fixture);
}

describe('razorpay webhook replay (integration, real Postgres + Redis)', () => {
  let h: Harness;
  let controller: RazorpayWebhookController;
  let processor: RazorpayWebhookProcessor;
  let n = 0;

  const eventId = () => `evt-${h.suffix}-replay-${++n}`;
  const paymentId = () => `pay_replay_${h.suffix}_${++n}`;
  const req = (raw: string) =>
    ({ rawBody: Buffer.from(raw) }) as RawBodyRequest<Request>;

  async function deliver(raw: string, id = eventId()) {
    const ack = await controller.handle(
      req(raw),
      createHmac('sha256', SECRET).update(raw).digest('hex'),
      id,
    );
    if (!ack.duplicate) await processor.processEvent(id);
    return { ack, id };
  }

  beforeAll(async () => {
    h = await createHarness();
    const config = {
      get: (k: string) =>
        k === 'RAZORPAY_WEBHOOK_SECRET' ? SECRET : undefined,
    } as unknown as AppConfigService;
    controller = new RazorpayWebhookController(config, h.prisma, {
      add: jest.fn(),
    } as unknown as Queue);
    processor = new RazorpayWebhookProcessor(h.prisma, h.markPaid, h.refunds);
  }, 60_000);

  afterAll(async () => {
    await h.cleanup();
  }, 60_000);

  it('replaying the same recorded webhook three times pays the order once', async () => {
    const { order, variant, rpOrderId, total } = await h.seedOrder({
      stock: 5,
    });
    const raw = replayBody('payment.captured', {
      rpOrderId,
      paymentId: paymentId(),
      amount: total,
    });
    const id = eventId();

    const results = [
      await deliver(raw, id),
      await deliver(raw, id),
      await deliver(raw, id),
    ];

    expect(results.map((r) => Boolean(r.ack.duplicate))).toEqual([
      false,
      true,
      true,
    ]);
    expect(await h.statusOf(order.id)).toBe('PAID');
    expect(await h.stockOf(variant.id)).toBe(4);
    expect(
      await h.prisma.outboxEvent.count({ where: { aggregateId: order.id } }),
    ).toBe(1);
  });

  it('the same payment under three different event ids is still settled once', async () => {
    const { order, variant, rpOrderId, total } = await h.seedOrder({
      stock: 5,
    });
    const raw = replayBody('payment.captured', {
      rpOrderId,
      paymentId: paymentId(),
      amount: total,
    });

    await deliver(raw);
    await deliver(raw);
    await deliver(raw);

    expect(await h.stockOf(variant.id)).toBe(4);
    expect(
      await h.prisma.outboxEvent.count({ where: { aggregateId: order.id } }),
    ).toBe(1);
    expect(await h.prisma.payment.count({ where: { orderId: order.id } })).toBe(
      1,
    );
  });

  it('handles order.paid first, then payment.captured, then a late payment.authorized', async () => {
    const { order, variant, rpOrderId, total } = await h.seedOrder({
      stock: 5,
    });
    const pid = paymentId();
    const target = { rpOrderId, paymentId: pid, amount: total };

    await deliver(replayBody('order.paid', target));
    await deliver(replayBody('payment.captured', target));
    await deliver(replayBody('payment.authorized', target));

    expect(await h.statusOf(order.id)).toBe('PAID');
    expect(await h.stockOf(variant.id)).toBe(4);
    expect(
      (
        await h.prisma.payment.findUniqueOrThrow({
          where: { rpPaymentId: pid },
        })
      ).status,
    ).toBe('CAPTURED');
  });

  it('a failed attempt leaves the order pending, and a later successful attempt pays it', async () => {
    const { order, rpOrderId, total } = await h.seedOrder({ stock: 5 });

    await deliver(
      replayBody('payment.failed', {
        rpOrderId,
        paymentId: paymentId(),
        amount: total,
      }),
    );
    expect(await h.statusOf(order.id)).toBe('PENDING_PAYMENT');

    await deliver(
      replayBody('payment.captured', {
        rpOrderId,
        paymentId: paymentId(),
        amount: total,
      }),
    );

    expect(await h.statusOf(order.id)).toBe('PAID');
    const attempts = await h.prisma.payment.findMany({
      where: { orderId: order.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(attempts.map((a) => a.status).sort()).toEqual([
      'CAPTURED',
      'FAILED',
    ]);
  });

  it('records a refund made outside the app from the refund.processed payload, once', async () => {
    const { order, rpOrderId, total } = await h.seedOrder({ stock: 5 });
    const pid = paymentId();
    await deliver(
      replayBody('payment.captured', {
        rpOrderId,
        paymentId: pid,
        amount: total,
      }),
    );

    const refundId = `rfnd_replay_${h.suffix}`;
    const raw = replayBody('refund.processed', {
      rpOrderId,
      paymentId: pid,
      amount: total,
      refundId,
    });
    await deliver(raw);
    await deliver(raw);

    const payment = await h.prisma.payment.findUniqueOrThrow({
      where: { rpPaymentId: pid },
    });
    const refunds = await h.prisma.refund.findMany({
      where: { paymentId: payment.id },
    });
    expect(refunds).toEqual([
      expect.objectContaining({
        rpRefundId: refundId,
        amount: 40000,
        status: 'PROCESSED',
      }),
    ]);
    expect(await h.statusOf(order.id)).toBe('PAID');
  });
});
