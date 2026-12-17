"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";

import { cn } from "@/lib/utils";

import {
  formatQty,
  packsIn,
  packUnitName,
  pluralUnitName,
  qtyFromPacks,
} from "../_lib/digest-format";

export type QtyUnitMode = "pack" | "single";

export function defaultQtyUnitMode(packSize: number): QtyUnitMode {
  return packSize > 1 ? "pack" : "single";
}

function shownValue(
  value: number,
  packSize: number,
  mode: QtyUnitMode,
): number {
  if (mode === "pack" && packSize > 1) return packsIn(value, packSize);
  return value;
}

/**
 * Quantity stepper for one restock line. The stored value is always base
 * singles (what the accept API takes); when the supplier sells by a pack
 * (e.g. 1 crate = 24 singles) the number can be typed in crates instead, and
 * the same line can still be edited in singles.
 */
export function DigestQuantityField({
  value,
  packSize,
  packUnit,
  mode,
  onModeChange,
  onChange,
  disabled,
  itemLabel,
  className,
}: {
  value: number;
  /** 0 when this line has no supplier pack. */
  packSize: number;
  packUnit?: string | null;
  mode: QtyUnitMode;
  onModeChange: (mode: QtyUnitMode) => void;
  onChange: (nextBaseQty: number) => void;
  disabled?: boolean;
  itemLabel: string;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const hasPack = packSize > 1;
  const unit = packUnitName(packUnit);
  const inPack = hasPack && mode === "pack";
  const unitWord = inPack ? unit : "single";
  const step = inPack ? packSize : 1;
  const inputValue = draft ?? formatQty(shownValue(value, packSize, mode));

  function commit(raw: string) {
    setDraft(raw);
    const trimmed = raw.trim().replace(/,/g, "");
    if (trimmed === "") {
      onChange(0);
      return;
    }
    const n = Number(trimmed);
    if (!Number.isFinite(n) || n < 0) return;
    onChange(inPack ? qtyFromPacks(n, packSize) : n);
  }

  function bump(direction: 1 | -1) {
    setDraft(null);
    onChange(Math.max(0, value + direction * step));
  }

  return (
    <div className={cn("min-w-0", className)}>
      <div
        className={cn(
          "inline-flex h-9 items-stretch border",
          "border-[color-mix(in_srgb,var(--pos-ink,#121A16)_18%,transparent)]",
          "bg-[color-mix(in_srgb,var(--card)_96%,white)]",
          disabled && "opacity-60",
        )}
      >
        <button
          type="button"
          disabled={disabled}
          className="flex w-8 items-center justify-center hover:bg-[color-mix(in_srgb,var(--pos-ink,#121A16)_6%,transparent)] disabled:pointer-events-none"
          onClick={() => bump(-1)}
          aria-label={`Decrease ${itemLabel} by one ${unitWord}`}
        >
          <Minus className="size-3.5" aria-hidden />
        </button>
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          disabled={disabled}
          className="w-11 min-w-0 border-x bg-transparent px-1 text-center text-[13px] font-semibold tabular-nums outline-none focus-visible:bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_7%,transparent)] disabled:pointer-events-none"
          style={{
            borderColor:
              "color-mix(in srgb, var(--pos-ink, #121A16) 12%, transparent)",
          }}
          value={inputValue}
          onChange={(e) => commit(e.target.value)}
          onBlur={() => setDraft(null)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              setDraft(null);
              e.currentTarget.blur();
            }
          }}
          aria-label={`Quantity for ${itemLabel} in ${inPack ? pluralUnitName(unit) : "singles"}`}
        />
        <button
          type="button"
          disabled={disabled}
          className="flex w-8 items-center justify-center hover:bg-[color-mix(in_srgb,var(--pos-ink,#121A16)_6%,transparent)] disabled:pointer-events-none"
          onClick={() => bump(1)}
          aria-label={`Increase ${itemLabel} by one ${unitWord}`}
        >
          <Plus className="size-3.5" aria-hidden />
        </button>
        <span className="flex items-center border-l border-[color-mix(in_srgb,var(--pos-ink,#121A16)_12%,transparent)] px-2 text-[10px] font-medium leading-none text-muted-foreground">
          {inPack
            ? value === packSize
              ? unit
              : pluralUnitName(unit)
            : "single"}
        </span>
      </div>
      {hasPack ? (
        <p className="mt-1 text-[10px] leading-snug text-muted-foreground">
          <span className="tabular-nums">
            {inPack
              ? `= ${formatQty(value)} singles`
              : `= ${formatQty(packsIn(value, packSize))} ${pluralUnitName(unit)}`}
          </span>
          <span aria-hidden> · </span>
          <button
            type="button"
            disabled={disabled}
            className="underline decoration-dotted underline-offset-2 hover:text-foreground disabled:pointer-events-none"
            onClick={() => {
              setDraft(null);
              onModeChange(inPack ? "single" : "pack");
            }}
          >
            {inPack ? "Use singles" : `Use ${pluralUnitName(unit)}`}
          </button>
        </p>
      ) : null}
    </div>
  );
}
