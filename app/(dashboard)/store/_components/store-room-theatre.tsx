"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Link2,
  Link2Off,
  Loader2,
  Package,
  PackageSearch,
  Scale,
  ScanLine,
  Search,
  ShieldCheck,
  Trash2,
} from "lucide-react";

import {
  dashboardHintClass,
  dashboardInputClass,
} from "@/components/dashboard-page-ui";
import { Button } from "@/components/ui/button";
import { FormDrawer } from "@/components/form-drawer";
import { useMediaLg } from "@/hooks/use-media-lg";
import { APP_ROUTES } from "@/lib/config";
import { formatMoney, resolveCurrencyCode } from "@/lib/money";
import type { StoreItemRecord } from "@/lib/api";
import { cn } from "@/lib/utils";

import { storeItemCount } from "../_lib/store-item-count";
import {
  catalogNativePack,
  packBreakdownLabel,
  packStockEach,
  type StorePackCatalog,
} from "../_lib/store-item-pack";
import { StoreRoomActivity } from "./store-room-activity";
import { StoreRoomFocus } from "./store-room-focus";
import { StoreRoomPulse } from "./store-room-pulse";

function LiveDot() {
  return (
    <span
      className="inline-block size-1.5 shrink-0 bg-[var(--pos-primary,#0f766e)]"
      aria-hidden
    />
  );
}

function formatQuantity(value: number | string | null): string {
  if (value == null || value === "") return "—";
  const n = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(n)) return String(value);
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

export type StoreInspectDraft = {
  name: string;
  barcode: string;
  quantity: string;
  expiryDate: string;
  buyingPrice: string;
};

