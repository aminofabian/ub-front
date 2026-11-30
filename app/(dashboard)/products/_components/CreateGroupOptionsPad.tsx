"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Check, ImagePlus, Plus, ScanBarcode, Trash2 } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  buyingFollowsShare,
  buyingPriceFromSelling,
} from "./buying-price-share";
import styles from "./product-create-modal.module.css";

/** Most options one family can be created with. */
export const MAX_GROUP_OPTIONS = 24;

export type GroupOptionRow = {
  key: string;
  /** Distinguishing part only (e.g. "1kg"). Family name is shown as a prefix in the UI. */
  label: string;
  barcode: string;
  buyingPrice: string;
  unitPrice: string;
  stock: string;
  imageFile: File | null;
  imagePreview: string | null;
  /** Shared-catalog product this row was filled from (informational; saved as a normal option). */
  sharedProductId?: string | null;
};

export function newGroupOptionRow(
  seed?: Partial<GroupOptionRow>,
): GroupOptionRow {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    label: "",
    barcode: "",
    buyingPrice: "",
    unitPrice: "",
    stock: "1",
    imageFile: null,
    imagePreview: null,
    ...seed,
  };
}

function parseMoney(raw: string, allowZero = false): number | null {
  const t = raw.trim();
  if (!t) return null;
  const n = Number(t);
  if (!Number.isFinite(n)) return null;
  if (allowZero) return n >= 0 ? n : null;
  return n > 0 ? n : null;
}

