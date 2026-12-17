import { describe, expect, test } from "bun:test";

import type { SupplyBatchSummaryRecord } from "@/lib/api";
import {
  buildSupplierPulse,
  classifySupplierPulseBatch,
  filterSupplierPulseRows,
  formatPulseElapsed,
  pulseBatchProfit,
  sortSupplierPulseRows,
  type SupplierPulseTone,
} from "@/lib/supplier-batch-pulse";
import { buildSupplierPulseDemoData } from "@/lib/supplier-batch-pulse-demo";

function batch(
  overrides: Partial<SupplyBatchSummaryRecord> & {
    id: string;
    receivedAt: string;
    soldPercentage: number;
  },
): SupplyBatchSummaryRecord {
  return {
    batchNumber: overrides.id,
    batchName: null,
    supplierId: "sup-1",
    supplierName: "Tana Fresh",
    branchId: "br-1",
    status: "active",
    itemCount: 4,
    totalInitialQuantity: 100,
    totalRemainingQuantity: 50,
    closedAt: null,
    closedBy: null,
    totalCost: 1000,
    totalRevenue: 1500,
    totalAssociatedCosts: 100,
    ...overrides,
  };
}

describe("classifySupplierPulseBatch", () => {
  const tonesAt = [0, 49, 50, 69, 70, 79, 80, 99, 100];

  test("maps every threshold to the colour run", () => {
    const expected: SupplierPulseTone[] = [
      "behind",
      "behind",
      "working",
      "working",
      "turning",
      "turning",
      "almost",
      "almost",
      "resolved",
    ];
    expect(
      tonesAt.map(
        (percent) =>
          classifySupplierPulseBatch(
            batch({
              id: `b-${percent}`,
              receivedAt: "2026-12-01T10:00:00Z",
              soldPercentage: percent,
            }),
          ).tone,
      ),
    ).toEqual(expected);
  });

  test("clamps odd percentages and treats an all-sold batch as complete", () => {
    const cell = classifySupplierPulseBatch(
      batch({
        id: "b-1",
        receivedAt: "2026-12-01T10:00:00Z",
        soldPercentage: 140,
      }),
    );
    expect(cell.percent).toBe(100);
    expect(cell.tone).toBe("resolved");
    expect(cell.statusLabel).toBe("Complete");
    expect(cell.resolution).toBe("complete");
  });

  test("a batch closed early is green and says it was closed", () => {
    const cell = classifySupplierPulseBatch(
      batch({
        id: "b-2",
        receivedAt: "2026-12-01T10:00:00Z",
        soldPercentage: 43,
        status: "closed",
      }),
    );
    expect(cell.tone).toBe("resolved");
    expect(cell.statusLabel).toBe("Closed");
    expect(cell.resolution).toBe("closed");
  });

  test("sold-out status is complete even if the rounded percentage is short", () => {
    const cell = classifySupplierPulseBatch(
      batch({
        id: "b-3",
        receivedAt: "2026-12-01T10:00:00Z",
        soldPercentage: 99,
        status: "sold_out",
      }),
    );
    expect(cell.tone).toBe("resolved");
    expect(cell.statusLabel).toBe("Complete");
  });
});

