import { REASON_LABELS } from "@/app/(dashboard)/inventory/restock-digest/_lib/digest-format";
import type {
  RestockRunRecord,
  RestockSuggestionRecord,
} from "@/lib/api";
import { displaySupplierName } from "@/lib/supplier-display";

/**
 * The order run is a supplier-shaped view of the nightly restock digest.
 *
 * A digest suggestion is one product line. This helper groups the PO-target
 * lines by supplier, splits pending from already-drafted work, and gives the
 * page everything it needs to say: who to call today, what is empty, and what
 * a draft will cost. It never sends an order and never changes a suggestion.
 */

export type OrderRunUrgency = "empty" | "low";
export type OrderRunSort = "urgent" | "value" | "name";

export type OrderRunStop = {
  key: string;
  supplierId: string | null;
  supplierName: string;
  pending: RestockSuggestionRecord[];
  accepted: RestockSuggestionRecord[];
  pendingLineCount: number;
  emptyCount: number;
  lowCount: number;
  pendingUnits: number;
  acceptedUnits: number;
  estimatedTotal: number;
  missingCostCount: number;
  leadTimeDays: number | null;
  purchaseOrderIds: string[];
};

export type OrderRunSummary = {
  stopCount: number;
  totalStopCount: number;
  draftedStopCount: number;
  lineCount: number;
  emptyCount: number;
  lowCount: number;
  units: number;
  estimatedTotal: number;
  missingCostCount: number;
  acceptedLineCount: number;
  acceptedUnits: number;
  padPendingCount: number;
  padPendingUnits: number;
};

export type OrderRunModel = {
  stops: OrderRunStop[];
  drafted: OrderRunStop[];
  padPending: RestockSuggestionRecord[];
  summary: OrderRunSummary;
};

export type OrderRunDateParts = {
  weekday: string;
  day: string;
  month: string;
  label: string;
};

const ACTIVE_RUN_STATUSES = new Set([
  "generated",
  "notified",
  "partially_accepted",
]);

const DAY_PARTS = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True while the digest can still be turned into draft purchase orders. */
export function isOrderRunActive(
  run: Pick<RestockRunRecord, "status"> | null | undefined,
): boolean {
  return Boolean(run && ACTIVE_RUN_STATUSES.has(run.status));
}

