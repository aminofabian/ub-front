"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Loader2,
  Minus,
  Package,
  Plus,
  Search,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { FormDrawer } from "@/components/form-drawer";
import { showThemedConfirmToast } from "@/components/super-admin/themed-confirm-toast";
import { Button } from "@/components/ui/button";
import { formatCartQtyLabel, formatCartQtyValue } from "@/components/cashier/cashier-qty-control";
import {
  fetchItems,
  fetchSuppliersPage,
  itemListThumbnailUrl,
  postStandaloneWastage,
  type ItemSummaryRecord,
  type SupplierRecord,
} from "@/lib/api";
import {
  cashierItemDetailLine,
  cashierItemPrimaryLabel,
  isPosSellableSku,
  posCartLineSuffix,
} from "@/lib/cashier-item-display";
import {
  CASHIER_SPOIL_REASONS,
  DEFAULT_CASHIER_SPOIL_REASON,
  cashierSpoilUnitCost,
  type CashierSpoilReasonValue,
} from "@/lib/cashier-spoils";
import { formatMoney } from "@/lib/money";
import { nextIdempotencyKey } from "@/lib/idempotency-key";
import { cn } from "@/lib/utils";

type SpoilsLine = {
  item: ItemSummaryRecord;
  /** Kept as typed so the cashier can clear the field while correcting a number. */
  quantity: string;
  reason: CashierSpoilReasonValue;
  /**
   * One key per submission payload. A retry after an ambiguous timeout sends the
   * same key, so the server replays the first write-off instead of deducting again.
   */
  idempotencyKey: string;
};

/** The supplier whose batches this slip may write off. Name is for the slip copy only. */
type SpoilsSupplier = {
  id: string;
  name: string;
};

type CashierSpoilsDrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  branchId: string;
  currency: string;
  online: boolean;
  /** Pre-scope a slip opened from a supplier's Receive screen. */
  initialSupplier?: SpoilsSupplier | null;
};

function itemLabel(item: ItemSummaryRecord): string {
  return `${cashierItemPrimaryLabel(item)}${posCartLineSuffix(item)}`.trim();
}

function onHandOf(item: ItemSummaryRecord): number | null {
  if (item.stockQty == null || item.stockQty === "") return null;
  const n = Number(item.stockQty);
  return Number.isFinite(n) ? n : null;
}

function onHandLabel(item: ItemSummaryRecord): string | null {
  const n = onHandOf(item);
  if (n == null) return null;
  return n > 0
    ? `${formatCartQtyLabel(n)} on hand`
    : "None on hand at this branch";
}

function quantityOf(line: SpoilsLine): number {
  return Number(String(line.quantity).replace(",", "."));
}

function lineValue(line: SpoilsLine): number {
  const qty = quantityOf(line);
  if (!Number.isFinite(qty) || qty <= 0) return 0;
  return qty * cashierSpoilUnitCost(line.item);
}

function ItemThumb({ item, size = 40 }: { item: ItemSummaryRecord; size?: number }) {
  const thumb = itemListThumbnailUrl(item);
  return (
    <span
      className="relative flex shrink-0 items-center justify-center overflow-hidden border border-border bg-muted/60"
      style={{ width: size, height: size }}
      aria-hidden
    >
      {thumb ? (
        <Image
          src={thumb}
          alt=""
          fill
          sizes={`${size}px`}
          className="object-cover"
          unoptimized
        />
      ) : (
        <Package className="size-4 text-muted-foreground" strokeWidth={1.75} />
      )}
    </span>
  );
}

/**
 * The till's spoils slip: pick what can't be sold, say what happened, write it
 * off at stock cost.
 *
 * Spoils happen mid-shift, so this never borrows the sale cart — a slip is its
 * own small list and can be put down and resumed without touching a customer's
 * sale. It posts the same standalone wastage endpoint the grocery counter and
 * supply-batch screens use, so the stock count, batch pick and ledger stay one
 * record.
 */
