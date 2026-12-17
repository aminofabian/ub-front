"use client";

import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronRight,
  Download,
  FileJson,
  FileSpreadsheet,
  FileUp,
  Info,
  Loader2,
  Package,
  Search,
  Tags,
  Truck,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";

import {
  dashboardHintClass,
  dashboardInputClass,
  dashboardSelectClass,
} from "@/components/dashboard-page-ui";
import { FormDrawer } from "@/components/form-drawer";
import { Button } from "@/components/ui/button";
import { useMediaLg } from "@/hooks/use-media-lg";
import type {
  BranchRecord,
  CsvExistingItemAction,
  JsonImportResponse,
} from "@/lib/api";
import { APP_ROUTES } from "@/lib/config";
import { cn } from "@/lib/utils";

import {
  CSV_COLUMNS,
  CSV_KIND_ICONS,
  CSV_TEMPLATES,
  csvSuccessMessage,
  formatBytes,
  IMPORT_SECTIONS,
  isCsvSection,
  isLegacySection,
  jsonSuccessMessage,
  sectionMeta,
  type CsvTemplateKind,
  type ImportKind,
  type ImportSectionId,
} from "./import-shared";

function LiveDot() {
  return (
    <span
      className="inline-block size-1.5 shrink-0 bg-[var(--pos-primary,#0f766e)]"
      aria-hidden
    />
  );
}

const IMPORT_MILESTONE_STEP = 50;

/** A small stockroom cheer every fifty rows, written for the shop floor. */
const IMPORT_MILESTONE_CHEERS: Record<number, string> = {
  50: "First lap done.",
  100: "A hundred, steady and sorted.",
  150: "One-fifty, sailing.",
  200: "Two hundred. What a run.",
  250: "Two-fifty. Tidy work.",
  300: "Three hundred. Looking like a shop.",
  350: "Three-fifty. Nearly the whole list.",
  400: "Four hundred. A proper stock-take.",
  450: "Four-fifty. The finish is close.",
  500: "Five hundred. The shelves are humming.",
};

const IMPORT_CONFETTI = Array.from({ length: 18 }, (_, i) => {
  const angle = (Math.PI * 2 * i) / 18 + ((i % 3) - 1) * 0.12;
  const reach = 24 + (i % 5) * 6;
  return {
    x: Math.round(Math.cos(angle) * reach),
    y: Math.round(Math.sin(angle) * reach - 4),
    rotate: (i % 2 === 0 ? 1 : -1) * (55 + ((i * 29) % 110)),
    delay: (i % 5) * 18,
    width: i % 3 === 0 ? 2 : i % 3 === 1 ? 4 : 3,
    height: i % 3 === 0 ? 5 : i % 3 === 1 ? 2 : 3,
  };
});

const IMPORT_CONFETTI_COLORS = [
  "var(--pos-primary, #0f766e)",
  "#a55237",
  "color-mix(in srgb, var(--pos-primary, #0f766e) 55%, white)",
];

function ImportConfettiBurst() {
  return (
    <span
      className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0"
      aria-hidden
    >
      {IMPORT_CONFETTI.map((piece, i) => (
        <span
          key={i}
          className="import-confetti-piece"
          style={
            {
              width: piece.width,
              height: piece.height,
              backgroundColor:
                IMPORT_CONFETTI_COLORS[i % IMPORT_CONFETTI_COLORS.length],
              "--import-confetti-x": `${piece.x}px`,
              "--import-confetti-y": `${piece.y}px`,
              "--import-confetti-rotate": `${piece.rotate}deg`,
              "--import-confetti-delay": `${piece.delay}ms`,
            } as CSSProperties
          }
        />
      ))}
    </span>
  );
}

