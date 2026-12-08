"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  CheckCircle2,
  Printer,
  PlusCircle,
  X,
  Clock,
  ShoppingBasket,
  Loader2,
} from "lucide-react";
import type { GroceryInvoiceResponse } from "@/lib/grocery-api";
import { getRealtimeClient, type RealtimeFrame } from "@/lib/realtime";
import { useOptionalRealtime } from "@/components/realtime-provider";

type GroceryInvoiceSuccessProps = {
  invoice: GroceryInvoiceResponse;
  onNewInvoice: () => void;
  onClose: () => void;
  currency?: string;
  /** Thermal print via Till Print Bridge (same as cashier). */
  onPrintReceipt?: () => Promise<boolean> | boolean;
  /** Set when this counter took the payment, not when the bill was only forwarded. */
  paidHere?: {
    saleId: string;
    change: number | null;
    method: "cash" | "mpesa_manual";
  } | null;
};

// ── Simple SVG Code-128–style barcode renderer ────────────────────

function renderBarcodeSvg(code: string): string {
  const bars: number[] = [];
  let seed = 0;
  for (let i = 0; i < code.length; i++) {
    seed = (seed * 31 + code.charCodeAt(i)) & 0x7fffffff;
  }

  const targetBars = 70;
  let currentSeed = seed;
  for (let i = 0; i < targetBars; i++) {
    currentSeed = (currentSeed * 1103515245 + 12345) & 0x7fffffff;
    const pos = i / targetBars;
    if (pos < 0.03 || pos > 0.97) {
      bars.push(2);
    } else {
      bars.push((Math.abs(currentSeed) % 3) + 1);
    }
  }

  const barWidth = 2.5;
  const height = 80;
  let x = 4;
  const rects: string[] = [];
  let isBlack = true;

  for (const w of bars) {
    if (isBlack) {
      rects.push(
        `<rect x="${x.toFixed(1)}" y="0" width="${(w * barWidth).toFixed(1)}" height="${height}" fill="#111" rx="0.5" />`,
      );
    }
    x += w * barWidth;
    isBlack = !isBlack;
  }

  const totalWidth = x + 4;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth.toFixed(0)} ${height}" width="${totalWidth.toFixed(0)}" height="${height}" role="img" aria-label="Barcode ${code}">
    <rect x="0" y="0" width="${totalWidth.toFixed(0)}" height="${height}" fill="#fff" rx="2" />
    ${rects.join("\n    ")}
  </svg>`;
}

function ForwardedWatermark() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 z-[1] overflow-hidden"
    >
      <div className="absolute left-1/2 top-1/2 flex w-[220%] -translate-x-1/2 -translate-y-1/2 -rotate-[32deg] flex-col gap-9">
        {Array.from({ length: 16 }, (_, row) => (
          <span
            key={row}
            className="whitespace-nowrap text-center text-[26px] font-semibold tracking-[0.38em]"
            style={{
              backgroundImage:
                "radial-gradient(circle, rgba(21,35,31,0.78) 1.15px, transparent 1.5px)",
              backgroundSize: "5px 5px",
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
              color: "transparent",
            }}
          >
            FORWARDED FORWARDED FORWARDED FORWARDED
          </span>
        ))}
      </div>
    </div>
  );
}

function formatExpiry(iso: string): string {
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

type InvoiceLifecycle = "created" | "locked" | "paid" | "cancelled" | "expired";

function matchesInvoice(frame: RealtimeFrame, invoice: GroceryInvoiceResponse) {
  const d = frame.data as Record<string, unknown>;
  return (
    d.invoiceId === invoice.id || d.barcodeCode === invoice.barcodeCode
  );
}

export function GroceryInvoiceSuccess({
  invoice,
  onNewInvoice,
  onClose,
  currency = "KES",
  onPrintReceipt,
  paidHere = null,
}: GroceryInvoiceSuccessProps) {
  const barcodeSvg = useMemo(
    () => renderBarcodeSvg(invoice.barcodeCode),
    [invoice.barcodeCode],
  );
  const [printing, setPrinting] = useState(false);

  const realtime = useOptionalRealtime();
  const [lifecycle, setLifecycle] = useState<InvoiceLifecycle>(
    paidHere || invoice.status === "paid"
      ? "paid"
      : invoice.status === "pending_payment"
        ? "created"
        : invoice.status,
  );

  useEffect(() => {
    const client = getRealtimeClient();
    const unregister = client.registerListener("grocery-invoice-success", {
      channels: ["grocery"],
      onGroceryInvoiceLocked: (frame) => {
        if (matchesInvoice(frame, invoice)) setLifecycle("locked");
      },
      onGroceryInvoicePaid: (frame) => {
        if (matchesInvoice(frame, invoice)) setLifecycle("paid");
      },
      onGroceryInvoiceCancelled: (frame) => {
        if (matchesInvoice(frame, invoice)) setLifecycle("cancelled");
      },
      onGroceryInvoiceExpired: (frame) => {
        if (matchesInvoice(frame, invoice)) setLifecycle("expired");
      },
    });
    return unregister;
  }, [invoice]);

  const itemCount = invoice.lines.reduce((sum, l) => sum + l.quantity, 0);

  const statusConfig: Record<
    InvoiceLifecycle,
    { text: string; icon: ReactNode; tone: string }
  > = {
    created: {
      text:
        realtime?.connectionState === "connected"
          ? "Cashier notified — keep this barcode ready"
          : "Show this barcode at the cashier to complete checkout",
      icon: null,
      tone: "text-muted-foreground",
    },
    locked: {
      text: "Cashier is processing this invoice…",
      icon: <Loader2 className="size-3.5 animate-spin" />,
      tone: "text-primary",
    },
    paid: {
      text: paidHere
        ? paidHere.change != null && paidHere.change > 0.001
          ? `Sale recorded · change ${paidHere.change.toFixed(2)} ${currency}`
          : "Sale recorded. Give the customer their receipt."
        : "Paid ✓",
      icon: <CheckCircle2 className="size-3.5" />,
      tone: "text-emerald-600 dark:text-emerald-400",
    },
    cancelled: {
      text: "Invoice cancelled",
      icon: <X className="size-3.5" />,
      tone: "text-red-600 dark:text-red-400",
    },
    expired: {
      text: "Invoice expired",
      icon: <Clock className="size-3.5" />,
      tone: "text-amber-700 dark:text-amber-400",
    },
  };

  const status = statusConfig[lifecycle];

  return (
    <div className="clerk-win-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="clerk-win-card relative w-full max-w-md overflow-hidden rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white dark:bg-card">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 z-10 flex size-8 items-center justify-center rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white text-[color-mix(in_srgb,var(--order-ink,#15231f)_62%,transparent)] transition-colors hover:text-[var(--order-ink,#15231f)]"
          aria-label="Close"
        >
          <X className="size-4" />
        </button>

        <div className="relative flex flex-col items-center px-6 pb-7 pt-10 text-center sm:px-8">
          {paidHere ? null : <ForwardedWatermark />}
          <div className="mb-5 flex size-16 items-center justify-center rounded-none border border-[var(--pos-primary,#0f766e)] bg-white">
            <CheckCircle2 className="size-8 text-[var(--pos-primary,#0f766e)]" strokeWidth={2.25} />
          </div>

          <h2 className="font-heading text-[22px] font-semibold tracking-[-0.03em] text-[var(--order-ink,#15231f)]">
            {paidHere ? "Sale recorded" : "Invoice ready"}
          </h2>
          <p
            className={`mt-2 inline-flex max-w-[18rem] items-center justify-center gap-1.5 text-[13.5px] leading-relaxed ${status.tone}`}
          >
            {status.icon}
            {status.text}
          </p>

          {/* Barcode */}
          <div className="mt-6 w-full rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white p-5 dark:bg-white">
            <div
              className="mx-auto flex max-w-[280px] justify-center"
              dangerouslySetInnerHTML={{ __html: barcodeSvg }}
            />
            <p className="mt-3.5 text-center font-mono text-[15px] font-bold tracking-[0.2em] text-gray-900">
              {invoice.barcodeCode}
            </p>
            {invoice.customerPhone ? (
              <p className="mt-1.5 text-center text-[13px] text-gray-900">Buyer: {invoice.customerPhone}</p>
            ) : null}
          </div>

          {/* Invoice summary */}
          <div className="mt-5 w-full space-y-2.5 rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white p-4 text-left">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                <ShoppingBasket className="size-3.5" />
                Items
              </span>
              <span className="text-[13px] font-semibold tabular-nums text-foreground">
                {itemCount} item{itemCount === 1 ? "" : "s"}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-border/[0.08] pt-2.5">
              <span className="text-[13px] font-medium text-muted-foreground">
                Total
              </span>
              <span className="font-heading text-[22px] font-semibold tabular-nums tracking-[-0.03em] text-[var(--order-ink,#15231f)]">
                {currency} {invoice.grandTotal.toFixed(2)}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-border/[0.08] pt-2 text-[12px]">
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <Clock className="size-3.5" />
                Expires
              </span>
              <span className="font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                {formatExpiry(invoice.expiresAt)}
              </span>
            </div>
          </div>

          {/* Actions */}
          <div className="relative z-10 mt-6 flex w-full gap-3">
            <button
              type="button"
              disabled={printing}
              onClick={() => {
                void (async () => {
                  if (!onPrintReceipt) {
                    window.print();
                    return;
                  }
                  setPrinting(true);
                  try {
                    const ok = await onPrintReceipt();
                    if (!ok) window.print();
                  } finally {
                    setPrinting(false);
                  }
                })();
              }}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-4 text-[13px] font-semibold text-[var(--order-ink,#15231f)] transition-colors hover:border-[color-mix(in_srgb,var(--order-ink,#15231f)_26%,transparent)] active:scale-[0.97] touch-manipulation disabled:opacity-50"
            >
              {printing ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Printer className="size-4" />
              )}
              {printing ? "Printing…" : "Print"}
            </button>
            <button
              type="button"
              onClick={onNewInvoice}
              className="group relative flex h-11 flex-1 items-center justify-center gap-2 overflow-hidden rounded-none bg-[var(--pos-primary,#0f766e)] px-4 text-[13px] font-semibold text-[var(--pos-primary-ink,#fff)] transition-colors hover:bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_88%,#000)] active:scale-[0.97] touch-manipulation"
            >
              <PlusCircle className="size-4 transition-transform duration-200 group-hover:rotate-90" />
              New Sale
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
