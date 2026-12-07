/**
 * Nairobi business-day windows for the buying history page.
 * Dates are `YYYY-MM-DD` in Africa/Nairobi, compared as strings.
 */

const NAIROBI = "Africa/Nairobi";

export type BuyingHistoryPeriod =
  | "today"
  | "yesterday"
  | "last3"
  | "week"
  | "last7"
  | "month";

export const BUYING_HISTORY_PERIODS: {
  id: BuyingHistoryPeriod;
  label: string;
}[] = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "last3", label: "Last 3 days" },
  { id: "week", label: "This week" },
  { id: "last7", label: "Last 7 days" },
  { id: "month", label: "This month" },
];

const PERIOD_IDS = new Set<string>(BUYING_HISTORY_PERIODS.map((period) => period.id));

export type HistoryWindow = {
  /** Inclusive start, `YYYY-MM-DD`. */
  from: string;
  /** Inclusive end, `YYYY-MM-DD`. */
  to: string;
};

export function isBuyingHistoryPeriod(
  value: string | null | undefined,
): value is BuyingHistoryPeriod {
  return value != null && PERIOD_IDS.has(value);
}

/** Calendar date in Africa/Nairobi, never the machine's local zone. */
export function nairobiISODate(value: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: NAIROBI,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(value);
}

function addIsoDays(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days, 12));
  return shifted.toISOString().slice(0, 10);
}

function nairobiWeekdayIndex(value: Date): number {
  const label = new Intl.DateTimeFormat("en-US", {
    timeZone: NAIROBI,
    weekday: "short",
  }).format(value);
  const index: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return index[label] ?? 0;
}

/** Inclusive Nairobi window. Week starts Monday and runs through today. */
export function historyWindow(
  period: BuyingHistoryPeriod,
  now: Date = new Date(),
): HistoryWindow {
  const today = nairobiISODate(now);
  switch (period) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const yesterday = addIsoDays(today, -1);
      return { from: yesterday, to: yesterday };
    }
    case "last3":
      return { from: addIsoDays(today, -2), to: today };
    case "week": {
      const mondayOffset = (nairobiWeekdayIndex(now) + 6) % 7;
      return { from: addIsoDays(today, -mondayOffset), to: today };
    }
    case "last7":
      return { from: addIsoDays(today, -6), to: today };
    case "month":
      return { from: `${today.slice(0, 8)}01`, to: today };
  }
}

export function isIsoInWindow(
  iso: string | null | undefined,
  window: HistoryWindow,
): boolean {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  return iso >= window.from && iso <= window.to;
}

/** Purchase orders are dated by when they were created, in Nairobi. */
export function orderHistoryDate(
  createdAt: string | null | undefined,
): string | null {
  if (!createdAt?.trim()) return null;
  const parsed = new Date(createdAt);
  if (Number.isNaN(parsed.getTime())) return null;
  return nairobiISODate(parsed);
}

/**
 * Supplies use the bill date when the invoice has one. Older rows fall back
 * to the Nairobi calendar day they were recorded.
 */
export function supplyHistoryDate(row: {
  invoiceDate?: string | null;
  createdAt: string;
}): string | null {
  const invoice = row.invoiceDate?.trim().slice(0, 10) ?? "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(invoice)) return invoice;
  return orderHistoryDate(row.createdAt);
}

function atNairobiNoon(iso: string): Date {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12));
}

function formatParts(
  iso: string,
  options: Intl.DateTimeFormatOptions,
): string {
  return atNairobiNoon(iso).toLocaleDateString("en-KE", {
    timeZone: NAIROBI,
    ...options,
  });
}

/** Calendar mark for a day rail: the number, and a short weekday. */
export function historyDayMark(
  iso: string,
): { weekday: string; day: string } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  return {
    weekday: formatParts(iso, { weekday: "short" }),
    day: formatParts(iso, { day: "numeric" }),
  };
}

/** "Mon, 7 Dec" — the day a row happened. */
export function formatHistoryDay(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "—";
  return formatParts(iso, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

/** The period caption under the filter: one day, or the inclusive span. */
export function formatHistoryRange(window: HistoryWindow): string {
  if (window.from === window.to) {
    return formatParts(window.from, {
      weekday: "long",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }
  const sameMonth = window.from.slice(0, 7) === window.to.slice(0, 7);
  if (sameMonth) {
    const startDay = Number(window.from.slice(8, 10));
    const end = formatParts(window.to, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    return `${startDay}–${end}`;
  }
  const start = formatParts(window.from, { day: "numeric", month: "short" });
  const end = formatParts(window.to, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return `${start} – ${end}`;
}
