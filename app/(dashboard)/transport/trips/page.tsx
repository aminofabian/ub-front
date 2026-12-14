"use client";

import { CalendarClock, Plus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import {
  DASHBOARD_SECTION_SURFACE,
  DashboardAccessDenied,
  DashboardFeedback,
  DashboardLoadError,
  DashboardLoading,
  DashboardPageHero,
  dashboardHintClass,
  dashboardInputClass,
} from "@/components/dashboard-page-ui";
import { useDashboard } from "@/components/dashboard-provider";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";
import {
  type TripBoardRecord,
  type TripRecord,
  type TripStatus,
  fetchTripBoard,
} from "@/lib/transport-api";
import { cn } from "@/lib/utils";

import { TripActionDialog, type TripAction } from "./_components/trip-action-dialog";
import { TripAssignDialog } from "./_components/trip-assign-dialog";
import { TripCreateDialog } from "./_components/trip-create-dialog";

const COLUMNS: readonly { key: string; title: string; statuses: TripStatus[] }[] = [
  { key: "planned", title: "Planned", statuses: ["PLANNED"] },
  { key: "assigned", title: "Assigned", statuses: ["ASSIGNED", "INSPECTED"] },
  { key: "departed", title: "On the road", statuses: ["DEPARTED"] },
  { key: "completed", title: "Completed", statuses: ["COMPLETED", "RECONCILED"] },
  { key: "finished", title: "Closed / aborted", statuses: ["CLOSED", "ABORTED"] },
];

const STATUS_LABEL: Record<TripStatus, string> = {
  PLANNED: "Planned",
  ASSIGNED: "Assigned",
  INSPECTED: "Inspected",
  DEPARTED: "On the road",
  COMPLETED: "Completed",
  RECONCILED: "Reconciled",
  CLOSED: "Closed",
  ABORTED: "Aborted",
};

/** "2026-12-14T05:00:00Z" → "08:00" in Nairobi. */
function nairobiTime(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

function nairobiToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi" }).format(new Date());
}

export default function TransportTripsPage() {
  const { me, loading } = useDashboard();
  const canRead = hasPermission(me?.permissions, Permission.TransportTripsDispatch)
    || hasPermission(me?.permissions, Permission.TransportFleetRead)
    || hasPermission(me?.permissions, Permission.TransportCollectionsDeclare);
  const canManage = hasPermission(me?.permissions, Permission.TransportTripsDispatch);

  const [date, setDate] = useState(nairobiToday());
  const [board, setBoard] = useState<TripBoardRecord | null>(null);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [assignFor, setAssignFor] = useState<TripRecord | null>(null);
  const [actionFor, setActionFor] = useState<{ trip: TripRecord; action: TripAction } | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setBoard(await fetchTripBoard(date));
    } catch {
      setFailed(true);
    }
  }, [date]);

  useEffect(() => {
    if (canRead) void load();
  }, [canRead, load]);

  function vehicleOdometer(vehicleId: string | null): number {
    if (!vehicleId) return 0;
    return board?.vehicles.find((row) => row.id === vehicleId)?.odometerKm ?? 0;
  }

  if (loading) return <DashboardLoading />;
  if (!canRead) {
    return (
      <DashboardAccessDenied
        title="Trips are not available to you"
        description="Ask the owner, a manager or a dispatcher for the trips permission."
        backHref={APP_ROUTES.overview}
        backLabel="Back to today"
      />
    );
  }
  if (failed) {
    return (
      <DashboardLoadError
        title="Could not load the day"
        message="Check the connection and try again."
        onRetry={() => void load()}
      />
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1400px]">
      <DashboardPageHero
        icon={CalendarClock}
        title="Trips"
        description="The day's departures: which vehicle, which crew, and where each trip has got to."
      />

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="block">
          <span className="sr-only">Service date</span>
          <input
            type="date"
            className={cn(dashboardInputClass(false), "h-9")}
            value={date}
            onChange={(e) => setDate(e.target.value || nairobiToday())}
          />
        </label>
        {canManage ? (
          <button
            type="button"
            className="flex h-9 items-center gap-1.5 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-3 text-sm font-medium text-white"
            onClick={() => setCreateOpen(true)}
          >
            <Plus className="size-4" aria-hidden />
            New trip
          </button>
        ) : null}
        <span className={cn("ml-auto", dashboardHintClass())}>
          Times are Nairobi. A trip that crosses midnight stays with the day it left.
        </span>
      </div>

      {notice ? (
        <div className="mt-2">
          <DashboardFeedback kind={notice.kind} text={notice.text} />
        </div>
      ) : null}

      {board == null ? (
        <DashboardLoading label="Loading the day…" />
      ) : board.vehicles.length === 0 ? (
        <section className={cn(DASHBOARD_SECTION_SURFACE, "mt-3 p-3")}>
          <p className="text-sm font-medium">No vehicles yet.</p>
          <p className={cn("mt-1", dashboardHintClass())}>
            A trip needs a vehicle. Add one on the Fleet page, then come back to dispatch it.
          </p>
        </section>
      ) : (
        <div className="mt-3 grid gap-3 overflow-x-auto md:grid-cols-2 xl:grid-cols-5">
          {COLUMNS.map((column) => {
            const trips = board.trips.filter((trip) => column.statuses.includes(trip.status));
            return (
              <section key={column.key} className={cn(DASHBOARD_SECTION_SURFACE, "min-w-[240px] p-2")}>
                <h2 className="flex items-center justify-between px-1 text-[12px] font-semibold uppercase tracking-wide opacity-70">
                  {column.title}
                  <span className="rounded-full border px-1.5 text-[11px]">{trips.length}</span>
                </h2>
                {trips.length === 0 ? (
                  <p className={cn("mt-1 px-1", dashboardHintClass())}>
                    {column.key === "planned" ? "Nothing planned for this day." : "—"}
                  </p>
                ) : (
                  <ul className="mt-1 space-y-1">
                    {trips.map((trip) => (
                      <li key={trip.id} className="rounded-[2px] border bg-[var(--op-surface,#FCFAF5)] px-2 py-1.5">
                        <p className="flex items-baseline justify-between gap-2 text-sm font-medium">
                          <span className="truncate">{trip.routeName ?? "Trip"}</span>
                          <span className="shrink-0 text-[11px] font-normal opacity-70">
                            {trip.status !== "PLANNED" ? STATUS_LABEL[trip.status] : ""}
                          </span>
                        </p>
                        <p className={dashboardHintClass()}>
                          {nairobiTime(trip.scheduledDeparture)} → {nairobiTime(trip.scheduledArrival)}
                          {trip.registration ? ` · ${trip.registration}` : ""}
                        </p>
                        {trip.crew.length > 0 ? (
                          <p className={dashboardHintClass()}>
                            {trip.crew.map((row) => `${row.name.split(" ")[0]} (${row.role.toLowerCase()})`).join(" · ")}
                          </p>
                        ) : null}
                        {trip.abortReason ? (
                          <p className={cn("text-[11px] text-destructive")}>{trip.abortReason}</p>
                        ) : null}
                        {trip.warning ? (
                          <p className={cn("text-[11px] text-destructive")}>{trip.warning}</p>
                        ) : null}
                        {trip.status === "COMPLETED" ? (
                          <p className={cn("text-[11px]", dashboardHintClass())}>
                            Reconcile its collections when they arrive, then close it.
                          </p>
                        ) : null}

                        {canManage ? (
                          <div className="mt-1 flex flex-wrap gap-2 text-[11px]">
                            {trip.status === "PLANNED" ? (
                              <>
                                <button type="button" className="underline underline-offset-2" onClick={() => setAssignFor(trip)}>
                                  Assign
                                </button>
                                <button
                                  type="button"
                                  className="underline underline-offset-2 text-destructive"
                                  onClick={() => setActionFor({ trip, action: "abort" })}
                                >
                                  Abort
                                </button>
                              </>
                            ) : null}
                            {trip.status === "ASSIGNED" || trip.status === "INSPECTED" ? (
                              <>
                                <button
                                  type="button"
                                  className="underline underline-offset-2"
                                  onClick={() => setActionFor({ trip, action: "depart" })}
                                >
                                  Depart
                                </button>
                                <button type="button" className="underline underline-offset-2" onClick={() => setAssignFor(trip)}>
                                  Reassign
                                </button>
                                <button
                                  type="button"
                                  className="underline underline-offset-2 text-destructive"
                                  onClick={() => setActionFor({ trip, action: "abort" })}
                                >
                                  Abort
                                </button>
                              </>
                            ) : null}
                            {trip.status === "DEPARTED" ? (
                              <>
                                <button
                                  type="button"
                                  className="underline underline-offset-2"
                                  onClick={() => setActionFor({ trip, action: "complete" })}
                                >
                                  Complete
                                </button>
                                <button
                                  type="button"
                                  className="underline underline-offset-2 text-destructive"
                                  onClick={() => setActionFor({ trip, action: "abort" })}
                                >
                                  Abort
                                </button>
                              </>
                            ) : null}
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}

      <p className={cn("mt-3", dashboardHintClass())}>
        A vehicle and a crew member can only be on one trip at a time. The server checks the window when
        it saves, and names the trip in the way.
      </p>

      <TripCreateDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => {
          void load();
          setNotice({ kind: "success", text: "Trip added. Assign a vehicle and crew next." });
        }}
      />
      <TripAssignDialog
        trip={assignFor}
        board={board}
        onClose={() => setAssignFor(null)}
        onAssigned={(message) => {
          void load();
          setNotice({ kind: "success", text: message });
        }}
      />
      <TripActionDialog
        trip={actionFor?.trip ?? null}
        action={actionFor?.action ?? null}
        defaultOdometer={
          actionFor?.action === "complete"
            ? actionFor.trip.odometerOpenKm ?? 0
            : vehicleOdometer(actionFor?.trip.vehicleId ?? null)
        }
        onClose={() => setActionFor(null)}
        onDone={(message) => {
          void load();
          setNotice({ kind: "success", text: message });
        }}
      />
    </div>
  );
}
