export interface DashboardStats {
  days: number;
  from: string;
  to: string;
  orders: { total: number; revenue: number; perDay: { day: string; orders: number; revenue: number }[] };
  payments: { attempts: number; succeeded: number; successRate: number | null };
  fulfilment: { orders: number; medianHoursToShip: number | null };
  refunds: { count: number; amount: number; captured: number; rate: number | null };
}

export function formatPercent(rate: number | null): string {
  return rate === null ? "—" : `${Math.round(rate * 1000) / 10}%`;
}

export function formatHours(hours: number | null): string {
  if (hours === null) return "—";
  if (hours < 1) return `${Math.round(hours * 60)} min`;
  if (hours < 48) return `${Math.round(hours * 10) / 10} hours`;
  return `${Math.round((hours / 24) * 10) / 10} days`;
}

export function barHeights(values: number[]): number[] {
  const max = Math.max(0, ...values);
  if (max === 0) return values.map(() => 0);
  return values.map((v) => (v === 0 ? 0 : Math.max(3, (v / max) * 100)));
}