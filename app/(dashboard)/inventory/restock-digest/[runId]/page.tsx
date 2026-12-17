"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  ShoppingCart,
} from "lucide-react";

import {
  DashboardAccessDenied,
  DashboardFeedback,
} from "@/components/dashboard-page-ui";
import { Button } from "@/components/ui/button";
import { useDashboard } from "@/components/dashboard-provider";
import {
  UNASSIGNED_SHELF_ZONE_VALUE,
  useSessionAisle,
} from "@/hooks/use-session-scope";
import {
  fetchRestockRun,
  fetchRestockRunGroupPdf,
  postRestockRunAccept,
  postRestockSuggestionDismiss,
  postRestockSuggestionSnooze,
  type RestockCreatedPoRecord,
  type RestockRunRecord,
} from "@/lib/api";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";
import { cn } from "@/lib/utils";

import { DigestBoard } from "../_components/digest-board";
import {
  deptKey,
  downloadBlob,
  formatDate,
  formatMoney,
  formatQty,
  lineValue,
  matchesAisleFilter,
  slug,
  UNASSIGNED_AISLE_KEY,
} from "../_lib/digest-format";
import { buildDepartments } from "../_lib/group-departments";
import { buildShelfZoneFilters } from "../_lib/group-shelf-zones";
import {
  buildSupplierRail,
  firstPendingRailKey,
} from "../_lib/group-suppliers";

type Feedback = { kind: "error" | "success"; text: string };

const HAIRLINE =
  "border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_12%,transparent)]";
const PAPER_BG =
  "bg-[color-mix(in_srgb,var(--pos-paper,#f1ece3)_70%,transparent)]";
const MUTED_TEXT =
  "text-[color-mix(in_srgb,var(--pos-ink,#1c1915)_58%,transparent)]";

