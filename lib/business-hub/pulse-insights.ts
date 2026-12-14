import type { DailyRevenuePoint } from "./build-daily-revenue-series";
import { fmtKes, fmtTrendPct, SHOP_TIME_ZONE, toNum } from "./formatters";
import type { Period } from "./types";

export type ChartWindowStats = {
  total: number;
  average: number;
  best: DailyRevenuePoint | null;
  activeDays: number;
};

export function chartWindowStats(points: DailyRevenuePoint[]): ChartWindowStats {
  if (points.length === 0) {
    return { total: 0, average: 0, best: null, activeDays: 0 };
  }
  let total = 0;
  let activeDays = 0;
  let best: DailyRevenuePoint | null = null;
  for (const point of points) {
    total += point.value;
    if (point.value > 0) activeDays += 1;
    if (!best || point.value > best.value) best = point;
  }
  return {
    total,
    average: total / points.length,
    best: best && best.value > 0 ? best : null,
    activeDays,
  };
}

export function averageTicket(
  revenue: number,
  salesCount: number | null | undefined,
): number | null {
  const count = salesCount ?? 0;
  if (count <= 0 || revenue <= 0) return null;
  return revenue / count;
}

/** One plain-language line an owner can read in under two seconds. */
export function buildPulseHeadline(input: {
  period: Period;
  revenue: number;
  prevRevenue: number;
  orders: number | null;
  chartPoints: DailyRevenuePoint[];
  salesEmpty: boolean;
}): string {
  const { period, revenue, prevRevenue, orders, chartPoints, salesEmpty } =
    input;

  if (salesEmpty) {
    return period === "today"
      ? "Quiet so far — the till is waiting for the first sale."
      : "A soft week so far — trends will light up after the next sales.";
  }

  const trend = fmtTrendPct(revenue, prevRevenue);
  const stats = chartWindowStats(chartPoints);
  const parts: string[] = [];

  if (trend) {
    const vs = period === "today" ? "vs yesterday" : "vs last week";
    if (trend.startsWith("-") || trend.startsWith("<-")) {
      parts.push(`${trend} ${vs}`);
    } else {
      parts.push(`${trend} ${vs}`);
    }
  }

  if (orders != null && orders > 0) {
    parts.push(
      period === "today"
        ? `${orders.toLocaleString("en-KE")} sale${orders === 1 ? "" : "s"}`
        : `${orders.toLocaleString("en-KE")} units moved`,
    );
  }

  if (stats.best && period === "week") {
    parts.push(`peak ${stats.best.label} (${fmtKes(stats.best.value)})`);
  } else if (stats.best && period === "today" && stats.activeDays >= 3) {
    parts.push(`strongest day ${stats.best.label}`);
  }

  if (parts.length === 0) {
    return period === "today"
      ? "Live pulse for today."
      : "Seven-day trading snapshot.";
  }

  return parts.join(" · ");
}

export function buildChartCaption(input: {
  period: Period;
  points: DailyRevenuePoint[];
}): string {
  const stats = chartWindowStats(input.points);
  if (stats.total <= 0) {
    return input.period === "today"
      ? "Last 12 days — bars appear as revenue lands."
      : "Last 7 days — bars appear as revenue lands.";
  }

  const bits = [
    `Window ${fmtKes(stats.total)}`,
    `avg ${fmtKes(stats.average)}/day`,
  ];
  if (stats.best) {
    bits.push(`best ${stats.best.label}`);
  }
  if (stats.activeDays > 0) {
    bits.push(
      `${stats.activeDays} active day${stats.activeDays === 1 ? "" : "s"}`,
    );
  }
  return bits.join(" · ");
}

/**
 * One sentence for the money panel. An open day is not compared with a
 * finished day; the strongest day in the window carries the story instead.
 */
export function buildMoneyStory(input: {
  openDay: boolean;
  bestLabel: string | null;
  bestAmount: string | null;
  bestIsLatest: boolean;
}): string {
  const { openDay, bestLabel, bestAmount, bestIsLatest } = input;
  const bestBit =
    bestLabel && bestAmount ? `${bestLabel}, ${bestAmount}` : null;

  if (openDay && bestIsLatest && bestBit) {
    return "Today's sales are still building, and this is already the strongest day in the window.";
  }
  if (openDay && bestBit) {
    return `Today's sales are still building. The strongest day in this window was ${bestBit}.`;
  }
  if (openDay) {
    return "Today's sales are still building.";
  }
  if (bestBit) {
    return `The strongest day in this window was ${bestBit}.`;
  }
  return "No takings in this window yet.";
}

/** Clock hour in the shop's zone, 0–23. */
export function shopClockHour(now = new Date()): number {
  const raw = new Intl.DateTimeFormat("en-GB", {
    timeZone: SHOP_TIME_ZONE,
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const hour = Number(raw.find((part) => part.type === "hour")?.value);
  if (!Number.isFinite(hour)) return 0;
  return hour === 24 ? 0 : hour;
}

export function inclusiveDayCount(from: string, to: string): number {
  const start = Date.parse(`${from}T12:00:00Z`);
  const end = Date.parse(`${to}T12:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 0;
  return Math.round((end - start) / 86_400_000) + 1;
}

/**
 * Mean takings by `hourInclusive` across `dayCount` finished days.
 * `hours` are clock-hour totals summed over those days (missing hours are zero).
 */
export function typicalRevenueThroughHour(
  hours: ReadonlyArray<{ hour: number; revenue: number }>,
  dayCount: number,
  hourInclusive: number,
): number | null {
  if (dayCount <= 0 || hourInclusive < 0 || hourInclusive > 23) return null;
  let sum = 0;
  for (const row of hours) {
    if (!Number.isFinite(row.hour) || !Number.isFinite(row.revenue)) continue;
    if (row.hour >= 0 && row.hour <= hourInclusive) sum += row.revenue;
  }
  if (sum <= 0) return null;
  return sum / dayCount;
}

export function marginPct(
  revenue: number,
  grossProfit: number,
  pulseMargin?: number | string | null,
): number | null {
  if (pulseMargin != null && pulseMargin !== "") {
    const v = toNum(pulseMargin);
    if (Number.isFinite(v)) return v;
  }
  if (revenue <= 0) return null;
  return (grossProfit / revenue) * 100;
}

export type PaymentBreakdownRow = {
  method: string;
  totalAmount: number | string;
  /** How many sales settled on this method. Absent in older callers. */
  transactionCount?: number | string | null;
};

export type TenderTotal = {
  amount: number;
  /** Number of sales settled on this tender. */
  count: number;
};

/** Sum cash, M-Pesa, and credit tender (amount + transaction count) from a payments-by-method breakdown. */
export function paymentTenderTotals(rows: PaymentBreakdownRow[]): {
  cash: TenderTotal;
  mpesa: TenderTotal;
  credit: TenderTotal;
} {
  const cash: TenderTotal = { amount: 0, count: 0 };
  const mpesa: TenderTotal = { amount: 0, count: 0 };
  const credit: TenderTotal = { amount: 0, count: 0 };
  for (const row of rows) {
    const amount = toNum(row.totalAmount);
    const count = toNum(row.transactionCount);
    const method = row.method.trim().toLowerCase();
    if (method === "cash") {
      cash.amount += amount;
      cash.count += count;
    } else if (method.includes("mpesa")) {
      mpesa.amount += amount;
      mpesa.count += count;
    } else if (method === "customer_credit" || method === "credit") {
      credit.amount += amount;
      credit.count += count;
    }
  }
  return { cash, mpesa, credit };
}
