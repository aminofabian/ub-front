import type { SupplyBatchSummaryRecord } from "@/lib/api";

/** How many deliveries one supplier row can show. */
export const SUPPLIER_PULSE_WINDOW = 10;

/**
 * The colour run on a supplier's last-ten board.
 *
 * The thresholds are intentional: 50, 70 and 80 are the points where the
 * message changes from "behind" to "moving" to "nearly there". A closed batch
 * is always resolved, regardless of how much stock was left when it closed.
 */
export type SupplierPulseTone =
  | "behind"
  | "working"
  | "turning"
  | "almost"
  | "resolved";

export type SupplierPulseResolution = "complete" | "closed";

export type SupplierPulseProfit = {
  revenue: number;
  cost: number;
  extras: number;
  netProfit: number;
  /** Net profit as a share of revenue; null when there is no revenue yet. */
  marginPercent: number | null;
};

export type SupplierPulseCell = {
  batch: SupplyBatchSummaryRecord;
  /** 0–100, rounded and clamped for display and classification. */
  percent: number;
  tone: SupplierPulseTone;
  /** The short status used on the cell, legend and detail sheet. */
  statusLabel: string;
  resolution: SupplierPulseResolution | null;
};

export type SupplierPulseRow = {
  id: string;
  supplierName: string;
  /** Always `windowSize` slots; a supplier with fewer batches is padded on the left. */
  cells: (SupplierPulseCell | null)[];
  batchCount: number;
  averagePercent: number | null;
  latestPercent: number | null;
  atRisk: number;
  nearlyThere: number;
  resolved: number;
  lastReceivedAt: string | null;
  profit: SupplierPulseProfit;
  profitableBatches: number;
  lossBatches: number;
};

export type SupplierPulseSummary = {
  supplierCount: number;
  batchCount: number;
  averagePercent: number;
  atRiskSuppliers: number;
  behindBatches: number;
  nearlyThereBatches: number;
  resolvedBatches: number;
  profit: SupplierPulseProfit;
  profitableSuppliers: number;
  lossMakingSuppliers: number;
};

export type SupplierPulse = {
  rows: SupplierPulseRow[];
  summary: SupplierPulseSummary;
  windowSize: number;
};

export type SupplierPulseSort =
  | "attention"
  | "strongest"
  | "name"
  | "recent"
  | "profit"
  | "loss";

export type SupplierPulseFilter = "all" | "attention" | "almost" | "resolved";

export const SUPPLIER_PULSE_TONES: ReadonlyArray<{
  tone: SupplierPulseTone;
  label: string;
  range: string;
  detail: string;
}> = [
  {
    tone: "behind",
    label: "Behind",
    range: "Under 50%",
    detail: "Less than half the batch has sold.",
  },
  {
    tone: "working",
    label: "Moving",
    range: "50–69%",
    detail: "Over half is out; keep an eye on the pace.",
  },
  {
    tone: "turning",
    label: "Turning",
    range: "70–79%",
    detail: "Most of the batch has moved. It is turning.",
  },
  {
    tone: "almost",
    label: "Nearly there",
    range: "80–99%",
    detail: "A short push will finish this batch.",
  },
  {
    tone: "resolved",
    label: "Complete / closed",
    range: "100% or closed",
    detail: "Sold through or closed out.",
  },
];

