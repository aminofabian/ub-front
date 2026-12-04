"use client";

import { ArrowLeftRight } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { showConfirmModal } from "@/components/confirm-modal";
import { useDashboard } from "@/components/dashboard-provider";
import { DashboardPageHero } from "@/components/dashboard-page-ui";
import { Button } from "@/components/ui/button";
import { useFormatMoney } from "@/hooks/use-format-money";
import {
  getCustomerBalanceSync,
  resolveCustomerBalanceComparison,
  startCustomerBalanceComparison,
  type CustomerBalanceSyncLine,
  type CustomerBalanceSyncState,
  type CustomerBalanceTotals,
} from "@/lib/api";
import { IS_DESKTOP } from "@/lib/runtime";
import { cn } from "@/lib/utils";

type Side = "till" | "cloud";

function num(v: number | string | null | undefined): number {
  const n = typeof v === "string" ? Number(v) : (v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function when(raw: string | null | undefined): string {
  if (!raw) return "—";
  const d = new Date(raw);
  if (!Number.isFinite(d.getTime())) return "—";
  return d.toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short" });
}

/**
 * Owner only, online only (ADR 0078 §3). Before customer tabs, store credit and points sync as
 * movements, the shop PC and the online shop compare each customer's figures once. The owner keeps
 * one side's figures per customer; from then on every sale and payment travels both ways.
 */
export default function CustomerBalanceSyncPage() {
  const { me } = useDashboard();
  const { formatMoney } = useFormatMoney();
  const isOwner = me?.role?.key?.trim().toLowerCase() === "owner";

  const [state, setState] = useState<CustomerBalanceSyncState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [choices, setChoices] = useState<Record<string, Side>>({});

  const apply = useCallback((next: CustomerBalanceSyncState) => {
    setState(next);
    const initial: Record<string, Side> = {};
    for (const line of next.lines) {
      initial[line.customerId] = line.chosenSide ?? line.suggestedSide;
    }
    setChoices(initial);
  }, []);

  const load = useCallback(async () => {
    setMessage("");
    setLoading(true);
    try {
      apply(await getCustomerBalanceSync());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load the comparison.");
    } finally {
      setLoading(false);
    }
  }, [apply]);

  useEffect(() => {
    if (!isOwner || IS_DESKTOP) return;
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [isOwner, load]);

  const run = useCallback(
    async (action: () => Promise<CustomerBalanceSyncState>) => {
      setMessage("");
      setBusy(true);
      try {
        apply(await action());
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "That did not go through.");
      } finally {
        setBusy(false);
      }
    },
    [apply],
  );

  const onCompare = useCallback(() => {
    const again = state?.status === "active";
    showConfirmModal({
      id: "customer-balance-compare",
      title: again ? "Compare balances again?" : "Compare customer balances?",
      description:
        "The shop PC sends its tab, store credit and points figures on its next sync, usually within two minutes. Keep it switched on and online. Until you settle the differences, balance changes stop copying between the PC and online.",
      confirmLabel: "Compare",
      onConfirm: () => void run(startCustomerBalanceComparison),
    });
  }, [run, state?.status]);

  const lines = useMemo(() => state?.lines ?? [], [state?.lines]);

  const onSettle = useCallback(() => {
    const picked = lines.map((l) => ({ customerId: l.customerId, side: choices[l.customerId] ?? l.suggestedSide }));
    const fromPc = picked.filter((p) => p.side === "till").length;
    showConfirmModal({
      id: "customer-balance-settle",
      title: `Settle ${lines.length} customer${lines.length === 1 ? "" : "s"}?`,
      description: `${fromPc} will take the shop PC's figures and ${lines.length - fromPc} the online figures. Each change is recorded as a cut-over adjustment on the side that changes. After this, every tab sale, payment, store credit and points change copies both ways.`,
      confirmLabel: "Settle and start",
      onConfirm: () => void run(() => resolveCustomerBalanceComparison(picked)),
    });
  }, [choices, lines, run]);

  if (IS_DESKTOP) {
    return (
      <section className="max-w-xl space-y-2 p-6">
        <h1 className="text-xl font-semibold">Customer balances</h1>
        <p className="text-sm text-muted-foreground">
          Open this page in your online shop. It compares this PC&apos;s customer balances with the online ones.
        </p>
      </section>
    );
  }

  if (!isOwner) {
    return (
      <section className="max-w-xl space-y-2 p-6">
        <h1 className="text-xl font-semibold">Customer balances</h1>
        <p className="text-sm text-muted-foreground">Only the shop owner can compare and settle customer balances.</p>
      </section>
    );
  }

  const status = state?.status ?? "none";

  return (
    <section className="space-y-6 p-6">
      <DashboardPageHero
        icon={ArrowLeftRight}
        title="Customer balances: shop PC and online"
        description="Tabs, store credit and loyalty points on Kiosk Desktop and in the online shop."
      >
        <Button variant="outline" size="sm" className="h-8" onClick={() => void load()} disabled={loading || busy}>
          Refresh
        </Button>
      </DashboardPageHero>

      {message ? (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      ) : null}

      {loading && !state ? <p className="text-sm text-muted-foreground">Loading…</p> : null}

      {state ? (
        <StatusPanel
          status={status}
          state={state}
          busy={busy}
          onCompare={onCompare}
        />
      ) : null}

      {status === "compared" && lines.length > 0 ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            These customers have different figures on the PC and online. Pick which figures to keep for each. The
            suggestion is the side that changed most recently.
          </p>
          <div className="overflow-x-auto rounded border">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Customer</th>
                  <th className="px-3 py-2 font-medium">Shop PC</th>
                  <th className="px-3 py-2 font-medium">Online</th>
                  <th className="px-3 py-2 font-medium">Keep</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => (
                  <ChoiceRow
                    key={line.customerId}
                    line={line}
                    side={choices[line.customerId] ?? line.suggestedSide}
                    formatMoney={formatMoney}
                    onChange={(side) => setChoices((c) => ({ ...c, [line.customerId]: side }))}
                  />
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-end">
            <Button onClick={onSettle} disabled={busy}>
              Settle and start syncing
            </Button>
          </div>
        </div>
      ) : null}

      {state && state.flagged.length > 0 ? (
        <div className="space-y-2">
          <h2 className="text-base font-semibold">Needs attention</h2>
          <p className="text-sm text-muted-foreground">
            Sales on the PC and online together took these customers below zero store credit or points, or over
            their tab limit. Both sales happened, so both were kept. Follow up with the customer or correct the
            balance.
          </p>
          <ul className="divide-y rounded border text-sm">
            {state.flagged.map((f) => (
              <li key={f.customerId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="font-medium">{f.customerName || "Customer"}</span>
                <span className="text-muted-foreground tabular-nums">
                  Owes {formatMoney(num(f.owed))}
                  {f.creditLimit != null ? ` (limit ${formatMoney(num(f.creditLimit))})` : ""} · Store credit{" "}
                  {formatMoney(num(f.wallet))} · {f.points} points
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function StatusPanel({
  status,
  state,
  busy,
  onCompare,
}: {
  status: CustomerBalanceSyncState["status"];
  state: CustomerBalanceSyncState;
  busy: boolean;
  onCompare: () => void;
}) {
  let text: string;
  if (status === "none") {
    text =
      "Customer balances still copy as whole figures, so a change made on one side can be lost when the other side changes too. Compare once to switch to syncing each sale and payment.";
  } else if (status === "requested") {
    text = `Waiting for the shop PC to send its figures (asked ${when(state.requestedAt)}). Keep it switched on and online, then refresh. The PC must be connected with your sign-in or an admin's: other staff sign-ins can't sync customer balances.`;
  } else if (status === "compared") {
    text = `The PC sent its figures ${when(state.comparedAt)}.`;
  } else if (status === "resolved") {
    text = `Settled ${when(state.resolvedAt)}. Waiting for the shop PC to record its side on its next sync.`;
  } else {
    text = `Syncing since ${when(state.activatedAt)}. Every tab sale, payment, store credit and points change copies both ways.`;
  }
  const canCompare = status === "none" || status === "active" || status === "requested";
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded border p-4">
      <p className="max-w-2xl text-sm">{text}</p>
      {canCompare ? (
        <Button variant={status === "none" ? "default" : "outline"} onClick={onCompare} disabled={busy}>
          {status === "none" ? "Compare balances" : "Compare again"}
        </Button>
      ) : null}
    </div>
  );
}

function ChoiceRow({
  line,
  side,
  formatMoney,
  onChange,
}: {
  line: CustomerBalanceSyncLine;
  side: Side;
  formatMoney: (n: number) => string;
  onChange: (side: Side) => void;
}) {
  const name = line.customerName || "Customer";
  return (
    <tr className="border-t align-top">
      <td className="px-3 py-2 font-medium">{name}</td>
      <td className={cn("px-3 py-2", side === "till" && "bg-muted/40")}>
        <Figures totals={line.till} other={line.online} formatMoney={formatMoney} />
      </td>
      <td className={cn("px-3 py-2", side === "cloud" && "bg-muted/40")}>
        <Figures totals={line.online} other={line.till} formatMoney={formatMoney} />
      </td>
      <td className="px-3 py-2">
        <fieldset className="space-y-1">
          <legend className="sr-only">Figures to keep for {name}</legend>
          {(["till", "cloud"] as const).map((s) => (
            <label key={s} className="flex items-center gap-2">
              <input
                type="radio"
                name={`keep-${line.customerId}`}
                checked={side === s}
                onChange={() => onChange(s)}
              />
              <span>
                {s === "till" ? "Shop PC" : "Online"}
                {line.suggestedSide === s ? (
                  <span className="ml-1 text-xs text-muted-foreground">(suggested)</span>
                ) : null}
              </span>
            </label>
          ))}
        </fieldset>
      </td>
    </tr>
  );
}

function Figures({
  totals,
  other,
  formatMoney,
}: {
  totals: CustomerBalanceTotals;
  other: CustomerBalanceTotals;
  formatMoney: (n: number) => string;
}) {
  const differs = (a: number, b: number) => (a !== b ? "font-semibold" : "text-muted-foreground");
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 tabular-nums">
      <dt className="text-muted-foreground">Tab</dt>
      <dd className={differs(num(totals.owed), num(other.owed))}>{formatMoney(num(totals.owed))}</dd>
      <dt className="text-muted-foreground">Store credit</dt>
      <dd className={differs(num(totals.wallet), num(other.wallet))}>{formatMoney(num(totals.wallet))}</dd>
      <dt className="text-muted-foreground">Points</dt>
      <dd className={differs(num(totals.points), num(other.points))}>{num(totals.points)}</dd>
      <dt className="text-muted-foreground">Changed</dt>
      <dd className="text-muted-foreground">{when(totals.changedAt)}</dd>
    </dl>
  );
}
