"use client";

import { useEffect, useState } from "react";
import { Check, MessageCircle, Printer } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DashboardFeedback } from "@/components/dashboard-page-ui";
import type { SaleRecord } from "@/lib/api";
import { fetchSaleReceiptPdf } from "@/lib/api";
import { printPosReceipt, printGroceryInvoiceReceipt, type LocalReceiptPrinterTarget } from "@/lib/desktop-print";
import { unpaidBillSlipFromReceipt } from "@/lib/grocery-invoice-receipt";
import { Permission } from "@/lib/permissions";
import {
  formatReceiptMoney,
  type PosReceiptSnapshot,
} from "@/lib/pos-receipt";
import { openWhatsAppReceipt } from "@/lib/pos-receipt-whatsapp";
import { normalizeWhatsApp } from "@/lib/whatsapp-order";
import { cn } from "@/lib/utils";

import { CashierCurrencySuffix } from "./cashier-currency-inline";
import {
  POS_RECEIPT_PRINT_ROOT_ID,
  PosSaleReceiptBody,
} from "./pos-sale-receipt";
import {
  ReceiptPrinter,
  type ReceiptPrinterStage,
} from "./receipt-printer";

const PRINT_FEED_MS = 1750;
const PROCESSING_MS = 380;

function shortSaleId(id: string): string {
  const t = id.trim();
  return t.length > 8 ? t.slice(0, 8) : t;
}

export type PosSaleCompletePanelProps = {
  sale: SaleRecord;
  receipt: PosReceiptSnapshot;
  currency: string;
  error: string;
  canVoid: boolean;
  voidNotes: string;
  setVoidNotes: (s: string) => void;
  onVoidLastSale: () => void;
  voidLoading: boolean;
  onDownloadReceiptPdf: () => void;
  receiptLoading: boolean;
  onStartNewSale: () => void;
  /** Branch receipt printer (CUPS / network) for raw ESC/POS + cut. */
  receiptPrinter?: LocalReceiptPrinterTarget | null;
  /** When true, show WhatsApp share for a presentable digital receipt. */
  whatsappReceiptEnabled?: boolean;
};

function SummaryRow({
  label,
  children,
  valueClassName,
}: {
  label: string;
  children: React.ReactNode;
  valueClassName?: string;
}) {
  return (
    <li className="flex items-baseline justify-between gap-3 text-[11px]">
      <span className="text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </span>
      <span className={cn("text-right font-medium tabular-nums text-foreground", valueClassName)}>
        {children}
      </span>
    </li>
  );
}

function cashTenderFromReceipt(
  receipt: PosReceiptSnapshot,
): { received: number; change: number } | null {
  if (receipt.cashReceived == null || receipt.cashReceived <= 0) {
    return null;
  }
  return {
    received: receipt.cashReceived,
    change: receipt.changeGiven ?? 0,
  };
}

