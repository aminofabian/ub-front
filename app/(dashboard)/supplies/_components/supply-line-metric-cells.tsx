"use client";

import { useEffect, useRef, useState, type FocusEvent } from "react";
import { ArrowRight, Package } from "lucide-react";

import { YmdDateInput } from "@/components/ymd-date-input";
import type { ItemLinkPackOfferRecord } from "@/lib/api";
import { setCatalogOnHandStock } from "@/lib/set-on-hand-stock";
import { cn } from "@/lib/utils";
import { addYmdDays } from "@/lib/ymd-date";

import { nsdInput } from "./new-supply-drawer-ui";
import {
  SupplyPackQtyModal,
  type SupplyPackQtyDefaults,
} from "./supply-pack-qty-modal";
import { supFormCellInput } from "../../suppliers/_components/supplier-ui-tokens";
import { formatSupplyQty, type SupplyPackMode } from "@/lib/supply-pack-math";

function selectOnFocus(e: FocusEvent<HTMLInputElement>) {
  e.currentTarget.select();
}

type MetricTone =
  | "empty"
  | "invalid"
  | "active"
  | "ready"
  | "computed"
  | "matched"
  | "readonly"
  | "low"
  | "out";

const METRIC_SHELL: Record<MetricTone, string> = {
  empty: "border-border/70 bg-muted/15",
  invalid: "border-amber-500/40 bg-amber-500/[0.07]",
  active: "border-foreground/20 bg-background",
  ready: "border-primary/45 bg-primary/[0.07]",
  computed: "border-primary/40 bg-primary/[0.06]",
  matched: "border-primary/35 bg-primary/[0.05]",
  readonly: "border-border/50 bg-muted/25",
  low: "border-amber-500/40 bg-amber-500/[0.07]",
  out: "border-red-500/45 bg-red-500/[0.07]",
};

/** Spreadsheet cell fill — empty fields look typeable; filled stay calm. */
const METRIC_COMPACT_BG: Record<MetricTone, string> = {
  empty: "bg-muted/40",
  invalid: "bg-amber-500/[0.10]",
  active: "bg-background",
  ready: "bg-primary/[0.08]",
  computed: "bg-muted/25",
  matched: "bg-primary/[0.06]",
  readonly: "bg-muted/20",
  low: "bg-amber-500/[0.08]",
  out: "bg-red-500/[0.07]",
};

function metricShellClass(
  compact: boolean,
  touch: boolean,
  tone: MetricTone,
  extra?: string,
): string {
  if (compact && !touch) {
    return cn(
      "mx-0.5 my-0.5 flex min-w-0 items-center rounded-sm px-1",
      "h-7",
      "transition-[box-shadow,background-color,border-color] duration-100",
      tone === "empty"
        ? "border border-dashed border-border/80"
        : cn(
            "ring-1 ring-inset",
            tone === "invalid"
              ? "ring-amber-500/50"
              : tone === "ready"
                ? "ring-primary/35"
                : "ring-border/55",
          ),
      "focus-within:border-solid focus-within:border-primary/45 focus-within:ring-2 focus-within:ring-primary/40",
      METRIC_COMPACT_BG[tone],
      extra,
    );
  }
  return cn(
    "relative flex min-w-0 items-center border transition-[border-color,background-color] duration-100",
    metricHeight(compact, touch),
    METRIC_SHELL[tone],
    extra,
  );
}

function parsePositiveQty(raw: string): number | null {
  const t = raw.trim();
  if (!t) {
    return null;
  }
  const n = Number(t);
  if (!Number.isFinite(n) || n <= 0) {
    return null;
  }
  return n;
}

function parseNonNeg(raw: string): number | null {
  const t = raw.trim();
  if (!t) {
    return null;
  }
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0) {
    return null;
  }
  return n;
}

function moneyMatch(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.005;
}

