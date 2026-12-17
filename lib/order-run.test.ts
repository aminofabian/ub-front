import { describe, expect, test } from "bun:test";

import type { RestockSuggestionRecord } from "@/lib/api";
import {
  buildOrderRunModel,
  filterOrderRunStops,
  isOrderRunActive,
  orderRunDateParts,
  orderRunLineEstimate,
  orderRunOnHand,
  orderRunReasonLabel,
  orderRunTodayIso,
  orderRunUrgency,
  sortOrderRunLines,
  sortOrderRunStops,
} from "@/lib/order-run";
import {
  acceptOrderRunDemo,
  buildOrderRunDemo,
} from "@/lib/order-run-demo";

function line(
  overrides: Partial<RestockSuggestionRecord> & {
    id: string;
    itemName: string;
  },
): RestockSuggestionRecord {
  return {
    runId: "run-1",
    itemId: overrides.id,
    variantName: null,
    itemSku: null,
    thumbnailUrl: null,
    itemTypeId: null,
    itemTypeName: null,
    aisleId: null,
    aisleCode: null,
    aisleName: null,
    supplierId: "sup-1",
    supplierName: "Tana Fresh",
    target: "po",
    onHand: 0,
    inbound: 0,
    reorderLevel: null,
    par: 10,
    suggestedQty: 12,
    acceptedQty: null,
    unitCost: 50,
    packSize: null,
    leadTimeDays: null,
    reasonCode: "BELOW_MIN",
    evidence: "0 on the shelf",
    confidence: "high",
    status: "pending",
    snoozeUntil: null,
    purchaseOrderId: null,
    orderPadItemId: null,
    createdAt: "2026-12-17T04:30:00Z",
    identifiedDueQty: null,
    identifiedExplain: null,
    ...overrides,
  };
}

describe("order run building blocks", () => {
  test("active statuses are exactly the actionable digest states", () => {
    expect(isOrderRunActive({ status: "generated" })).toBe(true);
    expect(isOrderRunActive({ status: "notified" })).toBe(true);
    expect(isOrderRunActive({ status: "partially_accepted" })).toBe(true);
    expect(isOrderRunActive({ status: "accepted" })).toBe(false);
    expect(isOrderRunActive({ status: "expired" })).toBe(false);
    expect(isOrderRunActive(null)).toBe(false);
  });

  test("urgency is about the shelf, not the reason label", () => {
    expect(orderRunOnHand(line({ id: "a", itemName: "A", onHand: "0" }))).toBe(0);
    expect(orderRunUrgency(line({ id: "a", itemName: "A", onHand: 0 }))).toBe(
      "empty",
    );
    expect(orderRunUrgency(line({ id: "a", itemName: "A", onHand: 1 }))).toBe(
      "low",
    );
    expect(orderRunReasonLabel(line({ id: "a", itemName: "A" }))).toBe(
      "Below min",
    );
    expect(
      orderRunReasonLabel(
        line({ id: "a", itemName: "A", reasonCode: "MADE_UP_CODE" }),
      ),
    ).toBe("Made Up Code");
  });

  test("line estimates use suggested quantity and return null without cost", () => {
    expect(
      orderRunLineEstimate(
        line({ id: "a", itemName: "A", suggestedQty: "4", unitCost: "12.5" }),
      ),
    ).toBe(50);
    expect(
      orderRunLineEstimate(line({ id: "a", itemName: "A", unitCost: null })),
    ).toBeNull();
  });

  test("empty lines sort before low lines, then larger quantities", () => {
    const sorted = sortOrderRunLines([
      line({ id: "low", itemName: "Low", onHand: 4, suggestedQty: 100 }),
      line({ id: "empty-small", itemName: "Small", onHand: 0, suggestedQty: 2 }),
      line({ id: "empty-big", itemName: "Big", onHand: 0, suggestedQty: 20 }),
    ]);
    expect(sorted.map((row) => row.id)).toEqual([
      "empty-big",
      "empty-small",
      "low",
    ]);
  });
});

