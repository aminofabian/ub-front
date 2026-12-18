"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Loader2, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { dashboardSelectClass } from "@/components/dashboard-page-ui";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  previewStockCostSync,
  syncStockCosts,
  type BranchRecord,
  type StockCostSyncRecord,
} from "@/lib/api";
import {
  chunkItemIds,
  mergeStockCostSyncRecords,
  STOCK_COST_SYNC_BATCH_SIZE,
} from "./stock-cost-sync-batches";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  itemIds: string[];
  branches: BranchRecord[];
  defaultBranchId?: string | null;
  currencyCode: string;
  onSynced: (result: StockCostSyncRecord, notice?: string) => void;
};

function count(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

function messageOf(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Could not sync stock costs.";
}

export function SyncStockCostsDialog({
  open,
  onOpenChange,
  itemIds,
  branches,
  defaultBranchId,
  currencyCode,
  onSynced,
}: Props) {
  const activeBranches = useMemo(
    () => branches.filter((branch) => branch.active),
    [branches],
  );
  const [branchId, setBranchId] = useState("");
  const [preview, setPreview] = useState<StockCostSyncRecord | null>(null);
  const [result, setResult] = useState<StockCostSyncRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [batchProgress, setBatchProgress] = useState("");
  const [error, setError] = useState("");
  const chunks = useMemo(() => chunkItemIds(itemIds), [itemIds]);

  useEffect(() => {
    if (!open) return;
    const requested = defaultBranchId?.trim() || "";
    setBranchId(
      requested && activeBranches.some((branch) => branch.id === requested)
        ? requested
        : "",
    );
    setPreview(null);
    setResult(null);
    setBatchProgress("");
    setError("");
  }, [open, activeBranches, defaultBranchId]);

  useEffect(() => {
    if (!open || result) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    setPreview(null);
    setBatchProgress("");
    const branch = branchId || null;
    void (async () => {
      const parts: StockCostSyncRecord[] = [];
      try {
        if (chunks.length === 0) {
          if (!cancelled) setError("Select at least one product.");
          return;
        }
        for (let index = 0; index < chunks.length; index += 1) {
          if (cancelled) return;
          if (chunks.length > 1) {
            setBatchProgress(
              `Checking batch ${index + 1} of ${chunks.length}…`,
            );
          }
          parts.push(
            await previewStockCostSync({
              itemIds: chunks[index] ?? [],
              branchId: branch,
            }),
          );
        }
        if (!cancelled) setPreview(mergeStockCostSyncRecords(parts));
      } catch (nextError) {
        if (!cancelled) setError(messageOf(nextError));
      } finally {
        if (!cancelled) {
          setLoading(false);
          setBatchProgress("");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [branchId, chunks, open, result]);

  const onApply = async () => {
    if (!preview || preview.itemsRecosted === 0 || applying) return;
    setApplying(true);
    setError("");
    setBatchProgress("");
    const branch = branchId || null;
    const applied: StockCostSyncRecord[] = [];
    try {
      for (let index = 0; index < chunks.length; index += 1) {
        if (chunks.length > 1) {
          setBatchProgress(`Syncing batch ${index + 1} of ${chunks.length}…`);
        }
        applied.push(
          await syncStockCosts({
            itemIds: chunks[index] ?? [],
            branchId: branch,
          }),
        );
      }
      const next = mergeStockCostSyncRecords(applied);
      setResult(next);
      onSynced(next);
    } catch (nextError) {
      if (applied.length > 0) {
        const partial = mergeStockCostSyncRecords(applied);
        setResult(partial);
        const notice = `Synced ${count(partial.itemsRecosted, "product")}. The rest could not be synced: ${messageOf(nextError)}`;
        setError(notice);
        onSynced(partial, notice);
      } else {
        setError(messageOf(nextError));
      }
    } finally {
      setApplying(false);
      setBatchProgress("");
    }
  };

  const skipped: string[] = [];
  if (preview) {
    if (preview.itemsWithoutBuyingPrice > 0) {
      skipped.push(
        `${count(preview.itemsWithoutBuyingPrice, "product")} with no buying price — left untouched`,
      );
    }
    if (preview.itemsWithoutStock > 0) {
      skipped.push(
        `${count(preview.itemsWithoutStock, "product")} with no stock on hand — skipped`,
      );
    }
    if (preview.itemsAlreadyInSync > 0) {
      skipped.push(
        `${count(preview.itemsAlreadyInSync, "product")} already at the buying price`,
      );
    }
    if (preview.missingItems > 0) {
      skipped.push(
        `${count(preview.missingItems, "selected item")} not found in this catalog`,
      );
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (applying) return;
        if (!next) {
          setPreview(null);
          setResult(null);
          setError("");
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RefreshCw className="size-4 text-primary" aria-hidden />
            Sync stock costs
          </DialogTitle>
          <DialogDescription>
            Set the cost of stock you already hold to each product&apos;s
            current buying price.
            {chunks.length > 1
              ? ` Larger selections are updated ${STOCK_COST_SYNC_BATCH_SIZE.toLocaleString()} products at a time.`
              : ""}
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <div
            role="status"
            className="flex flex-col gap-1 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.07] px-4 py-3.5 text-sm leading-relaxed text-emerald-950 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-50"
          >
            <div className="flex items-start gap-3">
              <CheckCircle2
                className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-hidden
              />
              <div className="min-w-0 flex-1">
                <p className="font-medium text-foreground">
                  Synced{" "}
                  {count(result.itemsRecosted, "product")} ·{" "}
                  {count(result.batchesRecosted, "cost layer")}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  Stock value for these products moved from{" "}
                  <span className="tabular-nums">
                    {formatMoney(result.valueBefore, currencyCode)}
                  </span>{" "}
                  to{" "}
                  <span className="font-medium tabular-nums text-foreground">
                    {formatMoney(result.valueAfter, currencyCode)}
                  </span>
                  .
                </p>
                {error ? (
                  <p role="alert" className="mt-2 text-xs text-destructive">
                    {error}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold text-foreground">
                Branch
              </span>
              <select
                className={dashboardSelectClass(loading || applying)}
                disabled={loading || applying}
                value={branchId}
                onChange={(event) => setBranchId(event.target.value)}
              >
                <option value="">All branches</option>
                {activeBranches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </label>

            <p className="rounded-md border border-amber-500/30 bg-amber-500/[0.08] px-3 py-2 text-xs leading-relaxed text-foreground/90">
              This rewrites the recorded cost of stock on hand. Stock value and
              the cost used for future sales will change. Receipts and past
              sales stay as recorded.
            </p>

            {loading ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden />
                {batchProgress || "Checking the selected products…"}
              </div>
            ) : preview ? (
              preview.itemsRecosted === 0 ? (
                <p className="rounded-md border border-border/60 bg-muted/25 px-3 py-2 text-sm leading-relaxed text-foreground">
                  Nothing to sync — no on-hand stock changes to its buying price.
                </p>
              ) : (
                <div className="space-y-2 rounded-xl border border-border/60 bg-muted/20 px-4 py-3 text-sm">
                  <p className="font-medium text-foreground">
                    {count(preview.itemsRecosted, "product")} ·{" "}
                    {count(preview.batchesRecosted, "cost layer")} will be
                    updated
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Stock value for these products:{" "}
                    <span className="tabular-nums">
                      {formatMoney(preview.valueBefore, currencyCode)}
                    </span>{" "}
                    →{" "}
                    <span className="font-semibold tabular-nums text-foreground">
                      {formatMoney(preview.valueAfter, currencyCode)}
                    </span>
                  </p>
                </div>
              )
            ) : null}

            {skipped.length > 0 ? (
              <ul className="list-inside list-disc space-y-1 text-xs leading-relaxed text-muted-foreground">
                {skipped.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            ) : null}

            {error ? (
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            ) : null}
          </div>
        )}

        <DialogFooter>
          {result ? (
            <Button
              type="button"
              onClick={() => {
                setPreview(null);
                setResult(null);
                setError("");
                onOpenChange(false);
              }}
            >
              Done
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={applying}
                onClick={() => {
                  setPreview(null);
                  setResult(null);
                  setError("");
                  onOpenChange(false);
                }}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={
                  applying ||
                  loading ||
                  !preview ||
                  preview.itemsRecosted === 0
                }
                onClick={() => void onApply()}
              >
                {applying ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    {batchProgress || "Syncing…"}
                  </>
                ) : (
                  <span
                    className={cn(
                      preview?.itemsRecosted === 0 && "text-muted-foreground",
                    )}
                  >
                    Sync{" "}
                    {preview && preview.itemsRecosted > 0
                      ? count(preview.itemsRecosted, "product")
                      : "stock costs"}
                  </span>
                )}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
