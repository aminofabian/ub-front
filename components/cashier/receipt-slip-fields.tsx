"use client";

import type { ReactNode } from "react";

import type { ReceiptPaybill } from "@/lib/branch-receipt";
import { cn } from "@/lib/utils";

type ReceiptSlipFieldsProps = {
  tagline: string;
  returnsNote: string;
  receiptPrefix: string;
  headerQr: string;
  paybills: ReceiptPaybill[];
  disabled?: boolean;
  inputClassName: string;
  textareaClassName: string;
  onTagline: (value: string) => void;
  onReturnsNote: (value: string) => void;
  onReceiptPrefix: (value: string) => void;
  onHeaderQr: (value: string) => void;
  onPaybills: (value: ReceiptPaybill[]) => void;
};

function Label({
  children,
  hint,
}: {
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-[13px] font-medium">{children}</span>
      {hint ? (
        <span className="block text-[12px] leading-snug text-muted-foreground">
          {hint}
        </span>
      ) : null}
    </label>
  );
}

export function ReceiptSlipFields({
  tagline,
  returnsNote,
  receiptPrefix,
  headerQr,
  paybills,
  disabled,
  inputClassName,
  textareaClassName,
  onTagline,
  onReturnsNote,
  onReceiptPrefix,
  onHeaderQr,
  onPaybills,
}: ReceiptSlipFieldsProps) {
  const setPaybill = (index: number, patch: Partial<ReceiptPaybill>) => {
    onPaybills(
      paybills.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  };

  return (
    <div className="space-y-3">
      <Label>
        <span className="mb-1 block">Tagline</span>
        <textarea
          className={textareaClassName}
          value={tagline}
          disabled={disabled}
          rows={2}
          maxLength={160}
          placeholder="YOU ARE POWER. OUR PROFESSIONAL TOUCH"
          onChange={(e) => onTagline(e.target.value)}
        />
      </Label>
      <Label>
        <span className="mb-1 block">Returns note</span>
        <textarea
          className={textareaClassName}
          value={returnsNote}
          disabled={disabled}
          rows={2}
          maxLength={200}
          placeholder="GOODS ONCE SOLD ARE NOT RETURNABLE!"
          onChange={(e) => onReturnsNote(e.target.value)}
        />
      </Label>
      <Label hint="Printed in front of the number. 26-200- becomes 26-200-000018.">
        <span className="mb-1 block">Receipt number prefix</span>
        <input
          className={inputClassName}
          value={receiptPrefix}
          disabled={disabled}
          maxLength={24}
          placeholder="26-200-"
          onChange={(e) => onReceiptPrefix(e.target.value)}
        />
      </Label>
      <Label hint="Leave blank to print your shop logo (Storefront → Branding) in this spot. Type a link or text to print a QR code instead; with neither, the receipt number is encoded.">
        <span className="mb-1 block">QR code</span>
        <input
          className={inputClassName}
          value={headerQr}
          disabled={disabled}
          maxLength={500}
          placeholder="https://yourshop.com"
          onChange={(e) => onHeaderQr(e.target.value)}
        />
      </Label>
      <div className="space-y-2">
        <p className="text-[13px] font-medium">Paybills</p>
        {paybills.map((row, index) => (
          <div key={index} className="grid grid-cols-[1fr_1fr_auto] gap-2">
            <input
              className={inputClassName}
              value={row.number}
              disabled={disabled}
              inputMode="numeric"
              maxLength={12}
              placeholder="Paybill"
              aria-label={`Paybill ${index + 1}`}
              onChange={(e) => setPaybill(index, { number: e.target.value })}
            />
            <input
              className={inputClassName}
              value={row.account}
              disabled={disabled}
              maxLength={24}
              placeholder="Account"
              aria-label={`Paybill ${index + 1} account`}
              onChange={(e) => setPaybill(index, { account: e.target.value })}
            />
            <button
              type="button"
              className="px-2 text-[12px] text-muted-foreground underline-offset-2 hover:underline disabled:opacity-50"
              disabled={disabled}
              onClick={() =>
                onPaybills(paybills.filter((_, i) => i !== index))
              }
            >
              Remove
            </button>
          </div>
        ))}
        {paybills.length < 4 ? (
          <button
            type="button"
            className={cn(
              "text-[12.5px] font-medium text-[var(--pos-primary,#0f766e)]",
              "disabled:opacity-50",
            )}
            disabled={disabled}
            onClick={() =>
              onPaybills([...paybills, { number: "", account: "" }])
            }
          >
            Add paybill
          </button>
        ) : null}
      </div>
    </div>
  );
}
