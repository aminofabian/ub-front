"use client";

import type {
  PharmacySortLens,
  PharmacySortLensChoice,
  PharmacySortOption,
} from "@/lib/pharmacy-sort";
import { cn } from "@/lib/utils";

type Props = {
  lenses: readonly PharmacySortLensChoice[];
  lens: PharmacySortLens;
  value: string | null;
  total: number;
  onLensChange: (lens: PharmacySortLens) => void;
  onValueChange: (value: string | null) => void;
};

const optionClass = (active: boolean) =>
  cn(
    "inline-flex h-7 shrink-0 items-center gap-1.5 border px-2 text-[11px] font-semibold leading-none transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#1d4b3b)] focus-visible:ring-inset",
    active
      ? "border-[#1D4B3B] bg-[#1D4B3B] text-[#F4F1EA]"
      : "border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_14%,transparent)] text-foreground hover:border-[#1D4B3B]/45",
  );

function Option({
  option,
  active,
  onClick,
}: {
  option: PharmacySortOption;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={optionClass(active)}
    >
      {option.label}
      <span
        className={cn(
          "font-mono text-[9px] tabular-nums",
          active ? "text-[#F4F1EA]/70" : "text-muted-foreground",
        )}
      >
        {option.count}
      </span>
    </button>
  );
}

/**
 * A single quiet rail inside an open drawer: choose the lens, then narrow without losing
 * the drawer above it. Only lenses that really split this shelf are shown.
 */
export function PharmacySortBar({
  lenses,
  lens,
  value,
  total,
  onLensChange,
  onValueChange,
}: Props) {
  const active = lenses.find((choice) => choice.lens === lens) ?? lenses[0];
  if (!active) return null;

  const options = active.options;
  return (
    <div
      role="group"
      aria-label="Sort this drawer further"
      className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-dashed border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] pt-2 dark:border-border/40"
    >
      <span className="shrink-0 text-[9px] font-semibold uppercase tracking-[0.17em] text-[#1D4B3B] dark:text-emerald-300">
        Sort further
      </span>

      <div
        role="group"
        aria-label="Sort basis"
        className="flex shrink-0 items-center gap-1"
      >
        {lenses.map((choice) => {
          const selected = choice.lens === active.lens;
          return (
            <button
              key={choice.lens}
              type="button"
              aria-pressed={selected}
              onClick={() => onLensChange(choice.lens)}
              className={cn(
                "h-7 border px-2 text-[10.5px] font-semibold leading-none transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#1d4b3b)] focus-visible:ring-inset",
                selected
                  ? "border-[color-mix(in_srgb,var(--pos-primary,#1d4b3b)_32%,transparent)] bg-[color-mix(in_srgb,var(--pos-primary,#1d4b3b)_8%,transparent)] text-foreground"
                  : "border-transparent text-muted-foreground hover:bg-[color-mix(in_srgb,var(--pos-ink,#1c1915)_4%,transparent)] hover:text-foreground",
              )}
            >
              {choice.label}
            </button>
          );
        })}
      </div>

      <span className="hidden h-4 w-px shrink-0 bg-border sm:block" aria-hidden />

      <div role="group" aria-label="Sort options" className="min-w-0 flex-1 overflow-x-auto">
        <div className="flex w-max items-center gap-1.5">
          <button
            type="button"
            aria-pressed={!value}
            onClick={() => onValueChange(null)}
            className={optionClass(!value)}
          >
            All
            <span
              className={cn(
                "font-mono text-[9px] tabular-nums",
                !value ? "text-[#F4F1EA]/70" : "text-muted-foreground",
              )}
            >
              {total}
            </span>
          </button>
          {options.map((option) => (
            <Option
              key={option.key}
              option={option}
              active={value === option.key}
              onClick={() =>
                onValueChange(value === option.key ? null : option.key)
              }
            />
          ))}
        </div>
      </div>
    </div>
  );
}
