"use client";

import {
  AlertTriangle,
  Camera,
  Check,
  ChevronLeft,
  FileText,
  ImagePlus,
  Loader2,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { readPurchaseOrderSlip, type SupplierItemLinkRecord } from "@/lib/api";
import {
  clearOrderSlipReviewDraft,
  readOrderSlipReviewDraft,
  writeOrderSlipReviewDraft,
} from "@/lib/order-slip-review-storage";
import {
  buildSlipCartPayload,
  buildSlipReviewRows,
  computeSlipSummary,
  normaliseSlipRead,
  parseSlipText,
  reviewRowsAreReady,
  supplierLinkUnitCost,
  type SlipCartPayload,
  type SlipReviewRow,
  type SlipSummary,
} from "@/lib/purchase-order-slip";
import { cn, formatMoney } from "@/lib/utils";

const MAX_PHOTO_EDGE = 1600;
const MAX_SOURCE_FILE_BYTES = 25 * 1024 * 1024;

const EXAMPLE_TEXT = [
  "Spinach 45 bun 150",
  "Tomatoes 3 for 20 12 pcs 80",
  "Avocado 10 pcs 300",
  "Total 530",
].join("\n");

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("That photo could not be opened."));
    reader.readAsDataURL(file);
  });
}

/**
 * Resize in the browser before sending. This keeps ordinary phone photos fast,
 * turns them into a format the vision provider accepts, and avoids uploading
 * full-resolution images when only the writing matters.
 */
async function compressPhoto(file: File): Promise<{
  imageBase64: string;
  mimeType: string;
  previewUrl: string;
}> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose a photo of the handwritten list.");
  }
  if (file.size > MAX_SOURCE_FILE_BYTES) {
    throw new Error("That photo is over 25 MB. Choose a smaller photo or paste the list.");
  }
  const sourceUrl = await readAsDataUrl(file);
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error("This browser could not open that photo. Try a JPEG or PNG, or paste the list."));
    element.src = sourceUrl;
  });
  const scale = Math.min(1, MAX_PHOTO_EDGE / Math.max(image.naturalWidth, image.naturalHeight || 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser could not prepare the photo. Paste the list instead.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const previewUrl = canvas.toDataURL("image/jpeg", 0.86);
  const imageBase64 = previewUrl.split(",")[1] ?? "";
  if (!imageBase64) throw new Error("The photo could not be prepared. Try another photo or paste the list.");
  return { imageBase64, mimeType: "image/jpeg", previewUrl };
}

function linkName(link: SupplierItemLinkRecord): string {
  return link.itemName?.trim() || link.parentItemName?.trim() || link.sku?.trim() || "Product";
}

function linkStockLabel(link: SupplierItemLinkRecord): string | null {
  const stock =
    typeof link.currentStock === "number"
      ? link.currentStock
      : Number.parseFloat(String(link.currentStock ?? ""));
  return Number.isFinite(stock) ? `${stock} in stock` : null;
}

function SlipNumberInput({
  value,
  onCommit,
  ariaLabel,
  placeholder,
  allowEmpty = false,
}: {
  value: number | null;
  onCommit: (value: number | null) => void;
  ariaLabel: string;
  placeholder?: string;
  allowEmpty?: boolean;
}) {
  const [draft, setDraft] = useState(value == null ? "" : String(value));
  return (
    <input
      aria-label={ariaLabel}
      value={draft}
      inputMode="decimal"
      placeholder={placeholder}
      onChange={(event) => {
        const raw = event.target.value.replace(",", ".");
        if (!/^\d*\.?\d{0,4}$/.test(raw)) return;
        setDraft(raw);
        if (raw === "" || raw === ".") {
          if (allowEmpty) onCommit(null);
          return;
        }
        const number = Number(raw);
        if (Number.isFinite(number)) onCommit(number > 0 ? number : null);
      }}
      onBlur={() => {
        if (draft.trim() === "" || draft === ".") {
          if (allowEmpty) setDraft("");
          else if (value != null) setDraft(String(value));
          else setDraft("");
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") (event.target as HTMLInputElement).blur();
      }}
      className="h-10 w-full rounded-[2px] border border-[color-mix(in_srgb,var(--order-ink,#121A16)_15%,transparent)] bg-white px-2 text-right font-mono text-[13px] tabular-nums text-[var(--order-ink,#121A16)] outline-none focus:border-[var(--pos-primary,#1D4B3B)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_18%,transparent)]"
    />
  );
}

function StatusPill({
  tone,
  children,
}: {
  tone: "ok" | "warn" | "muted";
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-4",
        tone === "ok" &&
          "border-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_30%,transparent)] bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_8%,white)] text-[var(--pos-primary,#1D4B3B)]",
        tone === "warn" &&
          "border-amber-600/30 bg-amber-50 text-amber-900",
        tone === "muted" &&
          "border-[color-mix(in_srgb,var(--order-ink,#121A16)_12%,transparent)] bg-white text-[color-mix(in_srgb,var(--order-ink,#121A16)_58%,transparent)]",
      )}
    >
      {children}
    </span>
  );
}

