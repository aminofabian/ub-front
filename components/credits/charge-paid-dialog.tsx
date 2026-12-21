"use client";

import { useEffect, useState } from "react";
import { Banknote, Loader2, Smartphone } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  PHONE_BOTTOM_SHEET,
} from "@/components/ui/dialog";
import { dashboardInputClass } from "@/components/dashboard-page-ui";
import {
  markCreditChargePaid,
  type CreditChargeSettlementRecord,
  type CreditStatementLineRecord,
} from "@/lib/api";
import { cn } from "@/lib/utils";
import { useFormatMoney } from "@/hooks/use-format-money";

function toNum(n: number | string | null | undefined): number {
  if (n == null) return 0;
  const v = typeof n === "number" ? n : Number(n);
  return Number.isFinite(v) ? v : 0;
}

type ChargePaidDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The charged credit from the History list; its id is the settle target. */
  charge: CreditStatementLineRecord | null;
  customerName: string;
  onPaid: (result: CreditChargeSettlementRecord) => void;
};

/**
 * Mark one charged credit paid: records a real cash/M-Pesa payment for exactly
 * that charge, so the tab balance drops by the charge's amount.
 */
export function ChargePaidDialog({
  open,
  onOpenChange,
  charge,
  customerName,
  onPaid,
}: ChargePaidDialogProps) {
  const { formatMoneyCompact: fmtMoney } = useFormatMoney();
  const amount = toNum(charge?.debit);
  const [channel, setChannel] = useState<"cash" | "mpesa">("cash");
  const [reference, setReference] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !charge) return;
    setChannel("cash");
    setReference("");
    setError(null);
    setSubmitting(false);
  }, [open, charge]);

  const submit = async () => {
    if (!charge?.id || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await markCreditChargePaid(charge.id, {
        channel,
        reference: reference.trim() || null,
      });
      onPaid(result);
      onOpenChange(false);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not mark this charge paid.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn("gap-0 overflow-hidden p-0 sm:max-w-md", PHONE_BOTTOM_SHEET)}
      >
        <DialogHeader className="space-y-1 border-b border-border/60 px-5 py-4 text-left">
          <DialogTitle className="text-base">Mark charge paid</DialogTitle>
          <DialogDescription className="text-xs">
            Records a real {channel === "mpesa" ? "M-Pesa" : "cash"} payment for
            this one charge. {customerName.trim() || "This customer"}&apos;s tab
            goes down by the same amount.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 px-5 py-4">
          <div className="rounded-none bg-[#ffffff] px-4 py-3 text-center dark:bg-muted/40">
            <p className="text-xs text-muted-foreground">Charge</p>
            <p className="mt-1 font-serif text-3xl tabular-nums tracking-tight">
              {fmtMoney(amount)}
            </p>
            {charge?.at ? (
              <p className="mt-0.5 text-xs text-muted-foreground">
                {new Date(charge.at).toLocaleString("en-KE", {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </p>
            ) : null}
          </div>

          <div
            className="grid grid-cols-2 gap-1 rounded-none bg-muted/50 p-1"
            role="group"
            aria-label="Payment channel"
          >
            <button
              type="button"
              onClick={() => setChannel("cash")}
              className={cn(
                "inline-flex items-center justify-center gap-1.5 rounded-none px-2 py-1.5 text-xs font-semibold transition-colors",
                channel === "cash"
                  ? "bg-background text-foreground shadow-none"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Banknote className="size-3.5" aria-hidden />
              Cash
            </button>
            <button
              type="button"
              onClick={() => setChannel("mpesa")}
              className={cn(
                "inline-flex items-center justify-center gap-1.5 rounded-none px-2 py-1.5 text-xs font-semibold transition-colors",
                channel === "mpesa"
                  ? "bg-background text-foreground shadow-none"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Smartphone className="size-3.5" aria-hidden />
              M-Pesa
            </button>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-foreground">
              Reference{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </span>
            <input
              className={dashboardInputClass()}
              placeholder={
                channel === "mpesa" ? "M-Pesa code" : "Receipt / note"
              }
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              disabled={submitting}
            />
          </label>

          {error ? (
            <p className="text-xs text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </div>

        <DialogFooter className="border-t border-border/60 bg-muted/20 px-5 py-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={submitting || amount <= 0 || !charge?.id}
            onClick={() => void submit()}
          >
            {submitting ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : null}
            Mark paid
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
