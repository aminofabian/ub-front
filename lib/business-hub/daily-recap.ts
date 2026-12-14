import { SHOP_TIME_ZONE } from "./formatters";

export type RecapBar = {
  value: number;
  isToday: boolean;
  isBest: boolean;
};

export type DailyRecapModel = {
  shopName: string;
  dateLabel: string;
  fileDay: string;
  amountLine: string;
  story: string;
  paceLine: string | null;
  bestLine: string | null;
  windowLine: string;
  averageLine: string;
  bars: RecapBar[];
};

/** "Mon 14 Dec" in the shop's time zone. */
export function shopRecapDateLabel(now = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: SHOP_TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(now);
}

/** YYYY-MM-DD in the shop's time zone, for the file name. */
export function shopRecapFileDay(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: SHOP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * The words that travel with the card. Totals only — no receipts, names, or phones.
 */
export function buildRecapShareText(input: {
  shopName: string;
  dateLabel: string;
  amountLine: string;
  story: string;
}): string {
  const shop = input.shopName.trim();
  const head = shop ? `${shop} — ${input.dateLabel}` : input.dateLabel;
  return [head, input.amountLine, input.story].filter((line) => line.trim()).join("\n");
}

export function whatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
