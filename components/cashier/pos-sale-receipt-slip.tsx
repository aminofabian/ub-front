"use client";

import { useEffect, useState } from "react";

import {
  formatSlipAmount,
  formatSlipReceiptNo,
  formatSlipWhen,
  slipQrText,
  type PosReceiptSnapshot,
} from "@/lib/pos-receipt";

function SlipQr({ value }: { value: string }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void import("qrcode")
      .then((mod) =>
        mod.default.toDataURL(value, {
          margin: 0,
          width: 112,
          errorCorrectionLevel: "M",
        }),
      )
      .then((url) => {
        if (!cancelled) setSrc(url);
      })
      .catch(() => {
        if (!cancelled) setSrc(null);
      });
    return () => {
      cancelled = true;
    };
  }, [value]);

  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className="pos-receipt-qr mx-auto mb-1 size-14" />
  );
}

function SlipMoney({ label, value, emphasis = false }: {
  label: string;
  value: string;
  emphasis?: boolean;
}) {
  return (
    <div
      className={
        emphasis
          ? "pos-receipt-money pos-receipt-money--emphasis flex w-full items-baseline justify-between gap-3 font-bold"
          : "pos-receipt-money flex w-full items-baseline justify-between gap-3"
      }
    >
      <span className="pos-receipt-money-label min-w-0 flex-1">{label}</span>
      <span className="pos-receipt-money-value shrink-0 text-right tabular-nums">
        {value}
      </span>
    </div>
  );
}

function qtyText(quantity: number): string {
  if (!Number.isFinite(quantity)) return "1";
  const rounded = Math.round(quantity * 1000) / 1000;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/** Thermal slip: QR, contact, qty × price, tax, paybills. */
export function PosSaleReceiptSlip({ receipt }: { receipt: PosReceiptSnapshot }) {
  const qr = slipQrText(receipt);
  const place = receipt.branchAddress?.trim() || receipt.branchName.trim();
  const receiptNo = formatSlipReceiptNo(
    receipt.receiptNo,
    receipt.receiptPrefix,
    receipt.saleId,
  );
  const subtotal = receipt.lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const tagline = receipt.tagline?.trim() ?? "";
  const footer = receipt.branchReceiptMessage?.trim() ?? "";
  const slogan = tagline || footer;
  const extraFooter = tagline && footer && footer !== tagline ? footer : "";
  const taxLabel = receipt.taxRateLabel
    ? `Tax ${receipt.taxRateLabel}% included`
    : "VAT included";

  return (
    <>
      {receipt.voided ? (
        <p className="pos-receipt-voided mb-2 text-center">VOIDED</p>
      ) : null}

      <header className="pos-receipt-brand text-center">
        {qr ? <SlipQr value={qr} /> : null}
        {receipt.businessName.trim() ? (
          <p className="pos-receipt-shop">{receipt.businessName}</p>
        ) : null}
        {place ? <p className="pos-receipt-address">{place}</p> : null}
        {receipt.branchPhone?.trim() ? (
          <p className="pos-receipt-phone">{receipt.branchPhone.trim()}</p>
        ) : null}
        {receipt.branchEmail?.trim() ? (
          <p className="pos-receipt-email">{receipt.branchEmail.trim()}</p>
        ) : null}
        {receipt.branchWebsite?.trim() ? (
          <p className="pos-receipt-website">{receipt.branchWebsite.trim()}</p>
        ) : null}
      </header>

      <hr className="pos-receipt-rule" />

      <section className="pos-receipt-meta space-y-0.5" aria-label="Sale details">
        <p>Receipt No.: {receiptNo}</p>
        <p className="pos-receipt-date">{formatSlipWhen(receipt.soldAt)}</p>
        {receipt.servedByName?.trim() ? (
          <p>User: {receipt.servedByName.trim()}</p>
        ) : null}
        {receipt.orderNumber != null ? (
          <p>Order No.: {receipt.orderNumber}</p>
        ) : null}
        {receipt.customerName?.trim() ? (
          <p className="pos-receipt-customer">
            Customer: {receipt.customerName.trim()}
          </p>
        ) : null}
      </section>

      <hr className="pos-receipt-rule" />

      <ul className="pos-receipt-lines" aria-label="Items sold">
        {receipt.lines.map((line, i) => (
          <li key={`${line.description}-${i}`} className="pos-receipt-slip-line">
            <p className="pos-receipt-line-item">{line.description}</p>
            <SlipMoney
              label={`${qtyText(line.quantity)} x ${formatSlipAmount(line.unitPrice)}`}
              value={formatSlipAmount(line.lineTotal)}
            />
          </li>
        ))}
      </ul>

      <hr className="pos-receipt-rule" />

      <section className="pos-receipt-totals space-y-0.5" aria-label="Payment summary">
        <SlipMoney label="Items count" value={String(receipt.lines.length)} />
        <SlipMoney label="Subtotal" value={formatSlipAmount(subtotal)} />
        {receipt.taxTotal != null && receipt.taxTotal > 0 ? (
          <SlipMoney label={taxLabel} value={formatSlipAmount(receipt.taxTotal)} />
        ) : null}
        <SlipMoney
          emphasis
          label="TOTAL"
          value={formatSlipAmount(receipt.grandTotal)}
        />
        {receipt.payments.map((payment, i) => (
          <div key={`${payment.method}-${i}`}>
            <SlipMoney
              label={payment.label}
              value={formatSlipAmount(payment.amount)}
            />
            {payment.reference?.trim() ? (
              <p>Ref: {payment.reference.trim()}</p>
            ) : null}
          </div>
        ))}
        <SlipMoney label="Paid amount" value={formatSlipAmount(receipt.grandTotal)} />
        {receipt.cashReceived != null ? (
          <>
            <SlipMoney
              label="Received"
              value={formatSlipAmount(receipt.cashReceived)}
            />
            <SlipMoney
              label={
                receipt.walletCredited != null && receipt.walletCredited > 0
                  ? "To wallet"
                  : "Change"
              }
              value={formatSlipAmount(
                receipt.walletCredited != null && receipt.walletCredited > 0
                  ? receipt.walletCredited
                  : (receipt.changeGiven ?? 0),
              )}
            />
          </>
        ) : null}
      </section>

      {slogan ? (
        <>
          <hr className="pos-receipt-rule" />
          <p className="pos-receipt-closing text-center">{slogan}</p>
        </>
      ) : null}

      {extraFooter ? (
        <>
          <hr className="pos-receipt-rule" />
          <p className="pos-receipt-closing text-center">{extraFooter}</p>
        </>
      ) : null}

      {receipt.returnsNote?.trim() ? (
        <>
          <hr className="pos-receipt-rule" />
          <p className="pos-receipt-closing text-center">
            {receipt.returnsNote.trim()}
          </p>
        </>
      ) : null}

      {receipt.paybills && receipt.paybills.length > 0 ? (
        <>
          <hr className="pos-receipt-rule" />
          <footer className="space-y-0.5">
            {receipt.paybills.map((bill) => (
              <p key={`${bill.number}-${bill.account}`}>
                Paybill: {bill.number}
                {bill.account.trim() ? ` A/C: ${bill.account.trim()}` : ""}
              </p>
            ))}
          </footer>
        </>
      ) : null}

      {receipt.tillNumber?.trim() ? (
        <p className="mt-0.5">M-Pesa Till: {receipt.tillNumber.trim()}</p>
      ) : null}
    </>
  );
}
