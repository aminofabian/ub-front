"use client";

import { Check, Loader2 } from "lucide-react";

import type { CountCycleBatchLine } from "@/lib/api";
import { cn } from "@/lib/utils";

import { CountQtyInput } from "./count-qty-input";
import { COUNT_TONE } from "./count-tone";
import { ProductThumb } from "./product-thumb";

type Props = {
  line: CountCycleBatchLine;
  showSystemStock: boolean;
  saving: boolean;
  inputRef: (input: HTMLInputElement | null) => void;
  onCommit: (lineId: string, countedQty: number) => Promise<boolean>;
  onNext: (lineId: string) => void;
  /** True for the count that just landed, so the tick stamps once. */
  justLanded?: boolean;
};

/** The code on the shelf label. SKU stays searchable, it is not what the counter reads. */
export function batchCountMeta(line: CountCycleBatchLine): string {
  const barcode = line.barcode?.trim() || null;
  return [barcode, line.aisle ? `Aisle ${line.aisle}` : null, line.unitType]
    .filter(Boolean)
    .join(" · ");
}

/** One product on the shelf: what it is, and a big box for what's physically there. */
export function BatchCountRow({ line, showSystemStock, saving, inputRef, onCommit, onNext, justLanded }: Props) {
  const counted = line.countedQty != null;
  const meta = batchCountMeta(line);

  return (
    <div
      className={cn(
        "flex items-center gap-3 px-3 py-3.5 transition-colors duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
        counted && COUNT_TONE.tealWash,
      )}
    >
      <ProductThumb name={line.itemName} imageUrl={line.imageUrl} />
      <div className="min-w-0 flex-1">
        <p className={cn("line-clamp-2 text-[15px] font-medium leading-snug", COUNT_TONE.ink)}>
          {line.itemName}
        </p>
        {meta ? (
          <p className={cn("mt-0.5 truncate text-[12px] leading-snug", COUNT_TONE.mute)}>{meta}</p>
        ) : null}
        {showSystemStock && line.systemQty != null ? (
          <p className={cn("mt-0.5 text-[12px] tabular-nums", COUNT_TONE.faint)}>
            System says {Number(line.systemQty)}
          </p>
        ) : null}
      </div>
      <span
        className={cn(
          "flex size-5 shrink-0 items-center justify-center",
          COUNT_TONE.teal,
        )}
        aria-hidden
      >
        {saving ? <Loader2 className="size-4 animate-spin" /> : null}
        {!saving && counted ? (
          <Check
            key={justLanded ? "land" : "set"}
            className={cn("size-4 stroke-[2.5]", justLanded && "clerk-stamp")}
          />
        ) : null}
      </span>
      <CountQtyInput
        label={`Count for ${line.itemName}`}
        savedQty={line.countedQty}
        inputRef={inputRef}
        onCommit={(qty) => onCommit(line.lineId, qty)}
        onNext={() => onNext(line.lineId)}
      />
    </div>
  );
}

/** Cashier-style tile for the same count: photo, barcode, and the qty box. */
export function BatchCountGridCard({ line, showSystemStock, saving, inputRef, onCommit, onNext, justLanded }: Props) {
  const counted = line.countedQty != null;
  const barcode = line.barcode?.trim() || null;

  return (
    <div
      className={cn(
        "flex h-full min-w-0 flex-col overflow-hidden border border-[color-mix(in_srgb,var(--op-ink,#121a16)_10%,transparent)] bg-[var(--op-surface,#fcfaf5)]",
        counted && COUNT_TONE.tealWash,
      )}
    >
      <ProductThumb
        name={line.itemName}
        imageUrl={line.imageUrl}
        className="aspect-[4/3] w-full border-b border-[color-mix(in_srgb,var(--op-ink,#121a16)_8%,transparent)]"
      />
      <div className="flex min-h-0 flex-1 flex-col gap-1 px-2 pb-2 pt-1.5">
        <p className={cn("line-clamp-2 text-[12px] font-semibold leading-snug sm:text-[13px]", COUNT_TONE.ink)}>
          {line.itemName}
        </p>
        <p className={cn("truncate font-mono text-[11px] tabular-nums", barcode ? COUNT_TONE.mute : COUNT_TONE.faint)}>
          {barcode ?? "No barcode"}
        </p>
        {showSystemStock && line.systemQty != null ? (
          <p className={cn("text-[11px] tabular-nums", COUNT_TONE.faint)}>
            System {Number(line.systemQty)}
          </p>
        ) : null}
        <div className="mt-auto flex items-center gap-1.5 pt-1">
          <span className={cn("flex size-5 shrink-0 items-center justify-center", COUNT_TONE.teal)} aria-hidden>
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            {!saving && counted ? (
              <Check
                key={justLanded ? "land" : "set"}
                className={cn("size-4 stroke-[2.5]", justLanded && "clerk-stamp")}
              />
            ) : null}
          </span>
          <CountQtyInput
            label={`Count for ${line.itemName}`}
            savedQty={line.countedQty}
            inputRef={inputRef}
            onCommit={(qty) => onCommit(line.lineId, qty)}
            onNext={() => onNext(line.lineId)}
            className="h-12 w-full min-w-0 text-center text-[18px]"
          />
        </div>
      </div>
    </div>
  );
}