describe("buildOrderRunModel", () => {
  const rows: RestockSuggestionRecord[] = [
    line({
      id: "g-1",
      itemName: "Tomatoes",
      supplierId: "gikomba",
      supplierName: "Gikomba Growers",
      onHand: 0,
      suggestedQty: 20,
      unitCost: 50,
      leadTimeDays: 1,
    }),
    line({
      id: "g-2",
      itemName: "Onions",
      supplierId: "gikomba",
      supplierName: "Gikomba Growers",
      onHand: 3,
      suggestedQty: 10,
      unitCost: 60,
      leadTimeDays: 1,
    }),
    line({
      id: "r-1",
      itemName: "Maize flour",
      supplierId: "rift",
      supplierName: "Rift Valley Millers",
      onHand: 0,
      suggestedQty: 30,
      unitCost: null,
      leadTimeDays: 2,
    }),
    line({
      id: "r-2",
      itemName: "Rice",
      supplierId: "rift",
      supplierName: "Rift Valley Millers",
      onHand: 8,
      suggestedQty: 12,
      unitCost: 100,
      leadTimeDays: 2,
    }),
    line({
      id: "done-1",
      itemName: "Milk",
      supplierId: "amani",
      supplierName: "Amani Dairy",
      status: "accepted",
      acceptedQty: 24,
      purchaseOrderId: "po-1",
    }),
    line({
      id: "pad-1",
      itemName: "Unlinked snack",
      supplierId: null,
      supplierName: null,
      target: "pad",
      onHand: 0,
      suggestedQty: 8,
    }),
    line({
      id: "gone-1",
      itemName: "Snoozed thing",
      supplierId: "gone",
      supplierName: "Gone Supplier",
      status: "snoozed",
    }),
  ];

  const model = buildOrderRunModel(rows);

  test("groups PO lines by supplier and keeps the emptiest first", () => {
    expect(model.stops.map((stop) => stop.supplierName)).toEqual([
      "Gikomba Growers",
      "Rift Valley Millers",
    ]);
    expect(model.stops[0]?.pending.map((row) => row.id)).toEqual([
      "g-1",
      "g-2",
    ]);
    expect(model.stops[0]?.emptyCount).toBe(1);
    expect(model.stops[0]?.lowCount).toBe(1);
  });

  test("accepted-only suppliers are drafted; pending+accepted stays a stop", () => {
    expect(model.drafted.map((stop) => stop.supplierName)).toEqual([
      "Amani Dairy",
    ]);
    expect(model.stops).toHaveLength(2);
    expect(model.stops.some((stop) => stop.supplierId === "amani")).toBe(false);
  });

  test("pad lines and snoozed lines do not become suppliers to order", () => {
    expect(model.padPending.map((row) => row.id)).toEqual(["pad-1"]);
    expect(model.stops.some((stop) => stop.supplierId === "gone")).toBe(false);
  });

  test("summarises pending PO work without counting missing cost", () => {
    expect(model.summary).toEqual({
      stopCount: 2,
      totalStopCount: 3,
      draftedStopCount: 1,
      lineCount: 4,
      emptyCount: 2,
      lowCount: 2,
      units: 72,
      estimatedTotal: 2800,
      missingCostCount: 1,
      acceptedLineCount: 1,
      acceptedUnits: 24,
      padPendingCount: 1,
      padPendingUnits: 8,
    });
    expect(model.stops[1]?.missingCostCount).toBe(1);
    expect(model.stops[1]?.leadTimeDays).toBe(2);
  });

  test("a supplier with some lines accepted stays a stop for the remainder", () => {
    const next = buildOrderRunModel([
      ...rows,
      line({
        id: "g-3",
        itemName: "Tomatoes",
        supplierId: "gikomba",
        supplierName: "Gikomba Growers",
        status: "accepted",
        acceptedQty: 20,
        purchaseOrderId: "po-2",
      }),
    ]);
    const stop = next.stops.find((item) => item.supplierId === "gikomba");
    expect(stop?.accepted).toHaveLength(1);
    expect(stop?.pending).toHaveLength(2);
    expect(stop?.purchaseOrderIds).toEqual(["po-2"]);
    expect(next.summary.acceptedLineCount).toBe(2);
  });
});