export function PosSaleCompletePanel({
  sale,
  receipt,
  currency,
  error,
  canVoid,
  voidNotes,
  setVoidNotes,
  onVoidLastSale,
  voidLoading,
  onDownloadReceiptPdf,
  receiptLoading,
  onStartNewSale,
  receiptPrinter,
  whatsappReceiptEnabled = false,
}: PosSaleCompletePanelProps) {
  const itemCount = receipt.lines.reduce((n, l) => n + l.quantity, 0);
  const unpaidBill = unpaidBillSlipFromReceipt(receipt);
  const paymentSummary = unpaidBill
    ? ""
    : receipt.payments
        .map((p) => p.label)
        .filter(Boolean)
        .join(" + ");
  const voided =
    !unpaidBill && sale.voidedAt != null && String(sale.voidedAt).length > 0;

  const [waOpen, setWaOpen] = useState(false);
  const [waPhone, setWaPhone] = useState(
    () => receipt.customerPhone?.trim() || "",
  );
  const [waBusy, setWaBusy] = useState(false);
  const [printerStage, setPrinterStage] =
    useState<ReceiptPrinterStage>("processing");

  useEffect(() => {
    if (voided) {
      setPrinterStage("complete");
      return;
    }

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduced) {
      setPrinterStage("complete");
      return;
    }

    setPrinterStage("processing");
    const toPrint = window.setTimeout(
      () => setPrinterStage("printing"),
      PROCESSING_MS,
    );
    const toDone = window.setTimeout(
      () => setPrinterStage("complete"),
      PROCESSING_MS + PRINT_FEED_MS,
    );

    return () => {
      window.clearTimeout(toPrint);
      window.clearTimeout(toDone);
    };
  }, [sale.id, voided]);

  const sendWhatsApp = async (phoneRaw: string) => {
    const digits = normalizeWhatsApp(phoneRaw);
    if (phoneRaw.trim() && !digits) {
      toast.error("Enter a valid phone number (e.g. 0712 345 678).");
      return;
    }
    setWaBusy(true);
    try {
      let pdfBlob: Blob | null = null;
      try {
        pdfBlob = await fetchSaleReceiptPdf(sale.id);
      } catch {
        // Text-only share still works without the PDF attachment.
      }
      const result = await openWhatsAppReceipt({
        phone: digits,
        receipt,
        pdfBlob,
      });
      if (result === "shared") {
        toast.success("Receipt shared.");
      } else if (result === "copied") {
        toast.success("Receipt copied — paste it in WhatsApp.");
      } else {
        toast.success(
          digits
            ? "Opening WhatsApp with the receipt…"
            : "Opening WhatsApp — pick the customer chat.",
        );
      }
      setWaOpen(false);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      toast.error("Could not open WhatsApp. Try again.");
    } finally {
      setWaBusy(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="pos-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2.5">
        <div className="flex items-start gap-2">
          <span
            className={cn(
              "inline-flex size-7 shrink-0 items-center justify-center rounded-none",
              voided
                ? "bg-destructive/10 text-destructive"
                : "bg-[color-mix(in_srgb,var(--pos-primary)_12%,transparent)] text-[var(--pos-primary)]",
            )}
            aria-hidden
          >
            <Check className="size-3.5 stroke-[2.5]" />
          </span>
          <div className="min-w-0 flex-1">
            <p
              className={cn(
                "text-sm font-semibold leading-tight",
                voided ? "text-destructive" : "text-foreground",
              )}
            >
              {voided ? "Sale voided" : unpaidBill ? "Bill sent" : "Sale recorded"}
            </p>
            <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
              {voided
                ? "This sale was reversed on the register."
                : unpaidBill
                  ? "Unpaid. Hand this slip with the goods, and scan it when they pay."
                  : whatsappReceiptEnabled
                    ? "Payment saved — print, PDF, or WhatsApp the receipt."
                    : "Payment saved — print or hand the receipt to the customer."}
            </p>
            <p className="mt-1 font-mono text-[10px] text-muted-foreground">
              {unpaidBill
                ? receipt.unpaidBillBarcode
                : sale.receiptNo != null
                  ? `Receipt #${sale.receiptNo}`
                  : `#${shortSaleId(sale.id)}`}
            </p>
          </div>
        </div>

        <section
          className="mt-2.5 border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] bg-muted/15 px-2 py-1.5 dark:border-border/40"
          aria-label="Sale summary"
        >
          <ul className="space-y-1">
            <SummaryRow label="Items">
              {itemCount} {itemCount === 1 ? "item" : "items"}
            </SummaryRow>
            <SummaryRow label="Total">
              <span className="inline-flex items-baseline gap-0.5 font-semibold">
                <span>{receipt.grandTotal.toFixed(2)}</span>
                <CashierCurrencySuffix code={currency} />
              </span>
            </SummaryRow>
            {unpaidBill ? (
              <SummaryRow label="Status">Unpaid</SummaryRow>
            ) : paymentSummary ? (
              <SummaryRow label="Paid with">{paymentSummary}</SummaryRow>
            ) : null}
            {receipt.customerName ? (
              <SummaryRow label="Customer">{receipt.customerName}</SummaryRow>
            ) : null}
            {receipt.cashReceived != null ? (
              <>
                <SummaryRow label="Received">
                  {formatReceiptMoney(receipt.cashReceived, receipt.currency)}
                </SummaryRow>
                {receipt.walletCredited != null && receipt.walletCredited > 0 ? (
                  <SummaryRow
                    label="To wallet"
                    valueClassName="font-semibold text-[var(--pos-primary)]"
                  >
                    {formatReceiptMoney(
                      receipt.walletCredited,
                      receipt.currency,
                    )}
                  </SummaryRow>
                ) : (
                  <SummaryRow
                    label="Change"
                    valueClassName="font-semibold text-[var(--pos-primary)]"
                  >
                    {formatReceiptMoney(
                      receipt.changeGiven ?? 0,
                      receipt.currency,
                    )}
                  </SummaryRow>
                )}
              </>
            ) : receipt.walletCredited != null &&
              receipt.walletCredited > 0 ? (
              <SummaryRow
                label="To wallet"
                valueClassName="font-semibold text-[var(--pos-primary)]"
              >
                {formatReceiptMoney(receipt.walletCredited, receipt.currency)}
              </SummaryRow>
            ) : null}
          </ul>
        </section>

        <div className="mt-3 flex justify-center print:mt-0 print:block">
          <ReceiptPrinter.Root
            animate={!voided}
            className="w-full max-w-[17rem]"
            feedMotion="stepped"
            stage={voided ? "complete" : printerStage}
          >
            <ReceiptPrinter.Machine className="print:hidden">
              <ReceiptPrinter.Screen>
                <ReceiptPrinter.Status />
              </ReceiptPrinter.Screen>
            </ReceiptPrinter.Machine>
            <ReceiptPrinter.Output className="print:mt-0 print:h-auto print:w-full print:overflow-visible print:px-0">
              <ReceiptPrinter.Paper
                aria-label={unpaidBill ? "Bill receipt" : "Sale receipt"}
                className="pos-receipt-paper mx-auto w-full max-w-[12.5rem] px-2 pt-3 pb-5 text-[11px] leading-snug print:max-w-none print:[clip-path:none]"
                id={POS_RECEIPT_PRINT_ROOT_ID}
              >
                <PosSaleReceiptBody receipt={receipt} />
              </ReceiptPrinter.Paper>
            </ReceiptPrinter.Output>
          </ReceiptPrinter.Root>
        </div>

        {error ? (
          <div className="mt-2 print:hidden">
            <DashboardFeedback kind="error" text={error} />
          </div>
        ) : null}

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] pt-2.5 print:hidden dark:border-border/40">
          {unpaidBill ? null : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 rounded-none px-2 text-[11px]"
              disabled={receiptLoading}
              onClick={onDownloadReceiptPdf}
            >
              {receiptLoading ? "…" : "Receipt PDF"}
            </Button>
          )}
          {whatsappReceiptEnabled && !voided && !unpaidBill ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 rounded-none border-[#25D366]/40 px-2 text-[11px] text-[#128C7E] hover:bg-[#25D366]/10"
              disabled={waBusy}
              onClick={() => {
                const known = receipt.customerPhone?.trim();
                if (known && normalizeWhatsApp(known)) {
                  void sendWhatsApp(known);
                  return;
                }
                setWaPhone(known || "");
                setWaOpen((open) => !open);
              }}
            >
              <MessageCircle className="size-3.5" aria-hidden />
              {waBusy ? "…" : "WhatsApp"}
            </Button>
          ) : null}
          {canVoid && !voided && !unpaidBill ? (
            <>
              <input
                className="h-7 min-w-[6rem] flex-1 rounded-none border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] bg-background px-2 text-[11px] disabled:opacity-40 dark:border-border/40 focus:outline-none focus-visible:border-[var(--pos-primary)] focus-visible:ring-2 focus-visible:ring-[var(--pos-primary)]"
                value={voidNotes}
                onChange={(e) => setVoidNotes(e.target.value)}
                placeholder="Void notes"
                disabled={voidLoading}
              />
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="h-7 rounded-none px-2 text-[11px]"
                disabled={voidLoading}
                onClick={onVoidLastSale}
              >
                {voidLoading ? "…" : "Void"}
              </Button>
            </>
          ) : null}
        </div>

        {whatsappReceiptEnabled && waOpen && !voided && !unpaidBill ? (
          <div className="mt-2.5 space-y-2 rounded-none border border-[#25D366]/25 bg-[color-mix(in_srgb,#25D366_6%,transparent)] px-2.5 py-2 print:hidden">
            <p className="text-[11px] font-medium text-foreground">
              Send a digital receipt
            </p>
            <p className="text-[10px] leading-snug text-muted-foreground">
              Opens WhatsApp with a clean, readable receipt the customer can
              keep. Leave blank to pick a chat yourself.
            </p>
            <div className="flex gap-1.5">
              <input
                className="h-8 min-w-0 flex-1 rounded-none border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] bg-background px-2 text-[12px] disabled:opacity-40 dark:border-border/40 focus:outline-none focus-visible:border-[var(--pos-primary)] focus-visible:ring-2 focus-visible:ring-[var(--pos-primary)]"
                value={waPhone}
                onChange={(e) => setWaPhone(e.target.value)}
                placeholder="0712 345 678"
                inputMode="tel"
                autoComplete="tel"
                disabled={waBusy}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void sendWhatsApp(waPhone);
                  }
                }}
              />
              <Button
                type="button"
                size="sm"
                className="h-8 shrink-0 rounded-none bg-[#128C7E] px-3 text-[11px] font-semibold text-white hover:bg-[#0E7A6E]"
                disabled={waBusy}
                onClick={() => void sendWhatsApp(waPhone)}
              >
                {waBusy ? "…" : "Send"}
              </Button>
            </div>
          </div>
        ) : null}

        {unpaidBill || (canVoid && !voided) ? null : !canVoid && !voided ? (
          <p className="mt-1.5 text-[10px] text-muted-foreground print:hidden">
            Need <code>{Permission.SalesVoidOwn}</code> or{" "}
            <code>{Permission.SalesVoidAny}</code> to void.
          </p>
        ) : null}
      </div>

      <div className="shrink-0 border-t border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] px-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2.5 print:hidden dark:border-border/40">
        <div className="flex gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 min-w-0 flex-1 gap-1.5 rounded-none border-[var(--pos-primary)] text-sm font-semibold text-[var(--pos-primary)] hover:bg-[color-mix(in_srgb,var(--pos-primary)_8%,transparent)]"
            onClick={() => {
              if (unpaidBill) {
                void printGroceryInvoiceReceipt(unpaidBill, undefined, receiptPrinter);
                return;
              }
              const paidCash = receipt.payments.some(
                (p) =>
                  p.method.trim().toLowerCase() === "cash" &&
                  Number(p.amount) > 0,
              );
              void printPosReceipt(
                sale.id,
                undefined,
                receiptPrinter,
                cashTenderFromReceipt(receipt),
                { openDrawer: paidCash },
              );
            }}
          >
            <Printer className="size-4 shrink-0" aria-hidden />
            Print
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-9 min-w-0 flex-1 rounded-none bg-[var(--pos-primary)] text-sm font-semibold text-[var(--pos-primary-ink)] hover:opacity-90"
            onClick={onStartNewSale}
          >
            New sale
          </Button>
        </div>
      </div>
    </div>
  );
}
