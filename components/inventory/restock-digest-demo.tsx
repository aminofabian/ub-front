"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";

import { DigestBoard } from "@/app/(dashboard)/inventory/restock-digest/_components/digest-board";
import {
  deptKey,
  formatDate,
  formatMoney,
  formatQty,
  lineValue,
  matchesAisleFilter,
} from "@/app/(dashboard)/inventory/restock-digest/_lib/digest-format";
import { buildDepartments } from "@/app/(dashboard)/inventory/restock-digest/_lib/group-departments";
import { buildShelfZoneFilters } from "@/app/(dashboard)/inventory/restock-digest/_lib/group-shelf-zones";
import {
  buildSupplierRail,
  firstPendingRailKey,
} from "@/app/(dashboard)/inventory/restock-digest/_lib/group-suppliers";
import type { RestockRunRecord } from "@/lib/api";
import { buildOrderRunDemo } from "@/lib/order-run-demo";
import { cn } from "@/lib/utils";

/** Sample packs on the /dev/order-run fixture; only the digest preview adds them. */
const PACKS: Record<string, { size: number; unit: string }> = {
  "demo-item-amani-0": { size: 12, unit: "crate" },
  "demo-item-amani-1": { size: 12, unit: "crate" },
  "demo-item-amani-2": { size: 6, unit: "tray" },
  "demo-item-rift-0": { size: 6, unit: "bale" },
  "demo-item-rift-1": { size: 6, unit: "bale" },
  "demo-item-rift-2": { size: 6, unit: "bale" },
  "demo-item-rift-3": { size: 6, unit: "bale" },
  "demo-item-umoja-0": { size: 12, unit: "carton" },
  "demo-item-umoja-1": { size: 12, unit: "carton" },
  "demo-item-umoja-2": { size: 6, unit: "pack" },
  "demo-item-tana-0": { size: 10, unit: "crate" },
  "demo-item-tana-1": { size: 12, unit: "tray" },
  "demo-item-tana-2": { size: 12, unit: "crate" },
  "demo-item-gikomba-0": { size: 12, unit: "crate" },
  "demo-item-gikomba-2": { size: 12, unit: "sack" },
  "demo-item-gikomba-3": { size: 10, unit: "sack" },
};

const PACK_UNITS = Object.fromEntries(
  Object.entries(PACKS).map(([itemId, pack]) => [itemId, pack.unit]),
);

function buildPackDemoRun(): RestockRunRecord {
  const base = buildOrderRunDemo();
  return {
    ...base,
    suggestions: base.suggestions.map((s) => ({
      ...s,
      packSize: PACKS[s.itemId]?.size ?? s.packSize ?? null,
    })),
  };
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
        "shrink-0 border-b-2 px-2 py-1 text-[11.5px] font-semibold leading-tight",
        active
          ? "border-[var(--pos-primary,#1D4B3B)] text-[var(--pos-ink,#1c1915)]"
          : "border-transparent text-black/55 hover:text-[var(--pos-ink,#1c1915)]",
      )}
    >
      {children}
    </button>
  );
}

/**
 * Self-contained /dev/restock-digest preview: sample suppliers, packs and
 * costs, the real digest board, no API calls and nothing sent.
 */
