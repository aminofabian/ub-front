import type { StockCostSyncRecord } from "@/lib/api";

/** Matches the API cap on one stock-cost sync request. */
export const STOCK_COST_SYNC_BATCH_SIZE = 500;

export function uniqueItemIds(itemIds: readonly string[]): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const raw of itemIds) {
    const id = raw.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

export function chunkItemIds(
  itemIds: readonly string[],
  size = STOCK_COST_SYNC_BATCH_SIZE,
): string[][] {
  const ids = uniqueItemIds(itemIds);
  const batchSize = size > 0 ? size : STOCK_COST_SYNC_BATCH_SIZE;
  const chunks: string[][] = [];
  for (let index = 0; index < ids.length; index += batchSize) {
    chunks.push(ids.slice(index, index + batchSize));
  }
  return chunks;
}

function toCents(value: number | string): number {
  const text = (typeof value === "number" ? value.toFixed(2) : value).trim();
  if (!text) return 0;
  const negative = text.startsWith("-");
  const unsigned = negative ? text.slice(1) : text;
  const [whole, fraction = ""] = unsigned.split(".");
  const cents =
    Number(whole || "0") * 100 + Number((fraction + "00").slice(0, 2));
  if (!Number.isFinite(cents)) return 0;
  return negative ? -cents : cents;
}

function fromCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  const whole = Math.floor(absolute / 100);
  const fraction = String(absolute % 100).padStart(2, "0");
  return `${sign}${whole}.${fraction}`;
}

const EMPTY_SYNC: StockCostSyncRecord = {
  matchedItems: 0,
  missingItems: 0,
  itemsRecosted: 0,
  itemsAlreadyInSync: 0,
  itemsWithoutBuyingPrice: 0,
  itemsWithoutStock: 0,
  batchesRecosted: 0,
  valueBefore: "0.00",
  valueAfter: "0.00",
};

/** Fold several per-request sync results into the totals the dialog shows. */
export function mergeStockCostSyncRecords(
  parts: readonly StockCostSyncRecord[],
): StockCostSyncRecord {
  if (parts.length === 0) return { ...EMPTY_SYNC };
  let valueBefore = 0;
  let valueAfter = 0;
  const merged = { ...EMPTY_SYNC };
  for (const part of parts) {
    merged.matchedItems += part.matchedItems;
    merged.missingItems += part.missingItems;
    merged.itemsRecosted += part.itemsRecosted;
    merged.itemsAlreadyInSync += part.itemsAlreadyInSync;
    merged.itemsWithoutBuyingPrice += part.itemsWithoutBuyingPrice;
    merged.itemsWithoutStock += part.itemsWithoutStock;
    merged.batchesRecosted += part.batchesRecosted;
    valueBefore += toCents(part.valueBefore);
    valueAfter += toCents(part.valueAfter);
  }
  merged.valueBefore = fromCents(valueBefore);
  merged.valueAfter = fromCents(valueAfter);
  return merged;
}
