"use client";

import Image from "next/image";

import { CashierDottedLeader } from "@/components/cashier/cashier-currency-inline";
import { SupplierDisplayName } from "@/components/suppliers/supplier-display-name";
import { cn } from "@/lib/utils";

import { nsdBorder, nsdKicker } from "./new-supply-drawer-ui";
import { formatSupplyMoneyCompact } from "./supplies-shared";

export type SupplySlipLine = {
  key: string;
  label: string;
  thumbUrl: string | null;
  qtyLabel: string;
  unitLabel: string;
  totalLabel: string;
  ready: boolean;
  expiryLabel: string | null;
};

function SlipThumb({ src, label }: { src: string | null; label: string }) {
  const initial = (label.trim().slice(0, 1) || "?").toUpperCase();
  return (
    <span className="relative flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-l-[2px] rounded-r-full border border-border bg-muted/30">
      {src ? (
        <Image
          src={src}
          alt=""
          fill
          sizes="32px"
          unoptimized
          className="object-contain p-0.5"
        />
      ) : (
        <span className="text-[12px] font-semibold text-primary" aria-hidden>
          {initial}
        </span>
      )}
    </span>
  );
}

export function SupplyDrawerSummaryPanel({
  supplierName,
  branchName,
  lines,
  lineStats,
  estimatedProfit,
  extrasTotal,
  canPost,
  currency = "KES",
  onEditExtras,
  onOpenLine,
  className,
}: {
  supplierName: string | null;
  branchName: string;
  lines: SupplySlipLine[];
  lineStats: { totalRows: number; withQty: number; valid: number };
  estimatedProfit: { cost: number; revenue: number; profit: number };
  extrasTotal: number;
  canPost: boolean;
  currency?: string;
  onEditExtras?: () => void;
  onOpenLine?: (key: string) => void;
  className?: string;
}) {
  const payableTotal = estimatedProfit.cost + extrasTotal;
  const netProfit = estimatedProfit.profit - extrasTotal;
  const marginPct =
    estimatedProfit.revenue > 0
      ? Math.round((netProfit / estimatedProfit.revenue) * 100)
      : 0;
  const money = (n: number) => formatSupplyMoneyCompact(n, currency);

  return (
    <aside
      className={cn(
        "flex min-h-0 flex-col overflow-hidden rounded-none bg-card",
        nsdBorder,
        className,
      )}
    >
      <div className="shrink-0 border-b border-border bg-[#e8eef5] px-2.5 py-1.5 dark:bg-muted/40">
        <div className="flex items-baseline justify-between gap-2">
          <p className={nsdKicker}>This delivery</p>
          <p className="font-mono text-[10px] tabular-nums text-muted-foreground">
            {lines.length}
            {lineStats.valid > 0 ? ` · ${lineStats.valid} ready` : ""}
          </p>
        </div>
        <p className="truncate text-[11px] font-semibold text-foreground">
          <SupplierDisplayName name={supplierName ?? null} fallback="No supplier" />
          {branchName ? (
            <span className="font-normal text-muted-foreground"> · {branchName}</span>
          ) : null}
        </p>
      </div>

      <ul className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-1.5 py-1">
        {lines.length === 0 ? (
          <li className="px-2 py-6 text-center text-[11px] leading-snug text-muted-foreground">
            Type a quantity on a product. It shows up here.
          </li>
        ) : (
          lines.map((line) => (
            <li key={line.key}>
              <button
                type="button"
                className={cn(
                  "flex w-full items-center gap-1.5 px-1 py-1.5 text-left",
                  "hover:bg-primary/[0.05]",
                  line.ready && "bg-primary/[0.04]",
                )}
                onClick={() => onOpenLine?.(line.key)}
              >
                <SlipThumb src={line.thumbUrl} label={line.label} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-semibold leading-tight text-foreground">
                    {line.label}
                  </span>
                  <span className="mt-0.5 flex items-end gap-1 text-[10px] tabular-nums text-muted-foreground">
                    <span className="shrink-0">
                      {line.unitLabel} × {line.qtyLabel}
                    </span>
                    <CashierDottedLeader />
                    <span className="shrink-0 font-mono text-[11px] font-medium text-foreground">
                      {line.totalLabel}
                    </span>
                  </span>
                  {line.expiryLabel ? (
                    <span className="mt-0.5 block truncate text-[10px] text-muted-foreground">
                      Exp {line.expiryLabel}
                    </span>
                  ) : null}
                </span>
              </button>
            </li>
          ))
        )}
      </ul>

      <div className="shrink-0 border-t border-border">
        <div className="grid grid-cols-3 divide-x divide-border">
          <div className="px-2 py-1.5">
            <p className="text-[8px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
              Payable
            </p>
            <p className="font-mono text-[11px] font-semibold tabular-nums">
              {money(payableTotal)}
            </p>
          </div>
          <div className="px-2 py-1.5">
            <p className="text-[8px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
              Sell
            </p>
            <p className="font-mono text-[11px] font-semibold tabular-nums text-primary">
              {money(estimatedProfit.revenue)}
            </p>
          </div>
          <div className="px-2 py-1.5">
            <p className="text-[8px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
              Margin
            </p>
            <p
              className={cn(
                "font-mono text-[11px] font-semibold tabular-nums",
                netProfit >= 0 ? "text-primary" : "text-red-600 dark:text-red-400",
              )}
            >
              {marginPct}%
            </p>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-border px-2 py-1">
          {onEditExtras ? (
            <button
              type="button"
              className="text-[10px] font-medium text-primary underline-offset-2 hover:underline"
              onClick={onEditExtras}
            >
              {extrasTotal > 0 ? "Edit extra costs" : "Add extra costs"}
            </button>
          ) : (
            <span className="text-[10px] text-muted-foreground">Extras</span>
          )}
          <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
            {money(extrasTotal)}
          </span>
        </div>
        <p
          className={cn(
            "border-t px-2 py-1 text-[10px] leading-snug",
            canPost
              ? "border-primary/30 bg-primary/10 text-foreground"
              : "border-border text-muted-foreground",
          )}
        >
          {canPost
            ? "Ready to add this delivery to stock."
            : "Enter qty and cost on at least one line."}
        </p>
      </div>
    </aside>
  );
}
