"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { APP_ROUTES } from "@/lib/config";
import { cn } from "@/lib/utils";
import { useOrderPipelineStats } from "@/app/(dashboard)/order/_hooks/use-order-pipeline-stats";

/** Quantities live in mixed units (bunches, kg, pieces); show a clean human number. */
export function formatReceiveQuantity(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Math.round(value * 100) / 100;
  return new Intl.NumberFormat("en-KE", { maximumFractionDigits: 2 }).format(rounded);
}

function Metric({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string | number;
  accent?: boolean;
}) {
  return (
    <span className="inline-flex shrink-0 items-baseline gap-1.5 whitespace-nowrap">
      <span className="text-[11px] text-[var(--op-muted,#556159)]">{label}</span>
      <span
        className={cn(
          "text-[12px] font-semibold tabular-nums text-[var(--op-ink,#121A16)]",
          accent && "text-[var(--pos-primary,#1D4B3B)]",
        )}
      >
        {value}
      </span>
    </span>
  );
}

/**
 * One quiet line of what matters at the receiving desk. Lifetime spend / paid /
 * open-balance ledgers belong in Purchasing money, not in the count-in flow.
 */
export function OrderReceiveStatsStrip({
  compact = false,
}: {
  /** Stock floor — keep the strip minimal and leave ordering links out. */
  compact?: boolean;
}) {
  const { loading, receiveStats, localStats } = useOrderPipelineStats();
  const hasQueue = receiveStats.openCount > 0;
  const hasDraftCart = localStats.units > 0;

  return (
    <section
      aria-label="Receive desk summary"
      className="border-t border-[var(--op-rule,rgba(18,26,22,0.1))] bg-[color-mix(in_srgb,var(--op-bg,#F4F1EA)_65%,var(--op-surface,#FCFAF5))] px-4 py-2.5 sm:px-5"
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
        {loading ? (
          <span className="text-[12px] text-[var(--op-muted,#556159)]">
            Checking what’s waiting…
          </span>
        ) : (
          <>
            <Metric label="Open orders" value={receiveStats.openCount} accent={hasQueue} />
            <Metric
              label="Still to receive"
              value={`${formatReceiveQuantity(receiveStats.awaitingUnits)} units`}
            />
            <Metric label="Part received" value={receiveStats.partialCount} />
            {receiveStats.oldestDays != null && receiveStats.oldestDays > 0 ? (
              <Metric
                label="Oldest"
                value={`${receiveStats.oldestDays} day${receiveStats.oldestDays === 1 ? "" : "s"}`}
              />
            ) : null}
          </>
        )}
        <span className="hidden min-[480px]:block sm:flex-1" />
        {hasDraftCart ? (
          <Link
            href={APP_ROUTES.orderNew}
            className="inline-flex min-h-8 items-center gap-1.5 text-[12px] font-semibold text-[var(--pos-primary,#1D4B3B)] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#1D4B3B)]"
          >
            Resume an order
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        ) : !compact ? (
          <Link
            href={APP_ROUTES.orderNew}
            className="inline-flex min-h-8 items-center gap-1.5 text-[12px] font-semibold text-[var(--pos-primary,#1D4B3B)] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#1D4B3B)]"
          >
            New purchase order
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        ) : null}
      </div>
    </section>
  );
}
