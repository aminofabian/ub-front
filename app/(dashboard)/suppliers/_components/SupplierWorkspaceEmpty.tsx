"use client";

import { cn, formatMoney } from "@/lib/utils";

/**
 * The right-hand pane before a supplier is picked. What you owe, then the
 * one thing to do next.
 */
export function SupplierWorkspaceEmpty({
  canWrite: _canWrite,
  canOpenNewSupply: _canOpenNewSupply,
  canReadCatalog: _canReadCatalog,
  totalCount,
  suggestions: _suggestions,
  onSelectSupplier: _onSelectSupplier,
  onNewSupplier: _onNewSupplier,
  onNewSupply: _onNewSupply,
  compact = false,
  className,
  currency = "KES",
  totalOwed = null,
  owedSupplierCount = 0,
  dueThisWeek = 0,
}: {
  canWrite: boolean;
  canOpenNewSupply: boolean;
  canReadCatalog: boolean;
  totalCount: number;
  suggestions: unknown[];
  onSelectSupplier: (id: string) => void;
  onNewSupplier: () => void;
  onNewSupply: () => void;
  compact?: boolean;
  className?: string;
  currency?: string;
  /** Null until open bills have loaded. */
  totalOwed?: number | null;
  owedSupplierCount?: number;
  dueThisWeek?: number;
}) {
  const owesMoney = totalOwed != null && totalOwed > 0.009;
  const next =
    totalCount === 0
      ? "Add a supplier. That is who you order from."
      : owesMoney
        ? "Pick a supplier to pay them, place an order, or record a delivery."
        : "Pick a supplier to place an order, or record a delivery when goods arrive.";

  return (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain bg-white [scrollbar-width:thin]",
        className,
      )}
    >
      <div className={cn("flex flex-col gap-5", compact ? "p-4" : "p-5")}>
        <div>
          <p className="text-[13px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
            You owe
          </p>
          <p className="mt-1 text-[1.7rem] font-semibold tracking-[-0.03em] text-[var(--order-ink,#121A16)] tabular-nums">
            {totalOwed == null ? "—" : formatMoney(totalOwed, currency)}
          </p>
          <p className="mt-1 text-[12px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
            {owedSupplierCount > 0
              ? `Across ${owedSupplierCount} supplier${owedSupplierCount === 1 ? "" : "s"}`
              : totalOwed == null
                ? "Adding up bills…"
                : "Nothing to pay"}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="bg-[color-mix(in_srgb,var(--order-ink,#121A16)_4%,white)] px-3 py-2.5">
            <p className="text-[12px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
              Bills due this week
            </p>
            <p className="mt-1 text-[1.25rem] font-semibold tabular-nums text-[var(--order-ink,#121A16)]">
              {totalOwed == null ? "—" : dueThisWeek}
            </p>
          </div>
          <div className="bg-[color-mix(in_srgb,var(--order-ink,#121A16)_4%,white)] px-3 py-2.5">
            <p className="text-[12px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
              Suppliers
            </p>
            <p className="mt-1 text-[1.25rem] font-semibold tabular-nums text-[var(--order-ink,#121A16)]">
              {totalCount}
            </p>
          </div>
        </div>

        <p className="text-[13px] leading-relaxed text-[color-mix(in_srgb,var(--order-ink,#121A16)_72%,transparent)]">
          {next}
        </p>
      </div>
    </div>
  );
}