describe("buildSupplierPulse", () => {
  test("keeps the latest ten batches per supplier, oldest to newest", () => {
    const rows = Array.from({ length: 12 }, (_, index) =>
      batch({
        id: `b-${index}`,
        receivedAt: `2026-11-${String(index + 1).padStart(2, "0")}T10:00:00Z`,
        soldPercentage: index * 5,
      }),
    );
    const pulse = buildSupplierPulse(rows);

    expect(pulse.rows).toHaveLength(1);
    expect(pulse.rows[0].cells).toHaveLength(10);
    expect(pulse.rows[0].cells[0]?.batch.id).toBe("b-2");
    expect(pulse.rows[0].cells[9]?.batch.id).toBe("b-11");
    expect(pulse.rows[0].batchCount).toBe(10);
  });

  test("pads a short row on the left so 'now' stays in the last column", () => {
    const pulse = buildSupplierPulse([
      batch({
        id: "only-1",
        receivedAt: "2026-11-01T10:00:00Z",
        soldPercentage: 30,
      }),
      batch({
        id: "only-2",
        receivedAt: "2026-11-08T10:00:00Z",
        soldPercentage: 90,
      }),
    ]);
    const cells = pulse.rows[0].cells;
    expect(cells.slice(0, 8)).toEqual(Array(8).fill(null));
    expect(cells[8]?.batch.id).toBe("only-1");
    expect(cells[9]?.batch.id).toBe("only-2");
  });

  test("groups suppliers by id and files nameless batches separately", () => {
    const pulse = buildSupplierPulse([
      batch({
        id: "a",
        receivedAt: "2026-11-01T10:00:00Z",
        soldPercentage: 20,
        supplierId: "s1",
        supplierName: "Tana Fresh",
      }),
      batch({
        id: "b",
        receivedAt: "2026-11-02T10:00:00Z",
        soldPercentage: 80,
        supplierId: "s1",
        supplierName: "Tana Fresh",
      }),
      batch({
        id: "c",
        receivedAt: "2026-11-03T10:00:00Z",
        soldPercentage: 60,
        supplierId: null,
        supplierName: null,
      }),
    ]);
    expect(pulse.rows).toHaveLength(2);
    expect(
      pulse.rows.find((row) => row.id === "name:__unassigned__")?.supplierName,
    ).toBe("No supplier recorded");
  });

  test("summarises the board and counts suppliers with a red batch", () => {
    const pulse = buildSupplierPulse([
      batch({
        id: "red",
        receivedAt: "2026-11-01T10:00:00Z",
        soldPercentage: 20,
        supplierId: "s1",
      }),
      batch({
        id: "good",
        receivedAt: "2026-11-02T10:00:00Z",
        soldPercentage: 90,
        supplierId: "s1",
      }),
      batch({
        id: "done",
        receivedAt: "2026-11-03T10:00:00Z",
        soldPercentage: 100,
        supplierId: "s2",
      }),
    ]);
    expect(pulse.summary).toEqual({
      supplierCount: 2,
      batchCount: 3,
      averagePercent: 70,
      atRiskSuppliers: 1,
      behindBatches: 1,
      nearlyThereBatches: 1,
      resolvedBatches: 1,
      profit: {
        revenue: 4500,
        cost: 3000,
        extras: 300,
        netProfit: 1200,
        marginPercent: 27,
      },
      profitableSuppliers: 2,
      lossMakingSuppliers: 0,
    });
  });

  test("net profit follows the batch sheet: revenue minus full cost and extras", () => {
    expect(
      pulseBatchProfit(
        batch({
          id: "loss",
          receivedAt: "2026-11-03T10:00:00Z",
          soldPercentage: 30,
          totalRevenue: 800,
          totalCost: 1000,
          totalAssociatedCosts: 50,
        }),
      ),
    ).toEqual({
      revenue: 800,
      cost: 1000,
      extras: 50,
      netProfit: -250,
      marginPercent: -31,
    });
  });

  test("totals each supplier's profit and counts winning and losing batches", () => {
    const pulse = buildSupplierPulse([
      batch({
        id: "winner",
        receivedAt: "2026-11-01T10:00:00Z",
        soldPercentage: 90,
        supplierId: "s1",
        supplierName: "Winner Ltd",
        totalCost: 1000,
        totalRevenue: 1800,
        totalAssociatedCosts: 100,
      }),
      batch({
        id: "loser",
        receivedAt: "2026-11-02T10:00:00Z",
        soldPercentage: 30,
        supplierId: "s2",
        supplierName: "Loser Ltd",
        totalCost: 1000,
        totalRevenue: 600,
        totalAssociatedCosts: 100,
      }),
      batch({
        id: "second-winner",
        receivedAt: "2026-11-03T10:00:00Z",
        soldPercentage: 60,
        supplierId: "s1",
        supplierName: "Winner Ltd",
        totalCost: 1000,
        totalRevenue: 1900,
        totalAssociatedCosts: 200,
      }),
    ]);

    const winner = pulse.rows.find(
      (row) => row.supplierName === "Winner Ltd",
    );
    const loser = pulse.rows.find((row) => row.supplierName === "Loser Ltd");
    expect(winner?.profit.netProfit).toBe(1400);
    expect(winner?.profitableBatches).toBe(2);
    expect(winner?.lossBatches).toBe(0);
    expect(loser?.profit.netProfit).toBe(-500);
    expect(loser?.lossBatches).toBe(1);
    expect(pulse.summary.profit.netProfit).toBe(900);
    expect(pulse.summary.profitableSuppliers).toBe(1);
    expect(pulse.summary.lossMakingSuppliers).toBe(1);
  });
});

