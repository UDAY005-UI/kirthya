import type { PrismaClient } from '@repo/db';
import {
  AdminStatsService,
  buildDayRange,
  istDay,
  ratio,
} from './admin-stats.service';

describe('day helpers', () => {
  it('reads the day in Indian time', () => {
    expect(istDay(new Date('2026-12-31T19:00:00Z'))).toBe('2027-01-01');
    expect(istDay(new Date('2026-12-31T17:00:00Z'))).toBe('2026-12-31');
  });

  it('builds the last N Indian days and the moment the first one starts', () => {
    const range = buildDayRange(new Date('2026-12-17T20:00:00Z'), 3);
    expect(range.days).toEqual(['2026-12-16', '2026-12-17', '2026-12-18']);
    expect(range.start.toISOString()).toBe('2026-12-15T18:30:00.000Z');
  });

  it('gives no rate when there is nothing to divide by', () => {
    expect(ratio(1, 0)).toBeNull();
    expect(ratio(9, 10)).toBe(0.9);
  });
});

function setup(
  over: {
    days?: { day: string; orders: number; revenue: number }[];
    ship?: { orders: number; hours: number | null };
    counts?: [number, number];
    captured?: number | null;
    refunded?: number | null;
    refundCount?: number;
  } = {},
) {
  const dayRows = (
    over.days ?? [{ day: '2026-12-16', orders: 2, revenue: 1_800_000 }]
  ).map((d) => ({
    day: d.day,
    orders: BigInt(d.orders),
    revenue: BigInt(d.revenue),
  }));
  const ship = over.ship ?? { orders: 3, hours: 20.5 };
  const [attempts, succeeded] = over.counts ?? [10, 9];

  const prisma = {
    $queryRaw: jest
      .fn()
      .mockResolvedValueOnce(dayRows)
      .mockResolvedValueOnce([
        { orders: BigInt(ship.orders), hours: ship.hours },
      ]),
    payment: {
      count: jest
        .fn()
        .mockResolvedValueOnce(attempts)
        .mockResolvedValueOnce(succeeded),
      aggregate: jest.fn().mockResolvedValue({
        _sum: {
          amount: over.captured === undefined ? 400_000 : over.captured,
        },
      }),
    },
    refund: {
      aggregate: jest.fn().mockResolvedValue({
        _sum: {
          amount: over.refunded === undefined ? 40_000 : over.refunded,
        },
        _count: over.refundCount ?? 1,
      }),
    },
  };
  return {
    service: new AdminStatsService(prisma as unknown as PrismaClient),
    prisma,
  };
}

const NOW = new Date('2026-12-17T20:00:00Z');

describe('AdminStatsService.getDashboard', () => {
  it('lists every day in the range, with zero for days without orders', async () => {
    const stats = await setup().service.getDashboard(3, NOW);

    expect(stats.from).toBe('2026-12-16');
    expect(stats.to).toBe('2026-12-18');
    expect(stats.orders.perDay).toEqual([
      { day: '2026-12-16', orders: 2, revenue: 1_800_000 },
      { day: '2026-12-17', orders: 0, revenue: 0 },
      { day: '2026-12-18', orders: 0, revenue: 0 },
    ]);
    expect(stats.orders).toMatchObject({ total: 2, revenue: 1_800_000 });
  });

  it('works out the payment success rate, the refund rate and the time to ship', async () => {
    const stats = await setup().service.getDashboard(3, NOW);

    expect(stats.payments).toEqual({
      attempts: 10,
      succeeded: 9,
      successRate: 0.9,
    });
    expect(stats.refunds).toEqual({
      count: 1,
      amount: 40_000,
      captured: 400_000,
      rate: 0.1,
    });
    expect(stats.fulfilment).toEqual({ orders: 3, medianHoursToShip: 20.5 });
  });

  it('returns empty values instead of dividing by zero when nothing happened', async () => {
    const { service } = setup({
      days: [],
      ship: { orders: 0, hours: null },
      counts: [0, 0],
      captured: null,
      refunded: null,
      refundCount: 0,
    });

    const stats = await service.getDashboard(2, NOW);

    expect(stats.orders.total).toBe(0);
    expect(stats.payments.successRate).toBeNull();
    expect(stats.refunds).toEqual({
      count: 0,
      amount: 0,
      captured: 0,
      rate: null,
    });
    expect(stats.fulfilment.medianHoursToShip).toBeNull();
  });

  it('counts only real payment attempts, and only captured or refunded ones as successes', async () => {
    const { service, prisma } = setup();

    await service.getDashboard(3, NOW);

    const [first, second] = prisma.payment.count.mock.calls as [
      { where: unknown },
    ][];
    expect(first[0].where).toMatchObject({
      rpPaymentId: { not: null },
    });
    expect(second[0].where).toMatchObject({
      status: { in: ['CAPTURED', 'REFUNDED'] },
    });
  });
});
