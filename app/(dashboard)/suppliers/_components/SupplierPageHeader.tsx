"use client";

import Link from "next/link";
import { BookOpen, ClipboardCheck, PackagePlus, Plus, Truck } from "lucide-react";

import { ActiveScopeSubtitle } from "@/components/active-scope-subtitle";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { SupplierGuideDrawer } from "./SupplierGuideDrawer";
import { HAIRLINE, supBtnPrimary } from "./supplier-ui-tokens";

export function SupplierPageHeader({
  canWrite,
  canOpenNewSupply,
  listLoadingInitial,
  totalCount,
  onNewSupplier,
  onNewSupply,
  receiveTillHref,
}: {
  canWrite: boolean;
  canOpenNewSupply: boolean;
  listLoadingInitial: boolean;
  totalCount?: number;
  receiveTillHref?: string | null;
  onNewSupplier: () => void;
  onNewSupply: () => void;
}) {
  return (
    <header
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 rounded-2xl border bg-white px-2.5 py-1.5 sm:px-3",
        HAIRLINE,
      )}
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-0.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-xl bg-[#e6f4f0] text-[#0f766e]">
            <Truck className="size-3.5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h1
              className="hidden truncate text-[1.3rem] font-normal leading-[1.05] tracking-[-0.01em] text-[var(--op-ink)] sm:block"
              style={{
                fontFamily:
                  'var(--font-cormorant), Georgia, "Times New Roman", serif',
              }}
            >
              Suppliers
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground">
              <ActiveScopeSubtitle className="text-[11px]" />
              {totalCount != null && totalCount > 0 ? (
                <p>
                  <span className="tabular-nums font-semibold text-foreground">
                    {totalCount.toLocaleString()}
                  </span>{" "}
                  suppliers
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {(canWrite || canOpenNewSupply) && (
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <SupplierGuideDrawer
            trigger={
              <button
                type="button"
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_4%,white)] hover:text-foreground"
                title="The complete supplier flow — summary + full guide"
                aria-label="Supplier guide"
              >
                <BookOpen className="size-3.5" aria-hidden />
              </button>
            }
          />
          {canOpenNewSupply && receiveTillHref ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-1 rounded-xl px-2.5 text-[12px] font-medium shadow-none"
              asChild
            >
              <Link
                href={receiveTillHref}
                title="Full-screen receiving for the selected supplier"
              >
                <ClipboardCheck className="size-3.5" aria-hidden />
                Receiving screen
              </Link>
            </Button>
          ) : null}
          {canOpenNewSupply ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-1 rounded-xl px-2.5 text-[12px] font-medium shadow-none"
              onClick={onNewSupply}
              title="Records what arrived straight into stock — no purchase order needed."
            >
              <PackagePlus className="size-3.5" aria-hidden />
              Record supplies directly
            </Button>
          ) : null}
          {canWrite ? (
            <Button
              type="button"
              size="sm"
              className={cn(supBtnPrimary, "h-8 px-2.5 text-[12px]")}
              disabled={listLoadingInitial}
              onClick={onNewSupplier}
            >
              <Plus className="size-3.5" aria-hidden />
              New supplier
            </Button>
          ) : null}
        </div>
      )}
    </header>
  );
}
