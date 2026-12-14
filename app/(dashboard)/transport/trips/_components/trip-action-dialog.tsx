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
import { abortTrip, completeTrip, departTrip, type TripRecord } from "@/lib/transport-api";
import { cn } from "@/lib/utils";

export type TripAction = "depart" | "complete" | "abort";

/** The one number a trip needs at each end: the odometer, or the reason it stopped. */
export function TripActionDialog({
  trip,
  action,
  defaultOdometer,
  onClose,
  onDone,
}: {
  trip: TripRecord | null;
  action: TripAction | null;
  /** The vehicle's last reading (depart) or the opening reading (complete). */
  defaultOdometer: number;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [odometer, setOdometer] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!trip || !action) return;
    setOdometer(String(defaultOdometer));
    setReason("");
    setError(null);
  }, [trip, action, defaultOdometer]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!trip || !action) return;
    setSaving(true);
    setError(null);
    try {
      if (action === "depart") {
        const saved = await departTrip(trip.id, trip.version, Number(odometer));
        onDone(`${saved.registration ?? "The trip"} has left.`);
      } else if (action === "complete") {
        const saved = await completeTrip(trip.id, trip.version, Number(odometer));
        onDone(saved.warning ?? "Trip completed.");
      } else {
        await abortTrip(trip.id, trip.version, reason.trim());
        onDone("Trip aborted.");
      }
      onClose();
    } catch (err) {
      const detail = (err as { payload?: { detail?: string } }).payload?.detail;
      setError(detail ?? "That did not save. Check the reading, or the reason.");
    } finally {
      setSaving(false);
    }
  }

  const title =
    action === "depart" ? "Send the trip out" : action === "complete" ? "Bring the trip in" : "Abort the trip";

  return (
    <Dialog open={trip != null && action != null} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {action === "abort"
              ? "The reason stays on the trip. The vehicle goes back into service."
              : "The odometer is what fuel and maintenance are measured against, so it has to be read, not guessed."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="mt-2 grid gap-2">
          {action === "abort" ? (
            <label className="block">
              <span className={dashboardLabelClass()}>Why</span>
              <input
                className={cn(dashboardInputClass(saving), "mt-1")}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Broke down at Karuri"
                required
                disabled={saving}
              />
            </label>
          ) : (
            <label className="block">
              <span className={dashboardLabelClass()}>
                {action === "depart" ? "Odometer now (km)" : "Odometer back (km)"}
              </span>
              <input
                type="number"
                min={0}
                step={1}
                className={cn(dashboardInputClass(saving), "mt-1")}
                value={odometer}
                onChange={(e) => setOdometer(e.target.value)}
                required
                disabled={saving}
              />
              <span className={cn("mt-1 block", dashboardHintClass())}>
                {action === "depart"
                  ? "It cannot be below the vehicle's last reading."
                  : "It cannot be below the opening reading."}
              </span>
            </label>
          )}

          {error ? <DashboardFeedback kind="error" text={error} /> : null}

          <div className="mt-1 flex items-center gap-2">
            <button
              type="submit"
              className={cn(
                "h-9 rounded-[2px] px-3 text-sm font-medium text-white disabled:opacity-60",
                action === "abort" ? "bg-destructive" : "bg-[var(--pos-primary,#1D4B3B)]",
              )}
              disabled={saving || (action === "abort" && !reason.trim())}
            >
              {saving ? "Saving…" : action === "depart" ? "Depart" : action === "complete" ? "Complete" : "Abort trip"}
            </button>
            <button type="button" className="h-9 rounded-[2px] px-3 text-sm" onClick={onClose} disabled={saving}>
              Cancel
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