function formatQty(n: number): string {
  return Number.isInteger(n)
    ? n.toLocaleString()
    : n.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function formatQtyInput(n: number): string {
  return Number.isInteger(n)
    ? String(n)
    : String(Math.round(n * 10000) / 10000);
}

type CompactProps = {
  compact?: boolean;
  /** Mobile receiving: 44px+ fields, 16px type (avoids iOS zoom). */
  touch?: boolean;
  label?: string;
};

function metricHeight(compact: boolean, touch: boolean): string {
  if (touch) return "h-11";
  if (compact) return "h-7";
  return "h-8";
}

function metricText(compact: boolean, touch: boolean): string {
  if (touch) return "text-base";
  if (compact) return "text-xs";
  return "text-sm";
}

/** "Trays", "Cartons" — the column label while a line is counted in packs. */
function packCountLabel(pack: SupplyPackMode | null | undefined): string {
  const unit = pack?.packUnit?.trim() || "pack";
  return `${unit.charAt(0).toUpperCase()}${unit.slice(1)}s`;
}

type SupplyQtyCellProps = CompactProps & {
  value: string;
  onChange?: (value: string) => void;
  /** Set buying price when pack modal includes amount spent. */
  onUnitCostChange?: (value: string) => void;
  disabled?: boolean;
  isReady?: boolean;
  /** Stock after receiving — shown under qty when compact (replaces separate After column). */
  stockAfter?: number | null;
  /** Jump focus to the next empty qty (receiving keyboard flow). */
  onEnterNext?: () => void;
  /** When set, Enter focuses cost on the same row instead of the next empty qty. */
  onEnterCost?: () => void;
  /** Prefill pack size from supplier link or product packaging. */
  packDefaults?: SupplyPackQtyDefaults | null;
  /** Pack price already typed on the line, when the line is in pack mode. */
  initialPackPrice?: number | string | null;
  /** Item price, used to fill the pack price when the line is not packed yet. */
  knownEachPrice?: number | string | null;
  currency?: string | null;
  packMode?: SupplyPackMode | null;
  onPackModeChange?: (next: SupplyPackMode | null) => void;
  /** Saved pack shapes offered by the supplier link — quick picks in the pack sheet. */
  savedOptions?: ItemLinkPackOfferRecord[] | null;
  /** Called with the saved option id (or null) whenever the pack sheet applies. */
  onPackOptionIdChange?: (packOptionId: string | null) => void;
  /** Notify parent when pack size editor is open so nested drawers don't dismiss. */
  onPackModalOpenChange?: (open: boolean) => void;
  /** Catalog write permission: allows saving a custom pack shape to the product. */
  canSavePackOption?: boolean;
  /** Hide under-cell hints for a denser receiving grid. */
  quiet?: boolean;
  /**
   * Set when the line's product is itself a pack (tray, crate…), e.g. "1 tray = 30 pcs".
   * The icon still opens the pack sheet. Applying a second pack is ignored:
   * the line is already counted in singles, and save converts those singles
   * into this pack so stock is not multiplied twice.
   */
  packSkuHint?: string | null;
};

export function SupplyQtyCell({
  value,
  onChange,
  onUnitCostChange,
  disabled = false,
  isReady = false,
  compact = false,
  touch = false,
  label,
  stockAfter = null,
  onEnterNext,
  onEnterCost,
  packDefaults = null,
  initialPackPrice = null,
  knownEachPrice = null,
  currency = "KES",
  packMode = null,
  onPackModeChange,
  savedOptions = null,
  onPackOptionIdChange,
  onPackModalOpenChange,
  canSavePackOption = false,
  quiet = false,
  packSkuHint = null,
}: SupplyQtyCellProps) {
  const parsed = parsePositiveQty(value);
  const hasText = value.trim().length > 0;
  const tone: MetricTone = !hasText
    ? "empty"
    : parsed == null
      ? "invalid"
      : isReady
        ? "ready"
        : "active";

  const packSize =
    !packSkuHint && packMode != null && packMode.unitsPerPack > 0
      ? packMode.unitsPerPack
      : 0;
  const packed = packSize > 0;
  const [packSheetOpen, setPackSheetOpen] = useState(false);

  const setPackSheet = (open: boolean) => {
    setPackSheetOpen(open);
    onPackModalOpenChange?.(open);
  };

  const openPackSheet = () => setPackSheet(true);

  const togglePack = () => {
    if (packed) {
      onPackModeChange?.(null);
      setPackSheet(false);
      return;
    }
    openPackSheet();
  };

  return (
    <div
      className={cn(
        "flex min-w-0 flex-col",
        touch || !compact ? "gap-1" : "gap-0.5",
      )}
    >
      {label ? (
        <span className="text-[11px] font-semibold tracking-[-0.02em] text-muted-foreground">
          {packed ? packCountLabel(packMode) : label}
        </span>
      ) : null}
      <div
        className={cn(
          metricShellClass(compact, touch, packed && hasText ? "ready" : tone),
          "gap-0.5 pr-0.5",
          packed && "bg-amber-50/90 ring-amber-800/30 dark:bg-amber-950/35",
        )}
      >
        <input
          className={cn(
            compact && !touch ? supFormCellInput : nsdInput,
            "h-full min-w-0 flex-1 border-0 bg-transparent shadow-none px-1.5",
            "text-center font-mono tabular-nums",
            metricText(compact, touch),
            touch && "font-semibold tracking-tight",
            "focus-visible:ring-0 focus-visible:ring-offset-0",
            (tone === "ready" || packed) && "font-semibold text-primary",
            tone === "invalid" && "text-amber-800 dark:text-amber-200",
          )}
          value={value}
          onChange={(e) => onChange?.(e.target.value)}
          onFocus={selectOnFocus}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (onEnterCost) {
                onEnterCost();
                return;
              }
              onEnterNext?.();
            }
          }}
          disabled={disabled}
          inputMode="decimal"
          placeholder={packed ? packCountLabel(packMode) : "Qty"}
          aria-label={packed ? "Packs received" : "Quantity received"}
          data-nsd-qty=""
        />
        {packed ? (
          <button
            type="button"
            className={cn(
              "inline-flex h-full shrink-0 items-center px-0.5 font-mono text-[9px] font-black tabular-nums",
              "text-amber-950 hover:bg-amber-200/80 dark:text-amber-100",
            )}
            disabled={disabled}
            title="Pieces in this pack — click to change"
            aria-label={`Pack of ${packSize}, click to change size`}
            onClick={openPackSheet}
          >
            ×{formatSupplyQty(packSize)}
          </button>
        ) : null}
        <button
          type="button"
          className={cn(
            "inline-flex shrink-0 items-center justify-center rounded-sm",
            packed
              ? "bg-amber-200/90 text-amber-950 dark:bg-amber-800 dark:text-amber-50"
              : "text-muted-foreground hover:bg-amber-100 hover:text-amber-950",
            "disabled:pointer-events-none disabled:opacity-40",
            touch ? "size-8" : compact ? "size-5" : "size-6",
          )}
          disabled={disabled}
          title={
            packSkuHint
              ? `${packSkuHint}. Quantity is singles — open to see the pack.`
              : packed
                ? "Counting packs. Click to count pieces instead."
                : "Sold as a pack — set size, then type packs on the line."
          }
          aria-label={
            packSkuHint
              ? `Open pack size. ${packSkuHint}`
              : packed
                ? "Turn off pack counting"
                : "Count as packs"
          }
          aria-pressed={packed}
          onClick={packSkuHint ? openPackSheet : togglePack}
        >
          <Package className={touch ? "size-3.5" : "size-3"} aria-hidden />
        </button>
      </div>
      {!quiet && !touch ? (
        <div className="flex min-h-[0.875rem] min-w-0 flex-wrap items-center gap-1 leading-none">
          {tone === "invalid" ? (
            <span className="text-[10px] font-medium text-amber-800 dark:text-amber-200">
              Need qty
            </span>
          ) : packed && parsed != null ? (
            <span className="text-[10px] font-medium text-muted-foreground">
              = {formatSupplyQty(parsed * packSize)} pcs
            </span>
          ) : packSkuHint ? (
            <span className="text-[10px] font-medium text-muted-foreground">
              {packSkuHint}
            </span>
          ) : stockAfter != null && parsed != null ? (
            <span className="text-[10px] font-medium text-primary">
              → {formatQty(stockAfter)}
            </span>
          ) : null}
        </div>
      ) : null}

      <SupplyPackQtyModal
        open={packSheetOpen}
        onOpenChange={setPackSheet}
        defaults={
          packMode
            ? {
                ...(packDefaults ?? {}),
                packUnit: packMode.packUnit,
                packSize: packMode.unitsPerPack,
              }
            : packDefaults
        }
        initialUnitsPerPack={packed ? packSize : null}
        initialPackPrice={initialPackPrice}
        knownEachPrice={knownEachPrice}
        currency={currency}
        initialInner={
          packMode?.innerPackCount && packMode.baseUnitsPerInner
            ? {
                unit: packMode.innerPackUnit,
                count: packMode.innerPackCount,
                base: packMode.baseUnitsPerInner,
              }
            : null
        }
        savedOptions={savedOptions}
        canSavePackOption={canSavePackOption}
        onApply={(result) => {
          // A tray is already a pack. Applying another size would multiply
          // the singles the operator just typed. The sheet can still open.
          if (packSkuHint) return;
          onPackOptionIdChange?.(result.packOptionId ?? null);
          onPackModeChange?.({
            unitsPerPack: result.unitsPerPack,
            packUnit: result.packUnit || "pack",
            remember: result.saveAsPackOption === true,
            innerPackUnit: result.innerPackUnit ?? null,
            innerPackCount: result.innerPackCount ?? null,
            baseUnitsPerInner: result.baseUnitsPerInner ?? null,
          });
          if (!value.trim()) {
            onChange?.("1");
          }
          if (result.packPrice != null) {
            onUnitCostChange?.(result.packPrice.toFixed(2));
            onEnterNext?.();
          } else {
            onEnterCost?.();
          }
        }}
      />
    </div>
  );
}

