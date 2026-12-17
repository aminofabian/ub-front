import { describe, expect, test } from "bun:test";

import type { RestockSuggestionRecord } from "@/lib/api";
import {
  buildRestockBriefModel,
  restockBriefPercent,
  restockBriefShare,
} from "@/lib/restock-brief";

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
    itemTypeId: "dept-dairy",
    itemTypeName: "Dairy",
    aisleId: null,
    aisleCode: null,
    aisleName: null,
    supplierId: "sup-1",
    supplierName: "Rift Valley Millers",
    target: "po",
    onHand: 0,
    inbound: 0,
    reorderLevel: null,
    par: 20,
    suggestedQty: 10,
    acceptedQty: null,
    unitCost: 50,
    packSize: null,
    leadTimeDays: null,
    reasonCode: "BELOW_MIN",
    evidence: "Sold 2/day · below min 8",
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

describe("restock brief cost model", () => {
  test("keeps unassigned lines in the owner's total", () => {
    const model = buildRestockBriefModel([
      line({ id: "milk", itemName: "Milk", suggestedQty: 10, unitCost: 50 }),
      line({
        id: "bread",
        itemName: "Bread",
        supplierId: "sup-2",
        supplierName: "Gikomba Growers",
        itemTypeId: "dept-bakery",
        itemTypeName: "Bakery",
        suggestedQty: 5,
        unitCost: 40,
      }),
      line({
        id: "loose",
        itemName: "Loose tomatoes",
        supplierId: null,
        supplierName: null,
        target: "pad",
        suggestedQty: 8,
        unitCost: 30,
      }),
    ]);

    expect(model.summary.estimatedTotal).toBe(500 + 200 + 240);
    expect(model.summary.supplierEstimatedTotal).toBe(500 + 200);
    expect(model.summary.unassignedEstimatedTotal).toBe(240);
    expect(model.summary.pendingLineCount).toBe(3);
    expect(model.summary.supplierCount).toBe(2);
    expect(model.summary.unassignedLineCount).toBe(1);
    expect(model.summary.unassignedUnits).toBe(8);
    expect(model.departments.map((row) => row.name)).toEqual([
      "Dairy",
      "Bakery",
    ]);
    // The unassigned tomatoes inherit the default Dairy department, so the
    // department split also carries the part of the total with no supplier.
    expect(model.departments[0]?.share).toBeCloseTo(740 / 940);
    expect(model.departments[0]?.lineCount).toBe(2);
  });

  test("counts missing cost without pretending it is free", () => {
    const model = buildRestockBriefModel([
      line({ id: "milk", itemName: "Milk", suggestedQty: 10, unitCost: 50 }),
      line({
        id: "bread",
        itemName: "Bread",
        supplierId: "sup-2",
        supplierName: "Gikomba Growers",
        suggestedQty: 5,
        unitCost: null,
      }),
    ]);

    expect(model.summary.estimatedTotal).toBe(500);
    expect(model.summary.missingCostCount).toBe(1);
    expect(model.stops[1]?.missingCostCount).toBe(1);
    expect(model.stops[0]?.estimatedTotal).toBe(500);
    expect(model.departments[0]?.missingCostCount).toBe(1);
  });

  test("separates pending from accepted and uses accepted quantities", () => {
    const model = buildRestockBriefModel([
      line({
        id: "milk",
        itemName: "Milk",
        status: "accepted",
        acceptedQty: 7,
        unitCost: 50,
      }),
      line({
        id: "bread",
        itemName: "Bread",
        supplierId: "sup-2",
        supplierName: "Gikomba Growers",
        status: "pending",
        suggestedQty: 4,
        unitCost: 40,
      }),
      line({
        id: "snoozed",
        itemName: "Old line",
        status: "snoozed",
        suggestedQty: 99,
        unitCost: 999,
      }),
    ]);

    expect(model.summary.pendingLineCount).toBe(1);
    expect(model.summary.estimatedTotal).toBe(160);
    expect(model.summary.acceptedLineCount).toBe(1);
    expect(model.summary.acceptedUnits).toBe(7);
    expect(model.summary.acceptedTotal).toBe(350);
    expect(model.summary.draftedStopCount).toBe(1);
    expect(model.drafted[0]?.supplierName).toBe("Rift Valley Millers");
  });

  test("uses urgency and percentage helpers at their edges", () => {
    const model = buildRestockBriefModel([
      line({ id: "a", itemName: "A", onHand: 0 }),
      line({
        id: "b",
        itemName: "B",
        onHand: 3,
        supplierId: "sup-2",
        supplierName: "Gikomba Growers",
      }),
    ]);
    expect(model.summary.emptyCount).toBe(1);
    expect(model.summary.lowCount).toBe(1);
    expect(restockBriefShare(200, 500)).toBe(0.4);
    expect(restockBriefShare(10, 2000)).toBe(0.005);
    expect(restockBriefShare(10, 0)).toBe(0);
    expect(restockBriefPercent(0.38)).toBe("38%");
    expect(restockBriefPercent(0.005)).toBe("<1%");
    expect(restockBriefPercent(0)).toBe("0%");
  });
});
