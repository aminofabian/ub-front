"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import Image from "next/image";
import { Camera, Loader2, Table2, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiRequestError } from "@/lib/api";
import {
  createTable,
  removeTablePicture,
  setTablePicture,
  updateTable,
  type RestaurantTableRecord,
} from "@/lib/restaurant-api";
import { cn } from "@/lib/utils";
import { usePhoneLayout } from "@/lib/use-phone-layout";

type CashierTableDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  branchId: string;
  /** The table being changed; null opens a blank form for a new one. */
  table: RestaurantTableRecord | null;
  brandTheme?: CSSProperties;
  onSaved: (table: RestaurantTableRecord, created: boolean) => void;
};

const FIELD_CLASS = cn(
  "h-11 w-full rounded-none border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_14%,transparent)] bg-transparent px-3 text-[14px] text-foreground",
  "placeholder:text-muted-foreground/60",
  "focus:outline-none focus-visible:border-[var(--pos-primary)] focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--pos-primary)_16%,transparent)]",
  "disabled:opacity-60",
);

/**
 * One table of the floor, changed from the till: its name, how many it seats, the
 * part of the room it is in, and its picture. The same row the restaurant floor
 * reads, so a bar's till and its floor never disagree about a table.
 */
export function CashierTableDialog({
  open,
  onOpenChange,
  branchId,
  table,
  brandTheme,
  onSaved,
}: CashierTableDialogProps) {
  const phone = usePhoneLayout();
  const [name, setName] = useState("");
  const [seats, setSeats] = useState("");
  const [area, setArea] = useState("");
  const [active, setActive] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setName(table?.name ?? "");
    setSeats(table?.capacity ? String(table.capacity) : "");
    setArea(table?.area ?? "");
    setActive(table?.active ?? true);
    setFile(null);
    setRemovePhoto(false);
    setBusy(false);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [open, table]);

  // A picked file is shown from memory; the row's own picture otherwise.
  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const shownPhoto =
    preview ?? (removePhoto ? null : (table?.imageUrl?.trim() || null));
  const canSave = name.trim().length > 0 && !busy;

  async function save() {
    if (!canSave) return;
    setBusy(true);
    setError(null);
    const capacity = seats.trim() ? Number(seats) : undefined;
    try {
      let saved = table
        ? await updateTable(table.id, {
            name: name.trim(),
            capacity,
            area: area.trim(),
            active,
          })
        : await createTable({
            branchId,
            name: name.trim(),
            capacity,
            area: area.trim() || undefined,
          });
      if (file) {
        saved = await setTablePicture(saved.id, file);
      } else if (removePhoto && table?.imageUrl) {
        saved = await removeTablePicture(saved.id);
      }
      onSaved(saved, table == null);
    } catch (e) {
      setError(
        e instanceof ApiRequestError && e.message
          ? e.message
          : "Could not save this table. Try again.",
      );
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        side={phone ? "bottom" : "center"}
        sheetDrag={phone}
        showCloseButton={!phone}
        className={cn(
          "gap-0 overflow-hidden p-0 [&>button]:rounded-none",
          phone ? "max-h-[min(92dvh,34rem)] w-full rounded-t-none" : "max-w-md",
        )}
        style={brandTheme}
      >
        <div className="border-b border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] px-4 py-4">
          <DialogHeader className="space-y-1 text-left">
            <DialogTitle className="flex items-center gap-2 text-lg">
              <Table2 className="size-4 text-[var(--pos-primary)]" aria-hidden />
              {table ? `Change ${table.name}` : "New table"}
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              {table
                ? "The floor and the till both read this. A picture helps the cashier find the table at a glance."
                : "Add a table to the floor and open its bill here. Bars use this instead of naming a menu."}
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="space-y-3.5 px-4 py-4">
          <div className="flex items-start gap-3">
            <div className="relative size-20 shrink-0 overflow-hidden border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_14%,transparent)] bg-[color-mix(in_srgb,var(--pos-ink,#1c1915)_4%,transparent)]">
              {shownPhoto ? (
                <Image
                  src={shownPhoto}
                  alt={`${name.trim() || "Table"} picture`}
                  fill
                  sizes="80px"
                  unoptimized
                  className="object-cover"
                />
              ) : (
                <span
                  className="flex size-full items-center justify-center text-[1.6rem] leading-none text-[var(--pos-primary)]"
                  style={{
                    fontFamily:
                      'var(--font-cormorant), Georgia, "Times New Roman", serif',
                  }}
                  aria-hidden
                >
                  {(name.trim() || "T").slice(0, 2)}
                </span>
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={busy}
                className="pos-press flex h-9 w-full items-center justify-center gap-1.5 border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_14%,transparent)] px-2 text-[12px] font-semibold text-foreground hover:border-[var(--pos-primary)] disabled:opacity-50"
              >
                <Camera className="size-3.5" aria-hidden />
                {shownPhoto ? "Change picture" : "Add a picture"}
              </button>
              {shownPhoto ? (
                <button
                  type="button"
                  onClick={() => {
                    setFile(null);
                    setRemovePhoto(true);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                  disabled={busy}
                  className="flex h-8 w-full items-center justify-center gap-1.5 text-[11px] font-medium text-muted-foreground underline-offset-2 hover:text-rose-700 hover:underline disabled:opacity-50"
                >
                  <Trash2 className="size-3" aria-hidden />
                  Remove picture
                </button>
              ) : (
                <p className="px-0.5 text-[10px] leading-snug text-muted-foreground">
                  JPEG, PNG or WebP, under 8 MB.
                </p>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              className="sr-only"
              aria-hidden
              onChange={(e) => {
                const picked = e.target.files?.[0] ?? null;
                if (!picked) return;
                setFile(picked);
                setRemovePhoto(false);
              }}
            />
          </div>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
              Name or number
            </span>
            <input
              className={FIELD_CLASS}
              value={name}
              maxLength={80}
              disabled={busy}
              autoFocus={!phone}
              placeholder="Table 1, Bar 3, Window seat…"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && canSave) {
                  e.preventDefault();
                  void save();
                }
              }}
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                Seats
              </span>
              <input
                className={cn(FIELD_CLASS, "font-mono tabular-nums")}
                inputMode="numeric"
                value={seats}
                disabled={busy}
                placeholder="4"
                onChange={(e) =>
                  setSeats(e.target.value.replace(/[^0-9]/g, "").slice(0, 3))
                }
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                Area
              </span>
              <input
                className={FIELD_CLASS}
                value={area}
                maxLength={60}
                disabled={busy}
                placeholder="Terrace"
                onChange={(e) => setArea(e.target.value)}
              />
            </label>
          </div>

          {table ? (
            <label className="flex cursor-pointer items-start gap-2.5 border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] px-3 py-2.5">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-[var(--pos-primary)]"
                checked={active}
                disabled={busy}
                onChange={(e) => setActive(e.target.checked)}
              />
              <span className="min-w-0 space-y-0.5">
                <span className="block text-[13px] font-medium text-foreground">
                  On the floor
                </span>
                <span className="block text-[11px] leading-snug text-muted-foreground">
                  Uncheck to take it out of use without losing its bills.
                </span>
              </span>
            </label>
          ) : null}

          {error ? (
            <p role="alert" className="text-[12px] font-medium text-rose-700">
              {error}
            </p>
          ) : null}
        </div>

        <DialogFooter className="flex-col-reverse gap-2 border-t border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:pb-3">
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            className="h-11 rounded-none sm:h-9"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={!canSave}
            className="h-11 rounded-none bg-[var(--pos-primary)] text-[var(--pos-primary-ink)] hover:opacity-90 sm:h-9"
            onClick={() => void save()}
          >
            {busy ? (
              <>
                <Loader2 className="mr-1.5 size-3.5 animate-spin" aria-hidden />
                Saving…
              </>
            ) : table ? (
              "Save table"
            ) : (
              "Add and open"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
