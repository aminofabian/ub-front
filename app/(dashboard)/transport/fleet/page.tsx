"use client";

import { CalendarClock, Download, Plus, Search, Truck } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  DASHBOARD_SECTION_SURFACE,
  DASHBOARD_TABLE_SURFACE,
  DashboardAccessDenied,
  DashboardFeedback,
  DashboardLoadError,
  DashboardLoading,
  DashboardPageHero,
  dashboardHintClass,
  dashboardInputClass,
  dashboardSelectClass,
} from "@/components/dashboard-page-ui";
import { useDashboard } from "@/components/dashboard-provider";
import { TransportSetupCard } from "@/components/transport/transport-setup-card";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";
import {
  changeVehicleStatus,
  fetchExpiringDocuments,
  fetchRoadWorthiness,
  fetchVehicleOwners,
  fetchVehicles,
  retireVehicle,
  type RoadWorthinessRecord,
  type VehicleDocumentRecord,
  type VehicleOwnerRecord,
  type VehicleRecord,
} from "@/lib/transport-api";
import { cn } from "@/lib/utils";

import { FleetImportDialog } from "./_components/fleet-import-dialog";
import { VehicleDocumentsDialog } from "./_components/vehicle-documents-dialog";
import { VehicleFormDialog } from "./_components/vehicle-form-dialog";

const STATUS_BADGE: Record<VehicleRecord["status"], string> = {
  AVAILABLE: "border-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_40%,transparent)] text-[var(--pos-primary,#1D4B3B)]",
  ON_TRIP: "border-[color-mix(in_srgb,var(--op-ink,#121A16)_40%,transparent)]",
  MAINTENANCE: "border-[color-mix(in_srgb,var(--op-highlight,#A55237)_45%,transparent)] text-[var(--op-highlight,#A55237)]",
  GROUNDED: "border-destructive/40 text-destructive",
  RETIRED: "border-[color-mix(in_srgb,var(--op-ink,#121A16)_20%,transparent)] opacity-70",
};

const STATUS_LABEL: Record<VehicleRecord["status"], string> = {
  AVAILABLE: "Available",
  ON_TRIP: "On a trip",
  MAINTENANCE: "In the garage",
  GROUNDED: "Grounded",
  RETIRED: "Retired",
};

