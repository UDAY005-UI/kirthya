import { createHmac } from 'node:crypto';
import type { RawBodyRequest } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { Request } from 'express';
import type { AppConfigService } from '../../common/config/config.module';
import { UnauthorizedError } from '../../common/errors/domain-errors';
import type { GatewayPayment } from './payment-gateway.interface';
import { createHarness, UNIT_PRICE, type Harness } from './payments.test-utils';
import { RazorpayWebhookController } from './razorpay-webhook.controller';
import { RazorpayWebhookProcessor } from './razorpay-webhook.processor';

const SECRET = 'whsec_test_secret_value';
const PREVIOUS_SECRET = 'whsec_old_secret_value';

const sign = (raw: string, secret = SECRET) =>
  createHmac('sha256', secret).update(raw).digest('hex');

const bodyFor = (event: string, p: GatewayPayment) =>
  JSON.stringify({
    entity: 'event',
    event,
    payload: {
      payment: {
        entity: {
          id: p.id,
          order_id: p.orderId,
          amount: p.amount,
          currency: 'INR',
          status: p.status,
          method: 'upi',
        },
      },
    },
  });

const reqFor = (raw: string) =>
  ({ rawBody: Buffer.from(raw) }) as RawBodyRequest<Request>;

describe('payments (integration, real Postgres + Redis)', () => {
  let h: Harness;
  let controller: RazorpayWebhookController;
  let processor: RazorpayWebhookProcessor;
  let queueAdd: jest.Mock;
  let eventCounter = 0;

  const newEventId = () => `evt-${h.suffix}-${++eventCounter}`;

  async function deliver(
    event: string,
    payment: GatewayPayment,
    eventId = newEventId(),
  ) {
    const raw = bodyFor(event, payment);
    const ack = await controller.handle(reqFor(raw), sign(raw), eventId);
    if (!ack.duplicate) await processor.processEvent(eventId);
    return { ack, eventId };
  }

  beforeAll(async () => {
    h = await createHarness();
    const config = {
      get: (k: string) =>
        ({
          RAZORPAY_WEBHOOK_SECRET: SECRET,
          RAZORPAY_WEBHOOK_SECRET_PREVIOUS: PREVIOUS_SECRET,
        })[k],
    } as unknown as AppConfigService;
    queueAdd = jest.fn();
    controller = new RazorpayWebhookController(config, h.prisma, {
      add: queueAdd,
    } as unknown as Queue);
    processor = new RazorpayWebhookProcessor(h.prisma, h.markPaid, h.refunds);
  }, 60_000);

  afterAll(async () => {
    await h.cleanup();
  }, 60_000);

  it('parallel markOrderPaid calls pay the order once', async () => {
    const { order, variant, rpOrderId } = await h.seedOrder({ stock: 5 });
    const payment = h.gateway.addPayment(rpOrderId, { status: 'captured' });

    const outcomes = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        h.markPaid.markOrderPaid(
          order.id,
          payment,
          i % 2 ? 'webhook' : 'verify',
        ),
      ),
    );

    expect(outcomes.filter((o) => o.result === 'paid')).toHaveLength(1);
    expect(
      outcomes.filter((o) => o.result === 'already_processed'),
    ).toHaveLength(4);
    expect(await h.statusOf(order.id)).toBe('PAID');
    expect(await h.stockOf(variant.id)).toBe(4);
    expect(
      await h.prisma.outboxEvent.count({
        where: { aggregateId: order.id, type: 'order.paid' },
      }),
    ).toBe(1);
    expect(await h.prisma.payment.count({ where: { orderId: order.id } })).toBe(
      1,
    );
  });

  it('duplicate and out-of-order webhooks settle the order exactly once', async () => {
    const { order, variant, rpOrderId } = await h.seedOrder({ stock: 5 });
    const captured = h.gateway.addPayment(rpOrderId, { status: 'captured' });
    const authorized = { ...captured, status: 'authorized' as const };

    const first = await deliver('order.paid', captured);
    await deliver('payment.captured', captured);
    await deliver('payment.authorized', authorized);
    const replay = await deliver('order.paid', captured, first.eventId);

    expect(replay.ack).toEqual({ received: true, duplicate: true });
    expect(await h.statusOf(order.id)).toBe('PAID');
    expect(await h.stockOf(variant.id)).toBe(4);
    expect(
      await h.prisma.outboxEvent.count({
        where: { aggregateId: order.id, type: 'order.paid' },
      }),
    ).toBe(1);

    const row = await h.prisma.payment.findFirstOrThrow({
      where: { orderId: order.id },
    });
    expect(row.status).toBe('CAPTURED');

    const events = await h.prisma.paymentWebhookEvent.findMany({
      where: { eventId: { startsWith: `evt-${h.suffix}` } },
    });
    expect(events.filter((e) => e.eventId === first.eventId)).toHaveLength(1);
    expect(events.every((e) => e.processed)).toBe(true);
  });

  it('re-queues a stored event that was never processed instead of dropping it', async () => {
    const { rpOrderId } = await h.seedOrder();
    const payment = h.gateway.addPayment(rpOrderId, { status: 'captured' });
    const eventId = newEventId();
    const raw = bodyFor('payment.captured', payment);

    await controller.handle(reqFor(raw), sign(raw), eventId);
    queueAdd.mockClear();
    const retry = await controller.handle(reqFor(raw), sign(raw), eventId);

    expect(retry).toEqual({ received: true, duplicate: true });
    expect(queueAdd).toHaveBeenCalledWith(
      'process',
      { eventId },
      {
        jobId: expect.stringMatching(new RegExp(`^${eventId}-r`)) as unknown,
      },
    );
  });

  describe('raw-body signature', () => {
    const payment: GatewayPayment = {
      id: 'pay_x',
      orderId: 'order_x',
      amount: 1,
      currency: 'INR',
      status: 'captured',
    };

    it('accepts the exact bytes Razorpay signed, including the previous secret during rotation', async () => {
      const raw = bodyFor('payment.captured', payment);
      await expect(
        controller.handle(reqFor(raw), sign(raw), newEventId()),
      ).resolves.toEqual({ received: true });
      await expect(
        controller.handle(
          reqFor(raw),
          sign(raw, PREVIOUS_SECRET),
          newEventId(),
        ),
      ).resolves.toEqual({ received: true });
    });

    it('rejects a re-serialized body even though the JSON is identical', async () => {
      const raw = bodyFor('payment.captured', payment);
      const reserialized = JSON.stringify(JSON.parse(raw), null, 2);

      await expect(
        controller.handle(reqFor(reserialized), sign(raw), newEventId()),
      ).rejects.toBeInstanceOf(UnauthorizedError);
    });

    it('rejects a wrong secret, a tampered body and a missing signature', async () => {
      const raw = bodyFor('payment.captured', payment);

      await expect(
        controller.handle(reqFor(raw), sign(raw, 'wrong-secret'), newEventId()),
      ).rejects.toBeInstanceOf(UnauthorizedError);
      await expect(
        controller.handle(
          reqFor(raw.replace('"amount":1', '"amount":2')),
          sign(raw),
          newEventId(),
        ),
      ).rejects.toBeInstanceOf(UnauthorizedError);
      await expect(
        controller.handle(reqFor(raw), undefined, newEventId()),
      ).rejects.toBeInstanceOf(UnauthorizedError);
    });
  });

  it('refunds a second successful payment on the same order', async () => {
    const { order, variant, rpOrderId, total } = await h.seedOrder({
      stock: 5,
    });
    const first = h.gateway.addPayment(rpOrderId, { status: 'captured' });
    await deliver('payment.captured', first);

    const second = h.gateway.addPayment(rpOrderId, { status: 'captured' });
    await deliver('payment.captured', second);

    expect(await h.statusOf(order.id)).toBe('PAID');
    expect(await h.stockOf(variant.id)).toBe(4);

    const secondRow = await h.prisma.payment.findUniqueOrThrow({
      where: { rpPaymentId: second.id },
    });
    const refunds = await h.prisma.refund.findMany({
      where: { paymentId: secondRow.id },
    });
    expect(refunds).toHaveLength(1);
    expect(refunds[0]).toMatchObject({ amount: total, status: 'PROCESSED' });
    expect(
      (
        await h.prisma.payment.findUniqueOrThrow({
          where: { id: secondRow.id },
        })
      ).status,
    ).toBe('REFUNDED');
    expect(
      h.gateway.refunds.filter((r) => r.paymentId === second.id),
    ).toHaveLength(1);
    expect(
      h.gateway.refunds.filter((r) => r.paymentId === first.id),
    ).toHaveLength(0);

    await deliver('order.paid', second);
    expect(
      h.gateway.refunds.filter((r) => r.paymentId === second.id),
    ).toHaveLength(1);
  });

  it('an amount mismatch is recorded and never pays the order', async () => {
    const { order, variant, rpOrderId } = await h.seedOrder({ stock: 5 });
    const wrong = h.gateway.addPayment(rpOrderId, {
      status: 'captured',
      amount: UNIT_PRICE - 1,
    });

    await deliver('payment.captured', wrong);

    expect(await h.statusOf(order.id)).toBe('PENDING_PAYMENT');
    expect(await h.stockOf(variant.id)).toBe(5);
    expect(
      (
        await h.prisma.payment.findFirstOrThrow({
          where: { orderId: order.id },
        })
      ).errorCode,
    ).toBe('AMOUNT_MISMATCH');
    expect(
      h.gateway.refunds.filter((r) => r.paymentId === wrong.id),
    ).toHaveLength(0);
  });

  it('two buyers, one item: the second payment is refunded and its order cancelled', async () => {
    const a = await h.seedOrder({ stock: 1 });
    const b = await h.seedOrder({ stock: 1 });
    await h.prisma.orderItem.updateMany({
      where: { orderId: b.order.id },
      data: { variantId: a.variant.id },
    });

    const payA = h.gateway.addPayment(a.rpOrderId, { status: 'captured' });
    const payB = h.gateway.addPayment(b.rpOrderId, { status: 'captured' });
    await Promise.all([
      h.markPaid.markOrderPaid(a.order.id, payA, 'webhook'),
      h.markPaid.markOrderPaid(b.order.id, payB, 'webhook'),
    ]);

    const statuses = [
      await h.statusOf(a.order.id),
      await h.statusOf(b.order.id),
    ].sort();
    expect(statuses).toEqual(['CANCELLED', 'PAID']);
    expect(await h.stockOf(a.variant.id)).toBe(0);
    expect(
      h.gateway.refunds.filter((r) => [payA.id, payB.id].includes(r.paymentId)),
    ).toHaveLength(1);
  });
});
