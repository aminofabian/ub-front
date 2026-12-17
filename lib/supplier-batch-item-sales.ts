import type {
  SupplyBatchItemSalesRecord,
  SupplyBatchSaleLineRecord,
} from "@/lib/api";

const NAIROBI_TIME_ZONE = "Africa/Nairobi";
const DAY_KEY_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: NAIROBI_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const DAY_LABEL_FORMATTER = new Intl.DateTimeFormat("en-KE", {
  timeZone: NAIROBI_TIME_ZONE,
  day: "numeric",
  month: "short",
});

export type ItemSaleDay = {
  key: string;
  label: string;
  quantity: number;
  revenue: number;
  receiptCount: number;
};

function numberValue(value: number | string | null | undefined): number {
  const numeric = typeof value === "number" ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

function nairobiDayKey(value: Date): string {
  const parts = DAY_KEY_FORMATTER.formatToParts(value);
  const year = parts.find((part) => part.type === "year")?.value ?? "";
  const month = parts.find((part) => part.type === "month")?.value ?? "";
  const day = parts.find((part) => part.type === "day")?.value ?? "";
  return `${year}-${month}-${day}`;
}

/** Today's calendar date in Nairobi (YYYY-MM-DD), used for new shelf prices. */
export function nairobiDateKey(date: Date = new Date()): string {
  return nairobiDayKey(date);
}

/**
 * Collapse a line's receipts into selling days in Nairobi time. The API sends
 * oldest-first history; this groups repeated receipts and lets the drawer
 * draw one bar per day instead of one very small bar per receipt.
 */
export function groupItemSaleDays(
  sales: SupplyBatchSaleLineRecord[],
): ItemSaleDay[] {
  const days = new Map<string, ItemSaleDay>();
  for (const sale of sales) {
    const date = new Date(sale.soldAt);
    if (Number.isNaN(date.getTime())) continue;
    const key = nairobiDayKey(date);
    let day = days.get(key);
    if (!day) {
      day = {
        key,
        label: DAY_LABEL_FORMATTER.format(date),
        quantity: 0,
        revenue: 0,
        receiptCount: 0,
      };
      days.set(key, day);
    }
    day.quantity += numberValue(sale.quantity);
    day.revenue += numberValue(sale.lineTotal);
    day.receiptCount += 1;
  }
  return [...days.values()].sort((a, b) => a.key.localeCompare(b.key));
}

/** The latest selling days, plus how many older days were left off the chart. */
export function recentItemSaleDays(
  days: ItemSaleDay[],
  limit = 12,
): { days: ItemSaleDay[]; hiddenDays: number } {
  const size = Math.max(1, Math.floor(limit));
  if (days.length <= size) return { days, hiddenDays: 0 };
  return {
    days: days.slice(-size),
    hiddenDays: days.length - size,
  };
}

/** Fast movers first; ties fall back to the item name for a stable order. */
export function rankItemSalesBySold(
  items: SupplyBatchItemSalesRecord[],
): SupplyBatchItemSalesRecord[] {
  return [...items].sort(
    (a, b) =>
      numberValue(b.quantitySold) - numberValue(a.quantitySold) ||
      (a.itemName ?? "").localeCompare(b.itemName ?? ""),
  );
}

export function itemSalesPercent(item: SupplyBatchItemSalesRecord): number {
  const initial = numberValue(item.initialQuantity);
  if (initial <= 0) return 0;
  const sold = Math.max(0, numberValue(item.quantitySold));
  return Math.min(100, Math.round((sold / initial) * 100));
}

/**
 * Shelf title for the ledger. The API sends the same `ProductDisplayName`
 * composition used by receipts (family + option); if a legacy row lacks it,
 * rebuild the label from its parts instead of falling back to a SKU.
 */
export function itemLedgerTitle(
  item: Pick<
    SupplyBatchItemSalesRecord,
    "itemName" | "itemSku" | "parentName" | "variantName"
  >,
): string {
  const name = item.itemName?.trim();
  if (name) return name;
  const parts = [item.parentName?.trim(), item.variantName?.trim()].filter(
    (part): part is string => Boolean(part),
  );
  if (parts.length > 0) return parts.join(" ");
  return item.itemSku?.trim() || "Unnamed item";
}

export function summariseItemSales(items: SupplyBatchItemSalesRecord[]): {
  receiptCount: number;
  quantity: number;
  revenue: number;
} {
  return items.reduce(
    (total, item) => ({
      receiptCount: total.receiptCount + item.sales.length,
      quantity: total.quantity + numberValue(item.quantitySold),
      revenue: total.revenue + numberValue(item.revenue),
    }),
    { receiptCount: 0, quantity: 0, revenue: 0 },
  );
}

/** Gross profit as a share of the revenue on recorded sales. */
export function marginPercent(
  revenue: number | string | null | undefined,
  grossProfit: number | string | null | undefined,
): number | null {
  const value = numberValue(revenue);
  if (value <= 0) return null;
  return Math.round((numberValue(grossProfit) / value) * 100);
}

/** Gross margin if the item sells at `price`, against its landed unit cost. */
export function priceMarginPercent(
  price: number | string | null | undefined,
  unitCost: number | string | null | undefined,
): number | null {
  const value = numberValue(price);
  const cost = numberValue(unitCost);
  if (value <= 0 || cost <= 0) return null;
  return Math.round(((value - cost) / value) * 100);
}
