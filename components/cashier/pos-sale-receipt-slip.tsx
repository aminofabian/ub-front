"use client";

import { useEffect, useState } from "react";

import {
  formatSlipAmount,
  formatSlipReceiptNo,
  formatSlipWhen,
  slipQrText,
  slipShowsLogo,
  slipShowsSubtotal,
  slipShowsTender,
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
      <span className="pos-receipt-money-value shrink-0 whitespace-nowrap text-right tabular-nums">
        {value}
      </span>
    </div>
  );
}

function shopLines(name: string): string[] {
  const text = name.trim();
  const split = text.indexOf(" & ");
  if (split > 0 && text.length > 26) {
    return [text.slice(0, split), text.slice(split + 1).trim()];
  }
  return text ? [text] : [];
}

function qtyText(quantity: number): string {
  if (!Number.isFinite(quantity)) return "1";
  const rounded = Math.round(quantity * 1000) / 1000;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/** Thermal slip: logo, contact, qty × price, tax, paybills. */
export function PosSaleReceiptSlip({ receipt }: { receipt: PosReceiptSnapshot }) {
  const [logoBroken, setLogoBroken] = useState(false);
  const logoUrl = receipt.logoUrl?.trim() || "";
  useEffect(() => {
    setLogoBroken(false);
  }, [logoUrl]);
  const receiptNo = formatSlipReceiptNo(
    receipt.receiptNo,
    receipt.receiptPrefix,
    receipt.saleId,
  );
  const showLogo = slipShowsLogo(receipt) && Boolean(logoUrl) && !logoBroken;
  const qr =
    slipQrText(receipt) ?? (logoBroken ? `Receipt ${receiptNo}` : null);
  const place = receipt.branchAddress?.trim() || receipt.branchName.trim();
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
        {showLogo ? (
          <div className="pos-receipt-logo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={logoUrl}
              alt=""
              className="pos-receipt-logo-img mx-auto mb-1 max-h-14 w-auto max-w-full object-contain"
              onError={() => setLogoBroken(true)}
            />
          </div>
        ) : qr ? (
          <SlipQr value={qr} />
        ) : null}
        {shopLines(receipt.businessName).map((line, i) => (
          <p
            key={`${i}-${line}`}
            className="pos-receipt-shop text-[13px] font-bold leading-tight"
          >
            {line}
          </p>
        ))}
        {place ? (
          <p className="pos-receipt-address mt-0.5 text-[10px] leading-tight">{place}</p>
        ) : null}
        {receipt.branchPhone?.trim() ? (
          <p className="pos-receipt-phone text-[10px] leading-tight">
            {receipt.branchPhone.trim()}
          </p>
        ) : null}
        {receipt.branchEmail?.trim() ? (
          <p className="pos-receipt-email text-[10px] leading-tight">
            {receipt.branchEmail.trim()}
          </p>
        ) : null}
        {receipt.branchWebsite?.trim() ? (
          <p className="pos-receipt-website text-[10px] leading-tight">
            {receipt.branchWebsite.trim()}
          </p>
        ) : null}
      </header>

      <hr className="pos-receipt-rule" />

      <section className="pos-receipt-meta space-y-0.5" aria-label="Sale details">
        {receipt.unpaidBillBarcode?.trim() ? (
          <>
            <p>Bill {receipt.unpaidBillBarcode.trim()}</p>
            <p className="text-center font-bold">UNPAID</p>
          </>
        ) : (
          <p>Receipt {receiptNo}</p>
        )}
        <p className="pos-receipt-date">{formatSlipWhen(receipt.soldAt)}</p>
        {receipt.servedByName?.trim() ? (
          <p>Served by {receipt.servedByName.trim()}</p>
        ) : null}
        {receipt.orderNumber != null ? <p>Order {receipt.orderNumber}</p> : null}
        {receipt.customerName?.trim() ? (
          <p className="pos-receipt-customer">
            Customer {receipt.customerName.trim()}
          </p>
        ) : null}
        {receipt.unpaidBillBarcode?.trim() && receipt.customerPhone?.trim() ? (
          <p>{receipt.customerPhone.trim()}</p>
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
        <SlipMoney label="Items" value={String(receipt.lines.length)} />
        {slipShowsSubtotal(subtotal, receipt.grandTotal) ? (
          <SlipMoney label="Subtotal" value={formatSlipAmount(subtotal)} />
        ) : null}
        {receipt.taxTotal != null && receipt.taxTotal > 0 ? (
          <SlipMoney label={taxLabel} value={formatSlipAmount(receipt.taxTotal)} />
        ) : null}
        <SlipMoney
          emphasis
          label="TOTAL"
          value={formatSlipAmount(receipt.grandTotal)}
        />
        {receipt.unpaidBillBarcode?.trim()
          ? null
          : receipt.payments.map((payment, i) => (
              <div key={`${payment.method}-${i}`}>
                <SlipMoney
                  label={payment.label}
                  value={formatSlipAmount(payment.amount)}
                />
                {payment.reference?.trim() ? (
                  <p>Ref {payment.reference.trim()}</p>
                ) : null}
              </div>
            ))}
        {slipShowsTender(receipt) ? (
          <>
            <SlipMoney
              label="Tendered"
              value={formatSlipAmount(receipt.cashReceived ?? 0)}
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
          <footer className="pos-receipt-closing space-y-0.5 text-center">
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
        <>
          {receipt.paybills && receipt.paybills.length > 0 ? null : (
            <hr className="pos-receipt-rule" />
          )}
          <p className="pos-receipt-closing mt-1 text-center">
            M-Pesa Till {receipt.tillNumber.trim()}
          </p>
        </>
      ) : null}
    </>
  );
}
