"use client";

import { Printer, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  printSupplyInvoiceReceipt,
  type LocalReceiptPrinterTarget,
} from "@/lib/desktop-print";
import {
  formatSupplyInvoiceDue,
  formatSupplyInvoiceStamp,
  formatSupplyPhone,
  formatSupplyPortalLabel,
  splitSupplyAmount,
  type SupplyInvoiceReceiptSnapshot,
} from "@/lib/supply-invoice-receipt";
import { POS_RECEIPT_PRINT_ROOT_ID } from "@/components/cashier/pos-sale-receipt";
import { cn } from "@/lib/utils";

type SupplyInvoiceReceiptProps = {
  receipt: SupplyInvoiceReceiptSnapshot;
  receiptPrinter?: LocalReceiptPrinterTarget | null;
  className?: string;
  showPrintButton?: boolean;
  onDismiss?: () => void;
};

const CONDENSED =
  '"Arial Narrow", "Avenir Next Condensed", "Helvetica Neue", Arial, sans-serif';

function qtyLabel(quantity: number): string {
  if (!Number.isFinite(quantity)) return "0";
  const rounded = Math.round(quantity * 1000) / 1000;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

export function SupplyInvoiceReceipt({
  receipt,
  receiptPrinter,
  className,
  showPrintButton = true,
  onDismiss,
}: SupplyInvoiceReceiptProps) {
  const portalUrl = receipt.portalUrl?.trim() || null;
  const invoiceRef = receipt.sessionId.slice(0, 8).toUpperCase();
  const location = receipt.branchName.trim() || null;
  const amount = splitSupplyAmount(receipt.grandTotal);
  const units = receipt.lines.reduce((sum, line) => sum + line.quantity, 0);
  const sharedPrice =
    receipt.lines.length > 0 &&
    receipt.lines.every(
      (line) => line.unitCost.toFixed(2) === receipt.lines[0]?.unitCost.toFixed(2),
    )
      ? receipt.lines[0]?.unitCost
      : null;
  const due = formatSupplyInvoiceDue(receipt.receivedAt);
  const supplier = receipt.supplierCode
    ? `${receipt.supplierName} · ${receipt.supplierCode}`
    : receipt.supplierName;
  const rows = [
    ...receipt.lines.map((line) => ({
      key: `${line.description}-${line.sku ?? ""}`,
      name: line.description,
      sku: line.sku?.trim() || "",
      each: sharedPrice == null ? `${line.unitCost.toFixed(2)} each` : "",
      qty: qtyLabel(line.quantity),
      total: line.lineTotal.toFixed(2),
    })),
    ...receipt.extras.map((extra, index) => {
      const category = extra.category.charAt(0).toUpperCase() + extra.category.slice(1);
      return {
        key: `extra-${extra.category}-${index}`,
        name: extra.description ? `${category}: ${extra.description}` : category,
        sku: "",
        each: "",
        qty: "",
        total: extra.amount.toFixed(2),
      };
    }),
  ];

  return (
    <div className={className}>
      {showPrintButton || onDismiss ? (
        <div className="mb-2 flex gap-1 print:hidden">
          {showPrintButton ? (
            <Button
              type="button"
              size="sm"
              className="h-9 flex-1 gap-2 rounded-none bg-[var(--pos-primary)] text-sm font-semibold text-[var(--pos-primary-ink)] shadow-sm hover:opacity-90"
              onClick={() => {
                void printSupplyInvoiceReceipt(receipt, undefined, receiptPrinter);
              }}
            >
              <Printer className="size-4" aria-hidden />
              Print invoice
            </Button>
          ) : null}
          {onDismiss ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-9 shrink-0 gap-1 rounded-none px-2"
              onClick={onDismiss}
              aria-label="Close receipt"
            >
              <X className="size-4" aria-hidden />
            </Button>
          ) : null}
        </div>
      ) : null}

      <article
        id={POS_RECEIPT_PRINT_ROOT_ID}
        className={cn(
          "supply-invoice-slip mx-auto w-[80mm] bg-white px-[4mm] pb-[4.5mm] pt-[4mm] text-black",
          "font-sans leading-none",
        )}
        aria-label="Supply invoice"
      >
        <header>
          {receipt.businessName.trim() ? (
            <h1
              className="m-0 text-[20pt] font-black leading-[0.92] tracking-[-0.025em]"
              style={{ fontFamily: CONDENSED }}
            >
              {receipt.businessName}
            </h1>
          ) : null}
          {location ? (
            <p className="mt-[0.8mm] text-[9pt] font-bold leading-tight">{location}</p>
          ) : null}
          <div className="mt-[1.6mm] flex items-baseline justify-between gap-[4mm]">
            <p className="m-0 text-[8pt] font-extrabold uppercase leading-tight tracking-[0.13em]">
              Supply invoice
            </p>
            <p
              className="text-[12.5pt] font-extrabold leading-none tracking-[0.03em]"
              style={{ fontFamily: CONDENSED }}
            >
              #{invoiceRef}
            </p>
          </div>
        </header>

        <section
          className="mt-[2.8mm] border-b-[0.3mm] border-t-[0.7mm] border-black py-[2mm]"
          aria-label="Amount due"
        >
          <p className="m-0 text-[8.5pt] font-extrabold uppercase leading-tight tracking-[0.14em]">
            Amount due
          </p>
          <p className="mt-[1.2mm] flex items-baseline whitespace-nowrap leading-[0.84]">
            <span className="mr-[2mm] text-[15pt] font-extrabold">{receipt.currency}</span>
            <span
              className="text-[42pt] font-black tracking-[-0.025em]"
              style={{ fontFamily: CONDENSED }}
            >
              {amount.whole}
            </span>
            <span
              className="text-[22pt] font-extrabold tracking-[-0.015em]"
              style={{ fontFamily: CONDENSED }}
            >
              {amount.decimal}
            </span>
          </p>
          <p className="mt-[1.8mm] text-[8.8pt] font-bold leading-snug">
            <strong className="font-extrabold">Pay within 48 hours.</strong>
            {due ? <span className="block">Due {due}</span> : null}
          </p>
        </section>

        <p className="mt-[2mm] leading-none">
          <span
            className="text-[14pt] font-extrabold tracking-[-0.01em]"
            style={{ fontFamily: CONDENSED }}
          >
            {qtyLabel(units)} units
          </span>
          <small className="text-[8pt] font-bold">
            {" "}
            · {receipt.lines.length} item{receipt.lines.length === 1 ? "" : "s"}
          </small>
        </p>

        <section
          className="mt-[2.3mm] grid grid-cols-[28mm_minmax(0,1fr)] items-baseline gap-x-[3mm] gap-y-[1mm]"
          aria-label="Invoice details"
        >
          <div className="text-[7.6pt] font-extrabold uppercase tracking-[0.1em]">Supplier</div>
          <div className="text-[9.8pt] font-bold leading-tight">{supplier}</div>
          <div className="text-[7.6pt] font-extrabold uppercase tracking-[0.1em]">Issued</div>
          <div className="text-[9.8pt] font-bold leading-tight">
            {formatSupplyInvoiceStamp(receipt.receivedAt)}
          </div>
          {receipt.receivedByName ? (
            <>
              <div className="text-[7.6pt] font-extrabold uppercase tracking-[0.1em]">
                Received by
              </div>
              <div className="text-[9.8pt] font-bold leading-tight">{receipt.receivedByName}</div>
            </>
          ) : null}
        </section>

        <section className="mt-[3.2mm]" aria-label="Goods received">
          <div className="mb-[1.6mm] flex items-baseline justify-between gap-[4mm]">
            <h2
              className="m-0 text-[18pt] font-extrabold leading-none tracking-[-0.02em]"
              style={{ fontFamily: CONDENSED }}
            >
              Received
            </h2>
            {sharedPrice != null ? (
              <p className="whitespace-nowrap text-[8pt] font-bold">
                KES {sharedPrice.toFixed(2)} each
              </p>
            ) : null}
          </div>
          <table className="w-full table-fixed border-collapse">
            <colgroup>
              <col />
              <col className="w-[12mm]" />
              <col className="w-[22mm]" />
            </colgroup>
            <thead>
              <tr className="border-b-[0.25mm] border-t-[0.5mm] border-black">
                <th className="py-[1.3mm] text-left text-[7.2pt] font-extrabold uppercase tracking-[0.08em]">
                  Item / SKU
                </th>
                <th className="py-[1.3mm] text-right text-[7.2pt] font-extrabold uppercase tracking-[0.08em]">
                  Qty
                </th>
                <th className="py-[1.3mm] text-right text-[7.2pt] font-extrabold uppercase tracking-[0.08em]">
                  Total · KES
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr
                  key={`${row.key}-${index}`}
                  className={
                    index === rows.length - 1
                      ? "border-b-[0.55mm] border-black"
                      : "border-b-[0.2mm] border-black"
                  }
                >
                  <td className="py-[1.2mm] align-middle">
                    <span className="block text-[11pt] font-bold leading-tight tracking-[-0.005em]">
                      {row.name}
                    </span>
                    {row.sku ? (
                      <span
                        className="mt-[0.3mm] block text-[7pt] font-semibold leading-tight"
                        style={{ fontFamily: CONDENSED }}
                      >
                        {row.sku}
                      </span>
                    ) : null}
                    {row.each ? (
                      <span
                        className="mt-[0.2mm] block text-[7pt] font-semibold leading-tight"
                        style={{ fontFamily: CONDENSED }}
                      >
                        {row.each}
                      </span>
                    ) : null}
                  </td>
                  <td
                    className="py-[1.2mm] text-right align-middle text-[16pt] font-extrabold leading-none"
                    style={{ fontFamily: CONDENSED }}
                  >
                    {row.qty}
                  </td>
                  <td
                    className="py-[1.2mm] text-right align-middle text-[15pt] font-extrabold leading-none"
                    style={{ fontFamily: CONDENSED }}
                  >
                    {row.total}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <footer className="mt-[3mm] border-t-[0.7mm] border-black pt-[2.4mm]">
          <p className="m-0 text-[8.8pt] font-bold leading-snug">Goods received in good order.</p>
          {receipt.tillNumber?.trim() ? (
            <div className="mt-[1.6mm]">
              <span className="mb-[1mm] block text-[7.2pt] font-extrabold uppercase tracking-[0.1em]">
                Pay to till
              </span>
              <span
                className="text-[16pt] font-extrabold leading-none"
                style={{ fontFamily: CONDENSED }}
              >
                {receipt.tillNumber.trim()}
              </span>
            </div>
          ) : null}
          {receipt.branchPhone?.trim() ? (
            <div className="mt-[1.6mm]">
              <span className="mb-[1mm] block text-[7.2pt] font-extrabold uppercase tracking-[0.1em]">
                Payment queries or delays
              </span>
              <a
                className="text-[16pt] font-extrabold leading-none text-black no-underline"
                style={{ fontFamily: CONDENSED }}
                href={`tel:${receipt.branchPhone.replace(/\s/g, "")}`}
              >
                {formatSupplyPhone(receipt.branchPhone)}
              </a>
            </div>
          ) : receipt.contactNote.trim() ? (
            <p className="mt-[1.6mm] text-[8.8pt] font-bold">{receipt.contactNote}</p>
          ) : null}
          {portalUrl ? (
            <div className="mt-[1.6mm]">
              <span className="mb-[1mm] block text-[7.2pt] font-extrabold uppercase tracking-[0.1em]">
                Track & notes
              </span>
              <a
                className="text-[9.6pt] font-bold leading-snug text-black underline decoration-[0.25mm] underline-offset-[1mm]"
                href={portalUrl}
              >
                {formatSupplyPortalLabel(portalUrl)}
              </a>
            </div>
          ) : null}
        </footer>
      </article>
    </div>
  );
}