function parseQty(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function normalizeFamilyPrefix(familyName: string): string {
  return familyName.trim().replace(/\s+/g, " ");
}

/**
 * Build the stored option / variant label. Users type only the size or flavour;
 * we prepend the live family name unless they already included it.
 */
export function composeOptionLabel(familyName: string, suffix: string): string {
  const family = normalizeFamilyPrefix(familyName);
  const option = suffix.trim().replace(/\s+/g, " ");
  if (!option) return "";
  if (!family) return option;
  if (option.toLowerCase().startsWith(family.toLowerCase())) {
    return option;
  }
  return `${family} ${option}`;
}

/** If the clerk re-types the family name into the option field, drop the duplicate. */
export function stripFamilyPrefixFromInput(
  raw: string,
  familyName: string,
): string {
  const family = normalizeFamilyPrefix(familyName);
  if (!family) return raw;
  const trimmedStart = raw.replace(/^\s+/, "");
  if (trimmedStart.toLowerCase().startsWith(family.toLowerCase())) {
    const rest = trimmedStart.slice(family.length);
    return rest.replace(/^[\s·•\-–,]+/, "");
  }
  return raw;
}

export type ReadyGroupOption = {
  key: string;
  label: string;
  barcode: string;
  unitPrice: number;
  buyingPrice: number | null;
  stock: number;
  imageFile: File | null;
};

export function readyGroupOptions(
  rows: GroupOptionRow[],
  familyName = "",
  buyingSharePct: number | null = null,
): ReadyGroupOption[] {
  return rows
    .map((row) => {
      const label = composeOptionLabel(familyName, row.label);
      const sell = parseMoney(row.unitPrice);
      const derived = buyingPriceFromSelling(row.unitPrice, buyingSharePct);
      const buy =
        row.buyingPrice.trim() === ""
          ? derived
            ? Number(derived)
            : null
          : parseMoney(row.buyingPrice, true);
      const stock = parseQty(row.stock);
      if (!label || sell == null || stock == null) return null;
      if (row.buyingPrice.trim() && buy == null) return null;
      return {
        key: row.key,
        label,
        barcode: row.barcode.trim(),
        unitPrice: sell,
        buyingPrice: buy,
        stock,
        imageFile: row.imageFile,
      };
    })
    .filter((r): r is ReadyGroupOption => r != null);
}

const cellClass = cn(
  "h-11 w-full rounded-2xl border border-[color-mix(in_srgb,var(--catalog-ink,#15231f)_12%,transparent)] bg-white px-3 text-base text-[var(--catalog-ink,#15231f)] shadow-none sm:h-9 sm:rounded-none sm:px-2 sm:text-[13px]",
  "focus:outline-none focus-visible:border-[var(--catalog-primary,#0f766e)] focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--catalog-primary,#0f766e)_22%,transparent)]",
);

const optionShellClass = cn(
  "flex h-11 w-full min-w-0 items-stretch overflow-hidden rounded-2xl border border-[color-mix(in_srgb,var(--catalog-ink,#15231f)_12%,transparent)] bg-white shadow-none sm:h-9 sm:rounded-none",
  "focus-within:border-[var(--catalog-primary,#0f766e)] focus-within:ring-2 focus-within:ring-[color-mix(in_srgb,var(--catalog-primary,#0f766e)_22%,transparent)]",
);

export function CreateGroupOptionsPad({
  rows,
  onChange,
  currency,
  familyName = "",
  buyingSharePct = null,
  disabled,
  onScanBarcode,
  renderRowHint,
}: {
  rows: GroupOptionRow[];
  onChange: (next: GroupOptionRow[]) => void;
  currency: string;
  /** Live family / parent name shown as a non-editable prefix in each option field. */
  familyName?: string;
  /** Empty option costs are the selling price divided by (1 + markup / 100). */
  buyingSharePct?: number | null;
  disabled?: boolean;
  /** Opens the camera for one option's barcode. The parent owns the scanner overlay. */
  onScanBarcode?: (rowKey: string) => void;
  /** Optional line rendered under a row (barcode lookups, duplicate warnings). */
  renderRowHint?: (
    row: GroupOptionRow,
    ctx: {
      index: number;
      /** The clerk has typed a name or a sell price on this row. */
      touched: boolean;
      /** 1-based number of another option with the same barcode, if any. */
      sameBarcodeAs: number | null;
    },
  ) => ReactNode;
}) {
  const modeId = useId();
  const optionFileRef = useRef<HTMLInputElement>(null);
  const pendingPhotoKey = useRef<string | null>(null);
  const pendingFocus = useRef<string | null>(null);
  const skipEnter = useRef<Set<string>>(new Set());
  const prevReady = useRef(0);
  const [inviteOn, setInviteOn] = useState(false);
  /** Every started option just became ready: the checks do a one-off wave. */
  const [wave, setWave] = useState(false);
  const prevAllReady = useRef<boolean | null>(null);
  /** Rows playing their exit before they are removed. */
  const [leaving, setLeaving] = useState<Set<string>>(() => new Set());

  const familyPrefix = normalizeFamilyPrefix(familyName);
  const ready = readyGroupOptions(rows, familyPrefix);
  const startedCount = rows.filter(
    (r) => r.label.trim() || r.unitPrice.trim(),
  ).length;
  const incomplete = startedCount - ready.length;
  const readyKeys = new Set(ready.map((r) => r.key));
  const costOk = (row: GroupOptionRow) =>
    !row.buyingPrice.trim() || parseMoney(row.buyingPrice, true) != null;
  const stockOk = (row: GroupOptionRow) => parseQty(row.stock) != null;
  const badNumbers = rows.some(
    (r) =>
      (r.label.trim() || r.unitPrice.trim()) && (!costOk(r) || !stockOk(r)),
  );
  const status =
    startedCount === 0
      ? familyPrefix
        ? "Add the size or flavour after the family name"
        : "Each option needs a name and sell price"
      : incomplete > 0
        ? badNumbers
          ? `${incomplete} need a fix: stock and cost must be numbers`
          : `${incomplete} still need a name and sell price`
        : ready.length === 1
          ? "1 ready to create"
          : `${ready.length} ready to create`;

  useEffect(() => {
    if (ready.length > prevReady.current) setInviteOn(true);
    prevReady.current = ready.length;
  }, [ready.length]);

  const allReady = ready.length >= 2 && incomplete === 0;
  useEffect(() => {
    const was = prevAllReady.current;
    prevAllReady.current = allReady;
    // Skip the first render so a restored draft does not celebrate on open.
    if (was === null || was || !allReady) return;
    setWave(true);
    const t = window.setTimeout(
      () => setWave(false),
      420 + Math.min(ready.length, 12) * 55,
    );
    return () => window.clearTimeout(t);
  }, [allReady, ready.length]);

  useEffect(() => {
    const key = pendingFocus.current;
    if (!key) return;
    pendingFocus.current = null;
    document.getElementById(`${modeId}-opt-${key}`)?.focus();
  }, [rows, modeId]);

  const patch = (key: string, next: Partial<GroupOptionRow>) => {
    onChange(rows.map((r) => (r.key === key ? { ...r, ...next } : r)));
  };

  const addRow = () => {
    if (disabled || rows.length >= MAX_GROUP_OPTIONS) return;
    const row = newGroupOptionRow();
    pendingFocus.current = row.key;
    skipEnter.current.add(row.key);
    onChange([...rows, row]);
    window.setTimeout(() => skipEnter.current.delete(row.key), 240);
  };

  const removeNow = (key: string) => {
    const row = rows.find((r) => r.key === key);
    if (row?.imagePreview) URL.revokeObjectURL(row.imagePreview);
    onChange(rows.filter((r) => r.key !== key));
  };

  const removeRow = (key: string) => {
    if (disabled || rows.length - leaving.size <= 1 || leaving.has(key)) {
      return;
    }
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      removeNow(key);
      return;
    }
    setLeaving((prev) => new Set(prev).add(key));
  };

  // Remove after the exit plays. Reads the latest rows, so edits typed in
  // other rows during the 160 ms are kept.
  const latest = useRef({ rows, onChange });
  latest.current = { rows, onChange };
  useEffect(() => {
    if (leaving.size === 0) return;
    const t = window.setTimeout(() => {
      const { rows: now, onChange: emit } = latest.current;
      for (const r of now) {
        if (leaving.has(r.key) && r.imagePreview) {
          URL.revokeObjectURL(r.imagePreview);
        }
      }
      emit(now.filter((r) => !leaving.has(r.key)));
      setLeaving(new Set());
    }, 160);
    return () => window.clearTimeout(t);
  }, [leaving]);

  const applyPhoto = (key: string, file: File | null) => {
    const prev = rows.find((r) => r.key === key);
    if (prev?.imagePreview) URL.revokeObjectURL(prev.imagePreview);
    if (!file) {
      patch(key, { imageFile: null, imagePreview: null });
      return;
    }
    patch(key, {
      imageFile: file,
      imagePreview: URL.createObjectURL(file),
    });
  };

  const onRowEnter = (index: number, row: GroupOptionRow) => {
    const isLast = index === rows.length - 1;
    const started = Boolean(row.label.trim() || row.unitPrice.trim());
    if (isLast && started) {
      addRow();
      return;
    }
    if (!isLast) {
      const next = rows[index + 1];
      document.getElementById(`${modeId}-opt-${next.key}`)?.focus();
    }
  };

  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-end justify-between gap-x-2 gap-y-1">
        <p className="text-[13px] font-medium text-[var(--catalog-ink,#15231f)]">
          Options{currency ? ` · ${currency}` : ""}
        </p>
        <span
          key={ready.length}
          className={cn(styles.tick, ready.length > 0 && styles.tickHot)}
          data-tone={incomplete > 0 && badNumbers ? "warn" : undefined}
        >
          {status}
        </span>
      </div>

      <div className={styles.pad} data-wave={wave ? "" : undefined}>
        <div className={styles.head} aria-hidden>
          <span className={styles.headNum}>#</span>
          <span className={styles.headPhoto}>Photo</span>
          <span className={styles.headOpt}>Option</span>
          <span className={styles.headSell}>Sell</span>
          <span className={styles.headStock}>Stock</span>
          <span className={styles.headCost}>Cost</span>
          <span className={styles.headCode}>Barcode</span>
          <span className={styles.headRemove} />
        </div>
        <input
          ref={optionFileRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          onChange={(e) => {
            const key = pendingPhotoKey.current;
            const file = e.target.files?.[0] ?? null;
            pendingPhotoKey.current = null;
            e.target.value = "";
            if (key) applyPhoto(key, file);
          }}
        />
        {rows.map((row, index) => {
          const sellOk = parseMoney(row.unitPrice) != null;
          const labelOk =
            composeOptionLabel(familyPrefix, row.label).length > 0;
          const started = labelOk || row.unitPrice.trim().length > 0;
          const rowReady = readyKeys.has(row.key);
          const rowCostOk = costOk(row);
          const rowStockOk = stockOk(row);
          const rowCode = row.barcode.trim();
          const dupIndex = rowCode
            ? rows.findIndex(
                (other, i) => i !== index && other.barcode.trim() === rowCode,
              )
            : -1;
          const handleEnter = (e: KeyboardEvent<HTMLInputElement>) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            onRowEnter(index, row);
          };
          return (
            <div
              key={row.key}
              id={`${modeId}-row-${row.key}`}
              className={styles.row}
              style={{ "--i": index } as CSSProperties}
              data-ready={rowReady ? "" : undefined}
              data-leaving={leaving.has(row.key) ? "" : undefined}
              data-enter={skipEnter.current.has(row.key) ? undefined : ""}
            >
              <div className={styles.wash} aria-hidden />
              <div className={styles.num}>
                <span className={styles.index}>
                  <span className={styles.indexMobile}>Option </span>
                  {index + 1}
                </span>
                <Check className={cn(styles.check, "size-3.5")} />
              </div>
              <div className={cn(styles.cell, styles.cellPhoto)}>
                <button
                  type="button"
                  className={styles.optPhoto}
                  data-filled={row.imagePreview ? "" : undefined}
                  disabled={disabled}
                  aria-label={
                    row.imagePreview
                      ? `Change photo for option ${index + 1}`
                      : `Add photo for option ${index + 1} (optional)`
                  }
                  onClick={() => {
                    pendingPhotoKey.current = row.key;
                    optionFileRef.current?.click();
                  }}
                  onContextMenu={(e) => {
                    if (!row.imagePreview) return;
                    e.preventDefault();
                    applyPhoto(row.key, null);
                  }}
                >
                  {row.imagePreview ? (
                    // eslint-disable-next-line @next/next/no-img-element -- local draft preview
                    <img
                      src={row.imagePreview}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <ImagePlus className="size-4 sm:size-3.5" aria-hidden />
                  )}
                </button>
              </div>
              <div className={cn(styles.cell, styles.cellOpt)} data-label="Option">
                {familyPrefix ? (
                  <div className={optionShellClass}>
                    <span
                      className="flex max-w-[38%] shrink-0 items-center truncate border-r border-[color-mix(in_srgb,var(--catalog-ink,#15231f)_10%,transparent)] bg-[color-mix(in_srgb,var(--catalog-shelf,#ffffff)_70%,white)] px-2.5 text-[12px] font-medium text-[color-mix(in_srgb,var(--catalog-ink,#15231f)_55%,transparent)] sm:max-w-[42%] sm:px-2"
                      title={familyPrefix}
                    >
                      {familyPrefix}
                    </span>
                    <input
                      id={`${modeId}-opt-${row.key}`}
                      className="h-full min-w-0 flex-1 border-0 bg-transparent px-2.5 text-base text-[var(--catalog-ink,#15231f)] shadow-none outline-none focus-visible:ring-0 sm:px-2 sm:text-[13px]"
                      value={row.label}
                      disabled={disabled}
                      onChange={(e) =>
                        patch(row.key, {
                          label: stripFamilyPrefixFromInput(
                            e.target.value,
                            familyPrefix,
                          ),
                        })
                      }
                      onKeyDown={handleEnter}
                      placeholder={index === 0 ? "1kg, 2kg…" : undefined}
                      aria-label={`Option ${index + 1} size or flavour after ${familyPrefix}`}
                    />
                  </div>
                ) : (
                  <input
                    id={`${modeId}-opt-${row.key}`}
                    className={cellClass}
                    value={row.label}
                    disabled={disabled}
                    onChange={(e) => patch(row.key, { label: e.target.value })}
                    onKeyDown={handleEnter}
                    placeholder={index === 0 ? "500ml, Red…" : undefined}
                    aria-label={`Option ${index + 1} name`}
                  />
                )}
              </div>
              <div
                className={cn(styles.cell, styles.cellSell)}
                data-label="Sell"
              >
                <input
                  className={cn(
                    cellClass,
                    "text-right font-semibold tabular-nums",
                    started && !sellOk && "border-destructive/40",
                    rowReady &&
                      "border-[color-mix(in_srgb,var(--catalog-primary,#0f766e)_40%,transparent)]",
                  )}
                  aria-invalid={
                    row.unitPrice.trim() && !sellOk ? true : undefined
                  }
                  inputMode="decimal"
                  value={row.unitPrice}
                  disabled={disabled}
                  onChange={(e) => {
                    const unitPrice = e.target.value;
                    const buyingPrice = buyingFollowsShare(
                      row.buyingPrice,
                      row.unitPrice,
                      buyingSharePct,
                    )
                      ? buyingPriceFromSelling(unitPrice, buyingSharePct)
                      : row.buyingPrice;
                    patch(row.key, { unitPrice, buyingPrice });
                  }}
                  onKeyDown={handleEnter}
                  placeholder="0.00"
                  aria-label={`Option ${index + 1} sell price`}
                />
              </div>
              <div
                className={cn(styles.cell, styles.cellStock)}
                data-label="Stock"
              >
                <input
                  className={cn(
                    cellClass,
                    "text-right tabular-nums",
                    started && !rowStockOk && "border-destructive/40",
                  )}
                  aria-invalid={started && !rowStockOk ? true : undefined}
                  inputMode="decimal"
                  value={row.stock}
                  disabled={disabled}
                  onChange={(e) => patch(row.key, { stock: e.target.value })}
                  onKeyDown={handleEnter}
                  placeholder="1"
                  aria-label={`Option ${index + 1} stock`}
                />
              </div>
              <div
                className={cn(styles.cell, styles.cellCost)}
                data-label="Cost"
              >
                <input
                  className={cn(
                    cellClass,
                    "text-right tabular-nums",
                    !rowCostOk && "border-destructive/40",
                  )}
                  aria-invalid={!rowCostOk ? true : undefined}
                  inputMode="decimal"
                  value={row.buyingPrice}
                  disabled={disabled}
                  onChange={(e) =>
                    patch(row.key, { buyingPrice: e.target.value })
                  }
                  onKeyDown={handleEnter}
                  placeholder={
                    buyingPriceFromSelling(row.unitPrice, buyingSharePct) || "0.00"
                  }
                  aria-label={`Option ${index + 1} cost`}
                />
              </div>
              <div
                className={cn(styles.cell, styles.cellCode)}
                data-label="Barcode"
              >
                <div className={optionShellClass}>
                  <input
                    className="h-full min-w-0 flex-1 border-0 bg-transparent px-2.5 text-base text-[var(--catalog-ink,#15231f)] shadow-none outline-none focus-visible:ring-0 sm:px-2 sm:text-[13px]"
                    value={row.barcode}
                    disabled={disabled}
                    onChange={(e) =>
                      patch(row.key, { barcode: e.target.value })
                    }
                    onKeyDown={handleEnter}
                    placeholder="Scan or type"
                    aria-label={`Option ${index + 1} barcode`}
                  />
                  {onScanBarcode ? (
                    <button
                      type="button"
                      className={styles.scanBtn}
                      disabled={disabled}
                      aria-label={`Scan option ${index + 1} barcode with camera`}
                      onClick={() => onScanBarcode(row.key)}
                    >
                      <ScanBarcode
                        className="size-4 sm:size-3.5"
                        aria-hidden
                      />
                    </button>
                  ) : null}
                </div>
              </div>
              <div className={cn(styles.cell, styles.cellRemove)}>
                {rows.length > 1 ? (
                  <button
                    type="button"
                    className={styles.remove}
                    aria-label={`Remove option ${index + 1}`}
                    disabled={disabled}
                    onClick={() => removeRow(row.key)}
                  >
                    <Trash2 className="size-4 sm:size-3.5" />
                  </button>
                ) : null}
              </div>
              {renderRowHint?.(row, {
                index,
                touched: started,
                sameBarcodeAs: dupIndex >= 0 ? dupIndex + 1 : null,
              })}
            </div>
          );
        })}
        {rows.length < MAX_GROUP_OPTIONS ? (
          <button
            type="button"
            className={cn(styles.ghost, inviteOn && styles.ghostInvite)}
            disabled={disabled}
            onClick={addRow}
            onAnimationEnd={() => setInviteOn(false)}
          >
            <span className={styles.ghostIcon}>
              <Plus className="size-3.5" />
            </span>
            Next size or flavour
          </button>
        ) : null}
      </div>
    </section>
  );
}