function ImportResultCard({
  result,
  successMessage,
  failureMessage,
}: {
  result: JsonImportResponse;
  successMessage: string;
  failureMessage?: string | null;
}) {
  const failed = result.errors.length > 0 || Boolean(failureMessage);
  const warnings = result.warnings ?? [];
  return (
    <div
      role="status"
      className={cn(
        "flex flex-col gap-1 rounded-none border px-4 py-3.5 text-sm leading-relaxed shadow-none",
        failed
          ? "border-destructive/25 bg-destructive/5"
          : "border-emerald-500/20 bg-emerald-500/[0.07] text-emerald-950 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-50",
      )}
    >
      <div className="flex items-start gap-3">
        <span className="relative mt-0.5 inline-flex size-4 shrink-0 items-center justify-center">
          {!failed && !result.dryRun ? <ImportConfettiBurst /> : null}
          {failed ? (
            <AlertCircle
              className="size-4 shrink-0 text-destructive"
              aria-hidden
            />
          ) : warnings.length > 0 ? (
            <AlertTriangle
              className="size-4 shrink-0 text-amber-600 dark:text-amber-400"
              aria-hidden
            />
          ) : (
            <CheckCircle2
              className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden
            />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-foreground">
            {result.dryRun ? "Validation" : "Import"} · {result.rowsParsed}{" "}
            row(s) parsed
            {result.rowsCommitted != null
              ? ` · ${result.rowsCommitted} committed`
              : null}
          </p>
          {result.errors.length > 0 ? (
            <ul className="mt-3 max-h-64 list-inside list-disc space-y-1 overflow-y-auto text-xs text-muted-foreground">
              {result.errors.map((err, i) => (
                <li key={`err-${err.line}-${i}`}>
                  <span className="font-mono text-foreground">
                    Line {err.line}
                  </span>
                  : {err.message}
                </li>
              ))}
            </ul>
          ) : failureMessage ? (
            <p className="mt-2 text-xs leading-relaxed text-destructive">
              {failureMessage}
            </p>
          ) : (
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              {successMessage}
            </p>
          )}
          {warnings.length > 0 ? (
            <div className="mt-3 rounded-none border border-amber-600/25 bg-amber-500/[0.06] px-3 py-2">
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">
                {warnings.length} non-blocking note(s)
              </p>
              <ul className="mt-1 max-h-40 list-inside list-disc space-y-1 overflow-y-auto text-xs text-muted-foreground">
                {warnings.map((w, i) => (
                  <li key={`warn-${w.line}-${i}`}>
                    {w.line > 0 ? (
                      <span className="font-mono text-foreground">
                        Line {w.line}
                      </span>
                    ) : null}
                    {w.line > 0 ? ": " : null}
                    {w.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function FileDropzone({
  file,
  accept,
  hint,
  disabled,
  onSelect,
  icon: Icon,
}: {
  file: File | null;
  accept: string;
  hint: string;
  disabled?: boolean;
  onSelect: (file: File | null) => void;
  icon: LucideIcon;
}) {
  return (
    <label
      className={cn(
        "group relative flex cursor-pointer flex-col items-center justify-center gap-2 rounded-none border-2 border-dashed px-6 py-7 text-center transition-colors duration-150",
        "border-[color-mix(in_srgb,var(--order-ink,#15231f)_22%,transparent)] bg-[color-mix(in_srgb,var(--order-ink,#15231f)_2.5%,white)] hover:border-[var(--pos-primary,#0f766e)]/40",
        "focus-within:border-[var(--pos-primary,#0f766e)]/50 focus-within:ring-2 focus-within:ring-[var(--pos-primary,#0f766e)]/30",
        "has-disabled:cursor-not-allowed has-disabled:opacity-60",
      )}
    >
      <input
        type="file"
        accept={accept}
        disabled={disabled}
        className="sr-only"
        onChange={(e) => onSelect(e.target.files?.[0] ?? null)}
      />
      {file ? (
        <>
          <span className="flex size-10 items-center justify-center rounded-none border border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="size-5" aria-hidden />
          </span>
          <span className="max-w-full truncate text-sm font-semibold text-foreground">
            {file.name}
          </span>
          <span className="text-xs text-muted-foreground">
            {formatBytes(file.size)} · tap to replace
          </span>
        </>
      ) : (
        <>
          <span className="flex size-10 items-center justify-center rounded-none border border-[var(--pos-primary,#0f766e)]/20 bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_10%,white)] text-[var(--pos-primary,#0f766e)] transition-transform duration-150 group-hover:scale-105">
            <Icon className="size-5" aria-hidden />
          </span>
          <span className="text-sm font-semibold text-foreground">
            Drop your file here or browse
          </span>
          <span className="text-xs text-muted-foreground">{hint}</span>
        </>
      )}
    </label>
  );
}

function ImportProgress({
  busy,
  progress,
}: {
  busy: "dry" | "commit";
  progress: { rowsTotal: number | null; rowsProcessed: number } | null;
}) {
  const total = progress?.rowsTotal ?? null;
  const done = Math.max(0, progress?.rowsProcessed ?? 0);
  const pct =
    total != null && total > 0
      ? Math.min(100, Math.round((done / total) * 100))
      : null;
  const validating = busy === "dry";
  const stamp =
    total != null && total > 0
      ? Math.floor(Math.min(done, total) / IMPORT_MILESTONE_STEP) *
        IMPORT_MILESTONE_STEP
      : 0;
  const marks: number[] = [];
  if (total != null) {
    for (
      let mark = IMPORT_MILESTONE_STEP;
      mark < total;
      mark += IMPORT_MILESTONE_STEP
    ) {
      marks.push(mark);
    }
  }
  const markStride = Math.max(1, Math.ceil(marks.length / 9));
  const visibleMarks = marks.filter(
    (_, i) => i % markStride === 0 || i === marks.length - 1,
  );
  const nextStamp =
    total != null && done < total
      ? Math.ceil((done + 1) / IMPORT_MILESTONE_STEP) * IMPORT_MILESTONE_STEP
      : null;
  const nextHint =
    pct == null
      ? "Queued"
      : nextStamp == null
        ? "Last row"
        : nextStamp <= (total ?? 0)
          ? `Next stamp: ${nextStamp.toLocaleString()}`
          : "Final stretch";

  return (
    <div
      role="progressbar"
      aria-label={
        validating ? "CSV validation progress" : "CSV import progress"
      }
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct ?? undefined}
      aria-valuetext={pct != null ? `${pct}% complete` : "queued"}
      className="rounded-none border border-[var(--pos-primary,#0f766e)]/15 bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_4%,white)] px-4 py-4 sm:px-5 sm:py-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1">
          <h3 className="font-heading text-[1.45rem] font-semibold leading-[1.05] tracking-[-0.02em] text-foreground">
            {validating ? "Checking every row" : "Filling your shelves"}
          </h3>
          <p className={cn(dashboardHintClass(), "mt-1 text-[12px]")}>
            {pct == null
              ? "The till is warming up — this starts in a moment."
              : pct >= 100
                ? validating
                  ? "All rows read. One last look over the list."
                  : "All rows in. Closing the ledger."
                : validating
                  ? "A dry run — nothing is saved until you choose Import."
                  : "Every row is finding its place in the catalog."}
          </p>
        </div>
        <p className="flex shrink-0 items-baseline gap-0.5 leading-none text-[var(--pos-primary,#0f766e)]">
          <span className="font-heading text-[2.35rem] font-semibold tabular-nums tracking-[-0.03em]">
            {pct != null ? pct : "—"}
          </span>
          {pct != null ? (
            <span className="font-mono text-[12px]">%</span>
          ) : null}
        </p>
      </div>

      <div className="mt-4 h-2.5 w-full overflow-hidden rounded-none bg-muted">
        <div
          className={cn(
            "import-progress-fill h-full w-full rounded-none bg-[var(--pos-primary,#0f766e)]",
            pct == null && "opacity-0",
          )}
          style={{ transform: `scaleX(${(pct ?? 0) / 100})` }}
          aria-hidden
        />
      </div>
      {visibleMarks.length > 0 && total != null ? (
        <div className="relative mt-1.5 h-3.5" aria-hidden>
          {visibleMarks.map((mark) => (
            <span
              key={mark}
              className={cn(
                "absolute top-0 -translate-x-1/2 font-mono text-[9px] leading-none tabular-nums transition-colors duration-300",
                mark <= done
                  ? "text-[var(--pos-primary,#0f766e)]"
                  : "text-muted-foreground/60",
              )}
              style={{ left: `${(mark / total) * 100}%` }}
            >
              {mark.toLocaleString()}
            </span>
          ))}
        </div>
      ) : null}

      <div className="mt-2 flex items-baseline justify-between gap-3 text-[11px] text-muted-foreground">
        <span className="font-mono tabular-nums">
          {pct != null
            ? `${done.toLocaleString()} of ${total?.toLocaleString()} rows`
            : "Queued — counting soon"}
        </span>
        <span>{nextHint}</span>
      </div>

      <div className="mt-3 flex min-h-[2.75rem] items-center" aria-live="polite">
        {stamp >= IMPORT_MILESTONE_STEP ? (
          <div key={stamp} className="flex min-w-0 items-center gap-2.5">
            <span className="relative inline-flex shrink-0 items-center justify-center">
              <ImportConfettiBurst />
              <span className="import-milestone-stamp inline-flex h-9 min-w-9 items-center justify-center px-1.5 font-heading text-[1.05rem] font-semibold leading-none tabular-nums">
                {stamp.toLocaleString()}
              </span>
            </span>
            <p className="min-w-0 text-[11px] leading-snug text-muted-foreground">
              <span className="font-semibold text-foreground">
                {stamp.toLocaleString()} rows {validating ? "checked" : "in"}.
              </span>{" "}
              {IMPORT_MILESTONE_CHEERS[stamp] ??
                "Still counting — every row gets its place."}
            </p>
          </div>
        ) : (
          <p className={cn(dashboardHintClass(), "text-[11px]")}>
            {total != null && total < IMPORT_MILESTONE_STEP
              ? "A short list — straight through."
              : "First stamp lands at 50 rows."}
          </p>
        )}
      </div>
    </div>
  );
}

function resultChip(result: JsonImportResponse | null, label: string) {
  if (!result) return null;
  const failed = result.errors.length > 0;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 border px-1.5 py-0.5 text-[10px] font-semibold",
        failed
          ? "border-destructive/30 bg-destructive/5 text-destructive"
          : "border-emerald-600/25 bg-emerald-500/10 text-emerald-800",
      )}
    >
      {label}: {result.dryRun ? "validated" : "imported"}{" "}
      {result.rowsParsed} row
      {result.rowsParsed === 1 ? "" : "s"}
    </span>
  );
}

function ImportContextBanner({
  csvBusy,
  busy,
  csvResult,
  result,
  csvFile,
  file,
}: {
  csvBusy: "dry" | "commit" | null;
  busy: "dry" | "commit" | null;
  csvResult: JsonImportResponse | null;
  result: JsonImportResponse | null;
  csvFile: File | null;
  file: File | null;
}) {
  const anyBusy = csvBusy != null || busy != null;
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1.5 border bg-white px-2.5 py-1.5 sm:px-3",
        "border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)]",
      )}
    >
      <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-foreground">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <LiveDot />
          Data import
        </span>
        <span className={dashboardHintClass()}>
          CSV {csvFile ? "ready" : "idle"} · Legacy {file ? "ready" : "idle"}
        </span>
        {anyBusy ? (
          <span className="font-medium text-[#0f766e]">
            · {csvBusy === "dry" || busy === "dry" ? "validating" : "importing"}
            …
          </span>
        ) : null}
        {resultChip(csvResult, "CSV")}
        {resultChip(result, "JSON")}
      </p>
      <span className={cn(dashboardHintClass(), "hidden sm:inline")}>
        Validate first — then import from the panel.
      </span>
    </div>
  );
}

function ImportPulse({
  csvFile,
  file,
  onSelectSection,
  className,
}: {
  csvFile: File | null;
  file: File | null;
  onSelectSection: (id: ImportSectionId) => void;
  className?: string;
}) {
  const steps = [
    {
      icon: FileSpreadsheet,
      title: "Pick a file",
      caption: "Excel or CSV, with its header row.",
    },
    {
      icon: CheckCircle2,
      title: "Validate every row",
      caption: "See what needs a second look.",
    },
    {
      icon: Package,
      title: "Watch the shelves fill",
      caption: "Every 50 rows earns a stamp.",
    },
  ];

  return (
    <div
      className={cn(
        "flex h-full min-h-0 flex-col justify-between overflow-hidden bg-[color-mix(in_srgb,var(--order-ink,#15231f)_2%,#faf8f4)]",
        className,
      )}
    >
      <div className="max-w-xl px-5 pt-6 sm:px-7 sm:pt-8">
        <h2 className="font-heading text-[2.2rem] font-semibold leading-[0.98] tracking-[-0.02em] text-foreground sm:text-[2.6rem]">
          Give the list a place to land.
        </h2>
        <p
          className={cn(
            dashboardHintClass(),
            "mt-3 max-w-md text-[13px] leading-relaxed",
          )}
        >
          Bring your stock list. We will check every row, then put it on the
          shelf. Nothing is saved until you press Import.
        </p>
      </div>

      <ol className="my-4 grid gap-2 px-5 sm:grid-cols-3 sm:px-7">
        {steps.map((step, i) => {
          const Icon = step.icon;
          return (
            <li
              key={step.title}
              className="import-step-in border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white p-3"
              style={{ animationDelay: `${90 * i}ms` }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex size-7 items-center justify-center border border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_7%,white)] text-[var(--pos-primary,#0f766e)]">
                  <Icon className="size-3.5" aria-hidden />
                </span>
                <span
                  className="font-mono text-[10px] tabular-nums text-muted-foreground"
                  aria-hidden
                >
                  0{i + 1}
                </span>
              </div>
              <p className="mt-2 text-[12px] font-semibold tracking-tight text-foreground">
                {step.title}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                {step.caption}
              </p>
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center gap-2 px-5 pb-5 sm:px-7 sm:pb-6">
        <Button
          type="button"
          size="lg"
          className="shadow-none"
          onClick={() => onSelectSection("csv-items")}
        >
          <Package className="size-4" aria-hidden />
          Start with products
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="lg"
          className="shadow-none"
          onClick={() => onSelectSection("templates")}
        >
          <Download className="size-4" aria-hidden />
          Need a blank template?
        </Button>
        {csvFile || file ? (
          <span className="ml-auto max-w-full truncate text-[11px] text-muted-foreground">
            On the counter:{" "}
            <span className="font-medium text-foreground">
              {csvFile?.name ?? file?.name}
            </span>
          </span>
        ) : null}
      </div>
    </div>
  );
}

function CsvColumnNote({ csvKind }: { csvKind: CsvTemplateKind }) {
  const csvKindLabel =
    CSV_TEMPLATES.find((t) => t.kind === csvKind)?.label ?? csvKind;
  return (
    <div>
      <p className={cn(dashboardHintClass(), "mb-1.5")}>
        Columns expected for{" "}
        <span className="font-semibold text-foreground">{csvKindLabel}</span>
        {csvKind === "items" ? (
          <>
            {" "}
            — only <code className="rounded-none bg-muted px-1">sku</code> and{" "}
            <code className="rounded-none bg-muted px-1">name</code> are
            required; leave the rest blank or omit them. Optional{" "}
            <code className="rounded-none bg-muted px-1">supplier_name</code> /{" "}
            <code className="rounded-none bg-muted px-1">supplier_code</code>{" "}
            link the item to an existing supplier (matched by exact code, then
            exact name); unmatched values are reported as notes. Optional{" "}
            <code className="rounded-none bg-muted px-1">image_url</code> sets
            the product image. An Excel file (.xlsx) uses the same columns.{" "}
            <code className="rounded-none bg-muted px-1">unit_type_key</code> is
            read as the unit. A type the shop does not have yet, such as{" "}
            <code className="rounded-none bg-muted px-1">standard</code>, is
            created during import.
          </>
        ) : null}
        :
      </p>
      <div className="flex flex-wrap gap-1.5">
        {CSV_COLUMNS[csvKind].map((col) => (
          <code
            key={col}
            className="rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] bg-[color-mix(in_srgb,var(--order-ink,#15231f)_3%,white)] px-1.5 py-0.5 font-mono text-[11px] text-foreground"
          >
            {col}
          </code>
        ))}
      </div>
    </div>
  );
}

function LegacyHint({ importKind }: { importKind: ImportKind }) {
  if (importKind === "products") {
    return (
      <p className={dashboardHintClass()}>
        Pulls shelf price, buying/cost, and stock from the product export when
        present (
        <code className="rounded-none bg-muted px-1">current_sell_price</code> /{" "}
        <code className="rounded-none bg-muted px-1">selling_price</code>,{" "}
        <code className="rounded-none bg-muted px-1">buying_price</code> /{" "}
        <code className="rounded-none bg-muted px-1">cost_price</code>,{" "}
        <code className="rounded-none bg-muted px-1">current_stock</code> /{" "}
        <code className="rounded-none bg-muted px-1">quantity</code>). Branch is
        required for stock &gt; 0 (defaults to the first branch if left blank).
        Re-importing the same file updates prices on existing SKUs; opening
        stock is only posted when on-hand is still zero. Opening unit cost uses
        the buying price when available.
      </p>
    );
  }
  if (importKind === "suppliers") {
    return (
      <p className={dashboardHintClass()}>
        Each row needs a display name:{" "}
        <code className="rounded-none bg-muted px-1">name</code>,{" "}
        <code className="rounded-none bg-muted px-1">company_name</code>, nested{" "}
        <code className="rounded-none bg-muted px-1">supplier.name</code>, or
        fallback <code className="rounded-none bg-muted px-1">code</code>.
        Optional <code className="rounded-none bg-muted px-1">id</code> from the
        export (UUID) is stored to map buying prices. Supported wrappers:
        top-level array or{" "}
        <code className="rounded-none bg-muted px-1">suppliers</code> /{" "}
        <code className="rounded-none bg-muted px-1">vendors</code> /{" "}
        <code className="rounded-none bg-muted px-1">data</code> /{" "}
        <code className="rounded-none bg-muted px-1">results</code> arrays.
        Duplicate <em>legacy ids</em> are dropped (first wins); duplicate{" "}
        <em>display names</em> get a short suffix so each row can be imported
        and mapped.
      </p>
    );
  }
  if (importKind === "buying_prices") {
    return (
      <p className={dashboardHintClass()}>
        Each row matches the legacy export:{" "}
        <code className="rounded-none bg-muted px-1">item_id</code> or{" "}
        <code className="rounded-none bg-muted px-1">product_id</code> (UUID —
        same values as your product export’s id; Palmart matches by item id,
        stored legacy id, SKU{" "}
        <code className="rounded-none bg-muted px-1">IMP-{"<uuid>"}</code> when
        the product had no code, or optional{" "}
        <code className="rounded-none bg-muted px-1">product_code</code> /{" "}
        <code className="rounded-none bg-muted px-1">barcode</code>),{" "}
        <code className="rounded-none bg-muted px-1">supplier_id</code> (UUID or
        supplier code; if the UUID is not in Palmart, cost is attached to
        SYS-UNASSIGNED and the note records the original id), optional{" "}
        <code className="rounded-none bg-muted px-1">price</code> (number,
        stored as unit cost; alias{" "}
        <code className="rounded-none bg-muted px-1">unit_cost</code>),{" "}
        <code className="rounded-none bg-muted px-1">effective_from</code> (unix
        timestamp), optional{" "}
        <code className="rounded-none bg-muted px-1">notes</code>. Export-only
        fields are not applied:{" "}
        <code className="rounded-none bg-muted px-1">id</code>,{" "}
        <code className="rounded-none bg-muted px-1">set_by</code>,{" "}
        <code className="rounded-none bg-muted px-1">created_at</code> — the
        signed-in user is stored as setter and{" "}
        <code className="rounded-none bg-muted px-1">created_at</code> is the
        server import time. CamelCase keys are OK.
      </p>
    );
  }
  return (
    <p className={dashboardHintClass()}>
      Each row: <code className="rounded-none bg-muted px-1">item_id</code>,{" "}
      <code className="rounded-none bg-muted px-1">price</code>,{" "}
      <code className="rounded-none bg-muted px-1">effective_from</code> (unix).
      Optional <code className="rounded-none bg-muted px-1">branch_id</code> for
      branch-specific list prices; omit for business-wide sell price. Ignored
      export fields: <code className="rounded-none bg-muted px-1">id</code>,{" "}
      <code className="rounded-none bg-muted px-1">supplier_id</code>,{" "}
      <code className="rounded-none bg-muted px-1">set_by</code>,{" "}
      <code className="rounded-none bg-muted px-1">created_at</code>.
    </p>
  );
}

function ImportFocus({
  sectionId,
  csvKind,
  importKind,
  csvBusy,
  csvProgress,
  csvResult,
  csvFailure,
  busy,
  result,
  className,
}: {
  sectionId: ImportSectionId;
  csvKind: CsvTemplateKind;
  importKind: ImportKind;
  csvBusy: "dry" | "commit" | null;
  csvProgress: { rowsTotal: number | null; rowsProcessed: number } | null;
  csvResult: JsonImportResponse | null;
  csvFailure: string | null;
  busy: "dry" | "commit" | null;
  result: JsonImportResponse | null;
  className?: string;
}) {
  const meta = sectionMeta(sectionId);
  const Icon = meta.icon;
  const csv = isCsvSection(sectionId);
  const legacy = isLegacySection(sectionId);

  return (
    <div
      className={cn(
        "flex h-full min-h-0 flex-col justify-between overflow-y-auto overscroll-contain bg-[color-mix(in_srgb,var(--order-ink,#15231f)_2%,#faf8f4)] px-5 py-6",
        className,
      )}
    >
      <div className="max-w-md space-y-3">
        <span className="inline-flex items-center gap-1.5 rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
          <Icon className="size-3" aria-hidden />
          {meta.label}
        </span>
        <h2
          className="text-[1.65rem] font-semibold leading-none tracking-[-0.03em] text-foreground"
          style={{ fontFamily: "var(--font-heading)" }}
        >
          {meta.label}
        </h2>
        <p className={cn(dashboardHintClass(), "text-[13px] leading-relaxed")}>
          {meta.hint}
        </p>

        {csv ? (
          <div className="rounded-none border border-[color-mix(in_srgb,var(--pos-primary,#0f766e)_25%,transparent)] bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_6%,white)] px-3 py-2">
            <p className="text-[12px] font-semibold text-foreground">
              {CSV_COLUMNS[csvKind].length} columns expected
            </p>
            <p className={cn(dashboardHintClass(), "mt-1")}>
              Keep the header row. Column order can differ. Validate before import.
            </p>
            <div className="mt-2 flex flex-wrap gap-1">
              {CSV_COLUMNS[csvKind].slice(0, 8).map((col) => (
                <code
                  key={col}
                  className="rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-1 py-0.5 font-mono text-[10px]"
                >
                  {col}
                </code>
              ))}
              {CSV_COLUMNS[csvKind].length > 8 ? (
                <span className="text-[10px] text-muted-foreground">
                  +{CSV_COLUMNS[csvKind].length - 8} more
                </span>
              ) : null}
            </div>
          </div>
        ) : null}

        {legacy && importKind === "products" ? (
          <p className="rounded-none border border-[color-mix(in_srgb,var(--pos-primary,#0f766e)_25%,transparent)] bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_6%,white)] px-3 py-2 text-[12px] text-foreground">
            Pick a branch for opening stock in the panel when the export
            includes on-hand quantity.
          </p>
        ) : null}

        {sectionId === "templates" ? (
          <p className="rounded-none border border-[color-mix(in_srgb,var(--pos-primary,#0f766e)_25%,transparent)] bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_6%,white)] px-3 py-2 text-[12px] text-foreground">
            Three blank CSVs — items, suppliers, opening stock — pre-mapped to
            import columns.
          </p>
        ) : null}

        {sectionId === "export" ? (
          <p className="rounded-none border border-[color-mix(in_srgb,var(--pos-primary,#0f766e)_25%,transparent)] bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_6%,white)] px-3 py-2 text-[12px] text-foreground">
            Live catalog export uses the same columns as templates — edit and
            re-upload.
          </p>
        ) : null}

        {sectionId === "howto" ? (
          <p className="rounded-none border border-[color-mix(in_srgb,var(--pos-primary,#0f766e)_25%,transparent)] bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_6%,white)] px-3 py-2 text-[12px] text-foreground">
            Export → Excel → validate → import. Large files keep running as a
            background job.
          </p>
        ) : null}

        {csv && csvBusy != null && !csvResult ? (
          <ImportProgress busy={csvBusy} progress={csvProgress} />
        ) : null}
        {csv && csvResult ? (
          <ImportResultCard
            result={csvResult}
            successMessage={csvSuccessMessage(csvKind)}
            failureMessage={csvFailure}
          />
        ) : null}
        {legacy && result ? (
          <ImportResultCard
            result={result}
            successMessage={jsonSuccessMessage(importKind)}
          />
        ) : null}
        {legacy && busy != null && !result ? (
          <p className={cn(dashboardHintClass(), "flex items-center gap-1.5")}>
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
            {busy === "dry" ? "Validating JSON…" : "Importing JSON…"}
          </p>
        ) : null}
      </div>
      <p
        className={cn(dashboardHintClass(), "flex items-center gap-1.5 text-[11px]")}
      >
        <LiveDot />
        {csv || legacy
          ? "Actions live in the panel → Validate, then Import"
          : "Use the panel for downloads and steps"}
      </p>
    </div>
  );
}

function DownloadRows({
  mode,
  busyKind,
  error,
  disabled,
  onDownload,
}: {
  mode: "template" | "export";
  busyKind: CsvTemplateKind | null;
  error: string | null;
  disabled: boolean;
  onDownload: (kind: CsvTemplateKind) => void;
}) {
  return (
    <div className="space-y-2">
      {CSV_TEMPLATES.map((t) => {
        const Icon = CSV_KIND_ICONS[t.kind];
        const rowBusy = busyKind === t.kind;
        return (
          <div
            key={`${mode}-${t.kind}`}
            className="flex items-center gap-3 rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] bg-white p-3"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-[color-mix(in_srgb,var(--order-ink,#15231f)_3%,white)] text-muted-foreground">
              <Icon className="size-4" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight text-foreground">
                {t.label}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                {CSV_COLUMNS[t.kind].length} columns ·{" "}
                {mode === "template" ? t.hint : "live catalog"}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              disabled={disabled}
              aria-label={
                mode === "template"
                  ? `Download ${t.label} template`
                  : `Export ${t.label} CSV`
              }
              onClick={() => onDownload(t.kind)}
            >
              {rowBusy ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                <Download aria-hidden />
              )}
            </Button>
          </div>
        );
      })}
      {error ? (
        <p className="flex items-start gap-1.5 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      ) : null}
    </div>
  );
}

function sectionStatus(
  id: ImportSectionId,
  csvKind: CsvTemplateKind,
  importKind: ImportKind,
  csvFile: File | null,
  file: File | null,
  csvBusy: "dry" | "commit" | null,
  busy: "dry" | "commit" | null,
  csvResult: JsonImportResponse | null,
  result: JsonImportResponse | null,
): string {
  if (id === "templates") return "3 blank CSVs";
  if (id === "export") return "Live catalog download";
  if (id === "howto") return "4-step round-trip";
  if (isCsvSection(id)) {
    const kind = id === "csv-items" ? "items" : id === "csv-suppliers" ? "suppliers" : "opening-stock";
    if (csvKind === kind && csvBusy) {
      return csvBusy === "dry" ? "Validating…" : "Importing…";
    }
    if (csvKind === kind && csvResult) {
      return csvResult.errors.length
        ? `${csvResult.errors.length} error(s)`
        : `${csvResult.rowsParsed} row(s)`;
    }
    if (csvKind === kind && csvFile) return csvFile.name;
    return `${CSV_COLUMNS[kind].length} columns`;
  }
  if (isLegacySection(id)) {
    const kind =
      id === "legacy-products"
        ? "products"
        : id === "legacy-suppliers"
          ? "suppliers"
          : id === "legacy-buying"
            ? "buying_prices"
            : "selling_prices";
    if (importKind === kind && busy) {
      return busy === "dry" ? "Validating…" : "Importing…";
    }
    if (importKind === kind && result) {
      return result.errors.length
        ? `${result.errors.length} error(s)`
        : `${result.rowsParsed} row(s)`;
    }
    if (importKind === kind && file) return file.name;
    return "JSON export";
  }
  return "";
}

export type ImportTheatreProps = {
  activeSectionId: ImportSectionId | null;
  onActiveSectionChange: (id: ImportSectionId | null) => void;
  csvKind: CsvTemplateKind;
  importKind: ImportKind;
  csvFile: File | null;
  onCsvFileChange: (file: File | null) => void;
  file: File | null;
  onFileChange: (file: File | null) => void;
  branchForStock: string;
  onBranchForStockChange: (id: string) => void;
  branchId: string;
  branches: BranchRecord[];
  branchesLoading: boolean;
  csvBusy: "dry" | "commit" | null;
  busy: "dry" | "commit" | null;
  csvProgress: { rowsTotal: number | null; rowsProcessed: number } | null;
  csvResult: JsonImportResponse | null;
  csvFailure: string | null;
  csvOnExisting: CsvExistingItemAction;
  onCsvOnExistingChange: (value: CsvExistingItemAction) => void;
  result: JsonImportResponse | null;
  onRunCsv: (dryRun: boolean) => void;
  onRunLegacy: (dryRun: boolean) => void;
  templateBusy: CsvTemplateKind | null;
  templateError: string | null;
  onDownloadTemplate: (kind: CsvTemplateKind) => void;
  exportBusy: CsvTemplateKind | null;
  exportError: string | null;
  onDownloadExport: (kind: CsvTemplateKind) => void;
};

export function ImportTheatre({
  activeSectionId,
  onActiveSectionChange,
  csvKind,
  importKind,
  csvFile,
  onCsvFileChange,
  file,
  onFileChange,
  branchForStock,
  onBranchForStockChange,
  branchId,
  branches,
  branchesLoading,
  csvBusy,
  busy,
  csvProgress,
  csvResult,
  csvFailure,
  csvOnExisting,
  onCsvOnExistingChange,
  result,
  onRunCsv,
  onRunLegacy,
  templateBusy,
  templateError,
  onDownloadTemplate,
  exportBusy,
  exportError,
  onDownloadExport,
}: ImportTheatreProps) {
  const isLg = useMediaLg();
  const [dockRoot, setDockRoot] = useState<HTMLDivElement | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [query, setQuery] = useState("");

  const filteredSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return IMPORT_SECTIONS;
    return IMPORT_SECTIONS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.hint.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q),
    );
  }, [query]);

  const selectSection = (id: ImportSectionId) => {
    onActiveSectionChange(id);
    if (!isLg) setMobileDrawerOpen(true);
  };

  const clearSection = () => {
    onActiveSectionChange(null);
    setMobileDrawerOpen(false);
  };

  const activeMeta = activeSectionId ? sectionMeta(activeSectionId) : null;
  const drawerOpen = !!activeSectionId && (isLg || mobileDrawerOpen);

  useEffect(() => {
    if (activeSectionId && !isLg) {
      setMobileDrawerOpen(true);
    }
  }, [activeSectionId, isLg]);

  const roster = (opts?: { fill?: boolean; denser?: boolean }) => {
    const fill = opts?.fill ?? false;
    const denser = opts?.denser ?? false;

    return (
      <div
        className={cn(
          "flex min-h-0 flex-col",
          fill ? "h-full bg-transparent" : "bg-white",
        )}
      >
        <div
          className={cn(
            "shrink-0 space-y-2 border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] px-2.5 py-2 sm:px-3",
            fill ? "bg-transparent" : "sticky top-0 z-[1] bg-white",
          )}
        >
          <label className="relative block min-w-0">
            <Search
              className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              className={cn(
                dashboardInputClass(),
                "h-9 pl-7 text-[13px] lg:h-8 lg:text-[12px]",
              )}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search import…"
              aria-label="Search import sections"
            />
          </label>
          <p className={cn(dashboardHintClass(), "tabular-nums")}>
            {filteredSections.length} section
            {filteredSections.length === 1 ? "" : "s"}
            {csvBusy || busy ? (
              <span className="text-[#0f766e]"> · busy</span>
            ) : null}
          </p>
        </div>

        <div
          className={cn(
            "min-h-0",
            fill ? "flex-1 overflow-y-auto overscroll-contain" : null,
          )}
        >
          {filteredSections.length === 0 ? (
            <p className={cn(dashboardHintClass(), "px-3 py-8 text-center")}>
              No sections match “{query.trim()}”.
            </p>
          ) : (
            <ul className="divide-y divide-[color-mix(in_srgb,var(--order-ink,#15231f)_8%,transparent)]">
              {filteredSections.map((item) => {
                const active = activeSectionId === item.id;
                const Icon = item.icon;
                const status = sectionStatus(
                  item.id,
                  csvKind,
                  importKind,
                  csvFile,
                  file,
                  csvBusy,
                  busy,
                  csvResult,
                  result,
                );
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => selectSection(item.id)}
                      className={cn(
                        "relative flex w-full items-start gap-2.5 text-left transition-colors",
                        denser
                          ? "px-2.5 py-2 sm:px-3"
                          : "min-h-[3.25rem] px-3 py-3",
                        active
                          ? "bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_8%,white)]"
                          : "active:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_4%,white)] hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_2.5%,white)]",
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 grid size-7 shrink-0 place-items-center border",
                          active
                            ? "border-[var(--pos-primary,#0f766e)] bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_12%,white)] text-[var(--pos-primary,#0f766e)]"
                            : "border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] text-muted-foreground",
                        )}
                        aria-hidden
                      >
                        <Icon className="size-3.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p
                          className={cn(
                            "truncate font-semibold tracking-[-0.015em] text-foreground",
                            denser ? "text-[12.5px]" : "text-[14px]",
                          )}
                        >
                          {item.label}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-muted-foreground">
                          {status}
                        </p>
                      </div>
                      {!denser ? (
                        <ChevronRight
                          className="mt-1 size-4 shrink-0 text-muted-foreground/70"
                          aria-hidden
                        />
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    );
  };

  const room = activeSectionId ? (
    <ImportFocus
      sectionId={activeSectionId}
      csvKind={csvKind}
      importKind={importKind}
      csvBusy={csvBusy}
      csvProgress={csvProgress}
      csvResult={csvResult}
      csvFailure={csvFailure}
      busy={busy}
      result={result}
      className="h-full min-h-0"
    />
  ) : (
    <ImportPulse
      csvFile={csvFile}
      file={file}
      onSelectSection={selectSection}
      className="h-full min-h-0"
    />
  );

  const relatedLinks: { href: string; label: string; icon: LucideIcon }[] = [
    { href: APP_ROUTES.business, label: "Business", icon: Building2 },
    { href: APP_ROUTES.products, label: "Products", icon: Package },
    { href: APP_ROUTES.suppliers, label: "Suppliers", icon: Truck },
    { href: APP_ROUTES.pricing, label: "Pricing", icon: Tags },
  ];

  const inspect = activeSectionId ? null : (
    <div className="flex h-full flex-col justify-between bg-white px-4 py-6">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          Dossier
        </p>
        <h3
          className="mt-2 text-[1.35rem] font-semibold leading-none tracking-[-0.03em]"
          style={{ fontFamily: "var(--font-heading)" }}
        >
          Pick a section
        </h3>
        <p className={cn(dashboardHintClass(), "mt-3 max-w-[16rem]")}>
          Validate first to catch row errors, then import. CSV jobs run in the
          background with live progress.
        </p>
        <div className="mt-4 flex flex-col gap-1.5">
          {relatedLinks.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="inline-flex items-center gap-2 border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-[color-mix(in_srgb,var(--order-ink,#15231f)_2%,#faf8f4)] px-2.5 py-2 text-[12px] font-semibold text-foreground transition-colors hover:border-[var(--pos-primary,#0f766e)]"
            >
              <Icon className="size-3.5 text-muted-foreground" aria-hidden />
              {label}
            </Link>
          ))}
        </div>
      </div>
      <p className={cn(dashboardHintClass(), "flex items-center gap-1.5")}>
        <Info className="size-3.5 shrink-0" aria-hidden />
        Tip: always dry-run before a live import
      </p>
    </div>
  );

  let drawerBody: ReactNode = null;
  if (activeSectionId && isCsvSection(activeSectionId)) {
    drawerBody = (
      <div className="space-y-5">
        <FileDropzone
          file={csvFile}
          accept=".csv,text/csv,.xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
          hint=".csv or Excel (.xlsx) — keep the header row"
          disabled={csvBusy != null}
          onSelect={(f) => onCsvFileChange(f)}
          icon={FileUp}
        />
        <CsvColumnNote csvKind={csvKind} />
        {csvKind === "items" ? (
          <div className="space-y-1.5">
            <label
              htmlFor="csv-on-existing"
              className="text-xs font-semibold text-foreground"
            >
              When the SKU already exists
            </label>
            <select
              id="csv-on-existing"
              value={csvOnExisting}
              onChange={(e) =>
                onCsvOnExistingChange(e.target.value as CsvExistingItemAction)
              }
              disabled={csvBusy != null}
              className={cn(
                dashboardSelectClass(),
                "w-full text-[13px] lg:text-[12px]",
              )}
            >
              <option value="fail">Reject the row (default)</option>
              <option value="replace">Update the existing item</option>
              <option value="skip">Skip the row</option>
              <option value="new_sku">
                Import as a new item (adjust SKU)
              </option>
            </select>
            <p className={cn(dashboardHintClass(), "text-[11px]")}>
              Update fills the existing item from non-blank cells and only posts
              on-hand while its stock is zero. New item suffixes a colliding
              SKU with -2, -3 … and drops a conflicting barcode.
            </p>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="lg"
            className="shadow-none"
            disabled={!csvFile || csvBusy != null}
            onClick={() => onRunCsv(true)}
          >
            {csvBusy === "dry" ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Validating…
              </>
            ) : (
              <>
                <CheckCircle2 className="size-4" aria-hidden />
                Validate only
              </>
            )}
          </Button>
          <Button
            type="button"
            size="lg"
            className="shadow-none"
            disabled={!csvFile || csvBusy != null}
            onClick={() => onRunCsv(false)}
          >
            {csvBusy === "commit" ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Importing…
              </>
            ) : (
              <>
                <FileUp className="size-4" aria-hidden />
                Import
              </>
            )}
          </Button>
          {csvFile && csvBusy == null ? (
            <span className="text-xs text-muted-foreground">
              Ready:{" "}
              <span className="font-medium text-foreground">{csvFile.name}</span>
            </span>
          ) : null}
        </div>
        {csvBusy != null && !csvResult ? (
          <div className="lg:hidden">
            <ImportProgress busy={csvBusy} progress={csvProgress} />
          </div>
        ) : null}
        {csvResult ? (
          <div className="lg:hidden">
            <ImportResultCard
              result={csvResult}
              successMessage={csvSuccessMessage(csvKind)}
              failureMessage={csvFailure}
            />
          </div>
        ) : null}
      </div>
    );
  } else if (activeSectionId && isLegacySection(activeSectionId)) {
    drawerBody = (
      <div className="space-y-5">
        <FileDropzone
          file={file}
          accept=".json,application/json"
          hint=".json — array or wrapped under products / suppliers / prices keys"
          disabled={busy != null}
          onSelect={(f) => onFileChange(f)}
          icon={FileJson}
        />
        {importKind === "products" ? (
          <label className="flex flex-col gap-2">
            <span className="text-sm font-semibold text-foreground">
              Branch for opening stock
            </span>
            <select
              className={dashboardSelectClass(busy != null || branchesLoading)}
              disabled={busy != null || branchesLoading}
              value={branchForStock || branchId || ""}
              onChange={(e) => onBranchForStockChange(e.target.value)}
            >
              <option value="">Use workspace default branch</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <LegacyHint importKind={importKind} />
          </label>
        ) : (
          <LegacyHint importKind={importKind} />
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="lg"
            className="shadow-none"
            disabled={!file || busy != null}
            onClick={() => onRunLegacy(true)}
          >
            {busy === "dry" ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Validating…
              </>
            ) : (
              <>
                <CheckCircle2 className="size-4" aria-hidden />
                Validate only
              </>
            )}
          </Button>
          <Button
            type="button"
            size="lg"
            className="shadow-none"
            disabled={!file || busy != null}
            onClick={() => onRunLegacy(false)}
          >
            {busy === "commit" ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Importing…
              </>
            ) : (
              <>
                <FileUp className="size-4" aria-hidden />
                Import
              </>
            )}
          </Button>
        </div>
        {result ? (
          <div className="lg:hidden">
            <ImportResultCard
              result={result}
              successMessage={jsonSuccessMessage(importKind)}
            />
          </div>
        ) : null}
      </div>
    );
  } else if (activeSectionId === "templates") {
    drawerBody = (
      <div className="space-y-3">
        <p className={dashboardHintClass()}>
          Pre-mapped to the columns we import.
        </p>
        <DownloadRows
          mode="template"
          busyKind={templateBusy}
          error={templateError}
          disabled={templateBusy != null}
          onDownload={onDownloadTemplate}
        />
      </div>
    );
  } else if (activeSectionId === "export") {
    drawerBody = (
      <div className="space-y-3">
        <p className={dashboardHintClass()}>
          Same columns as the templates — edit and re-upload. Extra item columns
          (prices, on-hand, category) are optional on import.
        </p>
        <DownloadRows
          mode="export"
          busyKind={exportBusy}
          error={exportError}
          disabled={exportBusy != null}
          onDownload={onDownloadExport}
        />
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Items import creates new rows by default. On the items import, choose
          Update the existing item or Import as a new item (adjust SKU) to
          re-upload rows whose SKU is already in the catalog. Supplier names
          still have to be unique. Opening stock posts additional quantity (it
          does not replace on-hand).
        </p>
      </div>
    );
  } else if (activeSectionId === "howto") {
    drawerBody = (
      <div className="space-y-5">
        <ol className="space-y-3.5">
          {[
            [
              "Export or download a template",
              "Start from live data or an empty pre-mapped file.",
            ],
            [
              "Edit in Excel",
              "Keep the header row. Upload the Excel file, or save as .csv.",
            ],
            [
              "Upload & validate",
              "A dry run checks every row and reports line-level errors.",
            ],
            [
              "Import & track",
              "Rows are committed in the background — watch the progress bar.",
            ],
          ].map(([title, desc], i) => (
            <li key={title} className="flex gap-3">
              <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] bg-[color-mix(in_srgb,var(--order-ink,#15231f)_3%,white)] text-[11px] font-bold text-foreground">
                {i + 1}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold leading-tight text-foreground">
                  {title}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  {desc}
                </p>
              </div>
            </li>
          ))}
        </ol>
        <div className="rounded-none border border-[var(--pos-primary,#0f766e)]/15 bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_4%,white)] p-4">
          <div className="flex items-start gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-none bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_10%,white)] text-[var(--pos-primary,#0f766e)]">
              <Info className="size-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold tracking-tight text-foreground">
                Large imports run in the background
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Files with hundreds or thousands of rows are processed as a job
                on our side. You can leave this page while it runs — progress
                updates here every few seconds.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-col gap-1.5">
      <ImportContextBanner
        csvBusy={csvBusy}
        busy={busy}
        csvResult={csvResult}
        result={result}
        csvFile={csvFile}
        file={file}
      />

      <div
        className={cn(
          "hidden h-[min(80dvh,52rem)] overflow-hidden border border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] lg:grid",
          "bg-[color-mix(in_srgb,var(--order-ink,#15231f)_4.5%,#f3eee6)]",
          "lg:grid-cols-[minmax(15.5rem,17.5rem)_minmax(0,1fr)_minmax(20rem,23.5rem)]",
        )}
      >
        <div className="flex h-full min-h-0 flex-col border-r border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-[color-mix(in_srgb,var(--order-ink,#15231f)_2%,#faf8f4)]">
          {roster({ fill: true, denser: true })}
        </div>
        <div className="relative flex h-full min-h-0 flex-col overflow-hidden">
          <p
            className="pointer-events-none absolute bottom-3 left-4 z-[1] text-[10px] font-semibold uppercase tracking-[0.16em] text-[color-mix(in_srgb,var(--order-ink,#15231f)_38%,transparent)]"
            aria-hidden
          >
            Import
          </p>
          {room}
        </div>
        <div
          ref={setDockRoot}
          className="relative flex h-full min-h-0 flex-col overflow-hidden border-l border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white"
        >
          {isLg && activeSectionId ? null : inspect}
        </div>
      </div>

      <div className="flex min-h-0 flex-col gap-2 lg:hidden">
        <div className="overflow-hidden border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white">
          {roster({ fill: false, denser: false })}
        </div>
      </div>

      <FormDrawer
        open={drawerOpen}
        onOpenChange={(open) => {
          if (!open) clearSection();
        }}
        contextLabel="Import"
        title={activeMeta?.label ?? "Section"}
        description={activeMeta?.hint}
        headerDensity="compact"
        bodyLayout="fill"
        appearance="sharp"
        docked={isLg}
        dockRoot={dockRoot}
      >
        {activeSectionId ? (
          <div
            className={cn(
              "flex min-h-0 flex-col overflow-y-auto overscroll-contain bg-white px-3 py-3 sm:px-4",
              isLg
                ? "h-full"
                : "h-[min(82dvh,42rem)] sm:h-auto sm:min-h-0 sm:flex-1",
            )}
          >
            {drawerBody}
          </div>
        ) : null}
      </FormDrawer>
    </div>
  );
}
