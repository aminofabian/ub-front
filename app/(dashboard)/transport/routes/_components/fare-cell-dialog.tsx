"use client";

import { useEffect, useState } from "react";

import {
  DashboardFeedback,
  dashboardHintClass,
  dashboardInputClass,
  dashboardLabelClass,
} from "@/components/dashboard-page-ui";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  addFare,
  deleteFare,
  updateFare,
  type FareRecord,
  type RouteDetailRecord,
} from "@/lib/transport-api";
import { cn } from "@/lib/utils";

/** Today's date in Nairobi, as the server counts it. */
function nairobiToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi" }).format(new Date());
}

/**
 * One cell of the fare grid: what this pair costs today, and the window it costs it for. A cell
 * with no amount adds a fare; a cell with one edits it, or removes it.
 */
export function FareCellDialog({
  route,
  pair,
  existing,
  onClose,
  onSaved,
}: {
  route: RouteDetailRecord | null;
  pair: { fromStageId: string; toStageId: string; fromStage: string; toStage: string } | null;
  /** The rule in force today for this pair and the ordinary category, if any. */
  existing: FareRecord | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [validFrom, setValidFrom] = useState(nairobiToday());
  const [validTo, setValidTo] = useState("");
  const [bothWays, setBothWays] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pair) return;
    setError(null);
    setBothWays(false);
    setAmount(existing ? String(existing.amount) : "");
    setValidFrom(existing?.validFrom ?? nairobiToday());
    setValidTo(existing?.validTo ?? "");
  }, [pair, existing]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!route || !pair) return;
    setSaving(true);
    setError(null);
    try {
      if (existing) {
        await updateFare(route.id, existing.id, {
          amount: Number(amount),
          validFrom,
          validTo: validTo || null,
        });
      } else {
        await addFare(route.id, {
          fromStageId: pair.fromStageId,
          toStageId: pair.toStageId,
          amount: Number(amount),
          validFrom,
          validTo: validTo || null,
          bothWays,
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      const status = (err as { status?: number }).status;
      setError(
        status === 409
          ? "This pair already has a fare covering that window. Edit that one instead."
          : "Could not save the fare. Fares are whole shillings, and an end date cannot be before the start.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!route || !existing) return;
    setSaving(true);
    setError(null);
    try {
      await deleteFare(route.id, existing.id);
      onSaved();
      onClose();
    } catch {
      setError("Could not remove that fare.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={pair != null} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>
            {pair ? `${pair.fromStage} → ${pair.toStage}` : "Fare"}
          </DialogTitle>
          <DialogDescription>
            What a passenger pays for this pair, and the dates it applies.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="mt-2 grid gap-2">
          <label className="block">
            <span className={dashboardLabelClass()}>Fare (KES)</span>
            <input
              type="number"
              min={0}
              step={1}
              className={cn(dashboardInputClass(saving), "mt-1")}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              disabled={saving}
            />
            <span className={cn("mt-1 block", dashboardHintClass())}>Whole shillings.</span>
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block">
              <span className={dashboardLabelClass()}>From</span>
              <input
                type="date"
                className={cn(dashboardInputClass(saving), "mt-1")}
                value={validFrom}
                onChange={(e) => setValidFrom(e.target.value)}
                required
                disabled={saving}
              />
            </label>
            <label className="block">
              <span className={dashboardLabelClass()}>Until (optional)</span>
              <input
                type="date"
                className={cn(dashboardInputClass(saving), "mt-1")}
                value={validTo}
                onChange={(e) => setValidTo(e.target.value)}
                disabled={saving}
              />
            </label>
          </div>
          {!existing ? (
            <label className="flex items-start gap-2 rounded-[2px] border px-2 py-1.5">
              <input
                type="checkbox"
                className="mt-0.5 size-4"
                checked={bothWays}
                onChange={(e) => setBothWays(e.target.checked)}
                disabled={saving}
              />
              <span className="text-sm">
                Also write the return fare
                <span className={cn("block", dashboardHintClass())}>
                  {pair ? `${pair.toStage} → ${pair.fromStage}` : ""} at the same amount and window.
                </span>
              </span>
            </label>
          ) : null}

          {error ? <DashboardFeedback kind="error" text={error} /> : null}

          <div className="mt-1 flex flex-wrap items-center gap-2">
            <button
              type="submit"
              className="h-9 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-3 text-sm font-medium text-white disabled:opacity-60"
              disabled={saving}
            >
              {saving ? "Saving…" : existing ? "Save fare" : "Add fare"}
            </button>
            {existing ? (
              <button
                type="button"
                className="h-9 rounded-[2px] border px-3 text-sm text-destructive"
                onClick={() => void remove()}
                disabled={saving}
              >
                Remove
              </button>
            ) : null}
            <button type="button" className="h-9 rounded-[2px] px-3 text-sm" onClick={onClose} disabled={saving}>
              Cancel
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