describe("sorting and filtering", () => {
  const pulse = buildSupplierPulse([
    batch({
      id: "s1-red",
      receivedAt: "2026-11-01T10:00:00Z",
      soldPercentage: 30,
      supplierId: "s1",
      supplierName: "Zuri Traders",
    }),
    batch({
      id: "s2-ok",
      receivedAt: "2026-11-02T10:00:00Z",
      soldPercentage: 88,
      supplierId: "s2",
      supplierName: "Amani Dairy",
    }),
    batch({
      id: "s3-done",
      receivedAt: "2026-11-03T10:00:00Z",
      soldPercentage: 100,
      supplierId: "s3",
      supplierName: "Rift Millers",
    }),
  ]);

  test("attention puts a supplier with a red batch first", () => {
    expect(sortSupplierPulseRows(pulse.rows, "attention")[0].supplierName).toBe(
      "Zuri Traders",
    );
  });

  test("strongest and name sorts are deterministic", () => {
    expect(sortSupplierPulseRows(pulse.rows, "strongest")[0].supplierName).toBe(
      "Rift Millers",
    );
    expect(sortSupplierPulseRows(pulse.rows, "name")[0].supplierName).toBe(
      "Amani Dairy",
    );
  });

  test("profit and loss sorts put the most and least profitable first", () => {
    const withLoss = buildSupplierPulse([
      batch({
        id: "w",
        receivedAt: "2026-11-01T10:00:00Z",
        soldPercentage: 90,
        supplierId: "w",
        supplierName: "Winner",
        totalRevenue: 1800,
      }),
      batch({
        id: "l",
        receivedAt: "2026-11-02T10:00:00Z",
        soldPercentage: 30,
        supplierId: "l",
        supplierName: "Loser",
        totalRevenue: 600,
      }),
    ]);
    expect(sortSupplierPulseRows(withLoss.rows, "profit")[0]?.supplierName).toBe(
      "Winner",
    );
    expect(sortSupplierPulseRows(withLoss.rows, "loss")[0]?.supplierName).toBe(
      "Loser",
    );
  });

  test("filters answer the three useful questions", () => {
    expect(
      filterSupplierPulseRows(pulse.rows, "attention").map((r) => r.supplierName),
    ).toEqual(["Zuri Traders"]);
    expect(
      filterSupplierPulseRows(pulse.rows, "almost").map((r) => r.supplierName),
    ).toEqual(["Amani Dairy"]);
    expect(
      filterSupplierPulseRows(pulse.rows, "resolved").map((r) => r.supplierName),
    ).toEqual(["Rift Millers"]);
  });
});

describe("formatPulseElapsed", () => {
  test("shows minutes, seconds and tenths", () => {
    expect(formatPulseElapsed(0)).toBe("00:00.0");
    expect(formatPulseElapsed(6740)).toBe("00:06.7");
    expect(formatPulseElapsed(65_500)).toBe("01:05.5");
    expect(formatPulseElapsed(-100)).toBe("00:00.0");
  });
});

describe("supplier pulse preview", () => {
  test("shows a profit leader and a loss maker in the sample board", () => {
    const pulse = buildSupplierPulse(
      buildSupplierPulseDemoData(Date.UTC(2026, 11, 17)),
    );
    const ranked = sortSupplierPulseRows(pulse.rows, "profit");
    expect(ranked[0]?.supplierName).toBe("Rift Valley Millers");
    expect(ranked[ranked.length - 1]?.supplierName).toBe("Amani Dairy Co-op");
    expect(pulse.summary.profitableSuppliers).toBe(5);
    expect(pulse.summary.lossMakingSuppliers).toBe(2);
    expect(pulse.summary.profit.netProfit).toBe(252463);
  });
});