export function RestockDigestDemo() {
  const [run, setRun] = useState<RestockRunRecord | null>(null);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [deptFilter, setDeptFilter] = useState<string | null>(null);
  const [aisleFilter, setAisleFilter] = useState<string | null>(null);
  const [note, setNote] = useState("");

  function loadSample() {
    const data = buildPackDemoRun();
    setRun(data);
    setQty(
      Object.fromEntries(
        data.suggestions.map((s) => [s.id, formatQty(s.suggestedQty)]),
      ),
    );
    setDeptFilter(null);
    setAisleFilter(null);
    setSelectedKey(null);
    setNote("");
  }

  useEffect(() => {
    loadSample();
  }, []);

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
    if (rail.length === 0) return;
    if (!selectedKey || !rail.some((item) => item.key === selectedKey)) {
      setSelectedKey(firstPendingRailKey(rail));
    }
  }, [rail, selectedKey]);

  if (!run) return <p className="p-6 text-sm">Opening the sample…</p>;

  const pending = visibleDepartments
    .flatMap((d) => d.lines)
    .filter((s) => s.status === "pending");
  const pendingValue = pending.reduce(
    (sum, s) => sum + lineValue(s, qty),
    0,
  );
  const lineCount = visibleDepartments.reduce(
    (n, d) => n + d.lines.length,
    0,
  );
  const supplierCount = rail.filter(
    (item) =>
      item.kind !== "handled" &&
      item.lines.some((l) => l.status === "pending"),
  ).length;

  return (
    <div
      style={{
        ["--pos-primary" as string]: "#1D4B3B",
        ["--pos-ink" as string]: "#121A16",
        ["--pos-paper" as string]: "#F4F1EA",
      }}
      className="flex min-h-0 flex-col bg-[#F4F1EA] text-[#121A16] xl:h-[100dvh] xl:overflow-hidden"
    >
      <header className="z-20 shrink-0 border-b border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_12%,transparent)]">
        <div className="flex flex-wrap items-start gap-x-3 gap-y-2 px-3 pb-2.5 pt-2 sm:px-4">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center">
            ←
          </div>
          <div className="min-w-0 flex-1 basis-64">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 className="font-[family-name:var(--font-cormorant)] text-[1.95rem] font-medium leading-none tracking-[-0.02em] text-[var(--pos-ink,#1c1915)]">
                Tonight&apos;s list
              </h1>
              <span className="inline-flex items-center border border-border bg-background px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                Notified
              </span>
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] leading-snug tabular-nums text-[color-mix(in_srgb,var(--pos-ink,#1c1915)_58%,transparent)]">
              <span>{run.branchName}</span>
              <span aria-hidden>·</span>
              <span>{formatDate(run.runDate)}</span>
              <span aria-hidden>·</span>
              <span>
                {lineCount === run.lineCount
                  ? `${run.lineCount} lines`
                  : `${lineCount} of ${run.lineCount} lines`}
              </span>
              <span aria-hidden>·</span>
              <span>
                {supplierCount} supplier{supplierCount === 1 ? "" : "s"}
              </span>
              <span aria-hidden>·</span>
              <span className="font-semibold text-[var(--pos-ink,#1c1915)]">
                est.{" "}
                {formatMoney(pending.length > 0 ? pendingValue : run.estTotal, run.currency)}
              </span>
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
            <span className="border border-border bg-[#ddf46b] px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-[#1b2811]">
              Design preview
            </span>
            <button
              type="button"
              className="h-8 border border-border px-2 text-[11px]"
              onClick={loadSample}
            >
              Restart sample
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_12%,transparent)] px-3 py-1.5 sm:px-4">
          <div className="flex min-w-0 max-w-full flex-1 items-center gap-2 overflow-x-auto">
            <span className="shrink-0 text-[10px] font-bold uppercase tracking-[0.14em] text-[color-mix(in_srgb,var(--pos-ink,#1c1915)_58%,transparent)]">
              Department
            </span>
            <div className="flex shrink-0 items-center gap-0.5">
              <FilterTab
                active={deptFilter == null}
                onClick={() => {
                  setDeptFilter(null);
                  setSelectedKey(null);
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
                    setSelectedKey(null);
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
          <label className="flex shrink-0 items-center gap-1.5">
            <span className="shrink-0 text-[10px] font-bold uppercase tracking-[0.14em] text-[color-mix(in_srgb,var(--pos-ink,#1c1915)_58%,transparent)]">
              Shelf zone
            </span>
            <select
              aria-label="Shelf zone"
              className="h-7 max-w-[11rem] border border-black/15 bg-transparent px-1.5 text-[11px]"
              value={aisleFilter ?? ""}
              onChange={(e) => {
                setAisleFilter(e.target.value || null);
                setSelectedKey(null);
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
        </div>
      </header>

      {note ? (
        <p
          role="status"
          className="border-b border-border bg-background px-3 py-2 text-[11.5px] text-muted-foreground sm:px-4"
        >
          {note}
        </p>
      ) : null}

      <DigestBoard
        rail={rail}
        selectedKey={selectedKey}
        onSelect={setSelectedKey}
        branchId={run.branchId}
        currency={run.currency}
        pdfDate={run.runDate}
        branchName={run.branchName}
        qty={qty}
        setQty={setQty}
        busyAction={null}
        pdfBusy={null}
        runActive
        canWritePo
        canWritePad
        packUnitHints={PACK_UNITS}
        onAccept={(ids, mode) =>
          setNote(
            `Design preview — the live page would accept ${ids.length} line${ids.length === 1 ? "" : "s"} (${mode}) in the units stored on the server.`,
          )
        }
        onDismiss={(id) => setNote(`Design preview — dismiss ${id}.`)}
        onSnooze={(id) => setNote(`Design preview — snooze ${id}.`)}
        onPdf={(opts) =>
          setNote(`Design preview — the live page downloads ${opts.filename}.`)
        }
      />
    </div>
  );
}