type SupplyStockCellProps = CompactProps & {
  stock: number | null;
  reorderLevel?: number | null;
  /** Admin-only: allow typing a new on-hand qty. */
  canEdit?: boolean;
  itemId?: string | null;
  branchId?: string | null;
  /** Unit cost used when increasing stock. */
  unitCostHint?: number | null;
  disabled?: boolean;
  onStockChange?: (nextStock: number) => void;
};

function resolveStockTone(
  stock: number | null,
  reorderLevel: number | null | undefined,
): MetricTone {
  if (stock == null) {
    return "empty";
  }
  if (stock <= 0) {
    return "out";
  }
  if (reorderLevel != null && reorderLevel > 0 && stock <= reorderLevel) {
    return "low";
  }
  return "readonly";
}

export function SupplyStockCell({
  stock,
  reorderLevel = null,
  compact = false,
  touch = false,
  label,
  canEdit = false,
  itemId = null,
  branchId = null,
  unitCostHint = null,
  disabled = false,
  onStockChange,
}: SupplyStockCellProps) {
  const tone = resolveStockTone(stock, reorderLevel);
  const [draft, setDraft] = useState(
    stock != null
      ? Number.isInteger(stock)
        ? String(stock)
        : String(stock)
      : "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const baselineRef = useRef(stock);

  useEffect(() => {
    if (busy) {
      return;
    }
    baselineRef.current = stock;
    setDraft(
      stock != null
        ? Number.isInteger(stock)
          ? String(stock)
          : String(stock)
        : "",
    );
    setError(null);
  }, [stock, busy]);

  const editable =
    canEdit &&
    Boolean(itemId?.trim()) &&
    Boolean(branchId?.trim()) &&
    !disabled;

  const commit = async () => {
    if (!editable || busy) {
      return;
    }
    const raw = draft.trim();
    if (!raw) {
      setDraft(
        stock != null
          ? Number.isInteger(stock)
            ? String(stock)
            : String(stock)
          : "",
      );
      return;
    }
    const target = Number(raw);
    if (!Number.isFinite(target) || target < 0) {
      setError("Enter 0 or a positive qty");
      setDraft(
        stock != null
          ? Number.isInteger(stock)
            ? String(stock)
            : String(stock)
          : "",
      );
      return;
    }
    const current = baselineRef.current ?? stock ?? 0;
    if (Math.abs(target - current) < 0.0001) {
      setError(null);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const nextDisplay = await setCatalogOnHandStock({
        itemId: itemId!.trim(),
        branchId: branchId!.trim(),
        targetDisplay: target,
        unitCost: unitCostHint ?? 0,
        notes: "Stock set from new supply",
      });
      baselineRef.current = nextDisplay;
      setDraft(
        Number.isInteger(nextDisplay)
          ? String(nextDisplay)
          : String(nextDisplay),
      );
      onStockChange?.(nextDisplay);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Update failed");
      setDraft(
        stock != null
          ? Number.isInteger(stock)
            ? String(stock)
            : String(stock)
          : "",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={cn(
        "flex min-w-0 flex-col",
        touch || !compact ? "gap-1" : "gap-0.5",
      )}
    >
      {label ? (
        <span className="text-[11px] font-semibold tracking-[-0.02em] text-muted-foreground">
          {label}
        </span>
      ) : null}
      <div
        className={cn(
          metricShellClass(
            compact,
            touch,
            tone,
            editable && !compact ? "bg-background" : undefined,
          ),
        )}
        title={
          editable
            ? "Set on-hand stock (absolute total at this branch — not add)"
            : stock != null
              ? reorderLevel != null && reorderLevel > 0
                ? `On hand ${formatQty(stock)} · reorder at ${formatQty(reorderLevel)}`
                : `On hand ${formatQty(stock)}`
              : "Stock level unavailable for this line"
        }
      >
        {editable ? (
          <input
            className={cn(
              compact && !touch ? supFormCellInput : nsdInput,
              "h-full min-w-0 flex-1 border-0 bg-transparent shadow-none",
              "text-right font-mono tabular-nums",
              metricText(compact, touch),
              "focus-visible:ring-0 focus-visible:ring-offset-0",
              tone === "out" && "font-semibold text-red-700 dark:text-red-300",
              tone === "low" &&
                "font-semibold text-amber-800 dark:text-amber-200",
              busy && "opacity-60",
            )}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setError(null);
            }}
            onFocus={selectOnFocus}
            onBlur={() => void commit()}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                (e.target as HTMLInputElement).blur();
              }
              if (e.key === "Escape") {
                e.preventDefault();
                setDraft(
                  stock != null
                    ? Number.isInteger(stock)
                      ? String(stock)
                      : String(stock)
                    : "",
                );
                setError(null);
                (e.target as HTMLInputElement).blur();
              }
            }}
            disabled={busy || disabled}
            inputMode="decimal"
            aria-label="On-hand stock"
            data-nsd-stock=""
          />
        ) : (
          <span
            className={cn(
              "flex h-full w-full items-center justify-end px-1.5 font-mono tabular-nums",
              metricText(compact, touch),
              stock == null && "text-muted-foreground/60",
              tone === "out" && "font-semibold text-red-700 dark:text-red-300",
              tone === "low" &&
                "font-semibold text-amber-800 dark:text-amber-200",
              tone === "readonly" && "text-foreground",
            )}
          >
            {stock != null ? formatQty(stock) : "—"}
          </span>
        )}
      </div>
      <div className="flex min-h-[0.875rem] min-w-0 flex-wrap items-center justify-end gap-1 leading-none">
        {error ? (
          <span className="text-[10px] font-medium text-destructive">
            {error}
          </span>
        ) : busy ? (
          <span className="text-[10px] text-muted-foreground">Saving…</span>
        ) : tone === "out" ? (
          <span className="text-[10px] font-medium text-red-700 dark:text-red-300">
            Out
          </span>
        ) : tone === "low" ? (
          <span className="text-[10px] font-medium text-amber-800 dark:text-amber-200">
            Low
          </span>
        ) : null}
      </div>
    </div>
  );
}