export type SlipApplyResult = SlipCartPayload & { summary: SlipSummary };

export function OrderSlipImportDialog({
  businessId,
  branchId,
  supplierId,
  supplierName,
  links,
  currency,
  hasExistingCart,
  onApply,
  onClose,
}: {
  businessId: string;
  branchId: string;
  supplierId: string;
  supplierName: string;
  links: SupplierItemLinkRecord[];
  currency: string;
  hasExistingCart: boolean;
  onApply: (result: SlipApplyResult) => void;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<SlipReviewRow[]>([]);
  const [expectedTotal, setExpectedTotal] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [source, setSource] = useState<"photo" | "text">("photo");
  const [mode, setMode] = useState<"photo" | "text">("photo");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [photoName, setPhotoName] = useState("");
  const [restored, setRestored] = useState(false);
  const [onlyAttention, setOnlyAttention] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleId = "order-slip-import-title";

  useEffect(() => {
    const draft = readOrderSlipReviewDraft(businessId, branchId, supplierId);
    if (!draft) return;
    setRows(draft.rows);
    setExpectedTotal(draft.handwrittenTotal);
    setText(draft.text);
    setSource(draft.source);
    setMode(draft.source);
    setRestored(true);
  }, [businessId, branchId, supplierId]);

  useEffect(() => {
    if (rows.length === 0) return;
    writeOrderSlipReviewDraft({
      businessId,
      branchId,
      supplierId,
      rows,
      handwrittenTotal: expectedTotal,
      text,
      source,
    });
  }, [businessId, branchId, supplierId, rows, expectedTotal, text, source]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, onClose]);

  const byId = useMemo(
    () => new Map(links.map((link) => [link.itemId, link])),
    [links],
  );
  const summary = useMemo(
    () => computeSlipSummary(rows, links, expectedTotal),
    [rows, links, expectedTotal],
  );
  const ready = reviewRowsAreReady(summary) && rows.length > 0;
  const needsAttention = rows.filter(
    (row) => !row.productId || row.quantity == null || (row.confidence != null && row.confidence < 0.7),
  ).length;
  const visibleRows = onlyAttention
    ? rows.filter(
        (row) =>
          !row.productId ||
          row.quantity == null ||
          (row.confidence != null && row.confidence < 0.7),
      )
    : rows;
  const writtenDifference =
    expectedTotal != null && summary.writtenTotal > 0
      ? Math.round((summary.writtenTotal - expectedTotal) * 100) / 100
      : 0;

  function updateRow(id: string, patch: Partial<SlipReviewRow>) {
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );
  }

  function chooseProduct(id: string, productId: string) {
    updateRow(id, {
      productId: productId || null,
      matchState: productId ? "manual" : "unmatched",
    });
  }

  function removeRow(id: string) {
    const next = rows.filter((candidate) => candidate.id !== id);
    setRows(next);
    setOnlyAttention(false);
    if (next.length === 0) {
      clearOrderSlipReviewDraft(businessId, branchId, supplierId);
    }
  }

  function applyToOrder() {
    if (!ready) return;
    const payload = buildSlipCartPayload(rows, links);
    if (payload.skipped > 0 || payload.lineOrder.length === 0) return;
    clearOrderSlipReviewDraft(businessId, branchId, supplierId);
    onApply({ ...payload, summary });
  }

  function startOver() {
    if (typeof window !== "undefined") {
      const ok = window.confirm(
        "Discard this reviewed slip and start again? Your current order cart is not changed.",
      );
      if (!ok) return;
    }
    clearOrderSlipReviewDraft(businessId, branchId, supplierId);
    setRows([]);
    setExpectedTotal(null);
    setPreviewUrl(null);
    setPhotoName("");
    setError(null);
    setRestored(false);
    setOnlyAttention(false);
  }

  async function loadFromText(input = text) {
    const parsed = parseSlipText(input);
    if (parsed.lines.length === 0) {
      setError("No product rows were found. Put one item on each line, with its quantity and amount.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setRows(buildSlipReviewRows(parsed, links));
      setExpectedTotal(parsed.handwrittenTotal ?? null);
      setSource("text");
      setRestored(false);
      setOnlyAttention(false);
    } finally {
      setBusy(false);
    }
  }

  async function loadFromPhoto(file: File) {
    setBusy(true);
    setError(null);
    setRestored(false);
    try {
      const prepared = await compressPhoto(file);
      setPreviewUrl(prepared.previewUrl);
      setPhotoName(file.name || "Camera photo");
      const raw = await readPurchaseOrderSlip({
        imageBase64: prepared.imageBase64,
        mimeType: prepared.mimeType,
      });
      const parsed = normaliseSlipRead(raw);
      if (parsed.lines.length === 0) {
        throw new Error("No product rows were read. Try a clearer, straight-on photo or type the list.");
      }
      setRows(buildSlipReviewRows(parsed, links));
      setExpectedTotal(parsed.handwrittenTotal ?? null);
      setSource("photo");
      setOnlyAttention(false);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The photo could not be read. Try again or type the list.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[130] flex items-end justify-center bg-[#0c1712]/55 p-0 sm:items-center sm:p-5">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="premium-procurement flex max-h-[96dvh] w-full max-w-[min(76rem,calc(100vw-0.75rem))] flex-col overflow-hidden rounded-t-[14px] border border-[#d9d5c9] bg-[var(--op-bg,#F4F1EA)] text-[var(--order-ink,#121A16)] shadow-[0_24px_80px_-20px_rgba(10,22,17,0.55)] sm:max-h-[92dvh] sm:rounded-[4px]"
      >
        <header className="flex shrink-0 items-start gap-3 border-b border-[color-mix(in_srgb,var(--order-ink,#121A16)_12%,transparent)] bg-[var(--op-surface,#FCFAF5)] px-4 py-3.5 sm:px-6">
          <div className="min-w-0 flex-1">
            <p className="mb-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--pos-primary,#1D4B3B)]">
              {supplierName}
            </p>
            <h2
              id={titleId}
              className="font-heading text-[24px] font-semibold leading-tight tracking-[-0.03em] sm:text-[30px]"
              style={{ fontFamily: 'var(--font-cormorant), Georgia, "Times New Roman", serif' }}
            >
              {rows.length > 0 ? "Check the slip" : "Order from a slip"}
            </h2>
            <p className="mt-1 text-[12px] leading-relaxed text-[var(--op-muted,#556159)] sm:text-[13px]">
              {rows.length > 0
                ? "Confirm the product variants, then load the checked lines into this order."
                : "Snap the handwritten list or type it. Nothing is sent until you press Send order."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close slip import"
            className="flex size-11 shrink-0 items-center justify-center rounded-[2px] border border-[color-mix(in_srgb,var(--order-ink,#121A16)_14%,transparent)] bg-white text-[var(--order-ink,#121A16)] hover:bg-[var(--op-bg,#F4F1EA)]"
          >
            <X className="size-4" aria-hidden />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          {rows.length === 0 ? (
            <div className="mx-auto max-w-[58rem]">
              <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-[2px] border border-[color-mix(in_srgb,var(--order-ink,#121A16)_12%,transparent)] bg-white p-1">
                <button
                  type="button"
                  aria-pressed={mode === "photo"}
                  onClick={() => {
                    setMode("photo");
                    setError(null);
                  }}
                  className={cn(
                    "flex min-h-11 items-center justify-center gap-2 rounded-[2px] px-3 text-[13px] font-semibold",
                    mode === "photo"
                      ? "bg-[var(--pos-primary,#1D4B3B)] text-white"
                      : "text-[var(--op-muted,#556159)] hover:bg-[var(--op-bg,#F4F1EA)]",
                  )}
                >
                  <Camera className="size-4" aria-hidden />
                  Photo
                </button>
                <button
                  type="button"
                  aria-pressed={mode === "text"}
                  onClick={() => {
                    setMode("text");
                    setError(null);
                  }}
                  className={cn(
                    "flex min-h-11 items-center justify-center gap-2 rounded-[2px] px-3 text-[13px] font-semibold",
                    mode === "text"
                      ? "bg-[var(--pos-primary,#1D4B3B)] text-white"
                      : "text-[var(--op-muted,#556159)] hover:bg-[var(--op-bg,#F4F1EA)]",
                  )}
                >
                  <FileText className="size-4" aria-hidden />
                  Type or paste
                </button>
              </div>

              {restored ? (
                <p className="mb-3 rounded-[2px] border border-[var(--pos-primary,#1D4B3B)]/20 bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_6%,white)] px-3 py-2 text-[12px] font-medium text-[var(--pos-primary,#1D4B3B)]">
                  Resumed the slip review saved in this browser.
                </p>
              ) : null}

              {mode === "photo" ? (
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                    className="sr-only"
                    aria-label="Choose a handwritten order slip photo"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      if (file) void loadFromPhoto(file);
                    }}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      const file = event.dataTransfer.files?.[0];
                      if (file && !busy) void loadFromPhoto(file);
                    }}
                    className="flex min-h-[18rem] w-full flex-col items-center justify-center gap-3 rounded-[3px] border border-dashed border-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_40%,transparent)] bg-[var(--op-surface,#FCFAF5)] px-4 py-8 text-center transition hover:bg-white disabled:opacity-60"
                  >
                    {previewUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- browser-local data URL preview
                      <img
                        src={previewUrl}
                        alt="Selected handwritten order slip"
                        className="max-h-[18rem] w-auto max-w-full rounded-[2px] border border-[color-mix(in_srgb,var(--order-ink,#121A16)_12%,transparent)] object-contain"
                      />
                    ) : (
                      <span className="flex size-14 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_9%,white)] text-[var(--pos-primary,#1D4B3B)]">
                        <ImagePlus className="size-7" aria-hidden />
                      </span>
                    )}
                    <span className="text-[15px] font-semibold">
                      {busy ? "Reading the slip…" : previewUrl ? "Use another photo" : "Take or choose a photo"}
                    </span>
                    <span className="max-w-[30rem] text-[12px] leading-relaxed text-[var(--op-muted,#556159)]">
                      {previewUrl
                        ? photoName || "Photo ready"
                        : "JPEG, PNG or WebP. We shrink the photo before sending it to your shop’s AI reader. The image is not stored on this order."}
                    </span>
                  </button>
                  <div className="mt-2 flex items-center justify-center gap-2 text-[11px] text-[var(--op-muted,#556159)]">
                    <Upload className="size-3.5" aria-hidden />
                    Or drop a photo here
                  </div>
                </div>
              ) : (
                <div>
                  <label htmlFor="order-slip-text" className="mb-1.5 block text-[12px] font-semibold">
                    Write one product per line
                  </label>
                  <textarea
                    id="order-slip-text"
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    rows={10}
                    placeholder={"Spinach 45 bun 150\nHoho 100 10 pcs\nTotal 250"}
                    className="min-h-[14rem] w-full resize-y rounded-[2px] border border-[color-mix(in_srgb,var(--order-ink,#121A16)_16%,transparent)] bg-white px-3 py-2.5 font-mono text-[13px] leading-6 text-[var(--order-ink,#121A16)] outline-none placeholder:text-[color-mix(in_srgb,var(--order-ink,#121A16)_36%,transparent)] focus:border-[var(--pos-primary,#1D4B3B)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_18%,transparent)]"
                  />
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--op-muted,#556159)]">
                    Quantity first or amount first both work when a unit follows the quantity.
                    Add a final <span className="font-medium">Total</span> line to check the arithmetic.
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy || text.trim().length === 0}
                      onClick={() => void loadFromText()}
                      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
                    >
                      {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
                      Read list
                    </button>
                    <button
                      type="button"
                      disabled={busy || text.trim().length > 0}
                      onClick={() => setText(EXAMPLE_TEXT)}
                      className="min-h-11 px-2 text-[12px] font-semibold text-[var(--op-muted,#556159)] underline decoration-black/20 underline-offset-2 hover:text-[var(--order-ink,#121A16)] disabled:opacity-40"
                    >
                      Use an example
                    </button>
                  </div>
                </div>
              )}

              {busy && mode === "photo" ? (
                <div
                  role="status"
                  className="mt-4 flex items-center gap-3 rounded-[2px] border border-[color-mix(in_srgb,var(--order-ink,#121A16)_12%,transparent)] bg-white px-3 py-3 text-[12px]"
                >
                  <Loader2 className="size-4 animate-spin text-[var(--pos-primary,#1D4B3B)]" aria-hidden />
                  <span>
                    <span className="block font-semibold">Reading the handwriting…</span>
                    <span className="text-[var(--op-muted,#556159)]">Names stay as written; quantities and line totals are copied for you to check.</span>
                  </span>
                </div>
              ) : null}

              {error ? (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2 rounded-[2px] border border-amber-600/30 bg-amber-50 px-3 py-2.5 text-[12px] leading-relaxed text-amber-950"
                >
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <div>
                    <p className="font-semibold">Could not read that yet</p>
                    <p>{error}</p>
                    {mode === "photo" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setMode("text");
                          setError(null);
                        }}
                        className="mt-1 font-semibold underline underline-offset-2"
                      >
                        Type or paste the list instead
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <div>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={startOver}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-[2px] border border-[color-mix(in_srgb,var(--order-ink,#121A16)_14%,transparent)] bg-white px-2.5 text-[12px] font-semibold hover:bg-[var(--op-bg,#F4F1EA)]"
                >
                  <RotateCcw className="size-3.5" aria-hidden />
                  Start over
                </button>
                <span className="text-[11px] text-[var(--op-muted,#556159)]">
                  {restored ? "Resumed saved review · " : ""}Changes save in this browser
                </span>
              </div>

              {previewUrl ? (
                <details className="mb-3 rounded-[2px] border border-[color-mix(in_srgb,var(--order-ink,#121A16)_12%,transparent)] bg-[var(--op-surface,#FCFAF5)]">
                  <summary className="cursor-pointer px-3 py-2 text-[12px] font-semibold">
                    Show the photo used for this reading
                  </summary>
                  <div className="border-t border-[color-mix(in_srgb,var(--order-ink,#121A16)_8%,transparent)] p-3">
                    {/* eslint-disable-next-line @next/next/no-img-element -- browser-local data URL preview */}
                    <img
                      src={previewUrl}
                      alt="Handwritten order slip used for this reading"
                      className="mx-auto max-h-[28rem] w-auto max-w-full rounded-[2px] object-contain"
                    />
                    <p className="mt-2 text-center text-[10px] text-[var(--op-muted,#556159)]">
                      This photo stays in this browser while you review; it is not saved on the purchase order.
                    </p>
                  </div>
                </details>
              ) : null}

              <section className="mb-4 rounded-[2px] border border-[color-mix(in_srgb,var(--order-ink,#121A16)_12%,transparent)] bg-[var(--op-surface,#FCFAF5)] px-3.5 py-3.5 sm:px-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold">
                      {summary.readyCount} of {summary.lineCount} rows ready
                    </p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {summary.unresolvedProductCount > 0 ? (
                        <StatusPill tone="warn">
                          <AlertTriangle className="size-3" aria-hidden />
                          {summary.unresolvedProductCount} need a product
                        </StatusPill>
                      ) : null}
                      {summary.missingQuantityCount > 0 ? (
                        <StatusPill tone="warn">
                          <AlertTriangle className="size-3" aria-hidden />
                          {summary.missingQuantityCount} need a quantity
                        </StatusPill>
                      ) : null}
                      {summary.duplicateProductIds.length > 0 ? (
                        <StatusPill tone="warn">
                          <AlertTriangle className="size-3" aria-hidden />
                          Same product chosen more than once
                        </StatusPill>
                      ) : null}
                      {ready ? (
                        <StatusPill tone="ok">
                          <Check className="size-3" aria-hidden />
                          Lines confirmed
                        </StatusPill>
                      ) : null}
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-[11px] font-semibold text-[var(--op-muted,#556159)]">
                    Slip total
                    <span className="w-[7.5rem]">
                      <SlipNumberInput
                        value={expectedTotal}
                        onCommit={setExpectedTotal}
                        ariaLabel="Total written on the slip"
                        placeholder="Optional"
                        allowEmpty
                      />
                    </span>
                  </label>
                </div>

                <div className="mt-3 border-t border-[color-mix(in_srgb,var(--order-ink,#121A16)_9%,transparent)] pt-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <p className="font-mono text-[19px] font-semibold tabular-nums tracking-[-0.02em]">
                        {formatMoney(summary.appliedTotal, currency)}
                      </p>
                      <p className="text-[11px] text-[var(--op-muted,#556159)]">
                        Current order total from these rows
                        {summary.adjustedLineCount > 0
                          ? ` · ${summary.adjustedLineCount} line${summary.adjustedLineCount === 1 ? "" : "s"} use the written total`
                          : ""}
                      </p>
                    </div>
                    {summary.expectedTotal != null ? (
                      summary.matchesWrittenTotal ? (
                        <StatusPill tone="ok">
                          <Check className="size-3" aria-hidden />
                          Matches {formatMoney(summary.expectedTotal, currency)}
                        </StatusPill>
                      ) : (
                        <StatusPill tone="warn">
                          <AlertTriangle className="size-3" aria-hidden />
                          {summary.totalDifference > 0 ? "+" : ""}
                          {formatMoney(summary.totalDifference, currency)} vs slip
                        </StatusPill>
                      )
                    ) : null}
                  </div>
                  {expectedTotal != null && Math.abs(writtenDifference) >= 0.005 ? (
                    <p className="mt-2 text-[11px] leading-relaxed text-amber-950">
                      Written rows add to {formatMoney(summary.writtenTotal, currency)}, while the slip total says{" "}
                      {formatMoney(expectedTotal, currency)}. Check the transcription or edit the total.
                    </p>
                  ) : null}
                  {summary.expectedTotal != null && !summary.matchesWrittenTotal ? (
                    <p className="mt-1 text-[11px] leading-relaxed text-[var(--op-muted,#556159)]">
                      Catalogue prices for these quantities would be {formatMoney(summary.catalogueTotal, currency)}.
                      You can keep the written totals or use the catalogue prices.
                    </p>
                  ) : null}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={rows.every((row) => row.writtenTotal == null || row.useWrittenTotal)}
                      onClick={() =>
                        setRows((current) =>
                          current.map((row) => ({
                            ...row,
                            useWrittenTotal: row.writtenTotal != null && row.writtenTotal > 0,
                          })),
                        )
                      }
                      className="min-h-9 rounded-[2px] border border-[var(--pos-primary,#1D4B3B)] bg-white px-2.5 text-[11px] font-semibold text-[var(--pos-primary,#1D4B3B)] disabled:opacity-40"
                    >
                      Use written totals for all
                    </button>
                    <button
                      type="button"
                      disabled={!rows.some((row) => row.useWrittenTotal)}
                      onClick={() =>
                        setRows((current) =>
                          current.map((row) => ({ ...row, useWrittenTotal: false })),
                        )
                      }
                      className="min-h-9 rounded-[2px] border border-[color-mix(in_srgb,var(--order-ink,#121A16)_14%,transparent)] bg-white px-2.5 text-[11px] font-semibold disabled:opacity-40"
                    >
                      Use catalogue prices
                    </button>
                  </div>
                </div>
              </section>

              {needsAttention > 0 ? (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[12px] text-[var(--op-muted,#556159)]">
                    Check every highlighted row before loading the order.
                  </p>
                  <button
                    type="button"
                    aria-pressed={onlyAttention}
                    onClick={() => setOnlyAttention((value) => !value)}
                    className={cn(
                      "min-h-9 rounded-[2px] border px-2.5 text-[11px] font-semibold",
                      onlyAttention
                        ? "border-[var(--pos-primary,#1D4B3B)] bg-[var(--pos-primary,#1D4B3B)] text-white"
                        : "border-[color-mix(in_srgb,var(--order-ink,#121A16)_14%,transparent)] bg-white",
                    )}
                  >
                    {onlyAttention ? "Show all rows" : `Show only ${needsAttention} to check`}
                  </button>
                </div>
              ) : null}

              <div className="space-y-2.5">
                {visibleRows.map((row) => {
                  const index = rows.findIndex((candidate) => candidate.id === row.id);
                  const link = row.productId ? byId.get(row.productId) : undefined;
                  const cost = link ? supplierLinkUnitCost(link) : 0;
                  const qty = row.quantity;
                  const catalogue = link && qty != null && qty > 0 ? Math.round(cost * qty * 100) / 100 : null;
                  const impliedUnit = qty != null && qty > 0 && row.writtenTotal != null
                    ? row.writtenTotal / qty
                    : null;
                  const lowConfidence = row.confidence != null && row.confidence < 0.7;
                  const duplicates = link && summary.duplicateProductIds.includes(link.itemId);
                  const candidates = row.productId
                    ? []
                    : row.candidateIds.filter((id) => byId.has(id)).slice(0, 3);
                  const difference = catalogue != null && row.useWrittenTotal && row.writtenTotal != null
                    ? Math.round((row.writtenTotal - catalogue) * 100) / 100
                    : 0;
                  return (
                    <article
                      key={`${row.id}:${row.rawText}`}
                      className={cn(
                        "rounded-[2px] border bg-[var(--op-surface,#FCFAF5)] p-3 sm:p-4",
                        link && qty != null && !lowConfidence && !duplicates
                          ? "border-[color-mix(in_srgb,var(--order-ink,#121A16)_12%,transparent)]"
                          : "border-amber-600/40",
                      )}
                    >
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--op-bg,#F4F1EA)] font-mono text-[11px] font-semibold">
                          {index + 1}
                        </span>
                        {link && qty != null && !lowConfidence && !duplicates ? (
                          <StatusPill tone={row.matchState === "manual" ? "ok" : "muted"}>
                            {row.matchState === "manual" ? <Check className="size-3" aria-hidden /> : null}
                            {row.matchState === "manual" ? "Confirmed" : "Matched"}
                          </StatusPill>
                        ) : (
                          <StatusPill tone="warn">
                            <AlertTriangle className="size-3" aria-hidden />
                            Needs confirmation
                          </StatusPill>
                        )}
                        {duplicates ? <StatusPill tone="warn">Duplicate product</StatusPill> : null}
                        {lowConfidence ? <StatusPill tone="warn">Low-confidence reading</StatusPill> : null}
                        <span className="min-w-0 flex-1 truncate pl-1 font-mono text-[11px] text-[var(--op-muted,#556159)]" title={row.rawText}>
                          “{row.rawText}”
                        </span>
                        <button
                          type="button"
                          onClick={() => removeRow(row.id)}
                          aria-label={`Remove row ${index + 1} from the slip`}
                          className="flex size-9 shrink-0 items-center justify-center rounded-[2px] text-[var(--op-muted,#556159)] hover:bg-white hover:text-amber-900"
                        >
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                      </div>
                      {row.note ? (
                        <p className="mb-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-amber-950">
                          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                          {row.note}
                        </p>
                      ) : null}

                      <div className="grid gap-3 lg:grid-cols-[minmax(10rem,0.85fr)_6.25rem_7.5rem_minmax(15rem,1.15fr)] lg:items-start">
                        <div className="min-w-0">
                          <label className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--op-muted,#556159)]">
                            Written item
                          </label>
                          <p className="mt-1 break-words text-[15px] font-semibold leading-snug">
                            {row.writtenName}
                          </p>
                          {row.confidence != null ? (
                            <p className="mt-0.5 text-[10px] text-[var(--op-muted,#556159)]">
                              Reading confidence {Math.round(row.confidence * 100)}%
                            </p>
                          ) : null}
                        </div>

                        <label className="block">
                          <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--op-muted,#556159)]">
                            Qty {row.unit ? <span className="normal-case tracking-normal">({row.unit})</span> : null}
                          </span>
                          <SlipNumberInput
                            value={row.quantity}
                            onCommit={(next) => updateRow(row.id, { quantity: next })}
                            ariaLabel={`Quantity for ${row.writtenName}`}
                            placeholder="Qty"
                          />
                        </label>

                        <label className="block">
                          <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--op-muted,#556159)]">
                            Written total
                          </span>
                          <SlipNumberInput
                            value={row.writtenTotal}
                            onCommit={(next) => updateRow(row.id, { writtenTotal: next })}
                            ariaLabel={`Written total for ${row.writtenName}`}
                            placeholder="—"
                            allowEmpty
                          />
                        </label>

                        <div className="min-w-0">
                          <label className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--op-muted,#556159)]">
                            Supplier product
                          </label>
                          <select
                            aria-label={`Supplier product for ${row.writtenName}`}
                            value={row.productId ?? ""}
                            onChange={(event) => chooseProduct(row.id, event.target.value)}
                            className={cn(
                              "mt-0.5 min-h-11 w-full min-w-0 rounded-[2px] border bg-white px-2 text-[13px] font-semibold outline-none focus:border-[var(--pos-primary,#1D4B3B)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_18%,transparent)]",
                              link
                                ? "border-[color-mix(in_srgb,var(--order-ink,#121A16)_15%,transparent)]"
                                : "border-amber-600/50 text-amber-950",
                            )}
                          >
                            <option value="">Choose a product…</option>
                            {links.map((option) => (
                              <option key={option.itemId} value={option.itemId}>
                                {linkName(option)} · {formatMoney(supplierLinkUnitCost(option), currency)}
                                {linkStockLabel(option) ? ` · ${linkStockLabel(option)}` : ""}
                              </option>
                            ))}
                          </select>

                          {candidates.length > 0 ? (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              <span className="text-[10px] font-semibold text-[var(--op-muted,#556159)]">
                                Suggested:
                              </span>
                              {candidates.map((candidateId, candidateIndex) => {
                                const candidate = byId.get(candidateId);
                                if (!candidate) return null;
                                return (
                                  <button
                                    key={candidateId}
                                    type="button"
                                    onClick={() => chooseProduct(row.id, candidateId)}
                                    className={cn(
                                      "inline-flex min-h-8 max-w-full items-center rounded-[2px] border px-2 py-1 text-left text-[11px] font-semibold leading-tight",
                                      candidateIndex === 0
                                        ? "border-[var(--pos-primary,#1D4B3B)] bg-white text-[var(--pos-primary,#1D4B3B)]"
                                        : "border-[color-mix(in_srgb,var(--order-ink,#121A16)_14%,transparent)] bg-white text-[var(--order-ink,#121A16)]",
                                    )}
                                  >
                                    <span className="break-words">{linkName(candidate)}</span>
                                    <span className="ml-1 shrink-0 font-mono text-[10px] opacity-70">
                                      {formatMoney(supplierLinkUnitCost(candidate), currency)}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          ) : !link ? (
                            <p className="mt-1 text-[11px] leading-relaxed text-[var(--op-muted,#556159)]">
                              No strong match. Pick the product from the full list, or remove the row if it is not a product.
                            </p>
                          ) : null}
                        </div>
                      </div>

                      {link && qty != null && qty > 0 ? (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-[color-mix(in_srgb,var(--order-ink,#121A16)_8%,transparent)] pt-2.5">
                          <p className="text-[11px] leading-relaxed text-[var(--op-muted,#556159)]">
                            Catalogue: {qty} × {formatMoney(cost, currency)}
                            {catalogue != null ? ` = ${formatMoney(catalogue, currency)}` : ""}
                            {linkStockLabel(link) ? ` · ${linkStockLabel(link)}` : ""}
                            {impliedUnit != null
                              ? ` · Written works out to ${formatMoney(Math.round(impliedUnit * 10000) / 10000, currency)} each`
                              : ""}
                          </p>
                          {row.writtenTotal != null && row.writtenTotal > 0 ? (
                            <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] font-semibold">
                              <input
                                type="checkbox"
                                checked={row.useWrittenTotal}
                                onChange={(event) =>
                                  updateRow(row.id, { useWrittenTotal: event.target.checked })
                                }
                                className="size-4 accent-[var(--pos-primary,#1D4B3B)]"
                              />
                              Use written total {formatMoney(row.writtenTotal, currency)}
                              {row.useWrittenTotal && Math.abs(difference) >= 0.01 ? (
                                <span className={cn("font-mono text-[11px]", difference > 0 ? "text-amber-900" : "text-[var(--pos-primary,#1D4B3B)]")}>
                                  ({difference > 0 ? "+" : ""}
                                  {formatMoney(difference, currency)})
                                </span>
                              ) : null}
                            </label>
                          ) : (
                            <span className="text-[11px] text-[var(--op-muted,#556159)]">Using the catalogue price</span>
                          )}
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>

              {onlyAttention && visibleRows.length === 0 ? (
                <p className="rounded-[2px] border border-[var(--pos-primary,#1D4B3B)]/20 bg-white px-4 py-8 text-center text-[13px] text-[var(--op-muted,#556159)]">
                  Nothing needs confirmation. Show all rows to make further edits.
                </p>
              ) : null}
            </div>
          )}
        </div>

        <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[color-mix(in_srgb,var(--order-ink,#121A16)_12%,transparent)] bg-[var(--op-surface,#FCFAF5)] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4">
          {rows.length > 0 ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[2px] border border-[color-mix(in_srgb,var(--order-ink,#121A16)_15%,transparent)] bg-white px-3 text-[12px] font-semibold"
              >
                <ChevronLeft className="size-4" aria-hidden />
                Save & close
              </button>
              {hasExistingCart ? (
                <p className="min-w-[12rem] flex-1 text-[11px] leading-snug text-amber-950">
                  This will replace the current order’s lines. Nothing changes until you load the slip.
                </p>
              ) : (
                <span className="flex-1" />
              )}
              <button
                type="button"
                disabled={!ready}
                title={
                  ready
                    ? undefined
                    : "Confirm every product and quantity, and remove duplicate products, before loading."
                }
                onClick={applyToOrder}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-4 text-[13px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Check className="size-4" aria-hidden />
                {hasExistingCart ? "Replace order with" : "Load"} {rows.length} line{rows.length === 1 ? "" : "s"}
              </button>
            </>
          ) : (
            <>
              <p className="flex-1 text-[11px] leading-relaxed text-[var(--op-muted,#556159)]">
                Loading a slip only fills the order builder. You still review it and press Send order.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="min-h-11 rounded-[2px] border border-[color-mix(in_srgb,var(--order-ink,#121A16)_15%,transparent)] bg-white px-4 text-[12px] font-semibold"
              >
                Cancel
              </button>
            </>
          )}
        </footer>
      </div>
    </div>,
    document.body,
  );
}
