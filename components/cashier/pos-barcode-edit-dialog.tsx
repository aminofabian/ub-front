"use client";

import { Loader2, ScanBarcode } from "lucide-react";
import { useEffect, useRef, useState, type SyntheticEvent } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiRequestError, setItemBarcode } from "@/lib/api";

/**
 * The same rule as the backend's `ItemCatalogService.normalizeBarcode`: spaces, dashes, dots and underscores go;
 * what is left must be digits, 4 or more. `null` means "would not scan".
 */
export function normalizeTillBarcode(raw: string): string | null {
  // Java's \s is ASCII whitespace only; JS's \s also eats non-breaking spaces, which the server would refuse.
  const clean = raw.replace(/^[ \t\n\x0B\f\r]+|[ \t\n\x0B\f\r]+$/g, "").replace(/[ \t\n\x0B\f\r\-._]/g, "");
  if (clean.length < 4 || !/^\d+$/.test(clean)) return null;
  return clean;
}

function saveErrorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) {
    if (error.status === 409) return "That barcode is already on another product.";
    if (error.status === 400) return "A barcode is numbers only, at least 4 digits.";
    if (error.status === 403) return "You can't change barcodes on this till. Ask a manager.";
    if (error.status === 404) return "This product is no longer in the catalogue.";
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return "You're offline. Connect and try again.";
  }
  return "Couldn't save the barcode. Try again.";
}

/** Clicks inside the dialog must not reach the till card behind it (React passes them through the portal). */
const stop = (event: SyntheticEvent) => event.stopPropagation();

/**
 * Set, fix or remove a product's barcode from a turned-over till card (ADR 0066). The field takes a scanner:
 * the till's scan listener leaves a focused input alone, and the scanner's Enter saves.
 */
export function PosBarcodeEditDialog({
  open,
  onOpenChange,
  itemId,
  itemTitle,
  currentBarcode,
  sku,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  itemId: string;
  itemTitle: string;
  currentBarcode: string | null;
  sku: string | null;
  onSaved: (barcode: string | null) => void;
}) {
  const [value, setValue] = useState(currentBarcode ?? "");
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setValue(currentBarcode ?? "");
    setError(null);
    setBusy(null);
  }, [open, currentBarcode]);

  const normalized = normalizeTillBarcode(value);
  const typed = value.trim().length > 0;
  const unchanged = normalized != null && normalized === currentBarcode;

  const submit = async (next: string | null) => {
    if (busy) return;
    setBusy(next == null ? "remove" : "save");
    setError(null);
    try {
      const saved = await setItemBarcode(itemId, next);
      onSaved(saved.barcode?.trim() || null);
      onOpenChange(false);
    } catch (err) {
      setError(saveErrorMessage(err));
      setBusy(null);
      inputRef.current?.focus();
    }
  };

  const save = () => {
    if (!normalized) {
      setError("A barcode is numbers only, at least 4 digits.");
      return;
    }
    if (unchanged) {
      onOpenChange(false);
      return;
    }
    void submit(normalized);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (busy ? undefined : onOpenChange(next))}>
      <DialogContent
        className="max-w-sm"
        data-pos-wedge="off"
        onClick={stop}
        onPointerDown={stop}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          inputRef.current?.focus();
          inputRef.current?.select();
        }}
      >
        <DialogHeader>
          <DialogTitle>{currentBarcode ? "Change barcode" : "Add a barcode"}</DialogTitle>
          <DialogDescription className="line-clamp-2">
            {itemTitle}
            {sku ? <span className="block text-xs">SKU {sku}</span> : null}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
          className="space-y-2"
        >
          <label htmlFor={`till-barcode-${itemId}`} className="text-sm font-medium">
            Barcode
          </label>
          <div className="relative">
            <ScanBarcode
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <input
              id={`till-barcode-${itemId}`}
              ref={inputRef}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              spellCheck={false}
              maxLength={64}
              value={value}
              onChange={(event) => {
                setValue(event.target.value);
                if (error) setError(null);
              }}
              placeholder="Scan or type the code"
              aria-invalid={error ? true : undefined}
              aria-describedby={`till-barcode-${itemId}-hint`}
              className="h-11 w-full rounded-md border border-input bg-background pl-9 pr-3 font-mono text-base tracking-[0.08em] outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <p
            id={`till-barcode-${itemId}-hint`}
            aria-live="polite"
            className={error ? "text-sm text-destructive" : "text-xs text-muted-foreground"}
          >
            {error
              ? error
              : typed && normalized && normalized !== value.trim()
                ? `Saves as ${normalized}`
                : typed && !normalized
                  ? "Numbers only, at least 4 digits."
                  : "Scan the product with the till scanner, or type the numbers under the bars."}
          </p>

          <DialogFooter className="gap-2 pt-2 sm:justify-between">
            {currentBarcode ? (
              <Button
                type="button"
                variant="ghost"
                className="text-destructive hover:text-destructive"
                disabled={busy != null}
                onClick={() => void submit(null)}
              >
                {busy === "remove" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                Remove barcode
              </Button>
            ) : (
              <span aria-hidden />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="outline" disabled={busy != null} onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy != null || !typed}>
                {busy === "save" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                Save
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
