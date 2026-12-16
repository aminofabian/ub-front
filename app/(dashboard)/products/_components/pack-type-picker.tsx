"use client";

import { PACK_TYPE_CHOICES, packsRemainingLabel } from "../_utils";
import {
  productFormHintClass,
  productFormLabelClass,
} from "./product-form-styles";
import { cn } from "@/lib/utils";

type PackTypePickerProps = {
  value: string;
  onChange: (next: string) => void;
  /** Whole packs on hand, so the shelf phrase can be previewed. */
  onHand?: number | null;
};

function titleCase(word: string): string {
  const t = word.trim();
  if (!t) return t;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function PackTypePicker({ value, onChange, onHand = null }: PackTypePickerProps) {
  const current = value.trim().toLowerCase();
  const known = PACK_TYPE_CHOICES.some((choice) => choice === current);
  const custom = current && !known ? value.trim() : "";
  const preview =
    current && onHand != null
      ? packsRemainingLabel(onHand, current)
      : current
        ? packsRemainingLabel(3, current)
        : null;

  return (
    <div className="flex flex-col gap-1.5">
      <span className={productFormLabelClass}>What do you call one pack?</span>
      <div className="flex flex-wrap gap-1" role="listbox" aria-label="Pack type">
        {PACK_TYPE_CHOICES.map((choice) => {
          const selected = current === choice;
          return (
            <button
              key={choice}
              type="button"
              role="option"
              aria-selected={selected}
              className={cn(
                "h-7 border px-2 text-[11px] font-medium capitalize",
                selected
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-foreground hover:border-foreground/30",
              )}
              onClick={() => onChange(choice)}
            >
              {titleCase(choice)}
            </button>
          );
        })}
      </div>
      <label className="flex flex-col gap-1">
        <span className={productFormHintClass}>Or type your own — head, tin, handful</span>
        <input
          className="h-8 w-full border border-border bg-background px-2 text-[13px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
          value={custom}
          placeholder="Your word"
          maxLength={24}
          autoComplete="off"
          aria-label="Custom pack type"
          onChange={(event) => onChange(event.target.value.trim().toLowerCase())}
        />
      </label>
      {preview ? (
        <p className="text-[12px] font-medium text-foreground">{preview}</p>
      ) : (
        <p className={productFormHintClass}>
          Stock will use this word — 3 cartons remaining, 1 bunch remaining.
        </p>
      )}
    </div>
  );
}
