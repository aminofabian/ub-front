"use client";

import Link from "next/link";

import { APP_ROUTES } from "@/lib/config";
import { cn, formatMoney } from "@/lib/utils";

/**
 * The right-hand pane before a supplier is picked. A short account of what
 * is owed, then the three things this screen is for.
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
            You owe suppliers
          </p>
          <p className="mt-1 text-[1.7rem] font-semibold tracking-[-0.03em] text-[var(--order-ink,#121A16)] tabular-nums">
            {totalOwed == null ? "—" : formatMoney(totalOwed, currency)}
          </p>
          <p className="mt-1 text-[12px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
            {owedSupplierCount > 0
              ? `Across ${owedSupplierCount} supplier${owedSupplierCount === 1 ? "" : "s"}`
              : totalOwed == null
                ? "Checking open bills…"
                : "Nothing outstanding"}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="bg-[color-mix(in_srgb,var(--order-ink,#121A16)_4%,white)] px-3 py-2.5">
            <p className="text-[12px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
              Due this week
            </p>
            <p className="mt-1 text-[1.25rem] font-semibold tabular-nums text-[var(--order-ink,#121A16)]">
              {totalOwed == null ? "—" : dueThisWeek}
            </p>
          </div>
          <div className="bg-[color-mix(in_srgb,var(--order-ink,#121A16)_4%,white)] px-3 py-2.5">
            <p className="text-[12px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
              In the directory
            </p>
            <p className="mt-1 text-[1.25rem] font-semibold tabular-nums text-[var(--order-ink,#121A16)]">
              {totalCount}
            </p>
          </div>
        </div>

        <div>
          <h2 className="text-[13px] font-semibold text-[var(--order-ink,#121A16)]">
            Next steps
          </h2>
          <ol className="mt-2 space-y-1.5 text-[13px] leading-relaxed text-[color-mix(in_srgb,var(--order-ink,#121A16)_72%,transparent)]">
            <li>1. Pick a supplier from the list</li>
            <li>2. Create an order or record a delivery</li>
            <li>
              3.{" "}
              <Link
                href={APP_ROUTES.purchasingApAging}
                className="font-semibold text-[var(--pos-primary,#1D4B3B)] underline-offset-2 hover:underline"
              >
                Settle the bill
              </Link>{" "}
              when it is due
            </li>
          </ol>
        </div>
      </div>
    </div>
  );
}