/** Number from the API's decimal strings without turning missing into 0. */
export function orderRunNumber(
  value: number | string | null | undefined,
): number | null {
  if (value == null || value === "") return null;
  const numeric = typeof value === "number" ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

export function orderRunOnHand(s: RestockSuggestionRecord): number {
  return orderRunNumber(s.onHand) ?? 0;
}

export function orderRunUrgency(s: RestockSuggestionRecord): OrderRunUrgency {
  return orderRunOnHand(s) <= 0 ? "empty" : "low";
}

export function orderRunSuggestedQty(s: RestockSuggestionRecord): number {
  return Math.max(0, orderRunNumber(s.suggestedQty) ?? 0);
}

export function orderRunReasonLabel(s: RestockSuggestionRecord): string {
  const mapped = REASON_LABELS[s.reasonCode];
  if (mapped) return mapped;
  const raw = (s.reasonCode ?? "").trim();
  if (!raw) return "Needs restocking";
  return raw
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function orderRunLeadTimeDays(
  s: RestockSuggestionRecord,
): number | null {
  const days = orderRunNumber(s.leadTimeDays);
  return days != null && days >= 0 ? Math.round(days) : null;
}

/** Estimated line cost from the nightly suggestion, or null when cost is missing. */
export function orderRunLineEstimate(
  s: RestockSuggestionRecord,
): number | null {
  const unitCost = orderRunNumber(s.unitCost);
  if (unitCost == null) return null;
  return orderRunSuggestedQty(s) * unitCost;
}

/** Empty lines first, then the bigger orders, then alphabetical. */
export function sortOrderRunLines(
  lines: RestockSuggestionRecord[],
): RestockSuggestionRecord[] {
  return [...lines].sort((a, b) => {
    const byOnHand = orderRunOnHand(a) - orderRunOnHand(b);
    if (byOnHand !== 0) return byOnHand;
    const byQty = orderRunSuggestedQty(b) - orderRunSuggestedQty(a);
    if (byQty !== 0) return byQty;
    return a.itemName.localeCompare(b.itemName, undefined, {
      sensitivity: "base",
    });
  });
}

function keyForSuggestion(s: RestockSuggestionRecord): string {
  const supplierId = s.supplierId?.trim();
  if (supplierId) return `supplier:${supplierId}`;
  const name = s.supplierName?.trim().toLowerCase() || "__unassigned__";
  return `name:${name}`;
}

function supplierNameForSuggestion(
  s: RestockSuggestionRecord,
): string {
  return displaySupplierName({
    name: s.supplierName,
    fallback: "Supplier not linked",
  });
}

function leadTimeOf(lines: RestockSuggestionRecord[]): number | null {
  const known = lines
    .map(orderRunLeadTimeDays)
    .filter((days): days is number => days != null);
  return known.length > 0 ? Math.max(...known) : null;
}

function addUnique(values: string[], value: string | null): void {
  if (value && !values.includes(value)) values.push(value);
}

function buildStop(
  key: string,
  supplierId: string | null,
  supplierName: string,
  lines: RestockSuggestionRecord[],
): OrderRunStop {
  const pending = sortOrderRunLines(
    lines.filter((line) => line.status === "pending"),
  );
  const accepted = lines.filter((line) => line.status === "accepted");
  const pendingUnits = pending.reduce(
    (sum, line) => sum + orderRunSuggestedQty(line),
    0,
  );
  const acceptedUnits = accepted.reduce(
    (sum, line) =>
      sum + (orderRunNumber(line.acceptedQty) ?? orderRunSuggestedQty(line)),
    0,
  );
  const purchaseOrderIds: string[] = [];
  for (const line of accepted) addUnique(purchaseOrderIds, line.purchaseOrderId);

  return {
    key,
    supplierId,
    supplierName,
    pending,
    accepted,
    pendingLineCount: pending.length,
    emptyCount: pending.filter(
      (line) => orderRunUrgency(line) === "empty",
    ).length,
    lowCount: pending.filter((line) => orderRunUrgency(line) === "low").length,
    pendingUnits,
    acceptedUnits,
    estimatedTotal: pending.reduce(
      (sum, line) => sum + (orderRunLineEstimate(line) ?? 0),
      0,
    ),
    missingCostCount: pending.filter((line) => line.unitCost == null).length,
    leadTimeDays: leadTimeOf(lines),
    purchaseOrderIds,
  };
}

/**
 * Shape a restock digest run into supplier stops.
 *
 * Only PO-target lines shape stops. Pad-target lines (mostly products with no
 * supplier link) are counted separately so the page can quietly hand them to
 * the full list rather than pretending they can be ordered from a supplier.
 */
export function buildOrderRunModel(
  suggestions: RestockSuggestionRecord[],
): OrderRunModel {
  const groups = new Map<
    string,
    {
      supplierId: string | null;
      supplierName: string;
      lines: RestockSuggestionRecord[];
    }
  >();

  for (const suggestion of suggestions) {
    if (suggestion.target !== "po") continue;
    const key = keyForSuggestion(suggestion);
    const existing = groups.get(key);
    if (existing) {
      existing.lines.push(suggestion);
    } else {
      groups.set(key, {
        supplierId: suggestion.supplierId?.trim() || null,
        supplierName: supplierNameForSuggestion(suggestion),
        lines: [suggestion],
      });
    }
  }

  const stops: OrderRunStop[] = [];
  const drafted: OrderRunStop[] = [];

  for (const [key, group] of groups) {
    const stop = buildStop(
      key,
      group.supplierId,
      group.supplierName,
      group.lines,
    );
    if (stop.pending.length > 0) stops.push(stop);
    else if (stop.accepted.length > 0) drafted.push(stop);
  }

  const padPending = suggestions.filter(
    (suggestion) =>
      suggestion.target === "pad" && suggestion.status === "pending",
  );

  const sortForDefault = sortOrderRunStops(stops, "urgent");
  const sortedDrafted = [...drafted].sort((a, b) =>
    a.supplierName.localeCompare(b.supplierName, undefined, {
      sensitivity: "base",
    }),
  );

  const allStops = [...sortForDefault, ...sortedDrafted];

  return {
    stops: sortForDefault,
    drafted: sortedDrafted,
    padPending,
    summary: {
      stopCount: sortForDefault.length,
      totalStopCount: allStops.length,
      draftedStopCount: sortedDrafted.length,
      lineCount: sortForDefault.reduce(
        (sum, stop) => sum + stop.pendingLineCount,
        0,
      ),
      emptyCount: sortForDefault.reduce(
        (sum, stop) => sum + stop.emptyCount,
        0,
      ),
      lowCount: sortForDefault.reduce(
        (sum, stop) => sum + stop.lowCount,
        0,
      ),
      units: sortForDefault.reduce(
        (sum, stop) => sum + stop.pendingUnits,
        0,
      ),
      estimatedTotal: sortForDefault.reduce(
        (sum, stop) => sum + stop.estimatedTotal,
        0,
      ),
      missingCostCount: sortForDefault.reduce(
        (sum, stop) => sum + stop.missingCostCount,
        0,
      ),
      acceptedLineCount: allStops.reduce(
        (sum, stop) => sum + stop.accepted.length,
        0,
      ),
      acceptedUnits: allStops.reduce(
        (sum, stop) => sum + stop.acceptedUnits,
        0,
      ),
      padPendingCount: padPending.length,
      padPendingUnits: padPending.reduce(
        (sum, line) => sum + orderRunSuggestedQty(line),
        0,
      ),
    },
  };
}

/** The run's default order: emptiest shelf first, then the larger order. */
export function sortOrderRunStops(
  stops: OrderRunStop[],
  sort: OrderRunSort,
): OrderRunStop[] {
  const copy = [...stops];
  switch (sort) {
    case "value":
      return copy.sort(
        (a, b) =>
          b.estimatedTotal - a.estimatedTotal ||
          b.emptyCount - a.emptyCount ||
          a.supplierName.localeCompare(b.supplierName),
      );
    case "name":
      return copy.sort((a, b) => a.supplierName.localeCompare(b.supplierName));
    case "urgent":
    default:
      return copy.sort(
        (a, b) =>
          b.emptyCount - a.emptyCount ||
          b.lowCount - a.lowCount ||
          b.estimatedTotal - a.estimatedTotal ||
          a.supplierName.localeCompare(b.supplierName),
      );
  }
}

/** Search supplier names and the item lines that would be ordered. */
export function filterOrderRunStops(
  stops: OrderRunStop[],
  query: string,
): OrderRunStop[] {
  const q = query.trim().toLowerCase();
  if (!q) return stops;
  return stops.filter(
    (stop) =>
      stop.supplierName.toLowerCase().includes(q) ||
      stop.pending.some(
        (line) =>
          line.itemName.toLowerCase().includes(q) ||
          (line.itemSku ?? "").toLowerCase().includes(q) ||
          (line.variantName ?? "").toLowerCase().includes(q),
      ),
  );
}

/** Date-only run dates are shop dates, not UTC instants. */
export function orderRunDateParts(
  iso: string | null | undefined,
): OrderRunDateParts | null {
  const match = DAY_PARTS.exec((iso ?? "").trim());
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(date.getTime())) return null;
  const weekday = new Intl.DateTimeFormat("en-KE", {
    weekday: "short",
  }).format(date);
  const day = String(date.getDate());
  const month = new Intl.DateTimeFormat("en-KE", {
    month: "short",
  }).format(date);
  return { weekday, day, month, label: `${weekday}, ${day} ${month}` };
}

export function orderRunTodayIso(nowMs: number = Date.now()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(nowMs));
}
