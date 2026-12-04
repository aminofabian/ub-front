"use client";

import { Check, Copy, ExternalLink, Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiRequestError } from "@/lib/api";
import {
  checkDesktopLicenseOrder,
  createDesktopLicenseOrder,
  fetchDesktopLicensePrices,
  fetchPendingDesktopLicenseOrder,
  openDesktopLicensePayPage,
  type DesktopLicenseOrder,
  type DesktopLicensePrice,
} from "@/lib/desktop-api";
import { cn } from "@/lib/utils";

const POLL_MS = 4000;

const kes = new Intl.NumberFormat("en-KE", {
  style: "currency",
  currency: "KES",
  maximumFractionDigits: 0,
});

function errorText(e: unknown, fallback: string): string {
  if (e instanceof ApiRequestError && e.message) return e.message;
  return fallback;
}

function durationHint(p: DesktopLicensePrice): string {
  if (p.durationDays == null) return "Pay once. No renewals.";
  return `${p.durationDays} days, added to any time you have left`;
}

type DesktopLicensePurchaseDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called once the paid licence is installed on this till. */
  onInstalled: () => void;
};

/**
 * Buy a licence for this computer (ADR 0073): pick a plan, pay online by
 * M-Pesa, and the licence installs itself — the till checks every few seconds
 * while this is open, and on every sync after that.
 */
export function DesktopLicensePurchaseDialog({
  open,
  onOpenChange,
  onInstalled,
}: DesktopLicensePurchaseDialogProps) {
  const [prices, setPrices] = useState<DesktopLicensePrice[] | null>(null);
  const [plan, setPlan] = useState<string>("");
  const [order, setOrder] = useState<DesktopLicenseOrder | null>(null);
  const [status, setStatus] = useState<string>("");
  const [installed, setInstalled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const installedRef = useRef(false);

  // Load prices and resume an order that is still waiting.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError("");
    setInstalled(false);
    installedRef.current = false;
    void (async () => {
      try {
        const [list, pending] = await Promise.all([
          fetchDesktopLicensePrices(),
          fetchPendingDesktopLicenseOrder().catch(() => null),
        ]);
        if (cancelled) return;
        setPrices(list);
        setPlan((current) => current || list.find((p) => p.planCode === "year")?.planCode || list[0]?.planCode || "");
        if (pending?.orderId) {
          setOrder(pending);
        }
      } catch (e) {
        if (!cancelled) setError(errorText(e, "Could not load licence prices. Check the internet connection."));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  const orderId = order?.orderId ?? null;

  const check = useCallback(async () => {
    if (!orderId || installedRef.current) return;
    try {
      const state = await checkDesktopLicenseOrder(orderId);
      setStatus(state.status);
      if (state.installed) {
        installedRef.current = true;
        setInstalled(true);
        onInstalled();
      } else if (state.status === "EXPIRED") {
        setOrder(null);
        setError("That payment link expired. Choose a plan to get a new one.");
      }
    } catch {
      // Offline for a moment — keep waiting; the next tick tries again.
    }
  }, [orderId, onInstalled]);

  useEffect(() => {
    if (!open || !orderId || installed) return;
    void check();
    const id = window.setInterval(() => void check(), POLL_MS);
    return () => window.clearInterval(id);
  }, [open, orderId, installed, check]);

  async function onContinue() {
    if (!plan || busy) return;
    setBusy(true);
    setError("");
    try {
      const created = await createDesktopLicenseOrder(plan);
      setOrder(created);
      setStatus("AWAITING_PAYMENT");
      await openDesktopLicensePayPage(created.orderId).catch(() => undefined);
    } catch (e) {
      setError(errorText(e, "Could not start the purchase. Try again."));
    } finally {
      setBusy(false);
    }
  }

  async function onOpenPage() {
    if (!order?.orderId) return;
    try {
      await openDesktopLicensePayPage(order.orderId);
    } catch {
      setError("Could not open the browser. Copy the link and open it yourself.");
    }
  }

  async function onCopy() {
    if (!order?.payUrl) return;
    try {
      await navigator.clipboard.writeText(order.payUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy. Select the link and copy it.");
    }
  }

  const selected = prices?.find((p) => p.planCode === plan);

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="sm:max-w-lg">
        {installed ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Check className="size-5 text-emerald-600" aria-hidden />
                Licence installed
              </DialogTitle>
              <DialogDescription>
                Payment received and this computer is licensed. You can close this.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="mt-4">
              <Button type="button" onClick={() => onOpenChange(false)}>
                Done
              </Button>
            </DialogFooter>
          </>
        ) : order?.orderId ? (
          <>
            <DialogHeader>
              <DialogTitle>Pay for your licence</DialogTitle>
              <DialogDescription>
                {order.planLabel && order.amountKes != null
                  ? `${order.planLabel} · ${kes.format(order.amountKes)}. `
                  : ""}
                Pay with M-Pesa on the page that opened in your browser. The
                licence installs here by itself once the payment clears.
              </DialogDescription>
            </DialogHeader>
            <div className="mt-4 space-y-3">
              <div className="rounded-md border bg-muted/40 p-3">
                <p className="text-xs text-muted-foreground">Payment link (you can also open it on your phone)</p>
                <p className="mt-1 break-all font-mono text-xs">{order.payUrl}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button type="button" size="sm" onClick={() => void onOpenPage()}>
                    <ExternalLink className="size-4" aria-hidden />
                    Open payment page
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => void onCopy()}>
                    {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                    {copied ? "Copied" : "Copy link"}
                  </Button>
                </div>
              </div>
              <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                <Loader2 className="size-4 animate-spin" aria-hidden />
                {status === "PAYING"
                  ? "M-Pesa prompt sent. Waiting for the payment to clear…"
                  : "Waiting for payment…"}
              </p>
              {error ? (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              ) : null}
            </div>
            <DialogFooter className="mt-4">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Close
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Get a licence for this computer</DialogTitle>
              <DialogDescription>
                Choose how long. You will pay online with M-Pesa, and the licence
                installs on this computer by itself.
              </DialogDescription>
            </DialogHeader>
            <div className="mt-4 grid gap-2" role="radiogroup" aria-label="Licence length">
              {prices == null && !error ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  Loading prices…
                </p>
              ) : null}
              {(prices ?? []).map((p) => {
                const active = p.planCode === plan;
                return (
                  <button
                    key={p.planCode}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setPlan(p.planCode)}
                    className={cn(
                      "flex items-center justify-between rounded-md border px-4 py-3 text-left transition-colors",
                      active ? "border-primary bg-primary/5" : "hover:bg-muted/50",
                    )}
                  >
                    <span>
                      <span className="block font-medium">{p.label}</span>
                      <span className="block text-xs text-muted-foreground">{durationHint(p)}</span>
                    </span>
                    <span className="font-semibold tabular-nums">{kes.format(p.priceKes)}</span>
                  </button>
                );
              })}
              {error ? (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              ) : null}
            </div>
            <DialogFooter className="mt-4">
              <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="button" disabled={busy || !selected} onClick={() => void onContinue()}>
                {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                {selected ? `Continue to pay ${kes.format(selected.priceKes)}` : "Continue"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