type SupplyStockAfterCellProps = CompactProps & {
  stock: number | null;
  stockAfter: number | null;
  qty: number | null;
};

export function SupplyStockAfterCell({
  stock,
  stockAfter,
  qty,
  compact = false,
  touch = false,
  label,
}: SupplyStockAfterCellProps) {
  const tone: MetricTone =
    stockAfter == null ? "empty" : qty != null ? "computed" : "readonly";
  const delta = qty != null ? qty : null;

  return (
    <div
      className={cn(
        "flex min-w-0 flex-col",
        touch || !compact ? "gap-1" : "gap-0.5",
      )}
    >
      {label ? (
        <span className="text-[11px] font-semibold tracking-[-0.02em] text-muted-foreground">
          {label}
        </span>
      ) : null}
      <div
        className={metricShellClass(compact, touch, tone, "justify-end")}
        title={
          stock != null && stockAfter != null
            ? `Stock ${formatQty(stock)} → ${formatQty(stockAfter)} after receiving`
            : undefined
        }
      >
        <span
          className={cn(
            "font-mono tabular-nums",
            metricText(compact, touch),
            stockAfter == null
              ? "text-muted-foreground/60"
              : tone === "computed"
                ? "font-semibold text-primary"
                : "text-foreground",
          )}
        >
          {stockAfter != null ? formatQty(stockAfter) : "—"}
        </span>
      </div>
      <div className="flex min-w-0 flex-wrap items-center justify-end gap-1 leading-none">
        {stock != null && delta != null ? (
          <span className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground">
            <span className="font-mono tabular-nums">{formatQty(stock)}</span>
            <ArrowRight className="size-2.5 shrink-0 opacity-60" aria-hidden />
            <span className="rounded-sm bg-primary/10 px-1 py-px font-mono tabular-nums text-primary">
              +{formatQty(delta)}
            </span>
          </span>
        ) : stock != null ? (
          <span className="text-[10px] text-muted-foreground">
            On hand {formatQty(stock)}
          </span>
        ) : null}
      </div>
    </div>
  );
}

