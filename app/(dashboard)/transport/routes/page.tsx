"use client";

import { ArrowDown, ArrowUp, Copy, Plus, Route as RouteIcon, Search, Upload } from "lucide-react";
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
  dashboardLabelClass,
  dashboardSelectClass,
} from "@/components/dashboard-page-ui";
import { useDashboard } from "@/components/dashboard-provider";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";
import {
  addFare,
  addRouteStage,
  deactivateRoute,
  deleteFare,
  deleteRouteStage,
  fetchRoute,
  fetchRouteMatrix,
  fetchRoutes,
  reorderRouteStages,
  updateRouteStage,
  type FareRecord,
  type RouteDetailRecord,
  type RouteMatrixRecord,
  type RouteSummaryRecord,
  type StageRecord,
} from "@/lib/transport-api";
import { cn } from "@/lib/utils";

import { FareCellDialog } from "./_components/fare-cell-dialog";
import { RouteFormDialog } from "./_components/route-form-dialog";
import { RoutesImportDialog } from "./_components/routes-import-dialog";

type Pair = { fromStageId: string; toStageId: string; fromStage: string; toStage: string };

/** Today's date in Nairobi, as the server counts it. */
function nairobiToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi" }).format(new Date());
}

export default function TransportRoutesPage() {
  const { me, loading, branchId } = useDashboard();
  const canRead = hasPermission(me?.permissions, Permission.TransportRoutesManage)
    || hasPermission(me?.permissions, Permission.TransportFleetRead)
    || hasPermission(me?.permissions, Permission.TransportTripsDispatch);
  const canManage = hasPermission(me?.permissions, Permission.TransportRoutesManage);

  const [routes, setRoutes] = useState<RouteSummaryRecord[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<RouteDetailRecord | null>(null);
  const [matrix, setMatrix] = useState<RouteMatrixRecord | null>(null);
  const [filter, setFilter] = useState("");
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [newStage, setNewStage] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null);
  const [confirmStageId, setConfirmStageId] = useState<string | null>(null);
  const [confirmRetire, setConfirmRetire] = useState(false);

  const [routeDialogOpen, setRouteDialogOpen] = useState(false);
  const [editingRoute, setEditingRoute] = useState<RouteDetailRecord | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [farePair, setFarePair] = useState<Pair | null>(null);
  const [fareExisting, setFareExisting] = useState<FareRecord | null>(null);
  const [copyFrom, setCopyFrom] = useState<StageRecord | null>(null);
  const [copyTargetId, setCopyTargetId] = useState("");

  const loadList = useCallback(async (keepSelection: boolean) => {
    setFailed(false);
    try {
      const found = await fetchRoutes(branchId || undefined);
      setRoutes(found);
      setSelectedId((current) => {
        if (keepSelection && current && found.some((route) => route.id === current)) return current;
        return found[0]?.id ?? null;
      });
    } catch {
      setFailed(true);
    }
  }, [branchId]);

  const loadDetail = useCallback(async (routeId: string) => {
    const [route, live] = await Promise.all([
      fetchRoute(routeId),
      fetchRouteMatrix(routeId, nairobiToday()),
    ]);
    setDetail(route);
    setMatrix(live);
  }, []);

  useEffect(() => {
    if (canRead) void loadList(false);
  }, [canRead, loadList]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      setMatrix(null);
      return;
    }
    let alive = true;
    loadDetail(selectedId).catch(() => {
      if (alive) setFailed(true);
    });
    return () => {
      alive = false;
    };
  }, [selectedId, loadDetail]);

  async function refresh() {
    await loadList(true);
    if (selectedId) await loadDetail(selectedId);
  }

  async function run(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    setNotice(null);
    try {
      await action();
      await refresh();
      setNotice({ kind: "success", text: message });
    } catch (err) {
      const status = (err as { status?: number }).status;
      setNotice({
        kind: "error",
        text: status === 409
          ? "That clashes with something already on this route. The existing record wins."
          : "That did not save. Check the values and try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  const visibleRoutes = useMemo(
    () => (routes ?? []).filter((route) =>
      filter.trim() === "" || route.name.toLowerCase().includes(filter.trim().toLowerCase())),
    [routes, filter],
  );

  const stageById = useMemo(() => {
    const map = new Map<string, StageRecord>();
    (detail?.stages ?? []).forEach((stage) => map.set(stage.id, stage));
    return map;
  }, [detail]);

  const liveByPair = useMemo(() => {
    const map = new Map<string, FareRecord>();
    (matrix?.fares ?? []).forEach((fare) => {
      if (fare.category == null) {
        map.set(`${fare.fromStageId}:${fare.toStageId}`, fare);
      }
    });
    return map;
  }, [matrix]);

  // Everything the grid is not already showing: future and ended windows, and fare classes
  // (a SCHOOL fare is in force but is not the cell's ordinary price).
  const otherWindows = useMemo(() => {
    const shown = new Set<string>();
    for (const fare of liveByPair.values()) {
      shown.add(fare.id);
    }
    return (detail?.fares ?? []).filter((fare) => !shown.has(fare.id));
  }, [detail, liveByPair]);

  function moveStage(index: number, delta: number) {
    if (!detail) return;
    const ids = detail.stages.map((stage) => stage.id);
    const next = index + delta;
    if (next < 0 || next >= ids.length) return;
    [ids[index], ids[next]] = [ids[next]!, ids[index]!];
    void run(() => reorderRouteStages(detail.id, ids), "Stage order saved.");
  }

  async function copyColumn() {
    if (!detail || !copyFrom || !copyTargetId) return;
    const cells = (matrix?.fares ?? []).filter(
      (fare) => fare.fromStageId === copyFrom.id && fare.category == null && fare.toStageId !== copyTargetId,
    );
    if (cells.length === 0) {
      setNotice({ kind: "error", text: "That stage has no fares to copy." });
      return;
    }
    let copied = 0;
    let skipped = 0;
    setBusy(true);
    try {
      for (const cell of cells) {
        try {
          await addFare(detail.id, {
            fromStageId: copyTargetId,
            toStageId: cell.toStageId,
            amount: cell.amount,
            validFrom: cell.validFrom,
            validTo: cell.validTo,
          });
          copied++;
        } catch {
          skipped++;
        }
      }
      await refresh();
      setNotice({
        kind: "success",
        text: `${copied} fare${copied === 1 ? "" : "s"} copied${skipped > 0 ? `, ${skipped} skipped because the pair already had one` : ""}.`,
      });
    } finally {
      setBusy(false);
      setCopyFrom(null);
      setCopyTargetId("");
    }
  }

  if (loading) return <DashboardLoading />;
  if (!canRead) {
    return (
      <DashboardAccessDenied
        title="Routes are not available to you"
        description="Ask the owner or a manager for the routes permission."
        backHref={APP_ROUTES.overview}
        backLabel="Back to today"
      />
    );
  }
  if (failed) {
    return (
      <DashboardLoadError
        title="Could not load routes"
        message="Check the connection and try again."
        onRetry={() => void (loadList(false), selectedId && loadDetail(selectedId))}
      />
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1400px]">
      <DashboardPageHero
        icon={RouteIcon}
        title="Routes"
        description="Where your vehicles go, the stages they stop at, and what a passenger pays between them."
      />

      {notice ? (
        <div className="mt-2">
          <DashboardFeedback kind={notice.kind} text={notice.text} />
        </div>
      ) : null}

      <div className="mt-3 grid items-start gap-3 lg:grid-cols-[260px_minmax(0,1fr)]">
        <section className={cn(DASHBOARD_SECTION_SURFACE, "p-2")}>
          <div className="flex items-center gap-1">
            <label className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 opacity-50" aria-hidden />
              <input
                className={cn(dashboardInputClass(false), "h-8 pl-7 text-sm")}
                placeholder="Find a route"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            </label>
            {canManage ? (
              <button
                type="button"
                className="flex h-8 items-center gap-1 rounded-[2px] border px-2 text-[12px]"
                onClick={() => setImportOpen(true)}
                title="Import routes from a CSV"
              >
                <Upload className="size-3.5" aria-hidden />
              </button>
            ) : null}
          </div>

          {routes == null ? (
            <DashboardLoading label="Loading routes…" />
          ) : routes.length === 0 ? (
            <p className={cn("mt-2", dashboardHintClass())}>
              No routes yet. A route needs at least two stages: where passengers board and where they get off.
            </p>
          ) : (
            <ul className="mt-2 space-y-1">
              {visibleRoutes.map((route) => (
                <li key={route.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(route.id)}
                    className={cn(
                      "w-full rounded-[2px] border px-2 py-1.5 text-left text-sm",
                      route.id === selectedId
                        ? "border-[color-mix(in_srgb,var(--op-ink,#121A16)_30%,transparent)] bg-[var(--op-surface,#FCFAF5)]"
                        : "border-transparent hover:bg-[color-mix(in_srgb,var(--op-ink,#121A16)_4%,transparent)]",
                    )}
                  >
                    <span className="block font-medium">{route.name}</span>
                    <span className={cn("block", dashboardHintClass())}>
                      {route.stageCount} stages · {route.fareCount} fares
                      {route.code ? ` · ${route.code}` : ""}
                    </span>
                  </button>
                </li>
              ))}
              {visibleRoutes.length === 0 ? (
                <li className={dashboardHintClass()}>No route matches “{filter}”.</li>
              ) : null}
            </ul>
          )}

          {canManage ? (
            <button
              type="button"
              className="mt-2 flex h-8 w-full items-center justify-center gap-1 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-2 text-[12px] font-medium text-white"
              onClick={() => {
                setEditingRoute(null);
                setRouteDialogOpen(true);
              }}
            >
              <Plus className="size-3.5" aria-hidden />
              New route
            </button>
          ) : null}
        </section>

        <section className={cn(DASHBOARD_SECTION_SURFACE, "p-3")}>
          {detail == null ? (
            <p className={dashboardHintClass()}>
              Choose a route on the left, or create one, to draw its stages and set its fares.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold tracking-[-0.02em]">{detail.name}</h2>
                  <p className={dashboardHintClass()}>
                    {detail.code ? `${detail.code} · ` : ""}
                    {detail.direction ? detail.direction.toLowerCase() : "direction not said"}
                    {detail.notes ? ` · ${detail.notes}` : ""}
                  </p>
                </div>
                {canManage ? (
                  <div className="flex flex-wrap items-center gap-2 text-[12px]">
                    <button
                      type="button"
                      className="underline underline-offset-2"
                      onClick={() => {
                        setEditingRoute(detail);
                        setRouteDialogOpen(true);
                      }}
                    >
                      Edit route
                    </button>
                    {detail.active ? (
                      confirmRetire ? (
                        <>
                          <button
                            type="button"
                            className="text-destructive underline underline-offset-2"
                            disabled={busy}
                            onClick={() =>
                              void run(async () => {
                                await deactivateRoute(detail.id);
                                setConfirmRetire(false);
                              }, "Route deactivated.")
                            }
                          >
                            Deactivate for good?
                          </button>
                          <button type="button" className="underline underline-offset-2" onClick={() => setConfirmRetire(false)}>
                            Keep
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="underline underline-offset-2"
                          onClick={() => setConfirmRetire(true)}
                        >
                          Deactivate
                        </button>
                      )
                    ) : (
                      <span className="opacity-70">Deactivated</span>
                    )}
                  </div>
                ) : null}
              </div>

              <h3 className={cn("mt-3 text-[13px] font-semibold", !detail.active && "opacity-60")}>Stages</h3>
              {detail.stages.length === 0 ? (
                <p className={cn("mt-1", dashboardHintClass())}>
                  {canManage
                    ? "Add the first stop — usually the terminus the route starts from."
                    : "This route has no stages yet."}
                </p>
              ) : (
                <ol className="mt-1 space-y-1">
                  {detail.stages.map((stage, index) => (
                    <li key={stage.id} className="flex items-center gap-2 rounded-[2px] border px-2 py-1 text-sm">
                      <span className="w-5 text-[12px] opacity-60">{stage.sequence}</span>
                      {renaming?.id === stage.id ? (
                        <>
                          <input
                            className={cn(dashboardInputClass(busy), "h-7 flex-1 text-sm")}
                            value={renaming.value}
                            onChange={(e) => setRenaming({ id: stage.id, value: e.target.value })}
                            disabled={busy}
                            autoFocus
                          />
                          <button
                            type="button"
                            className="text-[12px] underline underline-offset-2"
                            disabled={busy || !renaming.value.trim()}
                            onClick={() =>
                              void run(async () => {
                                await updateRouteStage(detail.id, stage.id, renaming.value.trim(), stage.terminal);
                                setRenaming(null);
                              }, "Stage renamed.")
                            }
                          >
                            Save
                          </button>
                          <button type="button" className="text-[12px]" onClick={() => setRenaming(null)}>
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <span className="flex-1 font-medium">{stage.name}</span>
                          {canManage && detail.active ? (
                            <span className="flex items-center gap-1 text-[12px]">
                              <button
                                type="button"
                                className="rounded-[2px] p-1 disabled:opacity-30"
                                disabled={busy || index === 0}
                                onClick={() => moveStage(index, -1)}
                                aria-label={`Move ${stage.name} up`}
                              >
                                <ArrowUp className="size-3.5" aria-hidden />
                              </button>
                              <button
                                type="button"
                                className="rounded-[2px] p-1 disabled:opacity-30"
                                disabled={busy || index === detail.stages.length - 1}
                                onClick={() => moveStage(index, 1)}
                                aria-label={`Move ${stage.name} down`}
                              >
                                <ArrowDown className="size-3.5" aria-hidden />
                              </button>
                              <button
                                type="button"
                                className="underline underline-offset-2"
                                onClick={() => setRenaming({ id: stage.id, value: stage.name })}
                              >
                                Rename
                              </button>
                              {confirmStageId === stage.id ? (
                                <>
                                  <button
                                    type="button"
                                    className="text-destructive underline underline-offset-2"
                                    disabled={busy}
                                    onClick={() =>
                                      void run(async () => {
                                        await deleteRouteStage(detail.id, stage.id);
                                        setConfirmStageId(null);
                                      }, "Stage removed.")
                                    }
                                  >
                                    Remove?
                                  </button>
                                  <button type="button" className="underline underline-offset-2" onClick={() => setConfirmStageId(null)}>
                                    Keep
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  className="underline underline-offset-2"
                                  onClick={() => setConfirmStageId(stage.id)}
                                >
                                  Remove
                                </button>
                              )}
                            </span>
                          ) : null}
                        </>
                      )}
                    </li>
                  ))}
                </ol>
              )}

              {canManage && detail.active ? (
                <form
                  className="mt-2 flex items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newStage.trim()) return;
                    void run(async () => {
                      await addRouteStage(detail.id, newStage.trim());
                      setNewStage("");
                    }, "Stage added.");
                  }}
                >
                  <input
                    className={cn(dashboardInputClass(busy), "h-8 text-sm")}
                    placeholder="Next stage"
                    value={newStage}
                    onChange={(e) => setNewStage(e.target.value)}
                    disabled={busy}
                  />
                  <button
                    type="submit"
                    className="h-8 rounded-[2px] border px-2 text-sm disabled:opacity-60"
                    disabled={busy || !newStage.trim()}
                  >
                    Add stage
                  </button>
                </form>
              ) : null}

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[13px] font-semibold">Fares in force today ({nairobiToday()})</h3>
                <span className={dashboardHintClass()}>
                  Row = boarding stage, column = alighting stage.
                </span>
              </div>

              {detail.stages.length < 2 ? (
                <p className={cn("mt-1", dashboardHintClass())}>
                  A fare needs two stages. Add the next stop first.
                </p>
              ) : (
                <div className={cn(DASHBOARD_TABLE_SURFACE, "mt-2 overflow-x-auto")}>
                  <table className="border-collapse text-[12px]">
                    <thead>
                      <tr>
                        <th className="sticky left-0 bg-[var(--op-surface,#FCFAF5)] px-2 py-1 text-left font-medium">
                          From \ To
                        </th>
                        {detail.stages.map((stage) => (
                          <th key={stage.id} className="px-1 py-1 text-left font-medium">
                            <span className="flex items-center gap-1">
                              {stage.name}
                              {canManage && detail.active ? (
                                <button
                                  type="button"
                                  className="rounded-[2px] p-0.5 opacity-60 hover:opacity-100"
                                  title={`Copy ${stage.name}'s fares to another stage`}
                                  onClick={() => {
                                    setCopyFrom(stage);
                                    setCopyTargetId("");
                                  }}
                                >
                                  <Copy className="size-3" aria-hidden />
                                </button>
                              ) : null}
                            </span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {detail.stages.map((from) => (
                        <tr key={from.id}>
                          <th className="sticky left-0 bg-[var(--op-surface,#FCFAF5)] px-2 py-1 text-left font-medium">
                            {from.name}
                          </th>
                          {detail.stages.map((to) => {
                            const same = from.id === to.id;
                            const fare = liveByPair.get(`${from.id}:${to.id}`) ?? null;
                            return (
                              <td key={to.id} className="px-0.5 py-0.5">
                                <button
                                  type="button"
                                  disabled={same || !canManage || !detail.active}
                                  aria-label={`Fare ${from.name} to ${to.name}`}
                                  onClick={() => {
                                    setFarePair({
                                      fromStageId: from.id,
                                      toStageId: to.id,
                                      fromStage: from.name,
                                      toStage: to.name,
                                    });
                                    setFareExisting(fare);
                                  }}
                                  className={cn(
                                    "h-7 w-full min-w-[52px] rounded-[2px] border px-1 text-[12px]",
                                    same
                                      ? "cursor-default border-transparent opacity-20"
                                      : fare
                                        ? "border-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_35%,transparent)] font-medium"
                                        : "border-dashed border-[color-mix(in_srgb,var(--op-ink,#121A16)_25%,transparent)] opacity-70",
                                  )}
                                >
                                  {same ? "—" : fare ? fare.amount.toLocaleString("en-KE") : "·"}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {otherWindows.length > 0 ? (
                <div className="mt-4">
                  <h3 className="text-[13px] font-semibold">Other windows</h3>
                  <p className={cn("mt-0.5", dashboardHintClass())}>
                    Fares that are not in force today — a new price starting later, or an old one that ended.
                  </p>
                  <ul className="mt-1 space-y-1">
                    {otherWindows.map((fare) => (
                      <li key={fare.id} className="flex flex-wrap items-center gap-2 rounded-[2px] border px-2 py-1 text-[12px]">
                        <span className="font-medium">
                          {stageById.get(fare.fromStageId)?.name ?? "?"} → {stageById.get(fare.toStageId)?.name ?? "?"}
                        </span>
                        <span>
                          KES {fare.amount.toLocaleString("en-KE")}
                          {fare.category ? ` (${fare.category.toLowerCase()})` : ""}
                        </span>
                        <span className="opacity-70">
                          {fare.validFrom} → {fare.validTo ?? "no end"}
                        </span>
                        {canManage && detail.active ? (
                          <button
                            type="button"
                            className="ml-auto text-destructive underline underline-offset-2"
                            disabled={busy}
                            onClick={() =>
                              void run(async () => {
                                await deleteFare(detail.id, fare.id);
                              }, "Fare removed.")
                            }
                          >
                            Remove
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          )}
        </section>
      </div>

      <p className={cn("mt-3", dashboardHintClass())}>
        A pair with no fare is refused at the counter, never sold at zero.{" "}
        <a className="underline underline-offset-2" href={APP_ROUTES.transportSettings}>
          How transport runs
        </a>
        .
      </p>

      <RouteFormDialog
        open={routeDialogOpen}
        route={editingRoute}
        branchId={branchId}
        onClose={() => setRouteDialogOpen(false)}
        onSaved={(saved) => {
          void loadList(true).then(() => setSelectedId(saved.id));
        }}
      />
      <FareCellDialog
        route={detail}
        pair={farePair}
        existing={fareExisting}
        onClose={() => {
          setFarePair(null);
          setFareExisting(null);
        }}
        onSaved={() => void refresh()}
      />
      <Dialog open={copyFrom != null} onOpenChange={(next) => !next && setCopyFrom(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Copy {copyFrom?.name}&apos;s fares</DialogTitle>
            <DialogDescription>
              Writes the same amounts and windows for every destination, from another starting stage.
              Pairs that already have a fare are left alone.
            </DialogDescription>
          </DialogHeader>
          <label className="mt-2 block">
            <span className={dashboardLabelClass()}>Starting stage</span>
            <select
              className={cn(dashboardSelectClass(false), "mt-1")}
              value={copyTargetId}
              onChange={(e) => setCopyTargetId(e.target.value)}
            >
              <option value="">Choose a stage</option>
              {(detail?.stages ?? [])
                .filter((stage) => stage.id !== copyFrom?.id)
                .map((stage) => (
                  <option key={stage.id} value={stage.id}>
                    {stage.name}
                  </option>
                ))}
            </select>
          </label>
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              className="h-9 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-3 text-sm font-medium text-white disabled:opacity-60"
              disabled={!copyTargetId || busy}
              onClick={() => void copyColumn()}
            >
              {busy ? "Copying…" : "Copy fares"}
            </button>
            <button type="button" className="h-9 rounded-[2px] px-3 text-sm" onClick={() => setCopyFrom(null)}>
              Cancel
            </button>
          </div>
        </DialogContent>
      </Dialog>
      <RoutesImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => void loadList(true)}
      />
    </div>
  );
}