describe("sorting and filtering stops", () => {
  const model = buildOrderRunModel([
    line({
      id: "a",
      itemName: "Cooking oil",
      itemSku: "OIL-1L",
      supplierId: "a",
      supplierName: "Zuri Supplies",
      onHand: 5,
      suggestedQty: 4,
      unitCost: 500,
    }),
    line({
      id: "b",
      itemName: "Milk",
      supplierId: "b",
      supplierName: "Amani Dairy",
      onHand: 0,
      suggestedQty: 20,
      unitCost: 20,
    }),
  ]);

  test("value and name sorts are stable", () => {
    expect(sortOrderRunStops(model.stops, "value")[0]?.supplierName).toBe(
      "Zuri Supplies",
    );
    expect(sortOrderRunStops(model.stops, "name")[0]?.supplierName).toBe(
      "Amani Dairy",
    );
    expect(sortOrderRunStops(model.stops, "urgent")[0]?.supplierName).toBe(
      "Amani Dairy",
    );
  });

  test("search matches supplier, item and SKU", () => {
    expect(filterOrderRunStops(model.stops, "milk")).toHaveLength(1);
    expect(filterOrderRunStops(model.stops, "OIL-1L")).toHaveLength(1);
    expect(filterOrderRunStops(model.stops, "zuri")).toHaveLength(1);
    expect(filterOrderRunStops(model.stops, "zzz")).toHaveLength(0);
    expect(filterOrderRunStops(model.stops, "")).toBe(model.stops);
  });
});

describe("run date labels", () => {
  test("formats a shop date without timezone shifting the day", () => {
    const parts = orderRunDateParts("2026-12-17");
    expect(parts?.weekday).toBe("Thu");
    expect(parts?.day).toBe("17");
    expect(parts?.month).toBe("Dec");
    expect(parts?.label).toBe("Thu, 17 Dec");
    expect(orderRunDateParts("not-a-date")).toBeNull();
  });

  test("today is the Nairobi day", () => {
    expect(orderRunTodayIso(Date.UTC(2026, 11, 17, 22, 0))).toBe("2026-12-18");
  });
});

describe("order run preview", () => {
  const now = Date.UTC(2026, 11, 17, 9, 0);

  test("builds a varied five-supplier run with one pad line", () => {
    const run = buildOrderRunDemo(now);
    const model = buildOrderRunModel(run.suggestions);
    expect(run.runDate).toBe("2026-12-17");
    expect(model.summary).toEqual({
      stopCount: 5,
      totalStopCount: 5,
      draftedStopCount: 0,
      lineCount: 17,
      emptyCount: 7,
      lowCount: 10,
      units: 474,
      estimatedTotal: 52678,
      missingCostCount: 0,
      acceptedLineCount: 0,
      acceptedUnits: 0,
      padPendingCount: 1,
      padPendingUnits: 10,
    });
    expect(model.drafted).toHaveLength(0);
  });

  test("a single-supplier draft marks its lines accepted and keeps the rest", () => {
    const run = buildOrderRunDemo(now);
    const first = buildOrderRunModel(run.suggestions).stops.find(
      (stop) => stop.supplierName === "Gikomba Growers",
    );
    expect(first).toBeTruthy();
    const response = acceptOrderRunDemo(
      run,
      first!.pending.map((line) => line.id),
    );

    expect(response.purchaseOrders).toHaveLength(1);
    expect(response.purchaseOrders[0]?.supplierName).toBe("Gikomba Growers");
    expect(response.purchaseOrders[0]?.poNumber).toBe("PO-261217-01");
    expect(response.run.status).toBe("partially_accepted");

    const after = buildOrderRunModel(response.run.suggestions);
    expect(after.summary.stopCount).toBe(4);
    expect(after.summary.draftedStopCount).toBe(1);
    expect(after.summary.acceptedLineCount).toBe(4);
    expect(after.summary.acceptedUnits).toBe(120);
    expect(after.drafted[0]?.supplierName).toBe("Gikomba Growers");
  });

  test("drafting every stop finishes the supplier side while the pad note stays", () => {
    const run = buildOrderRunDemo(now);
    const pendingIds = buildOrderRunModel(run.suggestions).stops.flatMap(
      (stop) => stop.pending.map((line) => line.id),
    );
    const response = acceptOrderRunDemo(run, pendingIds);
    const after = buildOrderRunModel(response.run.suggestions);

    expect(response.purchaseOrders).toHaveLength(5);
    expect(after.summary.stopCount).toBe(0);
    expect(after.summary.draftedStopCount).toBe(5);
    expect(after.summary.acceptedLineCount).toBe(17);
    expect(after.padPending).toHaveLength(1);
    expect(response.run.status).toBe("partially_accepted");
  });
});
