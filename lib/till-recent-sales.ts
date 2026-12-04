import type { TillRecentSaleRow } from "@/lib/api";
import { groupLinesIntoTransactions } from "@/lib/sale-transactions";
import {
  ticksFromTransactions,
  type RecentTick,
} from "@/lib/business-hub/ticks-from-transactions";

/** How many sales the till's "Recent sales" panel shows. */
export const TILL_RECENT_SALES_COUNT = 5;

/**
 * Group the till's recent sale lines into the latest `count` sales, newest
 * first, in the same shape the hub's till tape paints. The rows carry no
 * profit, so it is zero here; the tape never shows it.
 */
export function tillRecentTicks(
  rows: TillRecentSaleRow[],
  count = TILL_RECENT_SALES_COUNT,
): RecentTick[] {
  const lines = rows.map((row) => ({ ...row, profit: 0 }));
  return ticksFromTransactions(groupLinesIntoTransactions(lines), count);
}
