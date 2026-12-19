"use client";

import Link from "next/link";
import { ClipboardList, PackagePlus } from "lucide-react";

import { APP_ROUTES } from "@/lib/config";
import { cn } from "@/lib/utils";

export type ReceivePath = "against-order" | "walk-in";

const OPTION =
  "flex min-h-14 min-w-0 flex-1 items-center gap-2.5 rounded-[2px] border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#1D4B3B)] focus-visible:ring-offset-2 sm:px-3";
const ACTIVE =
  "border-[var(--pos-primary,#1D4B3B)] bg-[var(--op-surface,#FCFAF5)] text-[var(--op-ink,#121A16)] shadow-[0_1px_2px_rgba(18,26,22,0.05)]";
const IDLE =
  "border-transparent bg-transparent text-[var(--op-muted,#556159)] hover:border-[var(--op-rule,rgba(18,26,22,0.1))] hover:bg-[var(--op-surface,#FCFAF5)] hover:text-[var(--op-ink,#121A16)]";

/**
 * The fork at Goods in: ordered receive vs direct walk-in supply.
 * Two labelled choices instead of a cramped toggle — the job decides the next step.
 */
export function ReceivePathSwitcher({
  active,
  onWalkIn,
  className,
}: {
  active: ReceivePath;
  /** Opens the walk-in / New supply flow. */
  onWalkIn: () => void;
  className?: string;
  /** @deprecated Always compact; kept for call-site compatibility. */
  compact?: boolean;
}) {
  const againstOrder = active === "against-order";
  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-1.5 rounded-[2px] border border-[var(--op-rule,rgba(18,26,22,0.1))] bg-[var(--op-bg,#F4F1EA)] p-1",
        className,
      )}
      role="group"
      aria-label="How goods arrived"
    >
      <Link
        href={APP_ROUTES.orderReceive}
        aria-current={againstOrder ? "page" : undefined}
        aria-label="From a purchase order — goods you ordered"
        title="Goods you ordered: pick the purchase order and count what arrived."
        className={cn(OPTION, againstOrder ? ACTIVE : IDLE)}
      >
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-[2px]",
            againstOrder
              ? "bg-[var(--op-accent-soft,#E5EEE8)] text-[var(--pos-primary,#1D4B3B)]"
              : "bg-[color-mix(in_srgb,var(--op-ink,#121A16)_5%,transparent)]",
          )}
        >
          <ClipboardList className="size-4" aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block text-[12px] font-semibold leading-tight">
            <span className="sm:hidden">Purchase order</span>
            <span className="hidden sm:inline">From a purchase order</span>
          </span>
          <span className="mt-0.5 hidden text-[10px] font-normal leading-snug text-[var(--op-muted,#556159)] sm:block">
            Against something you ordered
          </span>
        </span>
      </Link>
      <button
        type="button"
        onClick={onWalkIn}
        aria-pressed={active === "walk-in"}
        aria-label="Delivery with no order — record it directly"
        title="Goods arrived without a purchase order: record them straight into stock."
        className={cn(OPTION, active === "walk-in" ? ACTIVE : IDLE)}
      >
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-[2px]",
            active === "walk-in"
              ? "bg-[var(--op-accent-soft,#E5EEE8)] text-[var(--pos-primary,#1D4B3B)]"
              : "bg-[color-mix(in_srgb,var(--op-ink,#121A16)_5%,transparent)]",
          )}
        >
          <PackagePlus className="size-4" aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block text-[12px] font-semibold leading-tight">
            <span className="sm:hidden">No order</span>
            <span className="hidden sm:inline">Delivery with no order</span>
          </span>
          <span className="mt-0.5 hidden text-[10px] font-normal leading-snug text-[var(--op-muted,#556159)] sm:block">
            Record it straight into stock
          </span>
        </span>
      </button>
    </div>
  );
}