export default function RestockDigestReviewPage() {
  const params = useParams<{ runId: string }>();
  const runId = params?.runId ?? "";
  const router = useRouter();
  const { me } = useDashboard();
  const { aisleId: headerAisleId } = useSessionAisle();

  const canRead =
    hasPermission(me?.permissions, Permission.PurchasingPathARead) ||
    hasPermission(me?.permissions, Permission.OrderPadRead);
  const canWritePo = hasPermission(
    me?.permissions,
    Permission.PurchasingPathAWrite,
  );
  const canWritePad = hasPermission(me?.permissions, Permission.OrderPadWrite);

  const [run, setRun] = useState<RestockRunRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [createdPos, setCreatedPos] = useState<RestockCreatedPoRecord[]>([]);
  const [deptFilter, setDeptFilter] = useState<string | null>(null);
  const [aisleFilter, setAisleFilter] = useState<string | null>(null);
  const [supplierKey, setSupplierKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!runId.trim() || !canRead) return;
    setLoading(true);
    setFeedback(null);
    setCreatedPos([]);
    try {
      const data = await fetchRestockRun(runId.trim());
      setRun(data);
      setQty((prev) => {
        const next = { ...prev };
        for (const s of data.suggestions) {
          if (next[s.id] === undefined) next[s.id] = formatQty(s.suggestedQty);
        }
        return next;
      });
    } catch (e) {
      setFeedback({
        kind: "error",
        text: e instanceof Error ? e.message : "Could not load tonight's list.",
      });
      setRun(null);
    } finally {
      setLoading(false);
    }
  }, [runId, canRead]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!headerAisleId) {
      setAisleFilter(null);
      return;
    }
    setAisleFilter(
      headerAisleId === UNASSIGNED_SHELF_ZONE_VALUE
        ? UNASSIGNED_AISLE_KEY
        : headerAisleId,
    );
  }, [headerAisleId]);

  const aisleFilteredSuggestions = useMemo(
    () =>
      (run?.suggestions ?? []).filter((s) =>
        matchesAisleFilter(aisleFilter, s),
      ),
    [run, aisleFilter],
  );
  const departments = useMemo(
    () => buildDepartments(aisleFilteredSuggestions),
    [aisleFilteredSuggestions],
  );
  const visibleDepartments = useMemo(
    () =>
      deptFilter ? departments.filter((d) => d.id === deptFilter) : departments,
    [departments, deptFilter],
  );
  const rail = useMemo(
    () => buildSupplierRail(visibleDepartments),
    [visibleDepartments],
  );
  const shelfZones = useMemo(() => {
    const source = deptFilter
      ? (run?.suggestions ?? []).filter((s) => deptKey(s) === deptFilter)
      : (run?.suggestions ?? []);
    return buildShelfZoneFilters(source);
  }, [run, deptFilter]);

  useEffect(() => {
    const next = firstPendingRailKey(rail);
    if (!next) {
      setSupplierKey(null);
      return;
    }
    if (!supplierKey || !rail.some((item) => item.key === supplierKey)) {
      setSupplierKey(next);
    }
  }, [rail, supplierKey]);

  // A department filter can hide the zone that is currently picked (and the
  // other way round). Drop a selection instead of showing an empty list.
  useEffect(() => {
    if (deptFilter && !departments.some((d) => d.id === deptFilter)) {
      setDeptFilter(null);
    }
  }, [departments, deptFilter]);
  useEffect(() => {
    if (aisleFilter && !shelfZones.some((z) => z.id === aisleFilter)) {
      setAisleFilter(null);
    }
  }, [shelfZones, aisleFilter]);

  const pending = useMemo(
    () =>
      visibleDepartments
        .flatMap((d) => d.lines)
        .filter((s) => s.status === "pending"),
    [visibleDepartments],
  );
  const pendingValue = useMemo(
    () => pending.reduce((sum, s) => sum + lineValue(s, qty), 0),
    [pending, qty],
  );
  const visibleLineCount = useMemo(
    () => visibleDepartments.reduce((n, d) => n + d.lines.length, 0),
    [visibleDepartments],
  );
  const pendingSupplierCount = rail.filter(
    (item) =>
      item.kind === "po" &&
      item.lines.some((l) => l.status === "pending"),
  ).length;
  const runActive =
    run != null &&
    (run.status === "generated" ||
      run.status === "notified" ||
      run.status === "partially_accepted");
  const activeDept = deptFilter
    ? departments.find((d) => d.id === deptFilter)
    : undefined;
  const activeAisle = aisleFilter
    ? shelfZones.find((z) => z.id === aisleFilter)
    : undefined;

  const overridesFor = useCallback(
    (ids: string[]): Record<string, number | string> | undefined => {
      const overrides: Record<string, number | string> = {};
      let changed = false;
      for (const id of ids) {
        const raw = (qty[id] ?? "").trim();
        const input = raw === "" ? Number.NaN : Number(raw);
        const suggestion = run?.suggestions.find((s) => s.id === id);
        if (!suggestion || !Number.isFinite(input)) continue;
        if (input !== Number(suggestion.suggestedQty)) {
          overrides[id] = input;
          changed = true;
        }
      }
      return changed ? overrides : undefined;
    },
    [qty, run],
  );

  const applyAccept = useCallback(
    (resp: {
      run: RestockRunRecord;
      purchaseOrders: RestockCreatedPoRecord[];
      padLinesCreated: number;
      skippedLines: { itemName: string; reason: string }[];
    }) => {
      setRun(resp.run);
      setCreatedPos(resp.purchaseOrders);
      // Keep the live estimates on the accepted amounts, not a stale draft.
      setQty((prev) => {
        const next = { ...prev };
        for (const s of resp.run.suggestions) {
          if (s.status !== "pending" && s.acceptedQty != null) {
            next[s.id] = formatQty(s.acceptedQty);
          }
        }
        return next;
      });
      const parts: string[] = [];
      for (const po of resp.purchaseOrders) {
        parts.push(
          `${po.poNumber} drafted for ${po.supplierName || "supplier"}`,
        );
      }
      if (resp.padLinesCreated > 0) {
        parts.push(
          `${resp.padLinesCreated} line${resp.padLinesCreated === 1 ? "" : "s"} added to the order pad`,
        );
      }
      if (resp.skippedLines.length > 0) {
        const first = resp.skippedLines[0];
        const more =
          resp.skippedLines.length > 1
            ? ` (+${resp.skippedLines.length - 1} more)`
            : "";
        parts.push(`${first.itemName} skipped: ${first.reason}${more}`);
      }
      if (parts.length === 0) parts.push("Nothing left to accept");
      setFeedback({
        kind: parts.some((p) => p.includes("skipped")) ? "error" : "success",
        text: parts.join(" · "),
      });
    },
    [],
  );

  async function acceptLines(ids: string[], mode: "po" | "pad" | "all") {
    const actionable = ids.filter((id) => {
      const raw = (qty[id] ?? "").trim();
      const n = raw === "" ? Number.NaN : Number(raw);
      return Number.isFinite(n) ? n > 0 : true;
    });
    if (actionable.length === 0) return;
    ids = actionable;
    setBusyAction(`accept:${mode}:${ids.join(",")}`);
    setFeedback(null);
    try {
      applyAccept(
        await postRestockRunAccept(runId, {
          lineIds: ids,
          qtyOverrides: overridesFor(ids),
          mode,
        }),
      );
    } catch (e) {
      setFeedback({
        kind: "error",
        text: e instanceof Error ? e.message : "Accept failed",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function dismiss(id: string) {
    setBusyAction(`dismiss:${id}`);
    setFeedback(null);
    try {
      setRun(await postRestockSuggestionDismiss(id));
    } catch (e) {
      setFeedback({
        kind: "error",
        text: e instanceof Error ? e.message : "Could not dismiss",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function snooze(id: string) {
    setBusyAction(`snooze:${id}`);
    setFeedback(null);
    try {
      setRun(await postRestockSuggestionSnooze(id, 1));
    } catch (e) {
      setFeedback({
        kind: "error",
        text: e instanceof Error ? e.message : "Could not snooze",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function downloadGroupPdf(opts: {
    key: string;
    filename: string;
    departmentId?: string;
    supplierId?: string;
    aisleId?: string;
    pad?: boolean;
  }) {
    setPdfBusy(opts.key);
    setFeedback(null);
    try {
      downloadBlob(
        await fetchRestockRunGroupPdf(runId, {
          departmentId: opts.departmentId,
          supplierId: opts.supplierId,
          aisleId: opts.aisleId,
          pad: opts.pad,
        }),
        opts.filename,
      );
    } catch (e) {
      setFeedback({
        kind: "error",
        text: e instanceof Error ? e.message : "Could not download PDF",
      });
    } finally {
      setPdfBusy(null);
    }
  }

  if (!canRead) {
    return (
      <DashboardAccessDenied
        title="Tonight's list"
        description="You need purchasing or order pad access to review the nightly restock list."
      />
    );
  }

  const currency = run?.currency ?? "KES";
  const dateLabel = run ? formatDate(run.runDate) : "";
  const pdfDate = run?.runDate ?? "list";
  const filterPdfName = activeDept
    ? slug(activeDept.name)
    : activeAisle
      ? slug(activeAisle.name)
      : "all";
  const pdfAisleId = aisleFilter ?? undefined;
  const isFiltered = Boolean(deptFilter || aisleFilter);
  const estimateValue = pending.length > 0 ? pendingValue : Number(run?.estTotal ?? 0);
  const canAcceptPending =
    pending.length > 0 &&
    runActive &&
    Boolean(run) &&
    (canWritePo || canWritePad);

  return (
    <div className="flex min-w-0 flex-col bg-[color-mix(in_srgb,var(--pos-paper,#f1ece3)_85%,transparent)] dark:bg-background xl:h-full xl:min-h-0 xl:flex-1 xl:overflow-hidden">
      <header
        className={cn(
          "z-20 shrink-0 border-b bg-[color-mix(in_srgb,var(--pos-paper,#f1ece3)_70%,transparent)] dark:bg-background",
          HAIRLINE,
        )}
      >
        <div className="flex flex-wrap items-start gap-x-3 gap-y-2 px-3 pb-2.5 pt-2 sm:px-4">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-0.5 h-8 w-8 shrink-0 rounded-none px-0"
            onClick={() => router.back()}
            aria-label="Back"
          >
            <ArrowLeft className="size-4" aria-hidden />
          </Button>

          <div className="min-w-0 flex-1 basis-64">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 className="font-[family-name:var(--font-cormorant)] text-[1.95rem] font-medium leading-none tracking-[-0.02em] text-[var(--pos-ink,#1c1915)]">
                Tonight&apos;s list
              </h1>
              {run ? <StatusBadge status={run.status} /> : null}
            </div>
            <p
              className={cn(
                "mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] leading-snug tabular-nums",
                MUTED_TEXT,
              )}
            >
              {run ? (
                <>
                  <span>{run.branchName}</span>
                  <span aria-hidden>·</span>
                  <span>{dateLabel}</span>
                  <span aria-hidden>·</span>
                  <span>
                    {isFiltered
                      ? `${visibleLineCount} of ${run.lineCount} lines`
                      : `${run.lineCount} lines`}
                  </span>
                  {pendingSupplierCount > 0 ? (
                    <>
                      <span aria-hidden>·</span>
                      <span>
                        {pendingSupplierCount} supplier
                        {pendingSupplierCount === 1 ? "" : "s"}
                      </span>
                    </>
                  ) : null}
                  <span aria-hidden>·</span>
                  <span
                    title="Estimate for the lines still pending"
                    className="font-semibold text-[var(--pos-ink,#1c1915)]"
                  >
                    est. {formatMoney(estimateValue, currency)}
                  </span>
                </>
              ) : (
                "Loading…"
              )}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
            {run && run.lineCount > 0 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1 rounded-none px-2 text-[11px]"
                disabled={busyAction !== null || pdfBusy === "filter"}
                onClick={() =>
                  void downloadGroupPdf({
                    key: "filter",
                    filename: `restock-${pdfDate}-${filterPdfName}.pdf`,
                    departmentId: activeDept?.id,
                    aisleId: pdfAisleId,
                  })
                }
              >
                {pdfBusy === "filter" ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <Download className="size-3.5" aria-hidden />
                )}
                {activeDept ? "PDF" : "All PDF"}
              </Button>
            ) : null}

            {canAcceptPending ? (
              <Button
                type="button"
                size="sm"
                className="h-8 gap-1 rounded-none px-2.5 text-[11px]"
                disabled={busyAction !== null}
                onClick={() => void acceptLines(pending.map((l) => l.id), "all")}
              >
                {busyAction?.startsWith("accept:all") ? (
                  <Loader2 className="size-3 animate-spin" aria-hidden />
                ) : (
                  <CheckCircle2 className="size-3" aria-hidden />
                )}
                Accept {pending.length} pending
              </Button>
            ) : null}

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 rounded-none px-2"
              disabled={loading}
              onClick={() => void load()}
              aria-label="Refresh"
            >
              <RefreshCw
                className={cn("size-3.5", loading && "animate-spin")}
                aria-hidden
              />
            </Button>
          </div>
        </div>

        {run && run.lineCount > 0 ? (
          <div
            className={cn(
              "flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t px-3 py-1.5 sm:px-4",
              HAIRLINE,
            )}
          >
            {departments.length > 0 ? (
              <>
                <div className="hidden min-w-0 max-w-full flex-1 items-center gap-2 overflow-x-auto sm:flex">
                  <span
                    className={cn(
                      "shrink-0 text-[10px] font-bold uppercase tracking-[0.14em]",
                      MUTED_TEXT,
                    )}
                  >
                    Department
                  </span>
                  <div
                    role="group"
                    aria-label="Filter by department"
                    className="flex shrink-0 items-center gap-0.5"
                  >
                    <FilterTab
                      active={deptFilter == null}
                      onClick={() => {
                        setDeptFilter(null);
                        setSupplierKey(null);
                      }}
                    >
                      All
                      <span className="ml-1 tabular-nums opacity-60">
                        {aisleFilteredSuggestions.length}
                      </span>
                    </FilterTab>
                    {departments.map((d) => (
                      <FilterTab
                        key={d.id}
                        active={deptFilter === d.id}
                        onClick={() => {
                          setDeptFilter(d.id === deptFilter ? null : d.id);
                          setSupplierKey(null);
                        }}
                      >
                        {d.name}
                        <span className="ml-1 tabular-nums opacity-60">
                          {d.lines.length}
                        </span>
                      </FilterTab>
                    ))}
                  </div>
                </div>
                <label className="flex min-w-0 flex-1 flex-col gap-0.5 sm:hidden">
                  <span
                    className={cn(
                      "shrink-0 text-[10px] font-bold uppercase tracking-[0.14em]",
                      MUTED_TEXT,
                    )}
                  >
                    Department
                  </span>
                  <select
                    aria-label="Department"
                    className="h-7 w-full min-w-0 border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_16%,transparent)] bg-transparent px-1.5 text-[11px] text-[var(--pos-ink,#1c1915)] outline-none focus-visible:border-[var(--pos-primary,#1D4B3B)]"
                    value={deptFilter ?? ""}
                    onChange={(e) => {
                      setDeptFilter(e.target.value || null);
                      setSupplierKey(null);
                    }}
                  >
                    <option value="">
                      All departments ({aisleFilteredSuggestions.length})
                    </option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.lines.length})
                      </option>
                    ))}
                  </select>
                </label>
              </>
            ) : (
              <div className="flex-1" />
            )}

            {shelfZones.length > 0 ? (
              <label className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-none sm:flex-row sm:items-center sm:gap-1.5">
                <span
                  className={cn(
                    "shrink-0 text-[10px] font-bold uppercase tracking-[0.14em]",
                    MUTED_TEXT,
                  )}
                >
                  Shelf zone
                </span>
                <select
                  aria-label="Shelf zone"
                  className="h-7 w-full max-w-[11rem] border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_16%,transparent)] bg-transparent px-1.5 text-[11px] text-[var(--pos-ink,#1c1915)] outline-none focus-visible:border-[var(--pos-primary,#1D4B3B)] sm:w-auto"
                  value={aisleFilter ?? ""}
                  onChange={(e) => {
                    setAisleFilter(e.target.value || null);
                    setSupplierKey(null);
                  }}
                >
                  <option value="">
                    All zones ({shelfZones.reduce((n, z) => n + z.count, 0)})
                  </option>
                  {shelfZones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name} ({z.count})
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
        ) : null}
      </header>

      {feedback ? (
        <div className="border-b border-border bg-background px-3 py-2 sm:px-4">
          <DashboardFeedback kind={feedback.kind} text={feedback.text} />
        </div>
      ) : null}

      {createdPos.length > 0 ? (
        <div className="border-b border-emerald-700/20 bg-emerald-600/[0.06] px-3 py-2.5 sm:px-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-900 dark:text-emerald-100">
            Draft purchase orders created
          </p>
          <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            {createdPos.map((po) => (
              <li key={po.purchaseOrderId}>
                <Link
                  href={`${APP_ROUTES.order}?po=${encodeURIComponent(po.purchaseOrderId)}`}
                  className="flex items-center gap-1 text-[12px] text-emerald-800 underline underline-offset-2 dark:text-emerald-200"
                >
                  <ShoppingCart className="size-3 shrink-0" aria-hidden />
                  {po.poNumber} · {po.supplierName} · {po.lineCount} line
                  {po.lineCount === 1 ? "" : "s"}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {run?.status === "accepted" ? (
        <p className="border-b border-emerald-700/20 bg-emerald-600/[0.06] px-3 py-2 text-[11.5px] text-emerald-950 dark:text-emerald-100 sm:px-4">
          This list is fully handled. Draft POs and order pad lines were created
          from the accepted suggestions.
        </p>
      ) : null}
      {run?.status === "expired" ? (
        <p className="border-b border-amber-700/20 bg-amber-500/[0.07] px-3 py-2 text-[11.5px] text-amber-950 dark:text-amber-100 sm:px-4">
          This list expired because a newer one was generated. Pending lines can
          no longer be accepted.
        </p>
      ) : null}

      {loading && !run ? (
        <div
          className="min-h-0 flex-1 p-3 sm:p-4"
          aria-busy="true"
          aria-live="polite"
        >
          <span className="sr-only">Loading tonight&apos;s list.</span>
          <div className="grid gap-3 xl:grid-cols-[12.5rem_minmax(0,1fr)_17rem]">
            <div className={cn("border", HAIRLINE)}>
              <div className="h-10 border-b border-border bg-muted/25" />
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="h-12 border-b border-border/60 bg-muted/15 last:border-b-0"
                />
              ))}
            </div>
            <div className={cn("border", HAIRLINE)}>
              <div className="h-16 border-b border-border bg-muted/25" />
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-24 border-b border-border/60 bg-muted/10 last:border-b-0"
                />
              ))}
            </div>
            <div className={cn("hidden border xl:block", HAIRLINE)}>
              <div className="h-10 bg-muted/25" />
              <div className="h-40 bg-muted/10" />
            </div>
          </div>
        </div>
      ) : run?.lineCount === 0 ? (
        <div className="m-4 flex flex-col items-center justify-center gap-2 border border-dashed border-border bg-background px-4 py-16 text-center sm:m-6">
          <CheckCircle2 className="size-5 text-emerald-600" aria-hidden />
          <p className="text-sm font-medium text-foreground">
            Nothing to order
          </p>
          <p className="text-xs text-muted-foreground">
            Everything is above its threshold for now.
          </p>
        </div>
      ) : run ? (
        <DigestBoard
          rail={rail}
          selectedKey={supplierKey}
          onSelect={setSupplierKey}
          departmentId={activeDept?.id}
          departmentName={activeDept?.name}
          aisleId={pdfAisleId}
          branchId={run.branchId}
          currency={currency}
          pdfDate={pdfDate}
          branchName={run.branchName}
          qty={qty}
          setQty={setQty}
          busyAction={busyAction}
          pdfBusy={pdfBusy}
          runActive={runActive}
          canWritePo={canWritePo}
          canWritePad={canWritePad}
          onAccept={(ids, mode) => void acceptLines(ids, mode)}
          onDismiss={(id) => void dismiss(id)}
          onSnooze={(id) => void snooze(id)}
          onPdf={(opts) => void downloadGroupPdf(opts)}
        />
      ) : null}

      {canAcceptPending ? (
        <div
          className={cn(
            "sticky bottom-[var(--shell-bottom-inset)] z-20 flex items-center justify-between gap-2 border-t px-3 py-2.5 dark:bg-background xl:hidden",
            HAIRLINE,
            PAPER_BG,
          )}
        >
          <span className="text-[12px] tabular-nums text-muted-foreground">
            {pending.length} pending ·{" "}
            <span className="font-semibold text-[var(--pos-ink,#1c1915)]">
              {formatMoney(pendingValue, currency)}
            </span>
          </span>
          <Button
            type="button"
            size="sm"
            className="h-11 min-w-[9rem] rounded-none px-4 text-[13px] font-semibold"
            disabled={busyAction !== null}
            onClick={() => void acceptLines(pending.map((l) => l.id), "all")}
          >
            {busyAction?.startsWith("accept:all") ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <CheckCircle2 className="size-4" aria-hidden />
            )}
            Accept {pending.length} pending
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function FilterTab({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "shrink-0 border-b-2 px-2 py-1 text-[11.5px] font-semibold leading-tight transition-colors",
        active
          ? "border-[var(--pos-primary,#1D4B3B)] text-[var(--pos-ink,#1c1915)]"
          : "border-transparent text-[color-mix(in_srgb,var(--pos-ink,#1c1915)_55%,transparent)] hover:text-[var(--pos-ink,#1c1915)]",
      )}
    >
      {children}
    </button>
  );
}

function StatusBadge({ status }: { status: RestockRunRecord["status"] }) {
  const label =
    status === "accepted"
      ? "Accepted"
      : status === "partially_accepted"
        ? "Partly accepted"
        : status === "expired"
          ? "Expired"
          : status === "notified"
            ? "Notified"
            : "Ready";
  return (
    <span
      className={cn(
        "inline-flex items-center border px-1.5 py-0.5 text-[10px] font-semibold",
        status === "accepted"
          ? "border-emerald-600/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
          : status === "partially_accepted"
            ? "border-amber-600/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
            : "border-border bg-background text-muted-foreground",
      )}
    >
      {label}
    </span>
  );
}
