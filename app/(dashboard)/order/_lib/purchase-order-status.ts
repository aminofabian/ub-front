import type { PathAPurchaseOrderListRowRecord } from "@/lib/api";
import { toOrderStatNum } from "@/app/(dashboard)/order/_hooks/use-order-pipeline-stats";
import {
  poReceivePhase,
  type PoReceivePhase,
} from "@/app/(dashboard)/order/_lib/order-lifetime-stats";

/**
 * Words the shop sees for each purchase order phase. One place, so the list,
 * the detail panel and the receive screen never drift apart.
 */
export const PO_PHASE_COPY: Record<
  PoReceivePhase,
  { label: string; explain: string; tone: string }
> = {
  draft: {
    label: "Draft",
    explain: "Not sent to the supplier yet.",
    tone: "border-amber-300 bg-amber-50 text-amber-900",
  },
  in_flight: {
    label: "Waiting for delivery",
    explain: "Sent. Nothing has arrived yet.",
    tone: "border-sky-300 bg-sky-50 text-sky-900",
  },
  partial: {
    label: "Partly received",
    explain: "Some goods arrived. The rest is still to come.",
    tone: "border-violet-300 bg-violet-50 text-violet-900",
  },
  received: {
    label: "Received",
    explain: "Everything arrived and is in stock.",
    tone: "border-emerald-300 bg-emerald-50 text-emerald-900",
  },
  cancelled: {
    label: "Cancelled",
    explain: "Stopped. Nothing more will be received on it.",
    tone: "border-[color-mix(in_srgb,var(--order-ink,#15231f)_18%,transparent)] bg-[color-mix(in_srgb,var(--order-ink,#15231f)_4%,white)] text-[color-mix(in_srgb,var(--order-ink,#15231f)_62%,transparent)]",
  },
};

export type PoListFilter =
  | "outstanding"
  | "draft"
  | "in_flight"
  | "partial"
  | "received"
  | "cancelled"
  | "all";

export const PO_LIST_FILTERS: { id: PoListFilter; label: string }[] = [
  { id: "outstanding", label: "Outstanding" },
  { id: "draft", label: "Drafts" },
  { id: "in_flight", label: "Waiting" },
  { id: "partial", label: "Partly received" },
  { id: "received", label: "Received" },
  { id: "cancelled", label: "Cancelled" },
  { id: "all", label: "All" },
];

/** Outstanding = still needs action: drafts to send, deliveries still to come. */
export function matchesPoFilter(
  row: PathAPurchaseOrderListRowRecord,
  filter: PoListFilter,
): boolean {
  const phase = poReceivePhase(row);
  if (filter === "all") return true;
  if (filter === "outstanding") {
    return phase === "draft" || phase === "in_flight" || phase === "partial";
  }
  return phase === filter;
}

export function poOutstandingUnits(row: PathAPurchaseOrderListRowRecord): number {
  return Math.max(
    0,
    toOrderStatNum(row.totalOrdered) - toOrderStatNum(row.totalReceived),
  );
}

export function formatPoQty(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}