export function StoreRoomTheatre({
  connected,
  canWrite,
  canDecide,
  requireSeparateApprover,
  currentUserId,
  branchId,
  currency,
  settingsBanner,
  query,
  onQueryChange,
  onlyUnlinked,
  onToggleUnlinked,
  unlinkedCount,
  filtered,
  rows,
  rowsTotal,
  selectedId,
  selectedRow,
  maxCount,
  onSelect,
  onClearSelection,
  mobileShowDetail,
  mobileDetailTab,
  onMobileDetailTab,
  activityToken,
  onPutIn,
  onInheritOrder,
  onRecorded,
  onTakeOut,
  onCount,
  onLink,
  onUnlink,
  rowBusyId,
  draft,
  onDraftChange,
  packCatalog,
  editBusy,
  onSave,
  onDelete,
  onAddCustom,
  onAdd,
  onScan,
}: {
  connected: boolean;
  canWrite: boolean;
  canDecide: boolean;
  /** Nobody may approve a take-out they raised themselves. */
  requireSeparateApprover: boolean;
  /** The signed-in user, so the history can tell "mine" from someone else's. */
  currentUserId: string | null;
  /** The store room being shown — its rows and activity are branch-scoped. */
  branchId: string;
  currency: string;
  settingsBanner: ReactNode;
  query: string;
  onQueryChange: (value: string) => void;
  onlyUnlinked: boolean;
  onToggleUnlinked: () => void;
  unlinkedCount: number;
  filtered: StoreItemRecord[];
  /** Full room register — used for the pulse board when nothing is selected. */
  rows: StoreItemRecord[];
  rowsTotal: number;
  selectedId: string | null;
  selectedRow: StoreItemRecord | null;
  maxCount: number;
  onSelect: (row: StoreItemRecord) => void;
  onClearSelection: () => void;
  mobileShowDetail: boolean;
  mobileDetailTab: "history" | "edit";
  onMobileDetailTab: (tab: "history" | "edit") => void;
  activityToken: number;
  onPutIn: (row?: StoreItemRecord | null) => void;
  onInheritOrder?: () => void;
  onRecorded: () => void;
  onTakeOut: (row: StoreItemRecord) => void;
  onCount: () => void;
  onLink: (row: StoreItemRecord) => void;
  onUnlink: (row: StoreItemRecord) => void;
  rowBusyId: string | null;
  draft: StoreInspectDraft;
  onDraftChange: (draft: StoreInspectDraft) => void;
  packCatalog: StorePackCatalog | null;
  editBusy: boolean;
  onSave: () => void;
  onDelete: (row: StoreItemRecord) => void;
  onAddCustom?: () => void;
  onAdd?: () => void;
  onScan?: () => void;
}) {
  const mobileDetailOpen = mobileShowDetail && !!selectedRow;
  const isLg = useMediaLg();
  const [dockRoot, setDockRoot] = useState<HTMLDivElement | null>(null);

  const roster = (opts?: { fill?: boolean; denser?: boolean }) => {
    const fill = opts?.fill ?? false;
    const denser = opts?.denser ?? false;
    return (
    <div
      className={cn(
        "flex min-h-0 flex-col",
        fill ? "h-full bg-transparent" : denser ? "bg-white" : "bg-transparent",
      )}
    >
      <div
        className={cn(
          "shrink-0 py-2",
          denser
            ? "border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] px-2.5 sm:px-3"
            : "px-0",
          fill
            ? "bg-transparent"
            : denser
              ? "sticky top-0 z-[1] bg-white"
              : "bg-transparent",
        )}
      >
        <div className="flex items-center gap-2">
          <label className="relative min-w-0 flex-1">
            <Search
              className={cn(
                "pointer-events-none absolute top-1/2 -translate-y-1/2 text-[#98a2b3]",
                denser ? "left-2 size-3.5" : "left-3.5 size-4",
              )}
              aria-hidden
            />
            <input
              className={cn(
                dashboardInputClass(),
                denser
                  ? "h-9 pl-7 text-[13px] lg:h-8 lg:text-[12px]"
                  : "h-12 rounded-2xl bg-white pl-10 text-base ring-1 ring-black/[0.06]",
              )}
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder={denser ? "Search name or barcode…" : "Search this store room"}
              aria-label="Search store items"
            />
          </label>
          {!denser && onScan ? (
            <button
              type="button"
              onClick={onScan}
              className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-white text-[#0f766e] ring-1 ring-black/[0.06] active:scale-[0.97]"
              aria-label="Scan a barcode"
            >
              <ScanLine className="size-5" aria-hidden />
            </button>
          ) : null}
          {denser && connected && unlinkedCount > 0 ? (
            <button
              type="button"
              onClick={onToggleUnlinked}
              aria-pressed={onlyUnlinked}
              title="Show unlinked only"
              className={cn(
                "inline-flex h-9 shrink-0 items-center gap-1 border px-2 text-[11px] font-semibold lg:h-8 lg:px-1.5",
                onlyUnlinked
                  ? "border-[var(--pos-primary,#0f766e)] bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_8%,white)] text-[var(--pos-primary,#0f766e)]"
                  : "border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] text-muted-foreground",
              )}
            >
              <Link2Off className="size-3.5" aria-hidden />
              {unlinkedCount}
            </button>
          ) : null}
        </div>
        {denser ? (
          <p className={cn(dashboardHintClass(), "mt-1 tabular-nums")}>
            {filtered.length}
            {query.trim() || onlyUnlinked ? ` of ${rowsTotal}` : ""} item
            {filtered.length !== 1 ? "s" : ""}
          </p>
        ) : (
          <div className="mt-2 flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => {
                if (onlyUnlinked) onToggleUnlinked();
              }}
              className={cn(
                "inline-flex h-11 shrink-0 items-center rounded-full px-3.5 text-[13px] font-semibold active:scale-[0.98]",
                !onlyUnlinked
                  ? "bg-[#0f766e] text-white"
                  : "bg-white text-[#475467] ring-1 ring-black/[0.06]",
              )}
            >
              All
            </button>
            {connected && unlinkedCount > 0 ? (
              <button
                type="button"
                onClick={onToggleUnlinked}
                aria-pressed={onlyUnlinked}
                className={cn(
                  "inline-flex h-11 shrink-0 items-center rounded-full px-3.5 text-[13px] font-semibold tabular-nums active:scale-[0.98]",
                  onlyUnlinked
                    ? "bg-[#0f766e] text-white"
                    : "bg-white text-[#475467] ring-1 ring-black/[0.06]",
                )}
              >
                Unlinked · {unlinkedCount}
              </button>
            ) : null}
            {onInheritOrder ? (
              <button
                type="button"
                onClick={onInheritOrder}
                className="inline-flex h-11 shrink-0 items-center rounded-full bg-white px-3.5 text-[13px] font-semibold text-[#475467] ring-1 ring-black/[0.06] active:scale-[0.98]"
              >
                Delivery
              </button>
            ) : null}
            {onAdd ? (
              <button
                type="button"
                onClick={onAdd}
                className="inline-flex h-11 shrink-0 items-center rounded-full bg-white px-3.5 text-[13px] font-semibold text-[#0f766e] ring-1 ring-black/[0.06] active:scale-[0.98]"
              >
                Add
              </button>
            ) : null}
          </div>
        )}
      </div>

      <div
        className={cn(
          "min-h-0",
          fill ? "flex-1 overflow-y-auto overscroll-contain" : null,
        )}
      >
        {rowsTotal === 0 ? (
          <div className="px-3 py-10 text-center">
            {connected ? (
              <PackageSearch
                className="mx-auto size-7 text-muted-foreground/60"
                aria-hidden
              />
            ) : (
              <Package
                className="mx-auto size-7 text-muted-foreground/60"
                aria-hidden
              />
            )}
            <p className="mt-2 text-[14px] font-semibold text-foreground">
              {connected ? "Nothing to follow yet" : "No store items yet"}
            </p>
            <p className={cn(dashboardHintClass(), "mx-auto mt-1 max-w-[16rem]")}>
              {connected
                ? "Add products to watch. Counts follow stock."
                : "Add what is in the back without touching till stock."}
            </p>
            {!denser && onAdd ? (
              <button
                type="button"
                onClick={onAdd}
                className="mx-auto mt-4 inline-flex h-11 items-center rounded-full bg-[#0f766e] px-4 text-[14px] font-semibold text-white active:scale-[0.98]"
              >
                {connected ? "Add product" : "Add item"}
              </button>
            ) : null}
          </div>
        ) : filtered.length === 0 ? (
          <p className={cn(dashboardHintClass(), "px-3 py-8 text-center")}>
            {onlyUnlinked
              ? "Everything on the list is linked."
              : `No items match “${query.trim()}”.`}
          </p>
        ) : (
          <ul
            className={cn(
              denser
                ? "divide-y divide-[color-mix(in_srgb,var(--order-ink,#15231f)_8%,transparent)]"
                : "flex flex-col gap-2.5 py-3",
            )}
          >
            {filtered.map((row) => {
              const count = storeItemCount(row, connected);
              const active = selectedId === row.id;
              const fillBar = Math.min(100, Math.round((count / maxCount) * 100));
              const out = count <= 0;
              const unlinked = connected && row.itemId == null;
              return (
                <li key={row.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(row)}
                    className={cn(
                      "relative flex w-full items-center text-left transition-colors",
                      denser
                        ? "gap-2.5 px-2.5 py-2 sm:px-3"
                        : "gap-3 rounded-2xl bg-white p-3 shadow-[0_1px_2px_rgba(16,24,40,0.05)] ring-1 ring-black/[0.06] active:scale-[0.99]",
                      denser &&
                        (active
                          ? "bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_8%,white)]"
                          : "active:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_4%,white)] hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_2.5%,white)]"),
                    )}
                  >
                    <span
                      className={cn(
                        "grid shrink-0 place-items-center",
                        denser
                          ? "size-7 border text-[10px] font-bold uppercase tracking-wide"
                          : "size-12 rounded-2xl bg-[#e7f3ee] text-[#0f766e]",
                        denser &&
                          (active
                            ? "border-[var(--pos-primary,#0f766e)] bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_12%,white)] text-[var(--pos-primary,#0f766e)]"
                            : "border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] text-muted-foreground"),
                      )}
                      aria-hidden
                    >
                      {denser ? (
                        row.name.slice(0, 1)
                      ) : (
                        <Package className="size-5" strokeWidth={1.75} />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p
                        className={cn(
                          "truncate font-semibold tracking-[-0.02em] text-[#15231f]",
                          denser ? "text-[12.5px]" : "text-[15px]",
                        )}
                      >
                        {row.name}
                      </p>
                      {denser ? (
                        <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                          {row.barcode || "No barcode"}
                          {connected && row.itemId
                            ? ` · ${row.inventoryItemName ?? "Linked"}`
                            : connected
                              ? " · Unlinked"
                              : ""}
                        </p>
                      ) : (
                        <p
                          className={cn(
                            "mt-0.5 truncate text-[13px] font-medium",
                            out
                              ? "text-[#c2414a]"
                              : unlinked
                                ? "text-[#c2410c]"
                                : "text-[#667085]",
                          )}
                        >
                          {out
                            ? "Out of stock"
                            : unlinked
                              ? "Unlinked"
                              : row.barcode || "On hand"}
                        </p>
                      )}
                      {denser ? (
                        <div className="mt-1.5 h-0.5 w-full bg-[color-mix(in_srgb,var(--order-ink,#15231f)_8%,transparent)]">
                          <div
                            className={cn(
                              "h-full",
                              connected && row.itemId
                                ? "bg-[var(--pos-primary,#0f766e)]"
                                : "bg-[color-mix(in_srgb,var(--order-ink,#15231f)_30%,transparent)]",
                            )}
                            style={{ width: `${fillBar}%` }}
                          />
                        </div>
                      ) : null}
                    </div>
                    <span
                      className={cn(
                        "inline-flex shrink-0 items-center tabular-nums",
                        denser ? "gap-1.5" : "flex-col items-end",
                      )}
                    >
                      {denser && connected && row.itemId ? <LiveDot /> : null}
                      <span
                        className={cn(
                          "font-semibold leading-none tracking-[-0.03em] text-[#15231f]",
                          denser ? "text-[14px]" : "text-[18px]",
                        )}
                      >
                        {formatQuantity(count)}
                      </span>
                      {denser ? null : (
                        <span className="mt-0.5 text-[12px] font-medium text-[#667085]">
                          on hand
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {connected && canWrite && onAddCustom ? (
        <button
          type="button"
          className={cn(
            dashboardHintClass(),
            "shrink-0 border-t border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] px-3 py-2.5 text-left underline-offset-4 hover:text-foreground hover:underline sm:px-3",
          )}
          onClick={onAddCustom}
        >
          Add a back-room line
        </button>
      ) : null}
    </div>
    );
  };

  const room = selectedRow ? (
    <StoreRoomFocus
      key={selectedRow.id}
      row={selectedRow}
      rows={rows}
      connected={connected}
      branchId={branchId}
      currency={currency}
      packCatalog={packCatalog}
      reloadToken={activityToken}
      className="h-full min-h-0"
    />
  ) : (
    <StoreRoomPulse
      rows={rows}
      connected={connected}
      branchId={branchId}
      currency={currency}
      reloadToken={activityToken}
      onPutIn={canWrite ? () => onPutIn() : undefined}
      onInheritOrder={canWrite ? onInheritOrder : undefined}
      onSelect={onSelect}
      onShowUnlinked={
        connected && unlinkedCount > 0
          ? () => {
              if (!onlyUnlinked) onToggleUnlinked();
            }
          : undefined
      }
      className="h-full min-h-0"
    />
  );

  const itemHistory = selectedRow ? (
    <StoreRoomActivity
      reloadToken={activityToken}
      canWrite={canWrite}
      canDecide={canDecide}
      requireSeparateApprover={requireSeparateApprover}
      currentUserId={currentUserId}
      branchId={branchId}
      currency={currency}
      onPutIn={undefined}
      onRecorded={onRecorded}
      focusStoreItemId={selectedRow.id}
      focusLabel={selectedRow.name}
      variant="theatre"
      className="h-full min-h-0"
    />
  ) : null;

  const inspect =
    selectedRow && canWrite ? (
      <InspectPanel
        row={selectedRow}
        connected={connected}
        currency={currency}
        maxCount={maxCount}
        draft={draft}
        onDraftChange={onDraftChange}
        packCatalog={packCatalog}
        busy={editBusy}
        rowBusyId={rowBusyId}
        onSave={onSave}
        onTakeOut={() => onTakeOut(selectedRow)}
        onPutIn={() => onPutIn(selectedRow)}
        onCount={onCount}
        onLink={() => onLink(selectedRow)}
        onUnlink={() => onUnlink(selectedRow)}
        onDelete={() => onDelete(selectedRow)}
      />
    ) : selectedRow ? (
      <div className="flex h-full flex-col bg-white px-4 py-6">
        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
          Details
        </p>
        <h3 className="mt-1 text-lg font-semibold tracking-tight">
          {selectedRow.name}
        </h3>
        <p className={cn(dashboardHintClass(), "mt-2")}>
          You can view this row, but you need write access to edit it.
        </p>
      </div>
    ) : (
      <div className="flex h-full flex-col justify-between bg-white px-4 py-6">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Dossier
          </p>
          <h3
            className="mt-2 text-[1.35rem] font-semibold leading-none tracking-[-0.03em]"
            style={{ fontFamily: "var(--font-heading)" }}
          >
            Pick an item
          </h3>
          <p className={cn(dashboardHintClass(), "mt-3 max-w-[16rem]")}>
            The map in the middle is the room. The list on the left names what is in it.
          </p>
        </div>
      </div>
    );

  return (
    <div className="flex min-h-0 flex-col gap-1.5">
      {settingsBanner}

      {/* Desktop theatre — roster | map | dossier */}
      <div
        className={cn(
          "hidden h-[min(80dvh,52rem)] overflow-hidden border border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] lg:grid",
          "bg-[color-mix(in_srgb,var(--order-ink,#15231f)_4.5%,#f3eee6)]",
          "lg:grid-cols-[minmax(15.5rem,17.5rem)_minmax(0,1fr)_minmax(20rem,23.5rem)]",
        )}
      >
        <div className="flex h-full min-h-0 flex-col border-r border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-[color-mix(in_srgb,var(--order-ink,#15231f)_2%,#faf8f4)]">
          {roster({ fill: true, denser: true })}
        </div>
        <div className="relative flex h-full min-h-0 flex-col overflow-hidden">
          <p
            className="pointer-events-none absolute bottom-3 left-4 z-[1] text-[10px] font-semibold uppercase tracking-[0.16em] text-[color-mix(in_srgb,var(--order-ink,#15231f)_38%,transparent)]"
            aria-hidden
          >
            The store room
          </p>
          {room}
        </div>
        <div
          ref={setDockRoot}
          className="relative flex h-full min-h-0 flex-col overflow-hidden border-l border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white"
        >
          {isLg && selectedRow ? null : inspect}
        </div>
      </div>

      {/* Mobile: cards on the page; tap opens an edit sheet. */}
      <div className="flex min-h-0 flex-col lg:hidden">
        {roster({ fill: false, denser: false })}
      </div>

      <FormDrawer
        open={mobileDetailOpen}
        onOpenChange={(open) => {
          if (!open) onClearSelection();
        }}
        contextLabel="Store item"
        title={selectedRow?.name ?? "Item"}
        description={
          selectedRow
            ? [
                selectedRow.barcode || null,
                `${formatQuantity(storeItemCount(selectedRow, connected))} on hand`,
              ]
                .filter(Boolean)
                .join(" · ")
            : undefined
        }
        headerDensity="compact"
        bodyLayout="fill"
        appearance="sharp"
        docked={isLg}
        dockRoot={dockRoot}
      >
        {selectedRow ? (
          <div
            className={cn(
              "flex min-h-0 flex-col overflow-hidden bg-white",
              isLg
                ? "h-full"
                : "h-[min(82dvh,42rem)] sm:h-auto sm:min-h-0 sm:flex-1",
            )}
          >
            {isLg ? null : (
              <div className="flex shrink-0 gap-px border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] px-2 py-2">
                {(
                  [
                    { id: "edit" as const, label: "Edit" },
                    { id: "history" as const, label: "History" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onMobileDetailTab(tab.id)}
                    className={cn(
                      "h-9 flex-1 text-[13px] font-semibold transition-colors",
                      mobileDetailTab === tab.id
                        ? "bg-[var(--pos-primary,#0f766e)] text-white"
                        : "bg-[color-mix(in_srgb,var(--order-ink,#15231f)_3%,white)] text-muted-foreground active:bg-muted",
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-hidden">
              {!isLg && mobileDetailTab === "history" ? itemHistory : inspect}
            </div>
          </div>
        ) : null}
      </FormDrawer>
    </div>
  );
}

function InspectPanel({
  row,
  connected,
  currency,
  maxCount,
  draft,
  onDraftChange,
  packCatalog,
  busy,
  rowBusyId,
  onSave,
  onTakeOut,
  onPutIn,
  onCount,
  onLink,
  onUnlink,
  onDelete,
}: {
  row: StoreItemRecord;
  connected: boolean;
  currency: string;
  maxCount: number;
  draft: StoreInspectDraft;
  onDraftChange: (draft: StoreInspectDraft) => void;
  packCatalog: StorePackCatalog | null;
  busy: boolean;
  rowBusyId: string | null;
  onSave: () => void;
  onTakeOut: () => void;
  onPutIn: () => void;
  onCount: () => void;
  onLink: () => void;
  onUnlink: () => void;
  onDelete: () => void;
}) {
  const count = storeItemCount(row, connected);
  const fill = Math.min(100, Math.round((count / maxCount) * 100));
  const set = (key: keyof StoreInspectDraft) => (value: string) =>
    onDraftChange({ ...draft, [key]: value });
  const breakdownPack = catalogNativePack(packCatalog);
  const onHandEach = packStockEach(count, packCatalog);
  const onHandBreakdown = packBreakdownLabel(onHandEach, breakdownPack);
  const detailsChanged =
    draft.name !== row.name ||
    draft.barcode !== (row.barcode ?? "") ||
    draft.expiryDate !== (row.expiryDate ?? "") ||
    draft.buyingPrice !==
      (row.buyingPrice == null ? "" : String(row.buyingPrice));

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="shrink-0 border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] px-3 py-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          {connected && row.itemId ? "Following stock" : "On hand"}
        </p>
        <h3
          className="mt-1 truncate text-[1.35rem] font-semibold leading-none tracking-[-0.03em] text-foreground"
          style={{ fontFamily: "var(--font-heading)" }}
        >
          {row.name}
        </h3>
        <p className="mt-1.5 truncate font-mono text-[10px] text-muted-foreground">
          {[
            row.barcode || null,
            row.expiryDate || null,
            row.buyingPrice == null || row.buyingPrice === ""
              ? null
              : formatMoney(row.buyingPrice, resolveCurrencyCode(currency)),
          ]
            .filter(Boolean)
            .join(" · ") || "No barcode · no expiry"}
        </p>
        <div className="mt-3 flex items-end justify-between gap-2">
          <span className="text-[10px] font-medium uppercase tracking-[0.06em] text-muted-foreground">
            Count
          </span>
          <span className="inline-flex items-baseline gap-1 tabular-nums">
            {connected && row.itemId ? <LiveDot /> : null}
            <span className="text-[1.65rem] font-semibold leading-none tracking-[-0.04em] text-foreground">
              {onHandBreakdown
                ? formatQuantity(onHandEach)
                : formatQuantity(count)}
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
              {onHandBreakdown
                ? "each"
                : packCatalog && packCatalog.displayToHolderFactor > 1
                  ? packCatalog.catalogPackUnit
                  : null}
            </span>
          </span>
        </div>
        {onHandBreakdown ? (
          <p className="mt-1 text-right text-[10px] font-medium leading-tight text-muted-foreground">
            {onHandBreakdown}
          </p>
        ) : null}
        <div className="mt-2 flex items-center gap-2">
          <div className="h-1 min-w-0 flex-1 bg-[color-mix(in_srgb,var(--order-ink,#15231f)_8%,transparent)]">
            <div
              className="h-full bg-[var(--pos-primary,#0f766e)] transition-[width] duration-200"
              style={{ width: `${fill}%` }}
            />
          </div>
          <button
            type="button"
            onClick={onCount}
            className="inline-flex h-7 shrink-0 items-center gap-1 text-[11px] font-semibold text-[var(--pos-primary,#0f766e)] underline-offset-2 hover:underline"
          >
            <Scale className="size-3.5" aria-hidden />
            Count what is here
          </button>
        </div>
      </div>

      <form
        className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-2.5 py-2.5 sm:px-3"
        onSubmit={(e) => {
          e.preventDefault();
          onSave();
        }}
      >
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
            Item details
          </p>
          <p className={cn(dashboardHintClass(), "text-right")}>
            Changes here do not change stock
          </p>
        </div>
        <label className="block space-y-0.5">
          <span className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
            Name
          </span>
          <input
            className={cn(dashboardInputClass(), "h-8 text-[13px]")}
            value={draft.name}
            onChange={(e) => set("name")(e.target.value)}
            required
          />
        </label>
        <label className="block space-y-0.5">
          <span className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
            Barcode
          </span>
          <input
            className={cn(dashboardInputClass(), "h-8 text-[13px]")}
            value={draft.barcode}
            onChange={(e) => set("barcode")(e.target.value)}
            placeholder="Optional"
          />
        </label>
        <div className="grid grid-cols-2 gap-1.5">
          <label className="block space-y-0.5">
            <span className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
              Expiry
            </span>
            <input
              className={cn(dashboardInputClass(), "h-8 text-[13px]")}
              type="date"
              value={draft.expiryDate}
              onChange={(e) => set("expiryDate")(e.target.value)}
            />
          </label>
          <label className="block space-y-0.5">
            <span className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
              Buy price
            </span>
            <input
              className={cn(dashboardInputClass(), "h-8 text-[13px]")}
              type="number"
              min={0}
              step="0.01"
              inputMode="decimal"
              value={draft.buyingPrice}
              onChange={(e) => set("buyingPrice")(e.target.value)}
              placeholder="Optional"
            />
          </label>
        </div>
        <Button
          type="submit"
          size="sm"
          variant="secondary"
          className="h-9 w-full rounded-none shadow-none"
          disabled={busy || !detailsChanged}
        >
          {busy ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
          ) : null}
          Save details
        </Button>
      </form>

      <div className="shrink-0 space-y-2 border-t border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] p-2.5 sm:p-3">
        <div className="space-y-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
            Move stock
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-9 gap-1.5 rounded-none shadow-none"
              onClick={onPutIn}
            >
              <ArrowDownToLine className="size-3.5" aria-hidden />
              Put in
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-9 gap-1.5 rounded-none shadow-none"
              onClick={onTakeOut}
            >
              <ArrowUpFromLine className="size-3.5" aria-hidden />
              Take out
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-0.5">
          {connected ? (
            row.itemId ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-1.5 text-[11px]"
                disabled={rowBusyId === row.id}
                onClick={onUnlink}
              >
                {rowBusyId === row.id ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <Link2Off className="size-3.5" aria-hidden />
                )}
                Unlink
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-1.5 text-[11px]"
                onClick={onLink}
              >
                <Link2 className="size-3.5" aria-hidden />
                Link
              </Button>
            )
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-1.5 text-[11px] text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={onDelete}
          >
            <Trash2 className="size-3.5" aria-hidden />
            Remove
          </Button>
          {connected ? (
            <Link
              href={APP_ROUTES.inventoryStock}
              className="ml-auto inline-flex h-7 items-center px-1.5 text-[11px] font-medium text-[var(--pos-primary,#0f766e)] underline-offset-4 hover:underline"
            >
              Stock levels
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function StoreModeBanner({
  connected,
  canWrite,
  modeBusy,
  itemCount,
  linkedCount,
  unlinkedCount,
  approvalThreshold,
  requireSeparateApprover = false,
  onApprovals,
  onStopFollowing,
  onFollowInventory,
}: {
  connected: boolean;
  canWrite: boolean;
  modeBusy: boolean;
  itemCount: number;
  linkedCount: number;
  unlinkedCount: number;
  approvalThreshold: number | null;
  /** Nobody may approve a take-out they raised themselves. */
  requireSeparateApprover?: boolean;
  onApprovals: () => void;
  onStopFollowing: () => void;
  onFollowInventory: () => void;
}) {
  if (connected) {
    return (
      <div
        className={cn(
          "flex flex-wrap items-center gap-x-3 gap-y-1.5 border bg-white px-3.5 py-3 sm:px-3 sm:py-1.5",
          "rounded-2xl border-black/[0.06] sm:rounded-none",
          "sm:border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)]",
        )}
      >
        <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 text-[14px] text-foreground sm:text-[12px]">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <LiveDot />
            Following inventory
          </span>
          <span className={dashboardHintClass()}>
            {itemCount === 0
              ? "Add a product to start tracking stock."
              : `${linkedCount}/${itemCount} linked${
                  unlinkedCount > 0 ? ` · ${unlinkedCount} open` : ""
                }`}
          </span>
        </p>
        <div className="flex shrink-0 items-center gap-0.5">
          {canWrite ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-11 gap-1 px-3 text-[13px] sm:h-7 sm:px-1.5 sm:text-[11px]"
              onClick={onApprovals}
              title={
                requireSeparateApprover
                  ? "Take-outs above the limit need somebody else's approval"
                  : undefined
              }
            >
              {requireSeparateApprover ? (
                <ShieldCheck
                  className="size-3.5 text-[var(--pos-primary,#0f766e)]"
                  aria-hidden
                />
              ) : null}
              {approvalThreshold == null
                ? "Approvals off"
                : `Approvals > ${approvalThreshold}`}
            </Button>
          ) : null}
          {canWrite ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-11 px-3 text-[13px] sm:h-7 sm:px-1.5 sm:text-[11px]"
              disabled={modeBusy}
              onClick={onStopFollowing}
            >
              {modeBusy ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : null}
              Stop
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1.5 border bg-white px-3.5 py-3 sm:px-3 sm:py-1.5",
        "rounded-2xl border-black/[0.06] sm:rounded-none",
        "sm:border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)]",
      )}
    >
      <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 text-[14px] sm:text-[12px]">
        <span className="font-semibold text-foreground">Back-room only</span>
        <span className={dashboardHintClass()}>
          Counts stay as you type them.
        </span>
      </p>
      {canWrite ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-11 gap-1 px-3 text-[13px] sm:h-7 sm:px-2 sm:text-[11px]"
          disabled={modeBusy}
          onClick={onFollowInventory}
        >
          {modeBusy ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
          ) : (
            <Link2 className="size-3.5" aria-hidden />
          )}
          Follow inventory
        </Button>
      ) : null}
    </div>
  );
}
