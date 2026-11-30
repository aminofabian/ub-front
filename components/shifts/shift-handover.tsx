"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRightLeft, UserRoundCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DashboardFeedback,
  dashboardFilterFieldLabelClass,
} from "@/components/dashboard-page-ui";
import { useOptionalDashboard } from "@/components/dashboard-provider";
import {
  fetchHandoverCandidates,
  fetchIncomingHandovers,
  postAcceptHandover,
  postCancelHandover,
  postShiftHandover,
  type HandoverCandidate,
  type ShiftHandoverRecord,
  type ShiftRecord,
} from "@/lib/api";
import { resolveCurrencyCode } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  DenominationTable,
  KES_DENOMINATIONS,
  SHIFT_MODAL_BODY,
  SHIFT_MODAL_BTN_OUTLINE,
  SHIFT_MODAL_BTN_PRIMARY,
  SHIFT_MODAL_CONTENT,
  SHIFT_MODAL_FOOTER,
  SHIFT_MODAL_HEADER,
  SHIFT_MODAL_ICON,
  SHIFT_MODAL_SECTION,
  ShiftModalClose,
  createEmptyDenominationQuantities,
  moneyStr,
  supportsCashDenominationBreakdown,
} from "./shift-action-modals";

const FIELD = cn(
  "h-10 w-full rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] px-3 text-[14px]",
  "text-[var(--op-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-ink)]/20",
);

function errorText(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback;
}

/**
 * The outgoing cashier hands their till to a colleague. Nothing closes here: the colleague signs
 * in on this till, counts the drawer and confirms with their PIN, and only then does this shift
 * close on their count.
 */