type SupplyCostCellProps = CompactProps & {
  value: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
  /** Last or default cost from supplier link, for hint badge. */
  referenceCost?: number | null;
  /** Line total (qty × cost) — shown under cost when compact (replaces Total column). */
  lineTotal?: number | null;
  onEnterNext?: () => void;
  /** Hide under-cell totals for a denser receiving grid. */
  quiet?: boolean;
  packMode?: SupplyPackMode | null;
  /** Derived each-price when counting packs. */
  unitEach?: number | null;
};

export function SupplyCostCell({
  value,
  onChange,
  disabled = false,
  referenceCost = null,
  lineTotal = null,
  compact = false,
  touch = false,
  label,
  onEnterNext,
  quiet = false,
  packMode = null,
  unitEach = null,
}: SupplyCostCellProps) {
  const packed = packMode != null && packMode.unitsPerPack > 0;
  const parsed = parseNonNeg(value);
  const unitParsed = packed ? unitEach : parsed;
  const hasText = value.trim().length > 0;
  const matchesRef =
    unitParsed != null &&
    referenceCost != null &&
    referenceCost > 0 &&
    moneyMatch(unitParsed, referenceCost);

  const tone: MetricTone = !hasText
    ? "empty"
    : parsed == null
      ? "invalid"
      : matchesRef
        ? "matched"
        : "active";

  return (
    <div
      className={cn(
        "flex min-w-0 flex-col",
        touch || !compact ? "gap-1" : "gap-0.5",
      )}
    >
      {label ? (
        <span className="text-[11px] font-semibold tracking-[-0.02em] text-muted-foreground">
          {packed
            ? `Cost / ${packMode!.packUnit?.trim() || "pack"}`
            : label}
        </span>
      ) : null}
      <div
        className={cn(
          metricShellClass(compact, touch, tone),
          packed && "bg-primary/[0.05]",
        )}
      >
        <input
          className={cn(
            compact && !touch ? supFormCellInput : nsdInput,
            "h-full min-w-0 flex-1 border-0 bg-transparent shadow-none",
            "text-right font-mono tabular-nums",
            metricText(compact, touch),
            "focus-visible:ring-0 focus-visible:ring-offset-0",
            matchesRef && "text-primary",
            tone === "invalid" && "text-amber-800 dark:text-amber-200",
          )}
          value={value}
          onChange={(e) => onChange?.(e.target.value)}
          onFocus={selectOnFocus}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onEnterNext?.();
            }
          }}
          disabled={disabled}
          inputMode="decimal"
          placeholder={packed ? "430" : "—"}
          aria-label={
            packed
              ? `Price of one ${packMode!.packUnit?.trim() || "pack"}`
              : "Buying price per unit"
          }
          data-nsd-cost=""
        />
        {packed && unitEach != null ? (
          <span className="pr-1 font-mono text-[8px] font-semibold tabular-nums text-primary/80">
            {unitEach.toFixed(2)}ea
          </span>
        ) : null}
      </div>
      {!quiet && !touch ? (
        <div className="flex min-h-[0.875rem] min-w-0 flex-wrap items-center justify-end gap-1 leading-none">
          {tone === "invalid" ? (
            <span className="text-[10px] font-medium text-amber-800 dark:text-amber-200">
              Invalid
            </span>
          ) : lineTotal != null ? (
            <span className="text-[10px] font-medium tabular-nums text-muted-foreground">
              Σ {lineTotal.toFixed(2)}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Derive unit cost from a line total (total ÷ qty). */
export function unitCostFromLineTotal(qty: number, lineTotal: number): string {
  if (!(qty > 0) || !Number.isFinite(lineTotal) || lineTotal < 0) {
    return "";
  }
  const unit = lineTotal / qty;
  if (!Number.isFinite(unit) || unit < 0) {
    return "";
  }
  return String(Math.round(unit * 10000) / 10000);
}

function formatLineTotalDisplay(total: number | null): string {
  if (total == null) {
    return "";
  }
  return total.toLocaleString("en-KE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

type SupplyLineTotalCellProps = CompactProps & {
  total: number | null;
  qty: number | null;
  unitCost: number | null;
  isReady?: boolean;
  disabled?: boolean;
  /** When set, TOTAL is editable and commits unit cost = total ÷ qty. */
  onUnitCostChange?: (unitCostStr: string) => void;
  onEnterNext?: () => void;
  quiet?: boolean;
};

export function SupplyLineTotalCell({
  total,
  qty,
  unitCost,
  isReady = false,
  compact = false,
  touch = false,
  label,
  disabled = false,
  onUnitCostChange,
  onEnterNext,
  quiet = false,
}: SupplyLineTotalCellProps) {
  const editable = Boolean(onUnitCostChange) && !disabled;
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(formatLineTotalDisplay(total));

  useEffect(() => {
    if (!focused) {
      setDraft(formatLineTotalDisplay(total));
    }
  }, [total, focused]);

  const parsedDraft = parseNonNeg(draft.replace(/,/g, ""));
  const canDerive = qty != null && qty > 0;
  const tone: MetricTone = !editable
    ? total == null
      ? "empty"
      : isReady
        ? "ready"
        : "computed"
    : !draft.trim()
      ? "empty"
      : parsedDraft == null
        ? "invalid"
        : !canDerive
          ? "invalid"
          : isReady
            ? "ready"
            : "active";

  const commitDraft = () => {
    if (!onUnitCostChange) {
      return;
    }
    const raw = draft.replace(/,/g, "").trim();
    if (!raw) {
      setDraft(formatLineTotalDisplay(total));
      return;
    }
    const lineTotal = parseNonNeg(raw);
    if (lineTotal == null) {
      setDraft(formatLineTotalDisplay(total));
      return;
    }
    if (qty == null || qty <= 0) {
      setDraft(formatLineTotalDisplay(total));
      return;
    }
    const nextUnit = unitCostFromLineTotal(qty, lineTotal);
    if (!nextUnit) {
      setDraft(formatLineTotalDisplay(total));
      return;
    }
    onUnitCostChange(nextUnit);
  };

  return (
    <div
      className={cn(
        "flex min-w-0 flex-col",
        touch || !compact ? "gap-1" : "gap-0.5",
      )}
    >
      {label ? (
        <span className="text-[11px] font-semibold tracking-[-0.02em] text-muted-foreground">
          {label}
        </span>
      ) : null}
      <div
        className={metricShellClass(compact, touch, tone)}
        title={
          editable
            ? canDerive
              ? "Enter line total — unit cost = total ÷ qty"
              : "Enter qty first, then line total"
            : qty != null && unitCost != null && total != null
              ? `${formatQty(qty)} × ${unitCost.toFixed(2)} = ${total.toFixed(2)}`
              : undefined
        }
      >
        {editable ? (
          <input
            className={cn(
              compact && !touch ? supFormCellInput : nsdInput,
              "h-full min-w-0 flex-1 border-0 bg-transparent shadow-none",
              "text-right font-mono tabular-nums",
              metricText(compact, touch),
              "focus-visible:ring-0 focus-visible:ring-offset-0",
              isReady && "font-semibold text-primary",
              tone === "invalid" && "text-amber-800 dark:text-amber-200",
            )}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onFocus={(e) => {
              setFocused(true);
              selectOnFocus(e);
            }}
            onBlur={() => {
              commitDraft();
              setFocused(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitDraft();
                setFocused(false);
                (e.target as HTMLInputElement).blur();
                onEnterNext?.();
              }
              if (e.key === "Escape") {
                e.preventDefault();
                setDraft(formatLineTotalDisplay(total));
                setFocused(false);
                (e.target as HTMLInputElement).blur();
              }
            }}
            disabled={disabled}
            inputMode="decimal"
            placeholder="—"
            aria-label="Line total"
            data-nsd-total=""
          />
        ) : (
          <span
            className={cn(
              "flex h-full w-full items-center justify-end px-1.5 font-mono tabular-nums",
              metricText(compact, touch),
              total == null
                ? "text-muted-foreground/60"
                : "font-semibold text-foreground",
              isReady && "text-primary",
            )}
          >
            {total != null ? total.toFixed(2) : "—"}
          </span>
        )}
      </div>
      {!quiet && !touch ? (
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-1 leading-none">
          {editable && tone === "invalid" && draft.trim() && !canDerive ? (
            <span className="text-[10px] font-medium text-amber-800 dark:text-amber-200">
              Need qty
            </span>
          ) : qty != null && unitCost != null && total != null ? (
            <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
              {formatQty(qty)} × {unitCost.toFixed(2)}
            </span>
          ) : isReady && total != null ? (
            <span className="rounded-sm bg-primary/10 px-1 py-px text-[10px] font-medium text-primary">
              Payable
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function rowReferenceCost(link?: {
  lastCostPrice?: number | string | null;
  defaultCostPrice?: number | string | null;
  catalogBuyingPrice?: number | string | null;
}): number | null {
  if (!link) {
    return null;
  }
  for (const raw of [
    link.lastCostPrice,
    link.defaultCostPrice,
    link.catalogBuyingPrice,
  ]) {
    if (raw == null || String(raw).trim() === "") {
      continue;
    }
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) {
      return n;
    }
  }
  return null;
}

export function linkReorderLevel(link?: {
  reorderLevel?: number | string | null;
}): number | null {
  const v = link?.reorderLevel;
  if (v == null || String(v).trim() === "") {
    return null;
  }
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export { rowReferenceCost, parsePositiveQty, parseNonNeg };

const SHELF_LIFE_DAY_CHIPS = [7, 14, 30, 90] as const;

type SupplyExpiryCellProps = CompactProps & {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** YYYY-MM-DD base for +N day chips (usually receive date). */
  baseYmd: string;
  onEnterNext?: () => void;
  /** Only show +Nd chips while focused (keeps the grid calm). */
  quiet?: boolean;
};

export function SupplyExpiryCell({
  value,
  onChange,
  disabled = false,
  baseYmd,
  compact = false,
  touch = false,
  label = "Expires",
  onEnterNext,
  quiet = false,
}: SupplyExpiryCellProps) {
  const showLabel = Boolean(label) && (touch || !compact);
  const [showChips, setShowChips] = useState(false);
  const chipsVisible = quiet ? showChips : touch || showChips || !value.trim();

  return (
    <div
      className={cn(
        "flex min-w-0 flex-col",
        touch || !compact ? "gap-1" : "gap-0.5",
      )}
      data-nsd-expiry=""
      onFocusCapture={() => setShowChips(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setShowChips(false);
        }
      }}
      onMouseEnter={() => setShowChips(true)}
      onMouseLeave={() => setShowChips(false)}
    >
      {showLabel ? (
        <span className="text-[11px] font-semibold tracking-[-0.02em] text-muted-foreground">
          {label}
        </span>
      ) : null}
      <YmdDateInput
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        compact={compact && !touch}
        placeholder="Date"
        aria-label="Expiry date"
      />
      {chipsVisible ? (
        <div className="flex min-w-0 flex-wrap gap-0.5">
          {SHELF_LIFE_DAY_CHIPS.map((days) => (
            <button
              key={days}
              type="button"
              className={cn(
                "rounded-sm border border-border/70 bg-background px-1 py-px text-[9px] font-semibold tabular-nums text-muted-foreground",
                "hover:border-primary/40 hover:bg-primary/[0.06] hover:text-primary",
                "disabled:pointer-events-none disabled:opacity-50",
                touch && "px-1.5 py-0.5 text-[10px]",
              )}
              disabled={disabled}
              title={`${days} days from receive date`}
              onClick={() => {
                const base =
                  baseYmd.trim().length >= 10
                    ? baseYmd.trim().slice(0, 10)
                    : baseYmd;
                onChange(addYmdDays(base, days));
                onEnterNext?.();
              }}
            >
              +{days}d
            </button>
          ))}
        </div>
      ) : value.trim() ? (
        <div className="min-h-[0.875rem]" aria-hidden />
      ) : null}
    </div>
  );
}
