import type { RestockSuggestionRecord } from "@/lib/api";
import {
  buildOrderRunModel,
  orderRunLineEstimate,
  orderRunNumber,
  orderRunSuggestedQty,
  orderRunUrgency,
  sortOrderRunLines,
  type OrderRunStop,
} from "@/lib/order-run";

/**
 * The cost side of today's restock run.
 *
 * The order run answers "who do I draft an order for?". This model answers
 * the first question an owner asks: "how much is all this, and how much of
 * it belongs to each supplier?". It keeps every pending line in the total —
 * including lines that still need a supplier — so the headline never
 * silently understates the list.
 */
export type RestockBriefSort = "value" | "urgent" | "name";

export type RestockBriefDepartment = {
  key: string;
  name: string;
  lineCount: number;
  units: number;
  estimatedTotal: number;
  share: number;
  missingCostCount: number;
};

export type RestockBriefSummary = {
  supplierCount: number;
  supplierLineCount: number;
  supplierUnits: number;
  supplierEstimatedTotal: number;
  pendingLineCount: number;
  pendingUnits: number;
  estimatedTotal: number;
  missingCostCount: number;
  unassignedLineCount: number;
  unassignedUnits: number;
  unassignedEstimatedTotal: number;
  emptyCount: number;
  lowCount: number;
  acceptedLineCount: number;
  acceptedUnits: number;
  acceptedTotal: number;
  draftedStopCount: number;
};

export type RestockBriefModel = {
  /** Pending supplier lines, shaped exactly like order-run stops. */
  stops: OrderRunStop[];
  /** Supplier stops whose lines are already accepted into draft orders. */
  drafted: OrderRunStop[];
  /** Pending `target=pad` lines: an amount is known but no supplier is linked. */
  unassigned: RestockSuggestionRecord[];
  departments: RestockBriefDepartment[];
  summary: RestockBriefSummary;
};

export function buildRestockBriefModel(
  suggestions: RestockSuggestionRecord[],
): RestockBriefModel {
  const runModel = buildOrderRunModel(suggestions);
  const pending = suggestions.filter((line) => line.status === "pending");
  const accepted = suggestions.filter((line) => line.status === "accepted");
  const unassigned = sortOrderRunLines(runModel.padPending);

  let pendingUnits = 0;
  let estimatedTotal = 0;
  let missingCostCount = 0;
  let emptyCount = 0;
  let lowCount = 0;
  const departments = new Map<
    string,
    Omit<RestockBriefDepartment, "share">
  >();

  for (const line of pending) {
    const units = orderRunSuggestedQty(line);
    const estimate = orderRunLineEstimate(line);
    pendingUnits += units;
    if (estimate == null) {
      missingCostCount += 1;
    } else {
      estimatedTotal += estimate;
    }
    if (orderRunUrgency(line) === "empty") {
      emptyCount += 1;
    } else {
      lowCount += 1;
    }

    const name = line.itemTypeName?.trim() || "Uncategorised";
    // Some tenants carry two department ids with the same visible label (the
    // sample data does too). Merge them by label so the cost sheet never shows
    // the same shelf heading twice.
    const key = name.toLocaleLowerCase();
    const current = departments.get(key) || {
      key,
      name,
      lineCount: 0,
      units: 0,
      estimatedTotal: 0,
      missingCostCount: 0,
    };
    current.lineCount += 1;
    current.units += units;
    if (estimate == null) {
      current.missingCostCount += 1;
    } else {
      current.estimatedTotal += estimate;
    }
    departments.set(key, current);
  }

  const departmentRows = Array.from(departments.values())
    .map((row) => ({
      ...row,
      share: estimatedTotal > 0 ? row.estimatedTotal / estimatedTotal : 0,
    }))
    .sort(
      (a, b) =>
        b.estimatedTotal - a.estimatedTotal ||
        b.lineCount - a.lineCount ||
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );

  let unassignedUnits = 0;
  let unassignedEstimatedTotal = 0;
  for (const line of unassigned) {
    unassignedUnits += orderRunSuggestedQty(line);
    unassignedEstimatedTotal += orderRunLineEstimate(line) ?? 0;
  }

  let acceptedUnits = 0;
  let acceptedTotal = 0;
  for (const line of accepted) {
    const units =
      orderRunNumber(line.acceptedQty) ?? orderRunSuggestedQty(line);
    acceptedUnits += units;
    acceptedTotal += units * (orderRunNumber(line.unitCost) ?? 0);
  }

  return {
    stops: runModel.stops,
    drafted: runModel.drafted,
    unassigned,
    departments: departmentRows,
    summary: {
      supplierCount: runModel.summary.stopCount,
      supplierLineCount: runModel.summary.lineCount,
      supplierUnits: runModel.summary.units,
      supplierEstimatedTotal: runModel.summary.estimatedTotal,
      pendingLineCount: pending.length,
      pendingUnits,
      estimatedTotal,
      missingCostCount,
      unassignedLineCount: unassigned.length,
      unassignedUnits,
      unassignedEstimatedTotal,
      emptyCount,
      lowCount,
      acceptedLineCount: accepted.length,
      acceptedUnits,
      acceptedTotal,
      draftedStopCount: runModel.summary.draftedStopCount,
    },
  };
}

/** Share of the full pending bill (0–1). Missing totals are never invented. */
export function restockBriefShare(
  amount: number,
  total: number,
): number {
  return total > 0 ? Math.max(0, amount) / total : 0;
}

export function restockBriefPercent(share: number): string {
  if (!Number.isFinite(share) || share <= 0) return "0%";
  if (share < 0.01) return "<1%";
  return `${Math.round(share * 100)}%`;
}
