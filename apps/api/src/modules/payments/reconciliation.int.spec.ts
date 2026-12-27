import type { RedisService } from '../../common/redis/redis.service';
import { createHarness, type Harness } from './payments.test-utils';
import { ReconciliationService } from './reconciliation.service';

describe('ReconciliationService (integration, real Postgres + Redis)', () => {
  let h: Harness;
  let service: ReconciliationService;

  const backdate = (
    orderId: string,
    minutes: number,
    extra: Record<string, unknown> = {},
  ) =>
    h.prisma.order.update({
      where: { id: orderId },
      data: { createdAt: new Date(Date.now() - minutes * 60_000), ...extra },
    });

  beforeAll(async () => {
    h = await createHarness();
    const redis = {
      key: (...p: (string | number)[]) => p.join(':'),
      client: {
        // eslint-disable-next-line @typescript-eslint/require-await
        mget: async (...keys: string[]) => keys.map(() => null),
        // eslint-disable-next-line @typescript-eslint/require-await
        set: async () => 'OK',
      },
    } as unknown as RedisService;
    service = new ReconciliationService(h.prisma, h.markPaid, redis, h.gateway);
  }, 60_000);

  afterAll(async () => {
    await h.cleanup();
  }, 60_000);

  it('settles a stuck pending order whose webhook never arrived', async () => {
    const { order, variant, rpOrderId } = await h.seedOrder({ stock: 3 });
    await backdate(order.id, 10);
    h.gateway.addPayment(rpOrderId, { status: 'captured' });

    const result = await service.reconcile();

    expect(result.settled).toBeGreaterThanOrEqual(1);
    expect(await h.statusOf(order.id)).toBe('PAID');
    expect(await h.stockOf(variant.id)).toBe(2);
    expect(
      await h.prisma.outboxEvent.count({ where: { aggregateId: order.id } }),
    ).toBe(1);
  });

  it('running it again changes nothing', async () => {
    const { order, variant, rpOrderId } = await h.seedOrder({ stock: 3 });
    await backdate(order.id, 10);
    h.gateway.addPayment(rpOrderId, { status: 'captured' });

    await service.reconcile();
    await service.reconcile();

    expect(await h.stockOf(variant.id)).toBe(2);
    expect(
      await h.prisma.outboxEvent.count({ where: { aggregateId: order.id } }),
    ).toBe(1);
  });

  it('leaves very recent orders alone', async () => {
    const { order, rpOrderId } = await h.seedOrder();
    h.gateway.addPayment(rpOrderId, { status: 'captured' });

    await service.reconcile();

    expect(await h.statusOf(order.id)).toBe('PENDING_PAYMENT');
  });

  it('does not pay an order whose payment is only authorized or failed', async () => {
    const authorized = await h.seedOrder();
    const failed = await h.seedOrder();
    await backdate(authorized.order.id, 10);
    await backdate(failed.order.id, 10);
    h.gateway.addPayment(authorized.rpOrderId, { status: 'authorized' });
    h.gateway.addPayment(failed.rpOrderId, {
      status: 'failed',
      errorCode: 'BAD_REQUEST_ERROR',
    });

    await service.reconcile();

    expect(await h.statusOf(authorized.order.id)).toBe('PENDING_PAYMENT');
    expect(await h.statusOf(failed.order.id)).toBe('PENDING_PAYMENT');
  });

  it('revives an expired order when the customer paid late and stock remains', async () => {
    const { order, variant, rpOrderId } = await h.seedOrder({ stock: 2 });
    await backdate(order.id, 45, {
      status: 'CANCELLED',
      cancelledAt: new Date(),
    });
    h.gateway.addPayment(rpOrderId, { status: 'captured' });

    await service.reconcile();

    expect(await h.statusOf(order.id)).toBe('PAID');
    expect(
      (await h.prisma.order.findUniqueOrThrow({ where: { id: order.id } }))
        .cancelledAt,
    ).toBeNull();
    expect(await h.stockOf(variant.id)).toBe(1);
  });

  it('refunds a late payment on an expired order when the stock is gone', async () => {
    const { order, rpOrderId, total } = await h.seedOrder({ stock: 0 });
    await backdate(order.id, 45, {
      status: 'CANCELLED',
      cancelledAt: new Date(),
    });
    const payment = h.gateway.addPayment(rpOrderId, { status: 'captured' });

    await service.reconcile();

    expect(await h.statusOf(order.id)).toBe('CANCELLED');
    const row = await h.prisma.payment.findUniqueOrThrow({
      where: { rpPaymentId: payment.id },
    });
    expect(
      await h.prisma.refund.findMany({ where: { paymentId: row.id } }),
    ).toEqual([
      expect.objectContaining({ amount: total, status: 'PROCESSED' }),
    ]);
    expect(
      h.gateway.refunds.filter((r) => r.paymentId === payment.id),
    ).toHaveLength(1);
  });
});
