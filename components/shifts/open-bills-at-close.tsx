"use client";

import { useEffect, useState } from "react";

import { listGroceryInvoices } from "@/lib/grocery-api";
import { formatMoney } from "@/lib/money";

const kes = (n: number) => formatMoney(n, "KES");

type Row = { id: string; label: string; total: number };

/**
 * Delivery bills are unpaid sales. A shift cannot close while any are still out
 * at this branch — the server refuses the close, and this note says why.
 */
export function OpenBillsAtClose({
  branchId,
  active,
  onCount,
}: {
  branchId: string | null | undefined;
  active: boolean;
  onCount: (count: number) => void;
}) {
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    if (!active || !branchId) {
      setRows(null);
      onCount(0);
      return;
    }
    let live = true;
    listGroceryInvoices(branchId, undefined, { remote: true, suppressToast: true })
      .then((result) => {
        if (!live) return;
        const found: Row[] = [];
        for (const inv of result.invoices ?? []) {
          if (inv.status !== "pending_payment" && inv.status !== "expired") continue;
          found.push({
            id: inv.id,
            label: inv.notes?.trim() || inv.customerPhone?.trim() || inv.barcodeCode,
            total: Number(inv.grandTotal) || 0,
          });
        }
        setRows(found);
        onCount(found.length);
      })
      .catch(() => {
        if (!live) return;
        setRows(null);
        onCount(0);
      });
    return () => {
      live = false;
    };
  }, [active, branchId, onCount]);

  if (!rows || rows.length === 0) return null;
  const owed = rows.reduce((sum, r) => sum + r.total, 0);

  return (
    <div
      role="alert"
      className="mb-2 border border-amber-300/80 bg-amber-50 p-3 text-[13px] leading-relaxed text-amber-950"
    >
      <p className="font-semibold">
        {rows.length === 1 ? "1 bill is" : `${rows.length} bills are`} still out · {kes(owed)} unpaid
      </p>
      <ul className="mt-1 grid gap-0.5">
        {rows.slice(0, 6).map((r) => (
          <li key={r.id} className="flex justify-between gap-3">
            <span className="min-w-0 truncate">{r.label}</span>
            <span className="font-mono tabular-nums">{kes(r.total)}</span>
          </li>
        ))}
        {rows.length > 6 ? <li>and {rows.length - 6} more</li> : null}
      </ul>
      <p className="mt-1">
        Mark each one cash, M-Pesa, or returned on the cashier Bills list. A payment is recorded as a sale. This shift cannot close until they are accounted for.
      </p>
    </div>
  );
}
