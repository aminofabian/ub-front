"use client";

import { useEffect, useState } from "react";

import { cn, formatMoney } from "@/lib/utils";

import { HAIRLINE } from "./supplier-ui-tokens";

const field = cn(
  "h-8 rounded-[2px] border bg-white px-2 text-[13px] text-[var(--order-ink,#121A16)]",
  HAIRLINE,
  "focus-visible:outline-none focus-visible:border-[var(--pos-primary,#1D4B3B)]",
  "disabled:cursor-not-allowed disabled:opacity-50",
);

export function SupplierPayStrip({
  owed,
  currency,
  busy,
  onPay,
}: {
  owed: number;
  currency: string;
  busy: boolean;
  onPay: (amount: number, method: string) => Promise<void>;
}) {
  const owedKey = owed.toFixed(2);
  const [amount, setAmount] = useState(owedKey);
  const [method, setMethod] = useState("cash");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setAmount(owedKey);
    setError(null);
  }, [owedKey]);

  const pay = async (mode: "full" | "part") => {
    const value = mode === "full" ? owed : Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setError("Enter an amount greater than zero.");
      return;
    }
    if (value - owed > 0.009) {
      setError("That is more than you owe this supplier.");
      return;
    }
    setError(null);
    try {
      await onPay(Number(value.toFixed(2)), method);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not record the payment.");
    }
  };

  return (
    <div className={cn("shrink-0 border-b bg-white px-3 py-2.5", HAIRLINE)}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[12px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
          Owed
        </p>
        <p className="text-[15px] font-semibold tabular-nums tracking-[-0.02em] text-[var(--order-ink,#121A16)]">
          {formatMoney(owed, currency)}
        </p>
      </div>
      <div className="mt-2 flex gap-1.5">
        <input
          className={cn(field, "min-w-0 flex-1 tabular-nums")}
          inputMode="decimal"
          aria-label="Amount to pay"
          value={amount}
          disabled={busy}
          onChange={(event) => setAmount(event.target.value)}
        />
        <select
          className={cn(field, "w-[6.75rem] shrink-0")}
          aria-label="How you paid"
          value={method}
          disabled={busy}
          onChange={(event) => setMethod(event.target.value)}
        >
          <option value="cash">Cash</option>
          <option value="mpesa">M-Pesa</option>
          <option value="bank">Bank</option>
        </select>
      </div>
      <div className="mt-1.5 grid grid-cols-2 gap-1.5">
        <button
          type="button"
          className="h-8 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] text-[12px] font-semibold text-white hover:bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_88%,black)] disabled:opacity-50"
          disabled={busy}
          onClick={() => void pay("full")}
        >
          Pay in full
        </button>
        <button
          type="button"
          className={cn(
            "h-8 rounded-[2px] border bg-white text-[12px] font-semibold text-[var(--pos-primary,#1D4B3B)]",
            HAIRLINE,
            "hover:bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_6%,white)] disabled:opacity-50",
          )}
          disabled={busy}
          onClick={() => void pay("part")}
        >
          Pay this amount
        </button>
      </div>
      <p className="mt-1.5 text-[11px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_55%,transparent)]">
        {busy
          ? "Recording the payment…"
          : "This records the payment here. It does not send M-Pesa."}
      </p>
      {error ? (
        <p className="mt-1 text-[12px] text-[#9a2e16]" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
