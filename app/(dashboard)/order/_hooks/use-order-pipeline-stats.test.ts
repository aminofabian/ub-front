import { describe, expect, test } from "bun:test";

import type { PathAPurchaseOrderListRowRecord } from "@/lib/api";

import {
  summarizeOpenReceiveRows,
  summarizePoRows,
} from "./use-order-pipeline-stats";

function row(
  id: string,
  totalOrdered: number,
  totalReceived: number,
  extra: Partial<PathAPurchaseOrderListRowRecord> = {},
): PathAPurchaseOrderListRowRecord {
  return {
    id,
    supplierId: "supplier",
    branchId: "branch",
    poNumber: `PO-${id}`,
    expectedDate: "2026-12-18",
    status: "sent",
    lineCount: 1,
    totalOrdered,
    totalReceived,
    createdAt: "2026-12-17T06:00:00Z",
    ...extra,
  };
}

describe("receiving totals", () => {
  test("rounds decimal receiving quantities instead of exposing float noise", () => {
    const rows = [
      row("a", 12.1, 4.02),
      row("b", 3480.0000000000005, 0.1),
    ];
    const summary = summarizeOpenReceiveRows(rows);
    expect(summary.awaitingUnits).toBe(3487.98);
    expect(String(summary.awaitingUnits)).not.toContain("000000");
    expect(summarizePoRows(rows).awaitingUnits).toBe(3487.98);
  });

  test("open queue ignores completed orders and counts partial and supplier coverage", () => {
    const summary = summarizeOpenReceiveRows([
      row("done", 10, 10, { supplierId: "s1" }),
      row("part", 10, 4, { supplierId: "s1" }),
      row("new", 5, 0, { supplierId: "s2", status: "draft" }),
    ]);
    expect(summary.openCount).toBe(2);
    expect(summary.awaitingUnits).toBe(11);
    expect(summary.partialCount).toBe(1);
    expect(summary.supplierCount).toBe(2);
  });
});
