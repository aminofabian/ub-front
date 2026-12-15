"use client";

import { PackagePlus, Plus } from "lucide-react";

import { useSessionBranch } from "@/hooks/use-session-scope";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { HAIRLINE, supBtnPrimary } from "./supplier-ui-tokens";

export function SupplierPageHeader({
  canWrite,
  canOpenNewSupply,
  listLoadingInitial,
  totalCount,
  onNewSupplier,
  onNewSupply,
}: {
  canWrite: boolean;
  canOpenNewSupply: boolean;
  listLoadingInitial: boolean;
  totalCount?: number;
  onNewSupplier: () => void;
  onNewSupply: () => void;
}) {
  const { branchName } = useSessionBranch();
  const countLabel =
    totalCount != null && totalCount > 0
      ? `${totalCount.toLocaleString()} supplier${totalCount === 1 ? "" : "s"}`
      : null;
  const subtitle = [branchName, countLabel].filter(Boolean).join(" · ");

  return (
    <header
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b bg-white px-3 py-3",
        HAIRLINE,
      )}
    >
      <div className="min-w-0 flex-1">
        <h1 className="text-[15px] font-semibold tracking-[-0.02em] text-[var(--order-ink,#121A16)]">
          Suppliers
        </h1>
        {subtitle ? (
          <p className="mt-0.5 text-[12px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
            {subtitle}
          </p>
        ) : null}
      </div>

      {canWrite || canOpenNewSupply ? (
        <div className="flex shrink-0 items-center gap-2">
          {canOpenNewSupply ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-9 gap-1.5 rounded-[2px] px-3 text-[13px] font-semibold shadow-none"
              onClick={onNewSupply}
            >
              <PackagePlus className="size-3.5" aria-hidden />
              Record delivery
            </Button>
          ) : null}
          {canWrite ? (
            <Button
              type="button"
              size="sm"
              className={cn(supBtnPrimary, "h-9 px-3 text-[13px]")}
              disabled={listLoadingInitial}
              onClick={onNewSupplier}
            >
              <Plus className="size-3.5" aria-hidden />
              New supplier
            </Button>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}
