import { describe, expect, test } from "bun:test";

import type {
  SupplyBatchItemSalesRecord,
  SupplyBatchSaleLineRecord,
} from "@/lib/api";
import {
  groupItemSaleDays,
  itemLedgerTitle,
  itemSalesPercent,
  marginPercent,
  nairobiDateKey,
  priceMarginPercent,
  rankItemSalesBySold,
  recentItemSaleDays,
  summariseItemSales,
} from "@/lib/supplier-batch-item-sales";
import {
  buildSupplierPulseDemoData,
  buildSupplierPulseDemoItemSales,
} from "@/lib/supplier-batch-pulse-demo";

function sale(overrides: Partial<SupplyBatchSaleLineRecord>): SupplyBatchSaleLineRecord {
  return {
    saleItemId: "line-1",
    saleId: "sale-1",
    receiptNo: 1,
    soldAt: "2026-12-01T10:00:00Z",
    quantity: 1,
    unitPrice: 10,
    lineTotal: 10,
    saleStatus: "completed",
    ...overrides,
  };
}

function item(
  overrides: Partial<SupplyBatchItemSalesRecord>,
): SupplyBatchItemSalesRecord {
  return {
    inventoryBatchId: "inv-1",
    itemId: "item-1",
    itemName: "Milk",
    itemSku: "MILK-1",
    parentName: null,
    variantName: null,
    batchNumber: "IB-1",
    initialQuantity: 100,
    quantitySold: 50,
    quantityRemaining: 50,
    quantityWasted: 0,
    unitCost: 10,
    expiryDate: null,
    status: "active",
    currentSellingPrice: 150,
    revenue: 500,
    costOfGoods: 400,
    grossProfit: 100,
    sales: [],
    ...overrides,
  };
}

describe("groupItemSaleDays", () => {
  test("groups receipts by the Nairobi calendar day, not the UTC day", () => {
    const days = groupItemSaleDays([
      sale({
        saleItemId: "a",
        soldAt: "2026-12-01T20:59:00Z",
        quantity: 2,
        lineTotal: 20,
      }),
      sale({
        saleItemId: "b",
        soldAt: "2026-12-01T21:00:00Z",
        quantity: 3,
        lineTotal: 30,
      }),
      sale({
        saleItemId: "c",
        soldAt: "2026-12-01T22:30:00Z",
        quantity: 4,
        lineTotal: 40,
      }),
    ]);
    expect(days).toHaveLength(2);
    expect(days[0]?.key).toBe("2026-12-01");
    expect(days[0]?.quantity).toBe(2);
    expect(days[1]?.key).toBe("2026-12-02");
    expect(days[1]?.quantity).toBe(7);
    expect(days[1]?.receiptCount).toBe(2);
    expect(days[1]?.revenue).toBe(70);
  });

  test("ignores unreadable sale dates instead of creating an invalid bar", () => {
    expect(
      groupItemSaleDays([
        sale({ soldAt: "not-a-date" }),
        sale({ soldAt: "2026-12-03T08:00:00Z" }),
      ]).map((day) => day.key),
    ).toEqual(["2026-12-03"]);
  });
});

describe("sale history helpers", () => {
  test("keeps the latest selling days and reports the hidden count", () => {
    const days = Array.from({ length: 15 }, (_, index) => ({
      key: `2026-12-${String(index + 1).padStart(2, "0")}`,
      label: `${index + 1} Dec`,
      quantity: index + 1,
      revenue: (index + 1) * 10,
      receiptCount: 1,
    }));
    const recent = recentItemSaleDays(days, 12);
    expect(recent.hiddenDays).toBe(3);
    expect(recent.days).toHaveLength(12);
    expect(recent.days[0]?.key).toBe("2026-12-04");
    expect(recent.days[recent.days.length - 1]?.key).toBe("2026-12-15");
  });

  test("ranks fast movers first and keeps ties alphabetical", () => {
    const ranked = rankItemSalesBySold([
      item({ inventoryBatchId: "2", itemName: "Yoghurt", quantitySold: 20 }),
      item({ inventoryBatchId: "1", itemName: "Butter", quantitySold: 20 }),
      item({ inventoryBatchId: "3", itemName: "Milk", quantitySold: 70 }),
    ]);
    expect(ranked.map((row) => row.itemName)).toEqual([
      "Milk",
      "Butter",
      "Yoghurt",
    ]);
  });

  test("clamps the sold percentage and totals the receipt roll", () => {
    expect(itemSalesPercent(item({ quantitySold: 140 }))).toBe(100);
    expect(itemSalesPercent(item({ initialQuantity: 0, quantitySold: 2 }))).toBe(0);
    const totals = summariseItemSales([
      item({ quantitySold: 12, revenue: 120, sales: [sale({})] }),
      item({ quantitySold: 8, revenue: 80, sales: [sale({}), sale({})] }),
    ]);
    expect(totals).toEqual({ receiptCount: 3, quantity: 20, revenue: 200 });
  });

  test("prefers the composed name, then rebuilds family + variant, then SKU", () => {
    expect(
      itemLedgerTitle(
        item({
          itemName: "Fresh Milk 500ml",
          parentName: "Fresh Milk",
          variantName: "500ml",
        }),
      ),
    ).toBe("Fresh Milk 500ml");
    expect(
      itemLedgerTitle(
        item({ itemName: null, parentName: "Fresh Milk", variantName: "1L" }),
      ),
    ).toBe("Fresh Milk 1L");
    expect(
      itemLedgerTitle(item({ itemName: null, parentName: null, variantName: null })),
    ).toBe("MILK-1");
  });

  test("computes sold and shelf-price margins without inventing a margin at zero", () => {
    expect(marginPercent(120, 70)).toBe(58);
    expect(marginPercent(0, 70)).toBeNull();
    expect(priceMarginPercent(150, 100)).toBe(33);
    expect(priceMarginPercent(80, 100)).toBe(-25);
    expect(priceMarginPercent(0, 100)).toBeNull();
    expect(priceMarginPercent(150, 0)).toBeNull();
  });

  test("uses the Nairobi calendar date for a new selling price", () => {
    expect(nairobiDateKey(new Date("2026-12-17T20:59:00Z"))).toBe("2026-12-17");
    expect(nairobiDateKey(new Date("2026-12-17T21:00:00Z"))).toBe("2026-12-18");
  });
});

describe("demo item ledger", () => {
  test("item lines add back up to the batch summary for every demo batch", () => {
    const batches = buildSupplierPulseDemoData(Date.UTC(2026, 11, 17));
    for (const batch of batches) {
      const history = buildSupplierPulseDemoItemSales(
        batch,
        Date.UTC(2026, 11, 17),
      );
      expect(history.items).toHaveLength(batch.itemCount);
      expect(
        history.items.reduce(
          (sum, row) => sum + Number(row.initialQuantity),
          0,
        ),
      ).toBe(Number(batch.totalInitialQuantity));
      expect(
        history.items.reduce(
          (sum, row) => sum + Number(row.quantitySold),
          0,
        ),
      ).toBe(
        Number(batch.totalInitialQuantity) -
          Number(batch.totalRemainingQuantity),
      );
      expect(
        history.items.reduce((sum, row) => sum + Number(row.revenue), 0),
      ).toBe(Number(batch.totalRevenue));
      for (const row of history.items) {
        expect(
          row.sales.reduce((sum, sale) => sum + Number(sale.quantity), 0),
        ).toBe(Number(row.quantitySold));
        expect(
          row.sales.reduce((sum, sale) => sum + Number(sale.lineTotal), 0),
        ).toBe(Number(row.revenue));
      }
    }
  });
});
