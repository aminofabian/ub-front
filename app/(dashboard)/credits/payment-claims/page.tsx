"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";

import { showConfirmModal } from "@/components/confirm-modal";
import { useDashboard } from "@/components/dashboard-provider";
import {
  DASHBOARD_MAX_WIDE,
  DashboardAccessDenied,
  DashboardFeedback,
} from "@/components/dashboard-page-ui";
import { Button } from "@/components/ui/button";
import {
  approvePaymentClaim,
  listSubmittedPaymentClaims,
  rejectPaymentClaim,
  type PublicPaymentClaimRecord,
} from "@/lib/api";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";
import { cn } from "@/lib/utils";

type ClaimFeedback = {
  kind: "success" | "error";
  text: string;
};

type ClaimBusy =
  | { id: string; kind: "approve"; channel: "cash" | "mpesa" }
  | { id: string; kind: "reject" };

type RowBusy = "approve-cash" | "approve-mpesa" | "reject" | null;

const DAY_RULE =
  "border-[color-mix(in_srgb,var(--op-ink,#121A16)_12%,transparent)]";
const DAY_INK = "text-[var(--op-ink,#121A16)]";
const DAY_MUTED = "text-[var(--op-muted,#556159)]";
const DAY_FIELD_LABEL =
  "text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--op-muted,#556159)]";
const DAY_FOCUS =
  "outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent,#1D4B3B)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--op-bg,#F4F1EA)]";
const DAY_PANEL =
  "overflow-hidden rounded-[2px] border bg-[var(--op-surface,#FCFAF5)]";

