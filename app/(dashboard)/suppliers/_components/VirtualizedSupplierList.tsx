"use client";

import { useEffect, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { BookUser, Loader2, Pencil, Trash2 } from "lucide-react";

import { SupplierDisplayName } from "@/components/suppliers/supplier-display-name";
import type { SupplierRecord } from "@/lib/api";
import {
  displaySupplierName,
  isSystemUnassignedSupplier,
} from "@/lib/supplier-display";
import { presentSupplierName, supplierCategoryLabel } from "@/lib/supplier-roster";
import { cn, formatMoney } from "@/lib/utils";

import { Button } from "@/components/ui/button";

import { SupEmptyState, SupLoadingBlock } from "./supplier-layout-primitives";
import {
  HAIRLINE,
  supDirectoryShell,
  supDirectoryToolbar,
} from "./supplier-ui-tokens";

const ROW_PX_DEFAULT = 52;
const ROW_PX_COMPACT = 48;

export type VirtualizedSupplierListProps = {
  rows: SupplierRecord[];
  selectedId: string | null;
  totalLoaded: number;
  totalElements: number;
  onRowClick: (id: string) => void;
  onEdit?: (id: string) => void;
  onDelete?: (row: SupplierRecord) => void;
  canWrite?: boolean;
  deletingId?: string | null;
  loadingInitial: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  onLoadMore: () => void;
  compact?: boolean;
  currency?: string;
  /** Open balance by supplier id. Null while that figure is still loading. */
  owedById?: ReadonlyMap<string, number> | null;
  /** When set, an owed balance can be marked paid from the row. */
  canPay?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
};

/**
 * The directory: one calm row per supplier. Status is a dot (and a word only
 * when it is not "active"), wallet credit shows when there is some, and the
 * edit/delete shortcuts appear on hover on pointer devices — on touch, the
 * same actions live on the supplier's profile.
 */
export function VirtualizedSupplierList({
  rows,
  selectedId,
  totalLoaded: _totalLoaded,
  totalElements: _totalElements,
  onRowClick,
  onEdit,
  onDelete,
  canWrite = false,
  deletingId = null,
  loadingInitial,
  loadingMore,
  hasMore,
  onLoadMore,
  compact = false,
  currency = "KES",
  owedById = null,
  canPay = false,
  emptyTitle = "No suppliers match",
  emptyDescription = "Try a different name, or show everyone.",
}: VirtualizedSupplierListProps) {
  const parentRef = useRef<HTMLDivElement>(null);
  const rowPx = compact ? ROW_PX_COMPACT : ROW_PX_DEFAULT;
  const showActions = canWrite && Boolean(onEdit || onDelete);

  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual list
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => rowPx,
    overscan: 16,
  });

  useEffect(() => {
    const el = parentRef.current;
    if (!el) return;
    const onScroll = () => {
      const { scrollTop, scrollHeight, clientHeight } = el;
      if (
        scrollHeight - scrollTop - clientHeight < 240 &&
        hasMore &&
        !loadingMore
      ) {
        onLoadMore();
      }
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [hasMore, loadingMore, onLoadMore, rows.length]);

  return (
    <div className={cn(supDirectoryShell, "min-h-0 flex-1")}>
      <div
        className={cn(
          supDirectoryToolbar,
          "grid grid-cols-[minmax(0,1fr)_5.5rem] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_6rem_5.5rem]",
        )}
      >
        <span className="text-[11px] font-semibold text-muted-foreground">
          Supplier
        </span>
        <span className="hidden w-24 shrink-0 text-[11px] font-semibold text-muted-foreground sm:block">
          Category
        </span>
        <span className="w-24 shrink-0 text-right text-[11px] font-semibold text-muted-foreground">
          Owed
        </span>
      </div>

      <div
        ref={parentRef}
        className={cn(
          "min-h-0 flex-1 overflow-y-auto overscroll-contain",
          compact
            ? "xl:min-h-[8rem]"
            : "max-lg:max-h-[calc(100dvh-13.5rem)] xl:min-h-[12rem]",
        )}
        tabIndex={-1}
        role="listbox"
        aria-label="Supplier list"
      >
        {loadingInitial && rows.length === 0 ? (
          <SupLoadingBlock label="Loading suppliers…" className="py-8" />
        ) : rows.length === 0 ? (
          <SupEmptyState
            icon={BookUser}
            title={emptyTitle}
            description={emptyDescription}
            className="m-0 border-0 bg-transparent"
          />
        ) : (
          <div
            className="relative w-full min-w-0"
            style={{ height: virtualizer.getTotalSize() }}
          >
            {virtualizer.getVirtualItems().map((vi) => {
              const row = rows[vi.index];
              const active = selectedId === row.id;
              const isSystem = isSystemUnassignedSupplier({
                code: row.code,
                name: row.name,
              });
              const displayName = displaySupplierName({
                name: row.name,
                code: row.code,
              });
              const presented = presentSupplierName(row.name);
              const phone = row.payoutPhone?.trim() || presented.embeddedPhone;
              const category = supplierCategoryLabel(row.supplierType);
              const owed = owedById?.get(row.id) ?? null;
              return (
                <div
                  key={row.id}
                  role="option"
                  tabIndex={0}
                  data-index={vi.index}
                  ref={virtualizer.measureElement}
                  aria-label={`Supplier ${displayName}`}
                  aria-selected={active}
                  className={cn(
                    "group absolute left-0 top-0 grid w-full min-w-0 cursor-pointer grid-cols-[minmax(0,1fr)_5.5rem] items-center gap-2 border-b px-2.5 text-left sm:grid-cols-[minmax(0,1fr)_6rem_5.5rem]",
                    HAIRLINE,
                    compact
                      ? "min-h-12 py-1.5 text-[13px]"
                      : "min-h-12 py-1.5 text-[13px]",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color-mix(in_srgb,var(--pos-primary,#0f766e)_25%,transparent)]",
                    active
                      ? "bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_7%,white)] shadow-[inset_2px_0_0_0_var(--pos-primary,#0f766e)]"
                      : "hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_2.5%,white)]",
                  )}
                  style={{ transform: `translateY(${vi.start}px)` }}
                  onClick={() => onRowClick(row.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onRowClick(row.id);
                    }
                  }}
                >
                  <span className="min-w-0">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span
                        className={cn(
                          "min-w-0 truncate font-medium",
                          active
                            ? "text-[var(--pos-primary,#0f766e)]"
                            : "text-foreground",
                        )}
                      >
                        <SupplierDisplayName
                          name={presented.name}
                          code={row.code}
                          className="truncate"
                        />
                      </span>
                      {row.status !== "active" ? (
                        <span
                          className={cn(
                            "shrink-0 rounded-full border px-1.5 py-px text-[10px] font-semibold capitalize",
                            row.status === "blocked"
                              ? "border-[#9a2e16]/30 text-[#9a2e16]"
                              : "border-[color-mix(in_srgb,var(--order-ink,#15231f)_16%,transparent)] text-muted-foreground",
                          )}
                        >
                          {row.status}
                        </span>
                      ) : null}
                    </span>
                    {phone ? (
                      <span className="block truncate text-[11px] tabular-nums text-muted-foreground">
                        {phone}
                      </span>
                    ) : null}
                  </span>
                  <span className="hidden truncate text-[12px] text-muted-foreground sm:block">
                    {category ?? "—"}
                  </span>
                  <span className="flex min-w-0 flex-col items-end">
                    <span className="max-w-full truncate text-right text-[12px] font-medium tabular-nums text-foreground">
                      {owedById == null
                        ? "—"
                        : owed != null && owed > 0.009
                          ? formatMoney(owed, currency)
                          : "Settled"}
                    </span>
                    {canPay && owed != null && owed > 0.009 ? (
                      <button
                        type="button"
                        className="text-[11px] font-semibold text-[var(--pos-primary,#1D4B3B)] underline-offset-2 hover:underline"
                        onClick={(event) => {
                          event.stopPropagation();
                          onRowClick(row.id);
                        }}
                      >
                        Pay
                      </button>
                    ) : null}
                  </span>
                  {showActions ? (
                    <span
                      className="absolute right-1 top-1/2 hidden -translate-y-1/2 items-center gap-0.5 bg-inherit opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover:opacity-100 pointer-fine:flex"
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      {onEdit ? (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="size-6 rounded-xl text-muted-foreground hover:text-foreground"
                          aria-label={`Edit ${displayName}`}
                          onClick={() => onEdit(row.id)}
                        >
                          <Pencil className="size-3" aria-hidden />
                        </Button>
                      ) : null}
                      {onDelete && !isSystem ? (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="size-6 rounded-xl text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          aria-label={`Delete ${displayName}`}
                          disabled={deletingId === row.id}
                          onClick={() => onDelete(row)}
                        >
                          <Trash2 className="size-3" aria-hidden />
                        </Button>
                      ) : null}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
        {loadingMore ? (
          <div className="sticky bottom-0 flex items-center justify-center gap-1.5 border-t border-border bg-background/95 py-1.5 text-[11px] font-medium text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
            Loading more…
          </div>
        ) : null}
      </div>
    </div>
  );
}
