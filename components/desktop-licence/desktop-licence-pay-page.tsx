"use client";

import { Check, Loader2, Smartphone } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useLayoutEffect, useState } from "react";

import { KioskLogo } from "@/components/brand/kiosk-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiRequestError } from "@/lib/api";
import {
  fetchPublicDesktopLicenceOrder,
  fetchPublicDesktopLicenceStatus,
  payPublicDesktopLicence,
  type PublicDesktopLicenceOrder,
} from "@/lib/desktop-licence-pay-api";

const POLL_MS = 4000;

const kes = new Intl.NumberFormat("en-KE", {
  style: "currency",
  currency: "KES",
  maximumFractionDigits: 0,
});

/**
 * Public page the till's "Get a licence" link opens (ADR 0073). Shows what is
 * being bought, takes an M-Pesa number, sends the prompt, and waits for the
 * payment. The licence then installs on the till by itself.
 */
/**
 * The link carries its token after "#" so it never reaches a server log or
 * analytics; read it once and wipe it from the address bar.
 */
function useLinkToken(): { token: string; ready: boolean } {
  const [state, setState] = useState({ token: "", ready: false });
  useLayoutEffect(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const fromHash = hash.get("t") ?? "";
    // Older links put it in the query string.
    const fromQuery = new URLSearchParams(window.location.search).get("t") ?? "";
    const token = fromHash || fromQuery;
    if (token) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    setState({ token, ready: true });
  }, []);
  return state;
}

export function DesktopLicencePayPage() {
  const { token, ready } = useLinkToken();
  const [order, setOrder] = useState<PublicDesktopLicenceOrder | null>(null);
  const [loadError, setLoadError] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!ready) return;
    if (!token) {
      setLoadError("This payment link is incomplete. Open it again from the till.");
      return;
    }
    let cancelled = false;
    fetchPublicDesktopLicenceOrder(token)
      .then((o) => !cancelled && setOrder(o))
      .catch(() => !cancelled && setLoadError("This payment link was not found. Ask the till for a new one."));
    return () => {
      cancelled = true;
    };
  }, [token, ready]);

  const refresh = useCallback(async () => {
    try {
      setOrder(await fetchPublicDesktopLicenceStatus(token));
    } catch {
      // Keep the last state; the next tick tries again.
    }
  }, [token]);

  const waiting = order?.status === "PAYING";
  useEffect(() => {
    if (!waiting) return;
    const id = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(id);
  }, [waiting, refresh]);

  async function onPay(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !phone.trim()) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await payPublicDesktopLicence(token, phone.trim());
      setMessage(res.message);
      await refresh();
    } catch (err) {
      setError(
        err instanceof ApiRequestError && err.message
          ? err.message
          : "Could not send the M-Pesa prompt. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-start justify-center bg-muted/30 px-4 py-10 sm:items-center">
      <div className="w-full max-w-md rounded-xl border bg-background p-6 shadow-sm">
        <div className="mb-6 flex items-center justify-between">
          <KioskLogo />
          <span className="text-xs text-muted-foreground">Desktop licence</span>
        </div>

        {loadError ? (
          <p role="alert" className="text-sm text-destructive">
            {loadError}
          </p>
        ) : !order ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Loading…
          </p>
        ) : (
          <>
            <h1 className="text-lg font-semibold">{order.businessName}</h1>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Licence</dt>
                <dd className="font-medium">{order.planLabel}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Computer</dt>
                <dd className="font-mono">{order.machineIdShort}</dd>
              </div>
              <div className="flex justify-between gap-4 border-t pt-2">
                <dt className="text-muted-foreground">To pay</dt>
                <dd className="text-base font-semibold tabular-nums">{kes.format(order.amountKes)}</dd>
              </div>
            </dl>

            {order.status === "ISSUED" ? (
              <div className="mt-6 flex items-start gap-2 rounded-md border border-emerald-600/30 bg-emerald-600/10 p-3 text-sm">
                <Check className="mt-0.5 size-4 shrink-0 text-emerald-700" aria-hidden />
                <p>
                  Paid. The licence is ready and installs on the till within a
                  minute. You can close this page.
                </p>
              </div>
            ) : order.status === "EXPIRED" ? (
              <p role="alert" className="mt-6 text-sm text-destructive">
                This payment link has expired. Open “Get a licence” on the till for a new one.
              </p>
            ) : (
              <form className="mt-6 space-y-3" onSubmit={(e) => void onPay(e)}>
                <div className="space-y-1.5">
                  <Label htmlFor="licence-phone">M-Pesa number</Label>
                  <Input
                    id="licence-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="07XX XXX XXX"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    disabled={busy || waiting}
                    required
                  />
                </div>
                <Button type="submit" className="w-full" disabled={busy || waiting || !phone.trim()}>
                  {busy || waiting ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <Smartphone className="size-4" aria-hidden />
                  )}
                  {waiting ? "Waiting for your M-Pesa PIN…" : `Pay ${kes.format(order.amountKes)} with M-Pesa`}
                </Button>
                {message ? (
                  <p className="text-sm text-muted-foreground" role="status">
                    {message}
                    {order.maskedPhone ? ` (${order.maskedPhone})` : ""}
                  </p>
                ) : null}
                {error ? (
                  <p role="alert" className="text-sm text-destructive">
                    {error}
                  </p>
                ) : null}
                <p className="text-xs text-muted-foreground">
                  The prompt comes from Kiosk. Once it clears, the licence installs
                  on the till by itself; there is nothing to copy.
                </p>
              </form>
            )}
          </>
        )}
      </div>
    </main>
  );
}
