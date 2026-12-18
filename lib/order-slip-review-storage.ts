/**
 * Browser-local, unfinished handwritten-slip review. Mirrors the order cart
 * draft: a refresh or accidental close must not lose a half-checked slip.
 * Cleared when the reviewed lines are loaded into the order.
 */
import type { SlipMatchState, SlipReviewRow } from "@/lib/purchase-order-slip";

export const ORDER_SLIP_REVIEW_STORAGE_PREFIX = "palmart:orderSlipReview:v1:";

export type OrderSlipReviewDraft = {
  v: 1;
  updatedAt: number;
  businessId: string;
  branchId: string;
  supplierId: string;
  rows: SlipReviewRow[];
  handwrittenTotal: number | null;
  text: string;
  source: "photo" | "text";
};

function storageKey(businessId: string, branchId: string, supplierId: string) {
  return `${ORDER_SLIP_REVIEW_STORAGE_PREFIX}${businessId.trim()}:${
    branchId.trim() || "none"
  }:${supplierId.trim()}`;
}

const MATCH_STATES = new Set<SlipMatchState>([
  "clear",
  "ambiguous",
  "unmatched",
  "manual",
]);

function finiteOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function sanitizeRows(value: unknown): SlipReviewRow[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 100).flatMap((entry, index): SlipReviewRow[] => {
    if (!entry || typeof entry !== "object") return [];
    const row = entry as Record<string, unknown>;
    const writtenName =
      typeof row.writtenName === "string" ? row.writtenName.trim() : "";
    if (!writtenName) return [];
    const state = MATCH_STATES.has(row.matchState as SlipMatchState)
      ? (row.matchState as SlipMatchState)
      : "manual";
    return [{
      id: typeof row.id === "string" && row.id ? row.id : `slip-line-${index + 1}`,
      rawText: typeof row.rawText === "string" ? row.rawText : writtenName,
      writtenName,
      quantity: finiteOrNull(row.quantity),
      unit: typeof row.unit === "string" ? row.unit : null,
      writtenTotal: finiteOrNull(row.writtenTotal),
      confidence: finiteOrNull(row.confidence),
      note: typeof row.note === "string" ? row.note : null,
      productId: typeof row.productId === "string" && row.productId ? row.productId : null,
      candidateIds: Array.isArray(row.candidateIds)
        ? row.candidateIds.filter((id): id is string => typeof id === "string")
        : [],
      matchState: state,
      useWrittenTotal: Boolean(row.useWrittenTotal),
    }];
  });
}

export function readOrderSlipReviewDraft(
  businessId: string,
  branchId: string,
  supplierId: string,
): OrderSlipReviewDraft | null {
  if (typeof window === "undefined") return null;
  if (!businessId.trim() || !supplierId.trim()) return null;
  try {
    const raw = window.localStorage.getItem(
      storageKey(businessId, branchId, supplierId),
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OrderSlipReviewDraft>;
    if (parsed.v !== 1) return null;
    if (parsed.businessId !== businessId || parsed.branchId !== branchId.trim()) return null;
    if (parsed.supplierId !== supplierId) return null;
    const rows = sanitizeRows(parsed.rows);
    if (rows.length === 0) return null;
    return {
      v: 1,
      updatedAt: finiteOrNull(parsed.updatedAt) ?? Date.now(),
      businessId,
      branchId,
      supplierId,
      rows,
      handwrittenTotal: finiteOrNull(parsed.handwrittenTotal),
      text: typeof parsed.text === "string" ? parsed.text : "",
      source: parsed.source === "photo" ? "photo" : "text",
    };
  } catch {
    return null;
  }
}

export function writeOrderSlipReviewDraft(input: {
  businessId: string;
  branchId: string;
  supplierId: string;
  rows: SlipReviewRow[];
  handwrittenTotal: number | null;
  text: string;
  source: "photo" | "text";
}): void {
  if (typeof window === "undefined") return;
  if (!input.businessId.trim() || !input.supplierId.trim()) return;
  try {
    const draft: OrderSlipReviewDraft = {
      v: 1,
      updatedAt: Date.now(),
      businessId: input.businessId,
      branchId: input.branchId.trim(),
      supplierId: input.supplierId,
      rows: input.rows,
      handwrittenTotal: input.handwrittenTotal,
      text: input.text,
      source: input.source,
    };
    window.localStorage.setItem(
      storageKey(input.businessId, input.branchId, input.supplierId),
      JSON.stringify(draft),
    );
  } catch {
    /* quota / private mode */
  }
}

export function clearOrderSlipReviewDraft(
  businessId: string,
  branchId: string,
  supplierId: string,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(storageKey(businessId, branchId, supplierId));
  } catch {
    /* quota / private mode */
  }
}