function normaliseStatus(status: string | null | undefined): string {
  return (status ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

function percentNumber(value: number | string | null | undefined): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.min(100, Math.max(0, Math.round(numeric)));
}

function receivedTime(batch: SupplyBatchSummaryRecord): number {
  const parsed = Date.parse(batch.receivedAt ?? "");
  return Number.isFinite(parsed) ? parsed : 0;
}

function moneyNumber(value: number | string | null | undefined): number {
  const numeric = typeof value === "number" ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

function withMargin(revenue: number, cost: number, extras: number): SupplierPulseProfit {
  const netProfit = revenue - cost - extras;
  return {
    revenue,
    cost,
    extras,
    netProfit,
    marginPercent:
      revenue > 0 ? Math.round((netProfit / revenue) * 100) : null,
  };
}

function sumProfit(items: SupplierPulseProfit[]): SupplierPulseProfit {
  return withMargin(
    items.reduce((sum, item) => sum + item.revenue, 0),
    items.reduce((sum, item) => sum + item.cost, 0),
    items.reduce((sum, item) => sum + item.extras, 0),
  );
}

/**
 * Net profit for one stock batch.
 *
 * This deliberately mirrors the Net Profit figure on the stock batch sheet:
 * revenue minus the batch's full landed cost and its extra costs. Full batch
 * cost is charged even while stock is still on the shelf, so a partly sold
 * batch can look negative until enough of it has sold.
 */
export function pulseBatchProfit(
  batch: SupplyBatchSummaryRecord,
): SupplierPulseProfit {
  return withMargin(
    moneyNumber(batch.totalRevenue),
    moneyNumber(batch.totalCost),
    moneyNumber(batch.totalAssociatedCosts),
  );
}

/**
 * Turn one supply-batch summary into the cell the board paints.
 * A batch that was closed early is still green, per the board's colour rule.
 */
export function classifySupplierPulseBatch(
  batch: SupplyBatchSummaryRecord,
): SupplierPulseCell {
  const status = normaliseStatus(batch.status);
  const closed = status === "closed";
  const soldOut = status === "soldout" || status === "sold_out";
  const percent = percentNumber(batch.soldPercentage);
  const complete = percent >= 100 || soldOut;
  const resolved = complete || closed;

  let tone: SupplierPulseTone;
  if (resolved) tone = "resolved";
  else if (percent >= 80) tone = "almost";
  else if (percent >= 70) tone = "turning";
  else if (percent >= 50) tone = "working";
  else tone = "behind";

  const resolution: SupplierPulseResolution | null = complete
    ? "complete"
    : closed
      ? "closed"
      : null;

  const statusLabel = complete
    ? "Complete"
    : closed
      ? "Closed"
      : (SUPPLIER_PULSE_TONES.find((t) => t.tone === tone)?.label ?? "Open");

  return { batch, percent, tone, statusLabel, resolution };
}

function supplierKey(batch: SupplyBatchSummaryRecord): string {
  const id = batch.supplierId?.trim();
  if (id) return `id:${id}`;
  const name = batch.supplierName?.trim().toLowerCase();
  return name ? `name:${name}` : "name:__unassigned__";
}

function supplierName(batch: SupplyBatchSummaryRecord): string {
  return batch.supplierName?.trim() || "No supplier recorded";
}

/**
 * Shape supply batches into the supplier × last-ten-batches board.
 *
 * Suppliers are grouped by id (falling back to the supplier name), each row is
 * ordered oldest → newest, and the last `windowSize` batches win. A supplier
 * with fewer than ten recorded batches keeps the newest batches right-aligned,
 * with quiet empty slots on the left.
 */
export function buildSupplierPulse(
  batches: SupplyBatchSummaryRecord[],
  windowSize = SUPPLIER_PULSE_WINDOW,
): SupplierPulse {
  const size = Math.max(1, Math.floor(windowSize));
  const groups = new Map<
    string,
    { id: string; name: string; batches: SupplyBatchSummaryRecord[] }
  >();

  for (const batch of batches) {
    const key = supplierKey(batch);
    let group = groups.get(key);
    if (!group) {
      group = { id: key, name: supplierName(batch), batches: [] };
      groups.set(key, group);
    } else if (group.name === "No supplier recorded") {
      const candidate = batch.supplierName?.trim();
      if (candidate) group.name = candidate;
    }
    group.batches.push(batch);
  }

  const rows: SupplierPulseRow[] = [];

  for (const group of groups.values()) {
    const ordered = [...group.batches].sort((a, b) => {
      const byDate = receivedTime(a) - receivedTime(b);
      if (byDate !== 0) return byDate;
      return (a.batchNumber ?? "").localeCompare(b.batchNumber ?? "");
    });
    const latest = ordered.slice(-size);
    const cells: (SupplierPulseCell | null)[] = Array.from(
      { length: size },
      () => null,
    );
    const offset = size - latest.length;

    latest.forEach((batch, index) => {
      cells[offset + index] = classifySupplierPulseBatch(batch);
    });

    const painted = cells.filter(
      (cell): cell is SupplierPulseCell => cell !== null,
    );
    const total = painted.reduce((sum, cell) => sum + cell.percent, 0);
    const averagePercent =
      painted.length > 0 ? Math.round(total / painted.length) : null;
    const profits = painted.map((cell) => pulseBatchProfit(cell.batch));

    rows.push({
      id: group.id,
      supplierName: group.name,
      cells,
      batchCount: painted.length,
      averagePercent,
      latestPercent: painted[painted.length - 1]?.percent ?? null,
      atRisk: painted.filter((cell) => cell.tone === "behind").length,
      nearlyThere: painted.filter((cell) => cell.tone === "almost").length,
      resolved: painted.filter((cell) => cell.tone === "resolved").length,
      lastReceivedAt: latest[latest.length - 1]?.receivedAt ?? null,
      profit: sumProfit(profits),
      profitableBatches: profits.filter((profit) => profit.netProfit > 0).length,
      lossBatches: profits.filter((profit) => profit.netProfit < 0).length,
    });
  }

  rows.sort((a, b) => a.supplierName.localeCompare(b.supplierName));

  const allCells = rows.flatMap((row) =>
    row.cells.filter((cell): cell is SupplierPulseCell => cell !== null),
  );
  const totalPercent = allCells.reduce((sum, cell) => sum + cell.percent, 0);
  const totalProfit = sumProfit(rows.map((row) => row.profit));

  return {
    rows,
    windowSize: size,
    summary: {
      supplierCount: rows.length,
      batchCount: allCells.length,
      averagePercent:
        allCells.length > 0 ? Math.round(totalPercent / allCells.length) : 0,
      atRiskSuppliers: rows.filter((row) => row.atRisk > 0).length,
      behindBatches: allCells.filter((cell) => cell.tone === "behind").length,
      nearlyThereBatches: allCells.filter((cell) => cell.tone === "almost")
        .length,
      resolvedBatches: allCells.filter((cell) => cell.tone === "resolved")
        .length,
      profit: totalProfit,
      profitableSuppliers: rows.filter((row) => row.profit.netProfit > 0).length,
      lossMakingSuppliers: rows.filter((row) => row.profit.netProfit < 0).length,
    },
  };
}

/** Newest-first attention queue by default: suppliers with a red batch first. */
export function sortSupplierPulseRows(
  rows: SupplierPulseRow[],
  sort: SupplierPulseSort,
): SupplierPulseRow[] {
  const copy = [...rows];
  switch (sort) {
    case "strongest":
      return copy.sort(
        (a, b) =>
          (b.averagePercent ?? -1) - (a.averagePercent ?? -1) ||
          a.supplierName.localeCompare(b.supplierName),
      );
    case "name":
      return copy.sort((a, b) => a.supplierName.localeCompare(b.supplierName));
    case "recent":
      return copy.sort(
        (a, b) =>
          (Date.parse(b.lastReceivedAt ?? "") || 0) -
            (Date.parse(a.lastReceivedAt ?? "") || 0) ||
          a.supplierName.localeCompare(b.supplierName),
      );
    case "profit":
      return copy.sort(
        (a, b) =>
          b.profit.netProfit - a.profit.netProfit ||
          a.supplierName.localeCompare(b.supplierName),
      );
    case "loss":
      return copy.sort(
        (a, b) =>
          a.profit.netProfit - b.profit.netProfit ||
          a.supplierName.localeCompare(b.supplierName),
      );
    case "attention":
    default:
      return copy.sort(
        (a, b) =>
          b.atRisk - a.atRisk ||
          (a.averagePercent ?? 101) - (b.averagePercent ?? 101) ||
          a.supplierName.localeCompare(b.supplierName),
      );
  }
}

export function filterSupplierPulseRows(
  rows: SupplierPulseRow[],
  filter: SupplierPulseFilter,
): SupplierPulseRow[] {
  switch (filter) {
    case "attention":
      return rows.filter((row) => row.atRisk > 0);
    case "almost":
      return rows.filter((row) => row.nearlyThere > 0);
    case "resolved":
      return rows.filter(
        (row) =>
          row.cells[row.cells.length - 1]?.tone === "resolved",
      );
    case "all":
    default:
      return rows;
  }
}

/**
 * The board's timer reads `00:07.4`. Keeping tenths makes a slow request feel
 * observed rather than frozen, while the whole seconds stay easy to scan.
 */
export function formatPulseElapsed(milliseconds: number): string {
  const tenthsTotal = Math.max(0, Math.floor(milliseconds / 100));
  const tenths = tenthsTotal % 10;
  const secondsTotal = Math.floor(tenthsTotal / 10);
  const seconds = secondsTotal % 60;
  const minutes = Math.floor(secondsTotal / 60);
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${tenths}`;
}