export function CashierSpoilsDrawer({
  open,
  onOpenChange,
  branchId,
  currency,
  online,
  initialSupplier,
}: CashierSpoilsDrawerProps) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<ItemSummaryRecord[]>([]);
  const [searchState, setSearchState] = useState<
    "idle" | "loading" | "done" | "error"
  >("idle");
  const [searchError, setSearchError] = useState<string | null>(null);
  const [lines, setLines] = useState<SpoilsLine[]>([]);
  const [note, setNote] = useState("");
  const [defaultReason, setDefaultReason] =
    useState<CashierSpoilReasonValue>(DEFAULT_CASHIER_SPOIL_REASON);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [supplier, setSupplier] = useState<SpoilsSupplier | null>(null);
  const [supplierPickerOpen, setSupplierPickerOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);
  const supplierId = supplier?.id ?? null;
  /** No query, empty slip and a supplier picked: browse what that supplier supplies. */
  const browsingSupplier =
    supplierId != null && query.trim().length === 0 && lines.length === 0;

  // Each visit starts with a fresh search, but an unrecorded slip stays parked
  // so closing the drawer by accident does not lose the lines.
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setQuery("");
      setHits([]);
      setSearchState("idle");
      setSearchError(null);
      setSubmitError(null);
      setSupplierPickerOpen(false);
      if (initialSupplier) {
        // Scope a freshly opened slip to where it was launched from, but keep
        // a supplier the cashier deliberately switched to on a parked slip.
        setSupplier((current) => current ?? initialSupplier);
      }
    }
    wasOpenRef.current = open;
    if (!open) return;
    const timer = window.setTimeout(() => searchRef.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [open, initialSupplier]);

  // A slip belongs to one branch's stock. Moving the till to another branch
  // must not carry yesterday's on-hand or a half-written list across.
  useEffect(() => {
    setLines([]);
    setNote("");
    setQuery("");
    setHits([]);
    setSearchState("idle");
    setSubmitError(null);
    setSupplier(initialSupplier ?? null);
    setSupplierPickerOpen(false);
  }, [branchId, initialSupplier]);

  useEffect(() => {
    if (!open || supplierPickerOpen) return;
    const q = query.trim();
    if (!q && !browsingSupplier) {
      setHits([]);
      setSearchState("idle");
      setSearchError(null);
      return;
    }
    if (!online) {
      setHits([]);
      setSearchState("error");
      setSearchError("Go online to look up a product for the slip.");
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    setSearchState("loading");
    setSearchError(null);
    const timer = window.setTimeout(() => {
      void fetchItems(q || undefined, {
        catalogScope: "SKUS_ONLY",
        size: browsingSupplier ? 48 : 24,
        softAuth: true,
        signal: controller.signal,
        ...(branchId.trim() ? { branchId: branchId.trim() } : {}),
        ...(supplierId ? { linkedSupplierId: supplierId } : {}),
      })
        .then((items) => {
          if (cancelled) return;
          setHits(items.filter(isPosSellableSku));
          setSearchState("done");
        })
        .catch((error: unknown) => {
          if (cancelled || controller.signal.aborted) return;
          setHits([]);
          setSearchState("error");
          setSearchError(
            error instanceof Error
              ? error.message
              : "Could not search the catalog. Try again.",
          );
        });
    }, 260);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [open, supplierPickerOpen, query, online, branchId, supplierId, browsingSupplier]);

  const totalValue = lines.reduce((sum, line) => sum + lineValue(line), 0);
  const showingSearch = query.trim().length > 0 || browsingSupplier;

  const addItem = (item: ItemSummaryRecord) => {
    if (saving) return;
    setSubmitError(null);
    setLines((prev) => {
      const existing = prev.findIndex((line) => line.item.id === item.id);
      if (existing >= 0) {
        const next = [...prev];
        const line = next[existing]!;
        const qty = quantityOf(line);
        const base = Number.isFinite(qty) && qty > 0 ? qty : 0;
        next[existing] = {
          ...line,
          quantity: formatCartQtyValue(base + 1),
          idempotencyKey: nextIdempotencyKey(),
        };
        return next;
      }
      return [
        ...prev,
        {
          item,
          quantity: "1",
          reason: defaultReason,
          idempotencyKey: nextIdempotencyKey(),
        },
      ];
    });
    // Emptying the query brings the slip back into view, with the search still
    // focused so the next product can be typed without a tap.
    setQuery("");
    setHits([]);
    setSearchState("idle");
    window.requestAnimationFrame(() => searchRef.current?.focus());
  };

  const removeLine = (itemId: string) => {
    setLines((prev) => prev.filter((line) => line.item.id !== itemId));
  };

  const setQuantity = (itemId: string, quantity: string) => {
    setLines((prev) =>
      prev.map((line) =>
        line.item.id === itemId
          ? { ...line, quantity, idempotencyKey: nextIdempotencyKey() }
          : line,
      ),
    );
  };

  const stepQuantity = (line: SpoilsLine, delta: number) => {
    const current = quantityOf(line);
    const base = Number.isFinite(current) && current > 0 ? current : 0;
    const weighed = line.item.isWeighed === true;
    const minimum = weighed ? 0.001 : 1;
    const next = Math.max(minimum, base + delta);
    setQuantity(line.item.id, formatCartQtyValue(Number(next.toFixed(3))));
  };

  const setReason = (itemId: string, reason: CashierSpoilReasonValue) => {
    setDefaultReason(reason);
    setLines((prev) =>
      prev.map((line) =>
        line.item.id === itemId
          ? { ...line, reason, idempotencyKey: nextIdempotencyKey() }
          : line,
      ),
    );
  };

  const changeNote = (value: string) => {
    setNote(value);
    // The note rides in every movement reason, so it changes the request body.
    setLines((prev) =>
      prev.map((line) => ({
        ...line,
        idempotencyKey: nextIdempotencyKey(),
      })),
    );
  };

  const clearSlip = () => {
    setLines([]);
    setNote("");
    setSubmitError(null);
  };

  const applySupplier = (next: SupplierRecord | null) => {
    if ((next?.id ?? null) !== supplierId) {
      // The supplier changes the request body (and which batches may be used).
      setLines((prev) =>
        prev.map((line) => ({
          ...line,
          idempotencyKey: nextIdempotencyKey(),
        })),
      );
    }
    setSupplier(next ? { id: next.id, name: next.name } : null);
    setSupplierPickerOpen(false);
    setQuery("");
    setHits([]);
    setSearchState("idle");
    setSearchError(null);
    setSubmitError(null);
    window.requestAnimationFrame(() => searchRef.current?.focus());
  };

  /**
   * The supplier is slip-wide, so changing it after lines are on the slip
   * changes where all of them came from. Confirm rather than silently reattribute.
   */
  const chooseSupplier = (next: SupplierRecord | null) => {
    const nextId = next?.id ?? null;
    if (lines.length > 0 && nextId !== supplierId) {
      showThemedConfirmToast({
        id: "cashier-spoils-supplier-change",
        title: next
          ? `Use ${next.name} for this slip?`
          : "Write off any supplier's stock?",
        description: next
          ? `All ${lines.length} line${lines.length === 1 ? "" : "s"} on this slip will be written off from ${next.name}'s batches.`
          : `This slip will no longer be limited to ${supplier?.name ?? "one supplier"}'s batches.`,
        confirmLabel: next ? "Use this supplier" : "Use any supplier",
        confirmVariant: "default",
        onConfirm: () => applySupplier(next),
      });
      return;
    }
    applySupplier(next);
  };

  const record = async () => {
    if (saving || lines.length === 0) return;
    const bid = branchId.trim();
    if (!bid) {
      setSubmitError("Pick a branch before recording spoils.");
      return;
    }
    if (!online) {
      setSubmitError(
        "Go online to record spoils — this writes straight to stock and the ledger.",
      );
      return;
    }

    const prepared: Array<{ line: SpoilsLine; qty: number }> = [];
    for (const line of lines) {
      const qty = quantityOf(line);
      if (!Number.isFinite(qty) || qty <= 0) {
        setSubmitError(`Enter a quantity for ${itemLabel(line.item)}.`);
        return;
      }
      if (line.item.isWeighed !== true && !Number.isInteger(qty)) {
        setSubmitError(
          `${itemLabel(line.item)} is sold by the piece — use a whole quantity.`,
        );
        return;
      }
      prepared.push({ line, qty });
    }

    setSaving(true);
    setSubmitError(null);
    const noteText = note.trim();
    const reasonText = (
      `Till spoils${supplier ? ` from ${supplier.name}` : ""}${
        noteText ? ` — ${noteText}` : ""
      }`
    ).slice(0, 235);
    let done = 0;
    try {
      for (const entry of prepared) {
        await postStandaloneWastage(
          {
            branchId: bid,
            itemId: entry.line.item.id,
            quantity: Number(entry.qty.toFixed(4)),
            unitCost: cashierSpoilUnitCost(entry.line.item),
            reason: reasonText,
            wastageReason: entry.line.reason,
            ...(supplierId ? { supplierId } : {}),
          },
          entry.line.idempotencyKey,
        );
        done += 1;
      }
      const value = prepared.reduce(
        (sum, entry) => sum + entry.qty * cashierSpoilUnitCost(entry.line.item),
        0,
      );
      toast.success(
        prepared.length === 1 ? "Spoil recorded" : `${prepared.length} spoils recorded`,
        {
          description: `${formatMoney(value, currency)} estimated cost written off${
            supplier ? ` from ${supplier.name}` : ""
          }. Stock is corrected.`,
        },
      );
      // The recorded slip is done; the next one starts clean.
      setLines([]);
      setNote("");
      setQuery("");
      setHits([]);
      setSearchState("idle");
      setDefaultReason(DEFAULT_CASHIER_SPOIL_REASON);
      setSubmitError(null);
      setSupplier(null);
      setSupplierPickerOpen(false);
      onOpenChange(false);
    } catch (error: unknown) {
      // Keep what the server did not take. The next click resumes from the
      // first line that failed instead of writing the earlier lines twice.
      setLines(prepared.slice(done).map((entry) => entry.line));
      const message =
        error instanceof Error ? error.message : "Could not record the spoils.";
      setSubmitError(
        done > 0
          ? `${done} of ${prepared.length} recorded, then stopped: ${message}`
          : message,
      );
    } finally {
      setSaving(false);
    }
  };

  const handleOpenChange = (next: boolean) => {
    if (!next && saving) return;
    onOpenChange(next);
  };

  return (
    <FormDrawer
      open={open}
      onOpenChange={handleOpenChange}
      title="Record spoils"
      contextLabel="Till write-off"
      description="Take what can't be sold off the shelf. Pick the product, say what happened, and the stock count is corrected at cost. Name a supplier to write off only their stock."
      icon={<Trash2 className="size-4" aria-hidden />}
      width="default"
      appearance="sharp"
      bodyLayout="fill"
      footer={
        <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <div className="min-w-0">
            {lines.length > 0 ? (
              <>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Est. write-off at cost
                </p>
                <p className="mt-0.5 font-heading text-[22px] leading-none tabular-nums tracking-[-0.02em] text-foreground">
                  {formatMoney(totalValue, currency)}
                </p>
              </>
            ) : (
              <p className="text-[12px] text-muted-foreground">
                Add a product to start the slip.
              </p>
            )}
          </div>
          <div className="flex shrink-0 gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-10 flex-1 rounded-none text-[13px] sm:flex-none"
              onClick={() => handleOpenChange(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className="h-10 flex-1 rounded-none text-[13px] sm:flex-none"
              onClick={() => void record()}
              disabled={saving || lines.length === 0 || !online}
            >
              {saving ? "Recording…" : "Record spoils"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col">
        {supplierPickerOpen ? (
          <SupplierPicker
            online={online}
            current={supplier}
            onChoose={chooseSupplier}
            onClose={() => {
              setSupplierPickerOpen(false);
              window.requestAnimationFrame(() => searchRef.current?.focus());
            }}
          />
        ) : (
          <>
            <div className="shrink-0 border-b border-border/60 px-4 pb-3 pt-3 sm:px-5">
              {supplier ? (
                <div className="mb-2 flex items-center gap-2 border border-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_35%,transparent)] bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_6%,white)] px-2.5 py-2">
                  <Truck
                    className="size-4 shrink-0 text-[var(--pos-primary,#1D4B3B)]"
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                      Stock from supplier
                    </p>
                    <p className="truncate text-[13px] font-semibold leading-snug text-foreground">
                      {supplier.name}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSupplierPickerOpen(true)}
                    disabled={saving}
                    className="shrink-0 text-[11px] font-semibold text-[var(--pos-primary,#1D4B3B)] underline underline-offset-2 disabled:opacity-50"
                  >
                    Change
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setSupplierPickerOpen(true)}
                  disabled={saving}
                  className="mb-2 flex w-full items-center gap-2 border border-dashed border-border px-2.5 py-1.5 text-left text-[12px] text-muted-foreground transition-colors hover:border-[var(--pos-primary,#1D4B3B)] hover:text-foreground disabled:opacity-60"
                >
                  <Truck className="size-3.5 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold text-foreground">
                      Stock from a supplier?
                    </span>{" "}
                    Pick them to only write off their stock.
                  </span>
                  <span aria-hidden>→</span>
                </button>
              )}
              <label className="relative block">
                <span className="sr-only">Search a product to write off</span>
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <input
                  ref={searchRef}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  disabled={saving}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  inputMode="search"
                  placeholder={
                    supplier
                      ? `Search ${supplier.name}'s products…`
                      : "Search by name, code or barcode…"
                  }
                  className="h-10 w-full border border-border bg-white pl-8 pr-9 text-[13px] outline-none placeholder:text-muted-foreground focus-visible:border-[var(--pos-primary,#1D4B3B)] disabled:opacity-60"
                />
                {query ? (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setQuery("");
                      searchRef.current?.focus();
                    }}
                    className="absolute right-1 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                ) : null}
              </label>
              {submitError ? (
                <p
                  role="alert"
                  className="mt-2 border border-destructive/35 bg-destructive/[0.06] px-2.5 py-2 text-[12px] leading-snug text-destructive"
                >
                  {submitError}
                </p>
              ) : null}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 sm:px-5">
              {showingSearch ? (
                <SearchResults
                  query={query}
                  hits={hits}
                  searching={searchState === "loading"}
                  error={searchState === "error" ? searchError : null}
                  lines={lines}
                  onAdd={addItem}
                  saving={saving}
                  browsingSupplier={browsingSupplier}
                  supplierName={supplier?.name ?? null}
                />
              ) : (
                <>
                  {lines.length === 0 ? (
                    <div className="border border-dashed border-border bg-muted/20 px-4 py-8 text-center">
                      <span className="mx-auto flex size-10 items-center justify-center border border-border bg-white text-muted-foreground">
                        <Trash2 className="size-4" aria-hidden />
                      </span>
                      <p className="mt-2.5 text-[13px] font-semibold text-foreground">
                        Nothing on the slip yet
                      </p>
                      <p className="mx-auto mt-1 max-w-[30ch] text-[12px] leading-relaxed text-muted-foreground">
                        Search the product above and tap it to add a line. Then say
                        what happened.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                          On this slip · {lines.length} line
                          {lines.length === 1 ? "" : "s"}
                        </p>
                        <button
                          type="button"
                          onClick={clearSlip}
                          disabled={saving}
                          className="text-[11px] text-muted-foreground underline underline-offset-2 hover:text-foreground disabled:opacity-50"
                        >
                          Clear slip
                        </button>
                      </div>
                      <ul className="space-y-2">
                        {lines.map((line) => (
                          <SpoilsLineRow
                            key={line.item.id}
                            line={line}
                            saving={saving}
                            currency={currency}
                            onQuantity={(qty) => setQuantity(line.item.id, qty)}
                            onStep={(delta) => stepQuantity(line, delta)}
                            onReason={(reason) => setReason(line.item.id, reason)}
                            onRemove={() => removeLine(line.item.id)}
                          />
                        ))}
                      </ul>
                      <label className="block pt-0.5">
                        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                          Note (optional)
                        </span>
                        <input
                          value={note}
                          onChange={(event) => changeNote(event.target.value)}
                          disabled={saving}
                          maxLength={180}
                          placeholder="e.g. dropped a crate by the dairy shelf"
                          className="mt-1 h-10 w-full border border-border bg-white px-2.5 text-[13px] outline-none placeholder:text-muted-foreground focus-visible:border-[var(--pos-primary,#1D4B3B)] disabled:opacity-60"
                        />
                      </label>
                    </div>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </FormDrawer>
  );
}

function SearchResults({
  query,
  hits,
  searching,
  error,
  lines,
  saving,
  onAdd,
  browsingSupplier = false,
  supplierName = null,
}: {
  query: string;
  hits: ItemSummaryRecord[];
  searching: boolean;
  error: string | null;
  lines: SpoilsLine[];
  saving: boolean;
  onAdd: (item: ItemSummaryRecord) => void;
  browsingSupplier?: boolean;
  supplierName?: string | null;
}) {
  if (error) {
    return (
      <p
        role="alert"
        className="border border-destructive/35 bg-destructive/[0.06] px-3 py-2.5 text-[12px] leading-snug text-destructive"
      >
        {error}
      </p>
    );
  }
  if (searching && hits.length === 0) {
    return (
      <p className="flex items-center justify-center gap-2 py-8 text-[12px] text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Looking up products…
      </p>
    );
  }
  if (hits.length === 0) {
    if (browsingSupplier) {
      return (
        <div className="border border-dashed border-border bg-muted/20 px-4 py-8 text-center">
          <p className="text-[13px] font-semibold text-foreground">
            No products from {supplierName ?? "this supplier"} yet
          </p>
          <p className="mx-auto mt-1 max-w-[34ch] text-[12px] leading-relaxed text-muted-foreground">
            Link their products in Suppliers, or choose any supplier to search
            all stock.
          </p>
        </div>
      );
    }
    return (
      <div className="border border-dashed border-border bg-muted/20 px-4 py-8 text-center">
        <p className="text-[13px] font-semibold text-foreground">
          No product matches “{query.trim()}”
        </p>
        <p className="mt-1 text-[12px] text-muted-foreground">
          Check the spelling, or search by the barcode.
        </p>
      </div>
    );
  }
  return (
    <>
      {browsingSupplier ? (
        <p className="mb-1.5 px-0.5 text-[11px] text-muted-foreground">
          Products supplied by {supplierName ?? "this supplier"} · search to
          narrow the list.
        </p>
      ) : null}
      <ul className="space-y-1.5" aria-label="Products to add to the spoils slip">
      {hits.map((item) => {
        const onSlip = lines.some((line) => line.item.id === item.id);
        const stock = onHandLabel(item);
        const detail = cashierItemDetailLine(item);
        const meta = [detail, stock].filter(Boolean).join(" · ");
        return (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => onAdd(item)}
              disabled={saving}
              className={cn(
                "flex w-full items-center gap-2.5 border border-border bg-white px-2.5 py-2 text-left transition-colors",
                "hover:border-[var(--pos-primary,#1D4B3B)] hover:bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_5%,white)]",
                "disabled:opacity-60",
              )}
            >
              <ItemThumb item={item} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold leading-snug text-foreground">
                  {itemLabel(item)}
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                  {meta}
                </span>
              </span>
              <span className="shrink-0 text-[11px] font-semibold text-[var(--pos-primary,#1D4B3B)]">
                {onSlip ? "Add one more" : "Add"}
              </span>
            </button>
          </li>
        );
      })}
      </ul>
    </>
  );
}

function SupplierPicker({
  online,
  current,
  onChoose,
  onClose,
}: {
  online: boolean;
  current: SpoilsSupplier | null;
  onChoose: (supplier: SupplierRecord | null) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<SupplierRecord[]>([]);
  const [state, setState] = useState<"loading" | "done" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!online) {
      setRows([]);
      setState("error");
      setError("Go online to look up suppliers for this slip.");
      return;
    }
    let cancelled = false;
    setState("loading");
    setError(null);
    const timer = window.setTimeout(
      () => {
        void fetchSuppliersPage({
          ...(query.trim() ? { search: query.trim() } : {}),
          page: 0,
          size: 50,
        })
          .then((page) => {
            if (cancelled) return;
            setRows(page.content);
            setState("done");
          })
          .catch((reason: unknown) => {
            if (cancelled) return;
            setRows([]);
            setState("error");
            setError(
              reason instanceof Error
                ? reason.message
                : "Could not load suppliers. Try again.",
            );
          });
      },
      query.trim() ? 260 : 0,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, online]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-border/60 px-4 pb-3 pt-3 sm:px-5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--pos-primary,#1D4B3B)]">
              Who supplied this stock?
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
              Pick a supplier and we&apos;ll only write off batches that came
              from them.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Back
          </button>
        </div>
        <label className="relative mt-2.5 block">
          <span className="sr-only">Search suppliers</span>
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            inputMode="search"
            placeholder="Search suppliers by name or code…"
            className="h-10 w-full border border-border bg-white pl-8 pr-3 text-[13px] outline-none placeholder:text-muted-foreground focus-visible:border-[var(--pos-primary,#1D4B3B)]"
          />
        </label>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 sm:px-5">
        <div className="space-y-1.5">
          {current ? (
            <button
              type="button"
              onClick={() => onChoose(null)}
              className="flex w-full items-center gap-2.5 border border-dashed border-border px-2.5 py-2 text-left hover:border-[var(--pos-primary,#1D4B3B)] hover:bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_5%,white)]"
            >
              <span className="flex size-8 shrink-0 items-center justify-center border border-border bg-muted/40 text-muted-foreground">
                <Package className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold text-foreground">
                  Any supplier
                </span>
                <span className="block text-[11px] text-muted-foreground">
                  Search all stock — don&apos;t limit the write-off
                </span>
              </span>
            </button>
          ) : null}

          {state === "error" ? (
            <p
              role="alert"
              className="border border-destructive/35 bg-destructive/[0.06] px-3 py-2.5 text-[12px] leading-snug text-destructive"
            >
              {error}
            </p>
          ) : state === "loading" && rows.length === 0 ? (
            <p className="flex items-center justify-center gap-2 py-8 text-[12px] text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Looking up suppliers…
            </p>
          ) : rows.length === 0 ? (
            <div className="border border-dashed border-border bg-muted/20 px-4 py-8 text-center">
              <p className="text-[13px] font-semibold text-foreground">
                {query.trim()
                  ? `No supplier matches “${query.trim()}”`
                  : "No suppliers yet"}
              </p>
              <p className="mt-1 text-[12px] text-muted-foreground">
                {query.trim()
                  ? "Check the spelling, or clear the search."
                  : "Add suppliers in Suppliers, then come back to the slip."}
              </p>
            </div>
          ) : (
            <ul
              className="space-y-1.5"
              aria-label="Suppliers to scope this spoils slip to"
            >
              {rows.map((row) => {
                const detail =
                  [row.code, row.supplierNumber].filter(Boolean).join(" · ") ||
                  "Supplier";
                return (
                  <li key={row.id}>
                    <button
                      type="button"
                      onClick={() => onChoose(row)}
                      className="flex w-full items-center gap-2.5 border border-border bg-white px-2.5 py-2 text-left transition-colors hover:border-[var(--pos-primary,#1D4B3B)] hover:bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_5%,white)]"
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center border border-border bg-muted/40 text-muted-foreground">
                        <Truck className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold leading-snug text-foreground">
                          {row.name}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                          {detail}
                        </span>
                      </span>
                      <span className="shrink-0 text-[11px] font-semibold text-[var(--pos-primary,#1D4B3B)]">
                        Choose
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function SpoilsLineRow({
  line,
  saving,
  currency,
  onQuantity,
  onStep,
  onReason,
  onRemove,
}: {
  line: SpoilsLine;
  saving: boolean;
  currency: string;
  onQuantity: (quantity: string) => void;
  onStep: (delta: number) => void;
  onReason: (reason: CashierSpoilReasonValue) => void;
  onRemove: () => void;
}) {
  const label = itemLabel(line.item);
  const weighed = line.item.isWeighed === true;
  const stock = onHandOf(line.item);
  const qty = quantityOf(line);
  const overStock = stock != null && Number.isFinite(qty) && qty > stock;
  const stockText = onHandLabel(line.item);
  const value = lineValue(line);

  return (
    <li className="border border-border bg-white">
      <div className="flex items-start gap-2 px-2.5 pt-2.5">
        <ItemThumb item={line.item} size={36} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold leading-snug text-foreground">
            {label}
          </p>
          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
            {[cashierItemDetailLine(line.item), stockText]
              .filter(Boolean)
              .join(" · ")}
            {value > 0 ? ` · ${formatMoney(value, currency)} est.` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={onRemove}
          disabled={saving}
          aria-label={`Remove ${label} from the slip`}
          className="-mr-1 -mt-1 flex size-8 shrink-0 items-center justify-center text-muted-foreground hover:text-destructive disabled:opacity-50"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 px-2.5 pb-2.5 pt-2">
        <div className="inline-flex h-9 shrink-0 items-center border border-border bg-white">
          <button
            type="button"
            onClick={() => onStep(-1)}
            disabled={saving}
            aria-label={`One less ${label}`}
            className="flex size-8 items-center justify-center text-foreground hover:bg-muted disabled:opacity-50"
          >
            <Minus className="size-3.5" aria-hidden />
          </button>
          <input
            value={line.quantity}
            onChange={(event) => onQuantity(event.target.value)}
            disabled={saving}
            aria-label={`Quantity of ${label}`}
            inputMode={weighed ? "decimal" : "numeric"}
            autoComplete="off"
            className="h-9 w-12 border-0 bg-transparent px-0 text-center text-[13px] font-semibold tabular-nums outline-none focus-visible:bg-muted/50 disabled:opacity-60"
          />
          <button
            type="button"
            onClick={() => onStep(1)}
            disabled={saving}
            aria-label={`One more ${label}`}
            className="flex size-8 items-center justify-center text-foreground hover:bg-muted disabled:opacity-50"
          >
            <Plus className="size-3.5" aria-hidden />
          </button>
        </div>

        <select
          value={line.reason}
          onChange={(event) =>
            onReason(event.target.value as CashierSpoilReasonValue)
          }
          disabled={saving}
          aria-label={`Reason for ${label}`}
          className="h-9 min-w-[8.5rem] flex-1 border border-border bg-white px-2 text-[12px] font-medium text-foreground outline-none focus-visible:border-[var(--pos-primary,#1D4B3B)] disabled:opacity-60"
        >
          {CASHIER_SPOIL_REASONS.map((reason) => (
            <option key={reason.value} value={reason.value}>
              {reason.label}
            </option>
          ))}
        </select>
      </div>

      {overStock && stockText ? (
        <p className="-mt-1 px-2.5 pb-2 text-[11px] text-amber-700 dark:text-amber-300">
          More than the {formatCartQtyLabel(stock ?? 0)} on hand.
        </p>
      ) : null}
    </li>
  );
}