export function HandoverShiftModal({
  open,
  onClose,
  shift,
  onRequested,
}: {
  open: boolean;
  onClose: () => void;
  shift: ShiftRecord | null;
  /** The request is out: the till can lock so the colleague can sign in. */
  onRequested?: (handover: ShiftHandoverRecord) => void;
}) {
  const [candidates, setCandidates] = useState<HandoverCandidate[] | null>(null);
  const [toUserId, setToUserId] = useState("");
  const [sent, setSent] = useState<ShiftHandoverRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || !shift?.branchId) return;
    let cancelled = false;
    setCandidates(null);
    setToUserId("");
    setSent(null);
    setError("");
    void fetchHandoverCandidates(shift.branchId)
      .then((rows) => {
        if (!cancelled) setCandidates(rows);
      })
      .catch((e) => {
        if (!cancelled) {
          setCandidates([]);
          setError(errorText(e, "Could not load your colleagues."));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, shift?.branchId]);

  const send = useCallback(async () => {
    if (!shift || !toUserId) return;
    setBusy(true);
    setError("");
    try {
      const h = await postShiftHandover(shift.id, toUserId);
      setSent(h);
      onRequested?.(h);
    } catch (e) {
      setError(errorText(e, "Could not send the handover."));
    } finally {
      setBusy(false);
    }
  }, [shift, toUserId, onRequested]);

  const callOff = useCallback(async () => {
    if (!sent) return;
    setBusy(true);
    setError("");
    try {
      await postCancelHandover(sent.id);
      setSent(null);
    } catch (e) {
      setError(errorText(e, "Could not call off the handover."));
    } finally {
      setBusy(false);
    }
  }, [sent]);

  return (
    <Dialog open={open} onOpenChange={(v) => (!v ? onClose() : undefined)}>
      <DialogContent side="center" showCloseButton={false} className={SHIFT_MODAL_CONTENT}>
        <div className={SHIFT_MODAL_HEADER}>
          <ShiftModalClose />
          <DialogHeader className="flex flex-row items-start gap-2.5 space-y-0 text-left sm:gap-3">
            <span className={SHIFT_MODAL_ICON} aria-hidden>
              <ArrowRightLeft className="size-4 sm:size-[1.125rem]" />
            </span>
            <div className="min-w-0 flex-1 space-y-0.5 pr-9">
              <DialogTitle className="text-[1.5rem] font-normal tracking-[-0.02em] text-[var(--op-ink)]">
                Hand over this till
              </DialogTitle>
              <DialogDescription className="text-[12px] leading-relaxed text-[var(--op-muted)]">
                Your colleague signs in on this till, counts the drawer and confirms with their PIN.
                Your shift closes on their count, and theirs opens with the same cash.
              </DialogDescription>
            </div>
          </DialogHeader>
        </div>

        <div className={SHIFT_MODAL_BODY}>
          <div className="space-y-3">
            {sent ? (
              <div className={cn(SHIFT_MODAL_SECTION, "space-y-1 p-3")}>
                <p className="text-[13px] font-medium text-[var(--op-ink)]">
                  Waiting for {sent.toUserName}
                </p>
                <p className="text-[12px] leading-relaxed text-[var(--op-muted)]">
                  Sign out so {sent.toUserName} can sign in on this till. The handover is waiting for
                  them for 30 minutes. Until they confirm, this is still your shift.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className={dashboardFilterFieldLabelClass()} htmlFor="handover-to">
                  Who takes the till
                </label>
                <select
                  id="handover-to"
                  className={FIELD}
                  value={toUserId}
                  disabled={busy || candidates === null}
                  onChange={(e) => setToUserId(e.target.value)}
                >
                  <option value="">
                    {candidates === null ? "Loading…" : "— Choose a colleague —"}
                  </option>
                  {(candidates ?? []).map((c) => (
                    <option key={c.userId} value={c.userId}>
                      {c.name?.trim() || "Unnamed staff"}
                    </option>
                  ))}
                </select>
                {candidates !== null && candidates.length === 0 ? (
                  <p className="text-[11px] text-[var(--op-muted)]">
                    Nobody else at this branch can take a till yet. They need shift access and a till PIN.
                  </p>
                ) : (
                  <p className="text-[11px] text-[var(--op-muted)]">
                    Only colleagues at this branch with a till PIN are listed.
                  </p>
                )}
              </div>
            )}
            {error ? <DashboardFeedback kind="error" text={error} /> : null}
          </div>
        </div>

        <DialogFooter className={SHIFT_MODAL_FOOTER}>
          {sent ? (
            <>
              <Button
                type="button"
                variant="outline"
                className={SHIFT_MODAL_BTN_OUTLINE}
                disabled={busy}
                onClick={() => void callOff()}
              >
                Call it off
              </Button>
              <Button type="button" className={SHIFT_MODAL_BTN_PRIMARY} onClick={onClose}>
                Done
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                className={SHIFT_MODAL_BTN_OUTLINE}
                disabled={busy}
                onClick={onClose}
              >
                Cancel
              </Button>
              <Button
                type="button"
                className={SHIFT_MODAL_BTN_PRIMARY}
                disabled={busy || !toUserId || !shift}
                onClick={() => void send()}
              >
                {busy ? "Sending…" : "Send handover"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The incoming cashier, signed in on the till: a colleague is handing it over. Count the drawer
 * blind (the expected amount is not shown) and confirm with your PIN. Shows nothing when no
 * handover is waiting for you on this till.
 */
export function IncomingHandoverGate({
  branchId,
  enabled,
  refreshKey,
  onAccepted,
}: {
  branchId: string;
  enabled: boolean;
  /** Change it to look again (e.g. when the till's open shift changes). */
  refreshKey?: string | number | null;
  onAccepted: (shift: ShiftRecord) => void;
}) {
  const dashboard = useOptionalDashboard();
  const currency = resolveCurrencyCode(dashboard?.business?.currency);
  const useDenoms = supportsCashDenominationBreakdown(currency);

  const [handover, setHandover] = useState<ShiftHandoverRecord | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [quantities, setQuantities] = useState<Record<number, number>>(
    createEmptyDenominationQuantities(),
  );
  const [cashStr, setCashStr] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!enabled || !branchId.trim()) {
      setHandover(null);
      return;
    }
    let cancelled = false;
    void fetchIncomingHandovers(branchId)
      .then((rows) => {
        if (cancelled) return;
        const next = rows[0] ?? null;
        setHandover((prev) => {
          if (next && prev?.id !== next.id) {
            setQuantities(createEmptyDenominationQuantities());
            setCashStr("");
            setPin("");
            setError("");
          }
          return next;
        });
      })
      .catch(() => {
        // Nothing offered is the old behaviour; the till carries on.
        if (!cancelled) setHandover(null);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, branchId, refreshKey]);

  const counted = useMemo(() => {
    if (!useDenoms) {
      const n = Number(cashStr);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    }
    return KES_DENOMINATIONS.reduce((sum, d) => sum + d.value * (quantities[d.value] || 0), 0);
  }, [useDenoms, cashStr, quantities]);

  const accept = useCallback(async () => {
    if (!handover) return;
    if (!/^\d{4,8}$/.test(pin.trim())) {
      setError("Enter your till PIN.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const shift = await postAcceptHandover(handover.id, {
        countedCash: counted,
        denominations: useDenoms
          ? KES_DENOMINATIONS.map((d) => ({
              denomination: d.value,
              denominationType: d.type,
              quantity: quantities[d.value] || 0,
            }))
          : undefined,
        pin: pin.trim(),
      });
      setHandover(null);
      setPin("");
      onAccepted(shift);
    } catch (e) {
      setPin("");
      setError(errorText(e, "Could not take over the till."));
    } finally {
      setBusy(false);
    }
  }, [handover, pin, counted, useDenoms, quantities, onAccepted]);

  const decline = useCallback(async () => {
    if (!handover) return;
    setBusy(true);
    setError("");
    try {
      await postCancelHandover(handover.id);
      setHandover(null);
    } catch (e) {
      setError(errorText(e, "Could not decline the handover."));
    } finally {
      setBusy(false);
    }
  }, [handover]);

  const open = handover != null && dismissed !== handover.id;

  return (
    <Dialog open={open} onOpenChange={(v) => (!v && handover ? setDismissed(handover.id) : undefined)}>
      <DialogContent
        side="center"
        showCloseButton={false}
        className={SHIFT_MODAL_CONTENT}
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <div className={SHIFT_MODAL_HEADER}>
          <DialogHeader className="flex flex-row items-start gap-2.5 space-y-0 text-left sm:gap-3">
            <span className={SHIFT_MODAL_ICON} aria-hidden>
              <UserRoundCheck className="size-4 sm:size-[1.125rem]" />
            </span>
            <div className="min-w-0 flex-1 space-y-0.5 pr-9">
              <DialogTitle className="text-[1.5rem] font-normal tracking-[-0.02em] text-[var(--op-ink)]">
                {handover?.fromUserName ?? "A colleague"} is handing you this till
              </DialogTitle>
              <DialogDescription className="text-[12px] leading-relaxed text-[var(--op-muted)]">
                Count the cash in the drawer, then confirm with your PIN. Their shift closes on your
                count and yours opens with it.
              </DialogDescription>
            </div>
          </DialogHeader>
        </div>

        <div className={SHIFT_MODAL_BODY}>
          <div className="space-y-3">
            <div className={SHIFT_MODAL_SECTION}>
              {useDenoms ? (
                <DenominationTable
                  title="Your count"
                  quantities={quantities}
                  onChange={setQuantities}
                />
              ) : (
                <div className="space-y-1.5 p-3">
                  <label className={dashboardFilterFieldLabelClass()} htmlFor="handover-cash">
                    Cash in the drawer ({currency})
                  </label>
                  <input
                    id="handover-cash"
                    className={FIELD}
                    inputMode="decimal"
                    value={cashStr}
                    onChange={(e) => setCashStr(e.target.value)}
                  />
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <label className={dashboardFilterFieldLabelClass()} htmlFor="handover-pin">
                Your PIN
              </label>
              <input
                id="handover-pin"
                className={FIELD}
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={8}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void accept();
                }}
              />
            </div>
            {error ? <DashboardFeedback kind="error" text={error} /> : null}
          </div>
        </div>

        <DialogFooter className={SHIFT_MODAL_FOOTER}>
          <Button
            type="button"
            variant="outline"
            className={SHIFT_MODAL_BTN_OUTLINE}
            disabled={busy}
            onClick={() => void decline()}
          >
            Decline
          </Button>
          <Button
            type="button"
            className={SHIFT_MODAL_BTN_PRIMARY}
            disabled={busy || !pin}
            onClick={() => void accept()}
          >
            {busy ? "Confirming…" : `Take over (${moneyStr(counted, currency)})`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
