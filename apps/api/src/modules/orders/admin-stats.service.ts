import { Inject, Injectable } from '@nestjs/common';
import { PrismaClient } from '@repo/db';

const IST_OFFSET_MS = 5.5 * 3600 * 1000;
const DAY_MS = 86_400_000;

export interface DashboardStats {
  days: number;
  from: string;
  to: string;
  orders: {
    total: number;
    revenue: number;
    perDay: { day: string; orders: number; revenue: number }[];
  };
  payments: { attempts: number; succeeded: number; successRate: number | null };
  fulfilment: { orders: number; medianHoursToShip: number | null };
  refunds: {
    count: number;
    amount: number;
    captured: number;
    rate: number | null;
  };
}

export function istDay(date: Date): string {
  return new Date(date.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function buildDayRange(
  now: Date,
  days: number,
): { start: Date; days: string[] } {
  const [y, m, d] = istDay(now).split('-').map(Number);
  const todayStart = Date.UTC(y, m - 1, d) - IST_OFFSET_MS;
  const start = new Date(todayStart - (days - 1) * DAY_MS);
  return {
    start,
    days: Array.from({ length: days }, (_, i) =>
      istDay(new Date(start.getTime() + i * DAY_MS)),
    ),
  };
}

export const ratio = (part: number, whole: number): number | null =>
  whole > 0 ? part / whole : null;

type DayRow = { day: string; orders: bigint; revenue: bigint };
type ShipRow = { orders: bigint; hours: number | null };

@Injectable()
export class AdminStatsService {
  constructor(@Inject(PrismaClient) private readonly prisma: PrismaClient) {}

  async getDashboard(
    days: number,
    now: Date = new Date(),
  ): Promise<DashboardStats> {
    const range = buildDayRange(now, days);
    const { start } = range;

    const [perDayRows, shipRows, attempts, succeeded, captured, refunded] =
      await Promise.all([
        this.prisma.$queryRaw<DayRow[]>`
        SELECT to_char(("paidAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
               COUNT(*) AS orders,
               COALESCE(SUM("total"), 0) AS revenue
        FROM "Order"
        WHERE "paidAt" >= ${start}
        GROUP BY 1`,
        this.prisma.$queryRaw<ShipRow[]>`
        SELECT COUNT(*) AS orders,
               percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (x.shipped_at - o."paidAt")) / 3600.0) AS hours
        FROM "Order" o
        JOIN (
          SELECT s."orderId" AS order_id, MIN(e."occurredAt") AS shipped_at
          FROM "Shipment" s
          JOIN "ShipmentEvent" e ON e."shipmentId" = s.id
          WHERE s."isReturn" = false AND e.status = 'SHIPPED'
          GROUP BY s."orderId"
        ) x ON x.order_id = o.id
        WHERE o."paidAt" >= ${start}
          AND x.shipped_at >= o."paidAt"
          AND NOT EXISTS (SELECT 1 FROM "OrderItem" i WHERE i."orderId" = o.id AND i."fulfillmentType" = 'MADE_TO_ORDER')`,
        this.prisma.payment.count({
          where: { rpPaymentId: { not: null }, createdAt: { gte: start } },
        }),
        this.prisma.payment.count({
          where: {
            rpPaymentId: { not: null },
            createdAt: { gte: start },
            status: { in: ['CAPTURED', 'REFUNDED'] },
          },
        }),
        this.prisma.payment.aggregate({
          _sum: { amount: true },
          where: {
            status: { in: ['CAPTURED', 'REFUNDED'] },
            capturedAt: { gte: start },
          },
        }),
        this.prisma.refund.aggregate({
          _sum: { amount: true },
          _count: true,
          where: { status: 'PROCESSED', createdAt: { gte: start } },
        }),
      ]);

    const byDay = new Map(
      perDayRows.map((r) => [
        r.day,
        { orders: Number(r.orders), revenue: Number(r.revenue) },
      ]),
    );
    const perDay = range.days.map((day) => ({
      day,
      orders: byDay.get(day)?.orders ?? 0,
      revenue: byDay.get(day)?.revenue ?? 0,
    }));

    const capturedAmount = captured._sum.amount ?? 0;
    const refundedAmount = refunded._sum.amount ?? 0;
    const ship = shipRows[0];

    return {
      days,
      from: range.days[0],
      to: range.days[range.days.length - 1],
      orders: {
        total: perDay.reduce((sum, d) => sum + d.orders, 0),
        revenue: perDay.reduce((sum, d) => sum + d.revenue, 0),
        perDay,
      },
      payments: {
        attempts,
        succeeded,
        successRate: ratio(succeeded, attempts),
      },
      fulfilment: {
        orders: ship ? Number(ship.orders) : 0,
        medianHoursToShip: ship?.hours ?? null,
      },
      refunds: {
        count: refunded._count,
        amount: refundedAmount,
        captured: capturedAmount,
        rate: ratio(refundedAmount, capturedAmount),
      },
    };
  }
}
