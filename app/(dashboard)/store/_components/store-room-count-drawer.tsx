"use client";

import { useEffect, useState } from "react";
import { Loader2, Scale } from "lucide-react";

import {
  dashboardHintClass,
  dashboardInputClass,
} from "@/components/dashboard-page-ui";
import { FormDrawer } from "@/components/form-drawer";
import { Button } from "@/components/ui/button";
import {
  ApiRequestError,
  postStoreRoomMovement,
  type StoreItemRecord,
  type StoreRoomMovementRecord,
} from "@/lib/api";
import { DEFAULT_PROBLEM_TITLE } from "@/lib/problem";
import { cn } from "@/lib/utils";

import { parseStoreCount, storeItemCount, storeItemCountInput } from "../_lib/store-item-count";
import type { StorePackCatalog } from "../_lib/store-item-pack";

function roundCount(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/**
 * One product's physical count against what the store room currently says it has.
 * The difference posts a normal counted adjustment: a loss goes through the wastage
 * path, a surplus is a stock gain. Nothing is written when the count matches.
 */
export function StoreRoomCountDrawer({
  open,
  onOpenChange,
  row,
  connected,
  branchId,
  packCatalog,
  onRecorded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  row: StoreItemRecord | null;
  connected: boolean;
  branchId: string;
  packCatalog: StorePackCatalog | null;
  onRecorded: (movement: StoreRoomMovementRecord) => void;
}) {
  const [counted, setCounted] = useState("0");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const expected = row ? storeItemCount(row, connected) : 0;
  const linked = Boolean(row && connected && row.itemId);
  const wholeOnly = !linked;
  const factor = packCatalog?.displayToHolderFactor ?? 1;
  const unit = factor > 1 ? packCatalog?.catalogPackUnit || "packs" : "units";

  useEffect(() => {
    if (!open) return;
    setCounted(storeItemCountInput(expected));
    setError(null);
    setBusy(false);
    // Re-seed only when the drawer opens for a new row/count.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, row?.id]);

  const parsed = parseStoreCount(counted, wholeOnly);
  const delta = parsed == null ? null : roundCount(parsed - expected);
  const notChanged = delta === 0;
  const canSubmit = Boolean(row) && !busy && parsed != null && delta != null && !notChanged;

  const submit = async () => {
    if (!row || parsed == null || delta == null || delta === 0) return;
    setBusy(true);
    setError(null);
    try {
      const movement = await postStoreRoomMovement({
        storeItemId: row.id,
        direction: delta > 0 ? "in" : "out",
        reason: delta > 0 ? "count_surplus" : "count_correction",
        quantity: Math.abs(delta),
        note: `Counted ${parsed} ${unit} (system said ${expected})`,
        branchId: branchId || null,
      });
      onRecorded(movement);
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof ApiRequestError
          ? err.message
          : err instanceof Error && err.message.trim()
            ? err.message
            : DEFAULT_PROBLEM_TITLE,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      contextLabel="Store room"
      title="Count what is here"
      description={
        row
          ? `System says ${storeItemCountInput(expected)} ${unit}. Enter what you actually counted.`
          : "Pick a product first."
      }
      icon={<Scale className="size-4" aria-hidden />}
      appearance="sharp"
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <span className={cn(dashboardHintClass(), "min-w-0 truncate")}>
            {row ? row.name : null}
          </span>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="button" disabled={!canSubmit} onClick={() => void submit()}>
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              {delta == null
                ? "Enter a count"
                : delta === 0
                  ? "Count matches"
                  : delta > 0
                    ? `Add ${storeItemCountInput(Math.abs(delta))}`
                    : `Remove ${storeItemCountInput(Math.abs(delta))}`}
            </Button>
          </div>
        </div>
      }
    >
      {row ? (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white p-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              System says
            </p>
            <p className="mt-1 text-[26px] font-semibold leading-none tabular-nums tracking-[-0.03em]">
              {storeItemCountInput(expected)}
              <span className="ml-1.5 text-[12px] font-normal text-muted-foreground">
                {unit}
              </span>
            </p>
          </div>
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
              Actually counted
            </span>
            <div className="flex items-center gap-2">
              <input
                className={cn(dashboardInputClass(), "h-11 text-[18px] font-semibold tabular-nums")}
                type="number"
                min={0}
                step={wholeOnly ? "1" : "any"}
                inputMode={wholeOnly ? "numeric" : "decimal"}
                value={counted}
                onChange={(event) => {
                  setCounted(event.target.value);
                  setError(null);
                }}
                autoFocus
                aria-label={`Counted ${unit}`}
              />
              <span className="shrink-0 text-[12px] text-muted-foreground">{unit}</span>
            </div>
          </label>
          {parsed == null ? (
            <p className={cn(dashboardHintClass(), "text-destructive")}>
              {wholeOnly
                ? "Enter a whole number of zero or more."
                : "Enter a number of zero or more."}
            </p>
          ) : notChanged ? (
            <p className={dashboardHintClass()}>
              The count matches the system. Nothing will be posted.
            </p>
          ) : (
            <p
              className={cn(
                dashboardHintClass(),
                delta && delta < 0 ? "text-rose-700" : "text-emerald-800",
              )}
            >
              {delta && delta < 0
                ? `${storeItemCountInput(Math.abs(delta))} ${unit} less than the system. This will be written off.`
                : `${storeItemCountInput(delta ?? 0)} ${unit} more than the system. This will add stock.`}
            </p>
          )}
          {error ? (
            <p className="border border-rose-200 bg-rose-50 px-2.5 py-2 text-[12px] text-rose-800">
              {error}
            </p>
          ) : null}
        </form>
      ) : null}
    </FormDrawer>
  );
}
