import type { RecentSaleRow } from "@/lib/api";
import { toISODate } from "@/lib/analytics-date-range";

export type SalesTrendRow = Pick<
  RecentSaleRow,
  "soldAt" | "lineTotal" | "status"
>;

function toNum(n: number | string | null | undefined): number {
  if (n == null) return 0;
  return typeof n === "number" ? n : Number(n);
}

function isRefunded(status: string | undefined): boolean {
  return (status?.toLowerCase() ?? "").includes("refund");
}

/** Calendar-day keys are dates, not instants: add days in UTC so DST/local time cannot shift them. */
function dayKeyToUtcMs(value: string): number {
  const [year, month, day] = value.split("-").map(Number);
  return Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1);
}

/**
 * Build hourly (today/yesterday) or daily buckets for the sales trend.
 * Daily keys come from the shop's Nairobi calendar day, not the browser's UTC day.
 */
export function buildRevenueTrend(
  rows: SalesTrendRow[],
  opts: { hourly: boolean; from: string; to: string },
): { values: number[]; labels: string[] } {
  const buckets = new Map<string, number>();

  if (opts.hourly) {
    for (let h = 0; h < 24; h++) {
      buckets.set(String(h).padStart(2, "0"), 0);
    }
  } else {
    const end = dayKeyToUtcMs(opts.to);
    for (
      let day = dayKeyToUtcMs(opts.from);
      day <= end;
      day += 86_400_000
    ) {
      buckets.set(new Date(day).toISOString().slice(0, 10), 0);
    }
  }

  for (const row of rows) {
    if (isRefunded(row.status)) continue;
    const dt = new Date(row.soldAt);
    if (Number.isNaN(dt.getTime())) continue;
    const key = opts.hourly
      ? new Intl.DateTimeFormat("en-GB", {
          timeZone: "Africa/Nairobi",
          hour: "2-digit",
          hourCycle: "h23",
        }).format(dt)
      : toISODate(dt);
    if (!buckets.has(key)) continue;
    buckets.set(key, (buckets.get(key) ?? 0) + toNum(row.lineTotal));
  }

  const entries = [...buckets.entries()];
  // For hourly: drop leading/trailing empty hours if there is any activity.
  let slice = entries;
  if (opts.hourly) {
    const first = entries.findIndex(([, v]) => v > 0);
    let last = -1;
    for (let i = entries.length - 1; i >= 0; i--) {
      if ((entries[i]?.[1] ?? 0) > 0) {
        last = i;
        break;
      }
    }
    if (first >= 0 && last >= first) {
      slice = entries.slice(
        Math.max(0, first - 1),
        Math.min(entries.length, last + 2),
      );
    }
  }

  return {
    values: slice.map(([, v]) => v),
    labels: slice.map(([k]) => (opts.hourly ? `${k}:00` : k.slice(5))),
  };
}