function toNum(value: number | string | null | undefined): number {
  if (value == null) return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function formatClaimAmount(
  currency: string,
  value: number | string | null | undefined,
): string {
  if (value == null) return "—";
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return `${currency} ${n.toLocaleString("en-KE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtInstant(raw: string): string {
  const d = new Date(raw);
  if (!Number.isFinite(d.getTime())) return raw || "—";
  return d.toLocaleString("en-KE", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function fmtShortInstant(raw: string): string {
  const d = new Date(raw);
  if (!Number.isFinite(d.getTime())) return raw || "—";
  return d.toLocaleString("en-KE", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function waitingFor(raw: string): string {
  const then = new Date(raw).getTime();
  if (!Number.isFinite(then)) return "—";
  const minutes = Math.max(0, Math.floor((Date.now() - then) / 60_000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

function sourceLabel(source: string | null | undefined): string {
  if (source === "cashier") return "Till";
  if (source === "tab_portal") return "Tab portal";
  if (source === "admin") return "Admin";
  return "Pay link";
}

function claimedChannel(
  claim: PublicPaymentClaimRecord,
): "cash" | "mpesa" | null {
  const channel = claim.proposedChannel?.trim().toLowerCase();
  return channel === "mpesa" || channel === "cash" ? channel : null;
}

function channelLabel(channel: "cash" | "mpesa"): string {
  return channel === "mpesa" ? "M-Pesa" : "Cash";
}

function claimTime(claim: PublicPaymentClaimRecord): string {
  return claim.createdAt?.trim() || claim.updatedAt;
}

function ClaimSummary({
  claimCount,
  submittedTotal,
  mpesaCount,
  cashCount,
  oldestWait,
  oldestSince,
  currency,
}: {
  claimCount: number;
  submittedTotal: number;
  mpesaCount: number;
  cashCount: number;
  oldestWait: string;
  oldestSince: string | null;
  currency: string;
}) {
  return (
    <section
      aria-label="Claims overview"
      className={cn(
        "overflow-hidden rounded-[2px] border bg-[var(--op-surface,#FCFAF5)]",
        DAY_RULE,
      )}
    >
      <div className="grid grid-cols-2 gap-px bg-[color-mix(in_srgb,var(--op-ink,#121A16)_12%,transparent)] lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="min-w-0 bg-[var(--op-surface,#FCFAF5)] p-4 sm:p-5">
          <h2 className={DAY_FIELD_LABEL}>Claims to review</h2>
          <p
            className={cn(
              "mt-2 text-[2.15rem] font-semibold leading-none tracking-[-0.04em] tabular-nums sm:text-[2.45rem]",
              DAY_INK,
            )}
          >
            {claimCount}
          </p>
          <p className={cn("mt-2 text-[12px] leading-snug", DAY_MUTED)}>
            {claimCount === 0
              ? "Nothing waiting."
              : `${mpesaCount} M-Pesa · ${cashCount} cash`}
          </p>
        </div>
        <div className="min-w-0 bg-[var(--op-surface,#FCFAF5)] p-4 sm:p-5">
          <h2 className={DAY_FIELD_LABEL}>Oldest waiting</h2>
          <p
            className={cn(
              "mt-2 whitespace-nowrap text-[1.7rem] font-semibold leading-none tracking-[-0.04em] tabular-nums sm:text-[2rem]",
              DAY_INK,
            )}
          >
            {oldestWait}
          </p>
          <p className={cn("mt-2 text-[12px] leading-snug", DAY_MUTED)}>
            {oldestSince ? `Submitted ${oldestSince}` : "Nothing waiting."}
          </p>
        </div>
        <div className="col-span-2 min-w-0 bg-[var(--op-surface,#FCFAF5)] p-4 sm:p-5 lg:col-span-1">
          <h2 className={DAY_FIELD_LABEL}>Submitted value</h2>
          <p
            className={cn(
              "mt-2 whitespace-nowrap text-[1.5rem] font-semibold leading-none tracking-[-0.04em] tabular-nums min-[360px]:text-[1.85rem] sm:text-[2.1rem]",
              DAY_INK,
            )}
          >
            {formatClaimAmount(currency, submittedTotal)}
          </p>
          <p className={cn("mt-2 text-[12px] leading-snug", DAY_MUTED)}>
            Across all waiting claims
          </p>
        </div>
      </div>
    </section>
  );
}

function ClaimSummarySkeleton() {
  return (
    <section
      aria-hidden
      className={cn(
        "grid grid-cols-2 gap-px overflow-hidden rounded-[2px] border bg-[color-mix(in_srgb,var(--op-ink,#121A16)_12%,transparent)] lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)_minmax(0,1.1fr)]",
        DAY_RULE,
      )}
    >
      {[0, 1].map((i) => (
        <div
          key={i}
          className="min-w-0 bg-[var(--op-surface,#FCFAF5)] p-4 sm:p-5"
        >
          <div className="h-2.5 w-24 animate-pulse rounded-[2px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_10%,transparent)]" />
          <div className="mt-3 h-8 w-24 max-w-full animate-pulse rounded-[2px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_8%,transparent)]" />
          <div className="mt-3 h-3 w-32 max-w-full animate-pulse rounded-[2px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_6%,transparent)]" />
        </div>
      ))}
      <div className="col-span-2 min-w-0 bg-[var(--op-surface,#FCFAF5)] p-4 sm:p-5 lg:col-span-1">
        <div className="h-2.5 w-28 animate-pulse rounded-[2px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_10%,transparent)]" />
        <div className="mt-3 h-8 w-44 max-w-full animate-pulse rounded-[2px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_8%,transparent)]" />
        <div className="mt-3 h-3 w-36 max-w-full animate-pulse rounded-[2px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_6%,transparent)]" />
      </div>
    </section>
  );
}

function ClaimListSkeleton() {
  return (
    <ul aria-hidden>
      {[0, 1, 2, 3].map((i) => (
        <li key={i} className={cn("border-b last:border-0", DAY_RULE)}>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-3 px-4 py-4 sm:px-5 lg:grid-cols-[minmax(0,1fr)_9.5rem_21rem] lg:items-center lg:gap-x-5">
            <div className="min-w-0">
              <div className="h-4 w-36 max-w-full animate-pulse rounded-[2px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_9%,transparent)]" />
              <div className="mt-2 h-3 w-24 animate-pulse rounded-[2px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_6%,transparent)]" />
              <div className="mt-3 h-2.5 w-48 max-w-full animate-pulse rounded-[2px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_6%,transparent)]" />
            </div>
            <div className="text-right">
              <div className="ml-auto h-5 w-28 max-w-full animate-pulse rounded-[2px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_8%,transparent)]" />
              <div className="mt-2 ml-auto h-2.5 w-20 animate-pulse rounded-[2px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_6%,transparent)]" />
            </div>
            <div className="col-span-2 flex flex-wrap gap-2 lg:col-span-1 lg:col-start-3 lg:justify-end">
              <div className="h-11 w-32 animate-pulse rounded-[2px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_8%,transparent)] sm:h-10" />
              <div className="h-11 w-28 animate-pulse rounded-[2px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_6%,transparent)] sm:h-10" />
              <div className="h-11 w-20 animate-pulse rounded-[2px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_6%,transparent)] sm:h-10" />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

function ClaimRow({
  claim,
  currency,
  busy,
  disabled,
  onApprove,
  onReject,
}: {
  claim: PublicPaymentClaimRecord;
  currency: string;
  busy: RowBusy;
  disabled: boolean;
  onApprove: (claimId: string, channel: "cash" | "mpesa") => void;
  onReject: (claimId: string) => void;
}) {
  const proposed = claimedChannel(claim);
  const primary = proposed ?? "cash";
  const alternate = primary === "mpesa" ? "cash" : "mpesa";
  const name = claim.customerName?.trim() || "Customer";
  const phone = claim.customerPhone?.trim();
  const createdAt = claimTime(claim);
  const reference = claim.submittedReference?.trim();
  const note = claim.creditNote?.trim();
  const primaryBusy = busy === `approve-${primary}`;
  const alternateBusy = busy === `approve-${alternate}`;
  const rejectBusy = busy === "reject";

  return (
    <li
      className={cn(
        "border-b last:border-0 transition-colors",
        DAY_RULE,
        "hover:bg-[color-mix(in_srgb,var(--op-ink,#121A16)_2.5%,var(--op-surface,#FCFAF5))]",
      )}
      aria-busy={busy != null || undefined}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-3 px-4 py-4 sm:px-5 lg:grid-cols-[minmax(0,1fr)_9.5rem_21rem] lg:items-center lg:gap-x-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <h3
              className={cn(
                "min-w-0 break-words text-[15px] font-semibold leading-snug",
                DAY_INK,
              )}
            >
              {name}
            </h3>
            <span
              className={cn(
                "inline-flex h-[22px] shrink-0 items-center rounded-[2px] border px-1.5 text-[11px] font-semibold leading-none",
                DAY_RULE,
                "bg-[var(--op-bg,#F4F1EA)] text-[var(--op-ink,#121A16)]",
              )}
            >
              {sourceLabel(claim.source)}
            </span>
          </div>
          <p className={cn("mt-0.5 text-[12px]", DAY_MUTED)}>
            {phone || "No phone"}
          </p>
          <p className={cn("mt-2 text-[11px] leading-relaxed", DAY_MUTED)}>
            <span>Ref </span>
            <span className="font-mono font-medium text-[var(--op-ink,#121A16)]">
              {reference || "—"}
            </span>
            <span aria-hidden> · </span>
            <time dateTime={createdAt}>{fmtInstant(createdAt)}</time>
          </p>
          {note ? (
            <p
              className={cn(
                "mt-1 max-w-[60ch] text-[11px] italic leading-relaxed",
                DAY_MUTED,
              )}
            >
              {note}
            </p>
          ) : null}
        </div>

        <div className="min-w-0 text-right">
          <p
            className={cn(
              "whitespace-nowrap text-[17px] font-semibold leading-none tracking-[-0.02em] tabular-nums sm:text-[19px]",
              DAY_INK,
            )}
          >
            {formatClaimAmount(currency, claim.submittedAmount)}
          </p>
          <p className={cn("mt-1.5 text-[11px]", DAY_MUTED)}>
            {proposed
              ? `${channelLabel(proposed)} proposed`
              : "No channel proposed"}
          </p>
        </div>

        <div className="col-span-2 flex flex-wrap gap-2 lg:col-span-1 lg:col-start-3 lg:justify-end">
          <Button
            type="button"
            size="sm"
            className={cn(
              "h-11 gap-1.5 whitespace-nowrap rounded-[2px] px-3 text-[12px] shadow-none sm:h-10",
              DAY_FOCUS,
            )}
            disabled={disabled}
            onClick={() => onApprove(claim.id, primary)}
            aria-label={`Approve ${channelLabel(primary)} claim for ${name}`}
          >
            {primaryBusy ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : null}
            {primaryBusy ? "Saving…" : `Approve ${channelLabel(primary)}`}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={cn(
              "h-11 whitespace-nowrap rounded-[2px] px-3 text-[12px] shadow-none sm:h-10",
              DAY_FOCUS,
            )}
            disabled={disabled}
            onClick={() => onApprove(claim.id, alternate)}
            aria-label={`Approve ${channelLabel(alternate)} claim for ${name}`}
          >
            {alternateBusy ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : null}
            {alternateBusy ? "Saving…" : `Approve ${channelLabel(alternate)}`}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className={cn(
              "h-11 whitespace-nowrap rounded-[2px] px-3 text-[12px] font-semibold text-[var(--op-highlight,#A55237)] shadow-none hover:bg-[color-mix(in_srgb,var(--op-highlight,#A55237)_8%,transparent)] hover:text-[var(--op-highlight,#A55237)] sm:h-10",
              DAY_FOCUS,
            )}
            disabled={disabled}
            onClick={() => onReject(claim.id)}
            aria-label={`Reject claim for ${name}`}
          >
            {rejectBusy ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : null}
            {rejectBusy ? "Rejecting…" : "Reject"}
          </Button>
        </div>
      </div>
    </li>
  );
}

export default function PaymentClaimsReviewPage() {
  const { me, business } = useDashboard();
  const allowed = hasPermission(
    me?.permissions,
    Permission.CreditsClaimsReview,
  );
  const currency = useMemo(
    () => business?.currency?.trim() || "KES",
    [business?.currency],
  );

  const [rows, setRows] = useState<PublicPaymentClaimRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<ClaimFeedback | null>(null);
  const [busy, setBusy] = useState<ClaimBusy | null>(null);

  const load = useCallback(
    async (opts?: { silent?: boolean }): Promise<boolean> => {
      const silent = opts?.silent ?? false;
      if (silent) setRefreshing(true);
      else setLoading(true);
      setFeedback(null);
      try {
        const data = await listSubmittedPaymentClaims();
        setRows(Array.isArray(data) ? data : []);
        return true;
      } catch (error) {
        setFeedback({
          kind: "error",
          text: error instanceof Error ? error.message : "Failed to load claims.",
        });
        if (!silent) setRows([]);
        return false;
      } finally {
        if (silent) setRefreshing(false);
        else setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!allowed) return;
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [allowed, load]);

  const onApprove = useCallback(
    async (claimId: string, channel: "cash" | "mpesa") => {
      setFeedback(null);
      setBusy({ id: claimId, kind: "approve", channel });
      try {
        await approvePaymentClaim(claimId, channel);
        const reloaded = await load({ silent: true });
        if (reloaded) {
          setFeedback({
            kind: "success",
            text: `Claim approved with ${channelLabel(channel)}.`,
          });
        } else {
          setRows((prev) => prev.filter((row) => row.id !== claimId));
        }
      } catch (error) {
        setFeedback({
          kind: "error",
          text: error instanceof Error ? error.message : "Approve failed.",
        });
      } finally {
        setBusy(null);
      }
    },
    [load],
  );

  const rejectClaim = useCallback(
    async (claimId: string) => {
      setFeedback(null);
      setBusy({ id: claimId, kind: "reject" });
      try {
        await rejectPaymentClaim(claimId, "Rejected by admin");
        const reloaded = await load({ silent: true });
        if (reloaded) {
          setFeedback({ kind: "success", text: "Claim rejected." });
        } else {
          setRows((prev) => prev.filter((row) => row.id !== claimId));
        }
      } catch (error) {
        setFeedback({
          kind: "error",
          text: error instanceof Error ? error.message : "Reject failed.",
        });
      } finally {
        setBusy(null);
      }
    },
    [load],
  );

  const onReject = useCallback(
    (claimId: string) => {
      showConfirmModal({
        id: `reject-claim-${claimId}`,
        title: "Reject this payment claim?",
        description:
          "This tells the customer their payment wasn't matched. It can't be undone.",
        confirmLabel: "Reject claim",
        onConfirm: () => void rejectClaim(claimId),
      });
    },
    [rejectClaim],
  );

  const blockingError =
    !loading && rows.length === 0 && feedback?.kind === "error";

  const submittedTotal = useMemo(
    () => rows.reduce((sum, row) => sum + toNum(row.submittedAmount), 0),
    [rows],
  );

  const channelCounts = useMemo(() => {
    let mpesa = 0;
    for (const row of rows) {
      if (claimedChannel(row) === "mpesa") mpesa += 1;
    }
    return { mpesa, cash: rows.length - mpesa };
  }, [rows]);

  const oldestClaim = useMemo(() => {
    let best: { iso: string; ms: number } | null = null;
    for (const row of rows) {
      const iso = claimTime(row);
      const ms = new Date(iso).getTime();
      if (!Number.isFinite(ms)) continue;
      if (!best || ms < best.ms) best = { iso, ms };
    }
    return best;
  }, [rows]);

  if (!allowed) {
    return (
      <DashboardAccessDenied
        title="Payment claims"
        description={
          <>
            You need permission{" "}
            <code className="rounded-[2px] bg-[var(--op-bg,#F4F1EA)] px-1 py-0.5 font-mono text-xs">
              {Permission.CreditsClaimsReview}
            </code>{" "}
            to review payment claims.
          </>
        }
        backHref={APP_ROUTES.creditsOnTab}
        backLabel="On tab"
      />
    );
  }

  const claimCount = rows.length;
  const queueHint = loading
    ? "Loading claims…"
    : blockingError
      ? "Claims unavailable"
      : claimCount === 0
        ? "No waiting claims"
        : `${claimCount} waiting · ${formatClaimAmount(currency, submittedTotal)}`;

  return (
    <div className={cn(DASHBOARD_MAX_WIDE, "gap-4 pb-10 lg:gap-5")}>
      <header
        className={cn(
          "flex flex-col gap-4 border-b pb-5 lg:flex-row lg:items-end lg:justify-between",
          DAY_RULE,
        )}
      >
        <div className="min-w-0">
          <h1 className="font-serif text-[2.25rem] font-semibold leading-[0.95] tracking-[-0.02em] text-[var(--op-ink,#121A16)] sm:text-[2.5rem]">
            Payment claims
          </h1>
          <p className={cn("mt-2 max-w-3xl text-[13px] leading-relaxed", DAY_MUTED)}>
            Review till clearances, tab portal payments, and public pay links.
            Approving drops the customer&apos;s tab balance.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            asChild
            size="sm"
            variant="outline"
            className={cn(
              "h-11 gap-1.5 rounded-[2px] px-3 shadow-none sm:h-10",
              DAY_FOCUS,
            )}
          >
            <Link href={APP_ROUTES.creditsOnTab}>
              <ArrowLeft className="size-3.5" aria-hidden />
              On tab
            </Link>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={cn(
              "h-11 gap-1.5 rounded-[2px] px-3 shadow-none sm:h-10",
              DAY_FOCUS,
            )}
            disabled={loading || refreshing || busy != null}
            onClick={() => void load({ silent: true })}
          >
            {loading || refreshing ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <RefreshCw className="size-3.5" aria-hidden />
            )}
            Refresh
          </Button>
        </div>
      </header>

      {loading || refreshing ? (
        <span className="sr-only" role="status">
          {loading ? "Loading payment claims…" : "Refreshing payment claims…"}
        </span>
      ) : null}

      {feedback && !blockingError ? (
        <DashboardFeedback kind={feedback.kind} text={feedback.text} />
      ) : null}

      {loading ? (
        <ClaimSummarySkeleton />
      ) : claimCount > 0 ? (
        <ClaimSummary
          claimCount={claimCount}
          submittedTotal={submittedTotal}
          mpesaCount={channelCounts.mpesa}
          cashCount={channelCounts.cash}
          oldestWait={oldestClaim ? waitingFor(oldestClaim.iso) : "—"}
          oldestSince={
            oldestClaim ? fmtShortInstant(oldestClaim.iso) : null
          }
          currency={currency}
        />
      ) : null}

      <section aria-label="Payment claims" className={cn(DAY_PANEL, DAY_RULE)}>
        <div
          className={cn(
            "flex flex-wrap items-end justify-between gap-3 border-b px-4 py-4 sm:px-5",
            DAY_RULE,
          )}
        >
          <div className="min-w-0">
            <h2 className="font-serif text-[1.7rem] font-semibold leading-none tracking-[-0.02em] text-[var(--op-ink,#121A16)]">
              Review queue
            </h2>
            <p
              className={cn(
                "mt-2 text-[12px] tabular-nums",
                DAY_MUTED,
              )}
              aria-live="polite"
            >
              {queueHint}
            </p>
          </div>
        </div>

        {loading ? (
          <ClaimListSkeleton />
        ) : blockingError ? (
          <div
            role="alert"
            className="flex flex-col items-center px-6 py-14 text-center sm:py-16"
          >
            <div
              className={cn(
                "flex size-12 items-center justify-center rounded-[2px] border bg-[var(--op-bg,#F4F1EA)]",
                DAY_RULE,
                DAY_MUTED,
              )}
            >
              <ShieldAlert className="size-5" aria-hidden />
            </div>
            <h3 className="mt-4 font-serif text-[2rem] font-semibold leading-none text-[var(--op-ink,#121A16)]">
              The claims did not load.
            </h3>
            <p
              className={cn(
                "mx-auto mt-2 max-w-md text-[13px] leading-relaxed",
                DAY_MUTED,
              )}
            >
              {feedback?.text || "Check your connection and try again."}
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className={cn(
                "mt-5 h-11 gap-1.5 rounded-[2px] shadow-none sm:h-10",
                DAY_FOCUS,
              )}
              onClick={() => void load()}
            >
              <RefreshCw className="size-3.5" aria-hidden />
              Try again
            </Button>
          </div>
        ) : claimCount === 0 ? (
          <div className="flex flex-col items-center px-6 py-14 text-center sm:py-16">
            <div
              className={cn(
                "flex size-12 items-center justify-center rounded-[2px] border bg-[var(--op-bg,#F4F1EA)]",
                DAY_RULE,
                DAY_MUTED,
              )}
            >
              <CheckCircle2 className="size-5" aria-hidden />
            </div>
            <h3 className="mt-4 font-serif text-[2rem] font-semibold leading-none text-[var(--op-ink,#121A16)]">
              No claims to review.
            </h3>
            <p
              className={cn(
                "mx-auto mt-2 max-w-md text-[13px] leading-relaxed",
                DAY_MUTED,
              )}
            >
              When a payment is submitted from a till, tab portal, or public pay
              link, it will appear here for approval.
            </p>
          </div>
        ) : (
          <ul>
            {rows.map((claim) => (
              <ClaimRow
                key={claim.id}
                claim={claim}
                currency={currency}
                busy={
                  busy?.id === claim.id
                    ? busy.kind === "reject"
                      ? "reject"
                      : `approve-${busy.channel}`
                    : null
                }
                disabled={busy != null}
                onApprove={(claimId, channel) =>
                  void onApprove(claimId, channel)
                }
                onReject={onReject}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