export default function TransportFleetPage() {
  const { me, loading } = useDashboard();
  const canRead = hasPermission(me?.permissions, Permission.TransportFleetRead)
    || hasPermission(me?.permissions, Permission.TransportSettingsManage)
    || hasPermission(me?.permissions, Permission.TransportTripsDispatch);
  const canManage = hasPermission(me?.permissions, Permission.TransportFleetManage);

  const [vehicles, setVehicles] = useState<VehicleRecord[] | null>(null);
  const [total, setTotal] = useState(0);
  const [owners, setOwners] = useState<VehicleOwnerRecord[]>([]);
  const [expiring, setExpiring] = useState<VehicleDocumentRecord[]>([]);
  const [roadWorthiness, setRoadWorthiness] = useState<RoadWorthinessRecord[]>([]);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"" | VehicleRecord["status"]>("");
  const [failed, setFailed] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<VehicleRecord | null>(null);
  const [papersFor, setPapersFor] = useState<VehicleRecord | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  // Search is debounced: one request per pause, not per keystroke.
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQuery(q), 300);
    return () => clearTimeout(timer);
  }, [q]);

  const loadFleet = useCallback(async () => {
    setFailed(false);
    try {
      const page = await fetchVehicles({
        q: query.trim() || undefined,
        status: status || undefined,
        size: 100,
      });
      setVehicles(page.items);
      setTotal(page.total);
    } catch {
      setFailed(true);
    }
  }, [query, status]);

  // Owners, expiring papers and road-worthiness do not depend on the search box.
  const loadAttention = useCallback(async () => {
    try {
      const [ownerList, expiry, worthiness] = await Promise.all([
        fetchVehicleOwners(),
        fetchExpiringDocuments(),
        fetchRoadWorthiness(),
      ]);
      setOwners(ownerList);
      setExpiring(expiry);
      setRoadWorthiness(worthiness);
    } catch {
      // The list stays usable; the attention card simply does not render.
    }
  }, []);

  const refresh = useCallback(async () => {
    await Promise.all([loadFleet(), loadAttention()]);
  }, [loadFleet, loadAttention]);

  useEffect(() => {
    if (canRead) void loadFleet();
  }, [canRead, loadFleet]);
  useEffect(() => {
    if (canRead) void loadAttention();
  }, [canRead, loadAttention]);

  const noPapers = useMemo(
    () => roadWorthiness.filter((row) => row.documentsOnFile === 0),
    [roadWorthiness],
  );
  // "Not road-legal" means a paper on file has lapsed. A vehicle with no papers at all is a
  // different thing to show: nothing has been recorded, not that something has expired.
  const notRoadLegal = useMemo(
    () => roadWorthiness.filter((row) => row.documentsOnFile > 0 && !row.roadLegal),
    [roadWorthiness],
  );

  async function act(vehicle: VehicleRecord, action: "garage" | "available" | "retire") {
    setBusyId(vehicle.id);
    setActionError(null);
    try {
      if (action === "retire") {
        await retireVehicle(vehicle.id);
      } else {
        await changeVehicleStatus(
          vehicle.id,
          action === "garage" ? "MAINTENANCE" : "AVAILABLE",
          action === "garage" ? "Changed from the fleet list" : undefined,
        );
      }
      await refresh();
    } catch {
      setActionError("That change was refused. A vehicle on a trip cannot change status.");
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <DashboardLoading />;
  if (!canRead) {
    return (
      <DashboardAccessDenied
        title="Fleet is not available to you"
        description="Ask the owner or a manager for the fleet permission."
        backHref={APP_ROUTES.overview}
        backLabel="Back to today"
      />
    );
  }
  if (failed) {
    return (
      <DashboardLoadError
        title="Could not load the fleet"
        message="Check the connection and try again."
        onRetry={() => void refresh()}
      />
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1400px]">
      <DashboardPageHero
        icon={Truck}
        title="Fleet"
        description="The vehicles you run, the papers that let them work, and what each one is doing today."
      />

      {notRoadLegal.length > 0 || noPapers.length > 0 || expiring.length > 0 ? (
        <section className={cn(DASHBOARD_SECTION_SURFACE, "mt-3 p-3")}>
          <h2 className="flex items-center gap-2 text-[13px] font-semibold">
            <CalendarClock className="size-4" aria-hidden />
            Needs attention
          </h2>
          {notRoadLegal.length > 0 ? (
            <p className="mt-1 text-sm">
              <span className="font-medium text-destructive">
                {notRoadLegal.length} {notRoadLegal.length === 1 ? "vehicle is" : "vehicles are"} not
                road-legal today
              </span>{" "}
              — {notRoadLegal.map((row) => row.registration).join(", ")}.
            </p>
          ) : null}
          {noPapers.length > 0 ? (
            <p className={cn("mt-1 text-sm", dashboardHintClass())}>
              {noPapers.map((row) => row.registration).join(", ")} —{" "}
              {noPapers.length === 1 ? "no papers have been recorded yet" : "no papers have been recorded yet"}
              . Add insurance to start.
            </p>
          ) : null}
          {expiring.length > 0 ? (
            <p className={cn("mt-1", dashboardHintClass())}>
              {expiring.length} {expiring.length === 1 ? "paper expires" : "papers expire"} inside the
              warning window:{" "}
              {expiring
                .slice(0, 6)
                .map((doc) => `${doc.docType.toLowerCase()} ${doc.expiresOn}`)
                .join(" · ")}
              {expiring.length > 6 ? " …" : ""}
            </p>
          ) : null}
        </section>
      ) : null}

      <section className={cn(DASHBOARD_SECTION_SURFACE, "mt-3 p-3")}>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative block min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-4 -translate-y-1/2 opacity-50" aria-hidden />
            <input
              className={cn(dashboardInputClass(false), "pl-8")}
              placeholder="Plate, make or owner"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <select
            className={cn(dashboardSelectClass(false), "w-auto")}
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
          >
            <option value="">All in service</option>
            {(["AVAILABLE", "ON_TRIP", "MAINTENANCE", "GROUNDED", "RETIRED"] as const).map((value) => (
              <option key={value} value={value}>
                {STATUS_LABEL[value]}
              </option>
            ))}
          </select>
          {canManage ? (
            <>
              <button
                type="button"
                className="flex h-9 items-center gap-1.5 rounded-[2px] border px-3 text-sm"
                onClick={() => setImportOpen(true)}
              >
                <Download className="size-4" aria-hidden />
                Import
              </button>
              <button
                type="button"
                className="flex h-9 items-center gap-1.5 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-3 text-sm font-medium text-white"
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                <Plus className="size-4" aria-hidden />
                Add vehicle
              </button>
            </>
          ) : null}
        </div>

        {actionError ? <div className="mt-2"><DashboardFeedback kind="error" text={actionError} /></div> : null}

        {vehicles == null ? (
          <DashboardLoading label="Loading the fleet…" />
        ) : vehicles.length === 0 ? (
          <div className="mt-3">
            <p className="text-sm font-medium">{q || status ? "No vehicle matches that." : "No vehicles yet."}</p>
            <p className={cn("mt-1", dashboardHintClass())}>
              {q || status
                ? "Clear the search or the status filter."
                : "Add one at a time, or import the list you already keep in a spreadsheet."}
            </p>
          </div>
        ) : (
          <div className={cn(DASHBOARD_TABLE_SURFACE, "mt-3 overflow-x-auto")}>
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide opacity-60">
                  <th className="px-2 py-1.5">Plate</th>
                  <th className="px-2 py-1.5">What it is</th>
                  <th className="px-2 py-1.5">Capacity</th>
                  <th className="px-2 py-1.5">Owner</th>
                  <th className="px-2 py-1.5">Status</th>
                  <th className="px-2 py-1.5">Papers</th>
                  <th className="px-2 py-1.5 text-right">—</th>
                </tr>
              </thead>
              <tbody>
                {vehicles.map((vehicle) => {
                  const worth = roadWorthiness.find((row) => row.vehicleId === vehicle.id);
                  return (
                    <tr key={vehicle.id} className="border-t">
                      <td className="px-2 py-2 font-medium">{vehicle.registration}</td>
                      <td className="px-2 py-2">
                        {vehicle.make || vehicle.model
                          ? [vehicle.make, vehicle.model].filter(Boolean).join(" ")
                          : vehicle.category.toLowerCase()}
                      </td>
                      <td className="px-2 py-2">{vehicle.approvedCapacity}</td>
                      <td className="px-2 py-2">
                        {vehicle.ownerName ?? <span className="opacity-60">The business</span>}
                      </td>
                      <td className="px-2 py-2">
                        <span
                          className={cn(
                            "rounded-[2px] border px-1.5 py-0.5 text-[11px] font-medium",
                            STATUS_BADGE[vehicle.status],
                          )}
                        >
                          {STATUS_LABEL[vehicle.status]}
                        </span>
                      </td>
                      <td className="px-2 py-2">
                        {vehicle.status === "RETIRED" ? (
                          <span className="opacity-60">—</span>
                        ) : worth?.roadLegal ? (
                          <span className="text-[12px]">Road-legal</span>
                        ) : worth?.documentsOnFile === 0 ? (
                          <span className="text-[12px] opacity-60">No papers yet</span>
                        ) : (
                          <span className="text-[12px] font-medium text-destructive">Not road-legal</span>
                        )}
                      </td>
                      <td className="px-2 py-2 text-right">
                        <span className="flex flex-wrap justify-end gap-2 text-[12px]">
                          <button type="button" className="underline underline-offset-2" onClick={() => setPapersFor(vehicle)}>
                            Papers
                          </button>
                          {canManage && vehicle.status !== "RETIRED" ? (
                            <>
                              <button
                                type="button"
                                className="underline underline-offset-2"
                                onClick={() => {
                                  setEditing(vehicle);
                                  setFormOpen(true);
                                }}
                              >
                                Edit
                              </button>
                              {vehicle.status !== "ON_TRIP" ? (
                                <button
                                  type="button"
                                  className="underline underline-offset-2"
                                  disabled={busyId === vehicle.id}
                                  onClick={() => void act(vehicle, vehicle.status === "AVAILABLE" ? "garage" : "available")}
                                >
                                  {vehicle.status === "AVAILABLE" ? "To the garage" : "Back in service"}
                                </button>
                              ) : null}
                              <button
                                type="button"
                                className="underline underline-offset-2"
                                disabled={busyId === vehicle.id}
                                onClick={() => void act(vehicle, "retire")}
                              >
                                Retire
                              </button>
                            </>
                          ) : null}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {total > vehicles.length ? (
              <p className={cn("border-t px-2 py-1.5", dashboardHintClass())}>
                Showing {vehicles.length} of {total}. Search to narrow it down.
              </p>
            ) : null}
          </div>
        )}
      </section>

      {vehicles != null && vehicles.length === 0 && !q && !status ? (
        <div className="mt-3 lg:max-w-[420px]">
          <TransportSetupCard />
        </div>
      ) : null}

      <p className={cn("mt-3", dashboardHintClass())}>
        <a className="underline underline-offset-2" href={APP_ROUTES.transportSettings}>
          How transport runs
        </a>{" "}
        — the service day, how early papers are flagged, and who verifies a handover.
      </p>

      <VehicleFormDialog
        open={formOpen}
        vehicle={editing}
        owners={owners}
        canManage={canManage}
        onClose={() => setFormOpen(false)}
        onSaved={() => void refresh()}
        onOwnerCreated={(owner) => setOwners((current) => [...current, owner])}
      />
      <VehicleDocumentsDialog
        vehicle={papersFor}
        canManage={canManage}
        onClose={() => {
          setPapersFor(null);
          void refresh();
        }}
      />
      <FleetImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => void refresh()}
      />

      <p className={cn("mt-2", dashboardHintClass())}>
        Vehicles are retired, never deleted: a retired plate keeps its trips and papers, and the plate
        can be registered again as a new vehicle.
      </p>
    </div>
  );
}
