"use client";

import { useEffect, useState } from "react";

import {
  DashboardFeedback,
  dashboardHintClass,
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
import {
  assignTrip,
  type CrewRole,
  type TripBoardRecord,
  type TripRecord,
} from "@/lib/transport-api";
import { cn } from "@/lib/utils";

/** Gives a trip a vehicle and the people who run it. Re-assigning ends the old crew rows. */
export function TripAssignDialog({
  trip,
  board,
  onClose,
  onAssigned,
}: {
  trip: TripRecord | null;
  board: TripBoardRecord | null;
  onClose: () => void;
  onAssigned: (message: string) => void;
}) {
  const [vehicleId, setVehicleId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [conductorId, setConductorId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!trip) return;
    setError(null);
    setVehicleId(trip.vehicleId ?? "");
    setDriverId(trip.crew.find((row) => row.role === "DRIVER")?.staffProfileId ?? "");
    setConductorId(trip.crew.find((row) => row.role === "CONDUCTOR")?.staffProfileId ?? "");
  }, [trip]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!trip || !vehicleId) return;
    setSaving(true);
    setError(null);
    const crew: { staffProfileId: string; role: CrewRole }[] = [];
    if (driverId) crew.push({ staffProfileId: driverId, role: "DRIVER" });
    if (conductorId) crew.push({ staffProfileId: conductorId, role: "CONDUCTOR" });
    try {
      await assignTrip(trip.id, trip.version, vehicleId, crew);
      onAssigned("Trip assigned.");
      onClose();
    } catch (err) {
      const status = (err as { status?: number }).status;
      // The server names the clash in the problem detail; show it rather than a generic message.
      const detail = (err as { payload?: { detail?: string } }).payload?.detail;
      setError(
        status === 409
          ? detail ?? "That vehicle or crew member is already on another trip in this window."
          : "Could not assign the trip.",
      );
    } finally {
      setSaving(false);
    }
  }

  const availableVehicles = (board?.vehicles ?? []).filter(
    (vehicle) => vehicle.status === "AVAILABLE" || vehicle.id === trip?.vehicleId,
  );

  return (
    <Dialog open={trip != null} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{trip ? `Assign ${trip.routeName ?? "trip"}` : "Assign a trip"}</DialogTitle>
          <DialogDescription>
            One vehicle, one driver, one conductor. Overlaps with another trip are refused by name.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="mt-2 grid gap-2">
          <label className="block">
            <span className={dashboardLabelClass()}>Vehicle</span>
            <select
              className={cn(dashboardSelectClass(saving), "mt-1")}
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
              disabled={saving}
              required
            >
              <option value="">Choose a vehicle</option>
              {availableVehicles.map((vehicle) => (
                <option key={vehicle.id} value={vehicle.id}>
                  {vehicle.registration} · {vehicle.capacity} seats
                </option>
              ))}
            </select>
            {availableVehicles.length === 0 ? (
              <span className={cn("mt-1 block", dashboardHintClass())}>
                No vehicle is available. Add one on the Fleet page, or free one up.
              </span>
            ) : null}
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block">
              <span className={dashboardLabelClass()}>Driver</span>
              <select
                className={cn(dashboardSelectClass(saving), "mt-1")}
                value={driverId}
                onChange={(e) => setDriverId(e.target.value)}
                disabled={saving}
              >
                <option value="">Not chosen</option>
                {(board?.crew ?? []).map((person) => (
                  <option key={person.staffProfileId} value={person.staffProfileId}>
                    {person.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className={dashboardLabelClass()}>Conductor</span>
              <select
                className={cn(dashboardSelectClass(saving), "mt-1")}
                value={conductorId}
                onChange={(e) => setConductorId(e.target.value)}
                disabled={saving}
              >
                <option value="">Not chosen</option>
                {(board?.crew ?? []).map((person) => (
                  <option key={person.staffProfileId} value={person.staffProfileId}>
                    {person.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className={dashboardHintClass()}>
            A conductor who never signs in still needs a staff profile; the owner can add one from
            Payroll → Team.
          </p>

          {error ? <DashboardFeedback kind="error" text={error} /> : null}

          <div className="mt-1 flex items-center gap-2">
            <button
              type="submit"
              className="h-9 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-3 text-sm font-medium text-white disabled:opacity-60"
              disabled={saving || !vehicleId}
            >
              {saving ? "Assigning…" : "Assign"}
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
