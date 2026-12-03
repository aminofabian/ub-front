"use client";

import Link from "next/link";
import { CheckCircle2, ClipboardList, FileText, PackageCheck } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { APP_ROUTES } from "@/lib/config";
import { formatMoney } from "@/lib/utils";

export type ReceiveSummary = {
  poId: string;
  poNumber: string;
  supplierName: string;
  unitsNow: number;
  lineCount: number;
  outstanding: number;
  billTotal: number;
  billNumber: string;
};

function qty(n: number): string {
  const r = Math.round(n * 1000) / 1000;
  return Number.isInteger(r) ? String(r) : r.toFixed(2);
}

/** After a delivery is counted in: what changed, what is still to come, where the bill went. */
export function ReceiveSummaryDialog({
  summary,
  currency,
  showBill = true,
  onClose,
}: {
  summary: ReceiveSummary | null;
  currency: string;
  /** Roles without access to Deliveries & bills (stock floor) see no money or bill link. */
  showBill?: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog open={summary != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        {summary ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <CheckCircle2 className="size-5 text-emerald-700" aria-hidden />
                Delivery received
              </DialogTitle>
              <DialogDescription>
                {summary.poNumber} from {summary.supplierName}
              </DialogDescription>
            </DialogHeader>
            <ul className="space-y-2 text-[13px]">
              <li className="flex items-start gap-2">
                <PackageCheck className="mt-0.5 size-4 shrink-0 text-[var(--pos-primary,#1D4B3B)]" aria-hidden />
                <span>
                  <strong>{qty(summary.unitsNow)}</strong> added to stock across{" "}
                  {summary.lineCount} item{summary.lineCount === 1 ? "" : "s"}.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <ClipboardList className="mt-0.5 size-4 shrink-0 text-[var(--pos-primary,#1D4B3B)]" aria-hidden />
                <span>
                  {summary.outstanding > 0 ? (
                    <>
                      <strong>{qty(summary.outstanding)}</strong> still to come. The
                      order stays open until the rest arrives.
                    </>
                  ) : (
                    "Everything on this order has now arrived. The order is complete."
                  )}
                </span>
              </li>
              {showBill ? (
              <li className="flex items-start gap-2">
                <FileText className="mt-0.5 size-4 shrink-0 text-[var(--pos-primary,#1D4B3B)]" aria-hidden />
                <span>
                  Bill {summary.billNumber} for{" "}
                  <strong>{formatMoney(summary.billTotal, currency)}</strong> is
                  under Deliveries & bills, ready to pay.
                </span>
              </li>
              ) : null}
            </ul>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {showBill ? (
                <Link
                  href={`${APP_ROUTES.purchasingAddSupplies}?filter=all&q=${encodeURIComponent(summary.poNumber)}`}
                  className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border bg-white px-3 text-[13px] font-semibold"
                >
                  View the bill
                </Link>
              ) : null}
              <Link
                href={`${APP_ROUTES.order}?po=${encodeURIComponent(summary.poId)}`}
                className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border bg-white px-3 text-[13px] font-semibold"
              >
                View the order
              </Link>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[var(--pos-primary,#1D4B3B)] px-3 text-[13px] font-semibold text-white sm:col-span-2"
              >
                Receive another delivery
              </button>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
