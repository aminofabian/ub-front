"use client";

import { useEffect, useState } from "react";

import {
  DashboardFeedback,
  dashboardHintClass,
  dashboardInputClass,
  dashboardLabelClass,
  dashboardSelectClass,
} from "@/components/dashboard-page-ui";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { createTrip, fetchRoutes, type RouteSummaryRecord } from "@/lib/transport-api";
import { cn } from "@/lib/utils";

/** "2026-12-14T08:00" in Nairobi → the instant. Kenya has no DST: +03:00 all year. */
export function nairobiLocalToIso(local: string): string {
  return new Date(`${local.length === 16 ? local : local.slice(0, 16)}:00+03:00`).toISOString();
}

/** The current wall clock in Nairobi, as a datetime-local value. */
export function nairobiLocalNow(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
}

/** Adds minutes to a datetime-local value, rolling over hours and days. */
export function addMinutes(local: string, minutes: number): string {
  const iso = nairobiLocalToIso(local);
  const next = new Date(new Date(iso).getTime() + minutes * 60_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(next)
    .replace(", ", "T")
    .replace(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/, "$1-$2-$3T$4:$5");
}

/** Adds a trip to the day: a route and the window it runs in. Vehicle and crew come next. */
export function TripCreateDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [routes, setRoutes] = useState<RouteSummaryRecord[] | null>(null);
  const [routeId, setRouteId] = useState("");
  const [departure, setDeparture] = useState("");
  const [arrival, setArrival] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const now = nairobiLocalNow();
    setRouteId("");
    setDeparture(now);
    setArrival(addMinutes(now, 120));
    setNotes("");
    setError(null);
    fetchRoutes()
      .then((found) => {
        setRoutes(found);
        if (found.length > 0) setRouteId(found[0]!.id);
      })
      .catch(() => setError("Could not load the routes."));
  }, [open]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!routeId) return;
    setSaving(true);
    setError(null);
    try {
      await createTrip({
        routeId,
        scheduledDeparture: nairobiLocalToIso(departure),
        scheduledArrival: nairobiLocalToIso(arrival),
        notes: notes.trim() || null,
      });
      onCreated();
      onClose();
    } catch {
      setError("Could not add the trip. The arrival has to be after the departure.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New trip</DialogTitle>
          <DialogDescription>
            A route and the window it runs in, Nairobi time. Assign a vehicle and crew next.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="mt-2 grid gap-2">
          <label className="block">
            <span className={dashboardLabelClass()}>Route</span>
            <select
              className={cn(dashboardSelectClass(saving), "mt-1")}
              value={routeId}
              onChange={(e) => setRouteId(e.target.value)}
              disabled={saving}
              required
            >
              {(routes ?? []).map((route) => (
                <option key={route.id} value={route.id}>
                  {route.name}
                </option>
              ))}
            </select>
            {routes != null && routes.length === 0 ? (
              <span className={cn("mt-1 block", dashboardHintClass())}>
                No routes yet. Draw one on the Routes page first.
              </span>
            ) : null}
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block">
              <span className={dashboardLabelClass()}>Leaves</span>
              <input
                type="datetime-local"
                className={cn(dashboardInputClass(saving), "mt-1")}
                value={departure}
                onChange={(e) => setDeparture(e.target.value)}
                disabled={saving}
                required
              />
            </label>
            <label className="block">
              <span className={dashboardLabelClass()}>Back by</span>
              <input
                type="datetime-local"
                className={cn(dashboardInputClass(saving), "mt-1")}
                value={arrival}
                onChange={(e) => setArrival(e.target.value)}
                disabled={saving}
                required
              />
            </label>
          </div>
          <label className="block">
            <span className={dashboardLabelClass()}>Notes</span>
            <input
              className={cn(dashboardInputClass(saving), "mt-1")}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Anything the crew should know"
              disabled={saving}
            />
          </label>

          {error ? <DashboardFeedback kind="error" text={error} /> : null}

          <div className="mt-1 flex items-center gap-2">
            <button
              type="submit"
              className="h-9 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-3 text-sm font-medium text-white disabled:opacity-60"
              disabled={saving || !routeId}
            >
              {saving ? "Adding…" : "Add trip"}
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
