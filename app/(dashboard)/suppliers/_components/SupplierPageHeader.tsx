"use client";

import { useSessionBranch } from "@/hooks/use-session-scope";
import { cn } from "@/lib/utils";

import { SupplierDeskActions } from "./supplier-desk-actions";
import { HAIRLINE } from "./supplier-ui-tokens";

export function SupplierPageHeader({
  canWrite,
  canOpenNewSupply,
  canOrder,
  canGenerateOrder = false,
  listLoadingInitial: _listLoadingInitial,
  totalCount,
  supplierId,
  onGenerateOrder,
  onNewSupplier,
  onNewSupply,
}: {
  canWrite: boolean;
  canOpenNewSupply: boolean;
  canOrder: boolean;
  canGenerateOrder?: boolean;
  listLoadingInitial: boolean;
  totalCount?: number;
  supplierId?: string | null;
  onGenerateOrder?: () => void;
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

      <SupplierDeskActions
        className="w-full overflow-hidden rounded-[2px] border lg:hidden"
        canOrder={canOrder}
        canGenerateOrder={canGenerateOrder}
        canSupply={canOpenNewSupply}
        canCreate={canWrite}
        supplierId={supplierId}
        onGenerateOrder={onGenerateOrder}
        onSupply={onNewSupply}
        onCreate={onNewSupplier}
      />
    </header>
  );
}
