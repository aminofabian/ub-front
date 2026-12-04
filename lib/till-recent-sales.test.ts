import { describe, expect, it } from "bun:test";

import type { TillRecentSaleRow } from "@/lib/api";
import { tillRecentTicks } from "@/lib/till-recent-sales";

function line(
  saleId: string,
  soldAt: string,
  lineTotal: number,
  extra: Partial<TillRecentSaleRow> = {},
): TillRecentSaleRow {
  return {
    saleId,
    soldAt,
    cashierName: "moreen",
    paymentMethod: "cash",
    paymentMethods: "cash",
    itemName: "Milk 500ml",
    quantity: 1,
    lineTotal,
    status: "completed",
    ...extra,
  };
}

describe("tillRecentTicks", () => {
  it("groups lines into sales and keeps only the latest five", () => {
    const rows: TillRecentSaleRow[] = [];
    for (let i = 0; i < 7; i += 1) {
      const at = `2026-12-04T10:0${i}:00Z`;
      rows.push(line(`s${i}`, at, 50), line(`s${i}`, at, 25, { itemName: "Bread" }));
    }
    rows.reverse(); // newest first, as the server sends them

    const ticks = tillRecentTicks(rows);

    expect(ticks).toHaveLength(5);
    expect(ticks[0].saleId).toBe("s6");
    expect(ticks[0].amount).toBe(75);
    expect(ticks[0].items).toHaveLength(2);
    expect(ticks[0].cashierName).toBe("Moreen");
  });

  it("returns nothing for no rows", () => {
    expect(tillRecentTicks([])).toEqual([]);
  });

  it("subtracts a refunded line from the sale total", () => {
    const ticks = tillRecentTicks([
      line("s1", "2026-12-04T10:00:00Z", 100),
      line("s1", "2026-12-04T10:00:00Z", 40, { status: "refunded" }),
    ]);
    expect(ticks[0].amount).toBe(60);
  });
});
