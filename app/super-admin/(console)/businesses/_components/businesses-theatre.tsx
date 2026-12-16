"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Bell,
  BellRing,
  Building2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ExternalLink,
  Headset,
  Info,
  Mail,
  MessageCircle,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  TriangleAlert,
  Wifi,
  X,
} from "lucide-react";

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { APP_ROUTES, slugDerivedShopUrl } from "@/lib/config";
import {
  SA_DEVICE_KIND_LABEL,
  SA_DEVICE_KIND_ORDER,
  type SaBusinessRow,
  type SaPrinterSummary,
  type SaTenantDeviceSummary,
} from "@/lib/super-admin-api";
import { cn } from "@/lib/utils";

import {
  NEW_TENANT_DAYS,
  type PresenceFilter,
  type PresenceIndex,
  type SegmentCounts,
  type SortKey,
  type StatusFilter,
  type TenantFilters,
  type TenantPresence,
  filtersAreDefault,
  formatAgo,
  initialsOf,
  isNewTenant,
  isSuspendedTenant,
  liveModeOf,
  paginationItems,
  presenceOf,
  TENANT_PAGE_SIZE,
  whatsappHref,
  type LiveMode,
} from "./tenant-filters";
import { printerStatusOf } from "./printer-status";
import styles from "./businesses-theatre.module.css";

export type BusinessesPanel =
  | { kind: "create" }
  | { kind: "business"; id: string };

/** A tenant that came online while this page was open. */
export type TenantArrival = { id: string; name: string; at: number };

type Theme = "dark" | "light";

const THEME_KEY = "kiosk.tenants.theme.v1";

/** Terracotta is the one attention colour: stuck signups and a stale feed. */
const ATTENTION = "text-[var(--tb-warn-text)]";

const ICON_BUTTON =
  "inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-[var(--tb-muted)] transition-colors duration-200 hover:bg-[var(--tb-hover)] hover:text-[var(--tb-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tb-accent-line)] @5xl:size-8";

/**
 * Keeps the optional row icons (WhatsApp, shop, bell) in the same column on
 * every wide row, so a missing one leaves a gap instead of shifting the rest.
 */
const ICON_SLOT = "hidden size-8 shrink-0 @5xl:block";

/** Checkbox | tenant | owner | live | account | activity | actions */
const WIDE_COLUMNS =
  "@5xl:grid-cols-[1.25rem_minmax(0,1.75fr)_minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,0.95fr)_minmax(0,1.25fr)_auto]";

const FIELD_CONTROL =
  "h-10 rounded-lg border border-[var(--tb-line-2)] bg-[var(--tb-panel)] px-3 text-[13px] text-[var(--tb-ink)] outline-none transition-colors placeholder:text-[var(--tb-muted-2)] focus:border-[var(--tb-accent)] focus-visible:ring-2 focus-visible:ring-[var(--tb-accent-soft)] lg:h-9";

const OUTLINE_BUTTON =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--tb-line-3)] bg-[var(--tb-panel)] px-3 text-[11.5px] font-bold text-[var(--tb-ink-soft)] transition-colors hover:border-[var(--tb-accent)] hover:text-[var(--tb-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tb-accent-line)] disabled:pointer-events-none disabled:opacity-50";

/** Window the device summary covers; matches the API default. */
export const DEVICE_SUMMARY_DAYS = 30;

/**
 * Devices a tenant's users signed in from: "Phone 2 · Computer 1" (distinct
 * users per kind). `summary` undefined = no sign-in in the window; `loaded`
 * false = the summary has not arrived (or failed), so say nothing.
 */
/** Receipt printer state (ADR 0065); `loaded` false = say nothing yet. */
function PrinterState({
  summary,
  loaded,
  now,
}: {
  summary: SaPrinterSummary | undefined;
  loaded: boolean;
  now: number;
}) {
  if (!loaded) {
    return (
      <span
        className="text-[11px] text-[var(--tb-muted-2)]"
        aria-label="Printers not loaded"
      >
        —
      </span>
    );
  }
  const status = printerStatusOf(summary, now);
  return (
    <span
      className={cn(
        "min-w-0 truncate text-[11.5px]",
        status.tone === "attention"
          ? cn(ATTENTION, "font-semibold")
          : status.tone === "ok"
            ? "text-[var(--tb-ink-soft)]"
            : "text-[var(--tb-muted-2)]",
      )}
      title={status.title}
    >
      <span className="@5xl:hidden">Printer: </span>
      {status.label}
    </span>
  );
}

function DeviceMix({
  summary,
  loaded,
}: {
  summary: SaTenantDeviceSummary | undefined;
  loaded: boolean;
}) {
  if (!loaded) {
    return (
      <span
        className="text-[11px] text-[var(--tb-muted-2)]"
        aria-label="Devices not loaded"
      >
        —
      </span>
    );
  }
  const parts = SA_DEVICE_KIND_ORDER.flatMap((kind) => {
    const n = summary?.usersByKind[kind];
    return n ? [`${SA_DEVICE_KIND_LABEL[kind]} ${n}`] : [];
  });
  if (parts.length === 0) {
    return (
      <span className="text-[11px] text-[var(--tb-muted-2)]">
        No sign-ins in {DEVICE_SUMMARY_DAYS} days
      </span>
    );
  }
  const text = parts.join(" · ");
  return (
    <span
      className="min-w-0 truncate text-[11.5px] text-[var(--tb-ink-soft)]"
      title={`Users signed in from, last ${DEVICE_SUMMARY_DAYS} days: ${text}`}
    >
      {text}
    </span>
  );
}

function panelEquals(a: BusinessesPanel | null, b: BusinessesPanel) {
  if (!a) return false;
  if (a.kind !== b.kind) return false;
  if (a.kind === "business" && b.kind === "business") return a.id === b.id;
  return true;
}

/* ------------------------------------------------------------------ */
/* Small pieces                                                        */
/* ------------------------------------------------------------------ */

function FilterChip({
  active,
  onClick,
  title,
  children,
}: {
  active: boolean;
  onClick: () => void;
  title?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      title={title}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[11px] font-bold tracking-[-0.01em] transition-colors duration-200",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tb-accent-line)]",
        active
          ? "border-[var(--tb-accent)] bg-[var(--tb-accent)] text-[var(--tb-accent-ink)]"
          : "border-[var(--tb-line-2)] bg-[var(--tb-panel)] text-[var(--tb-muted-3)] hover:border-[var(--tb-accent)] hover:text-[var(--tb-ink)]",
      )}
    >
      {children}
    </button>
  );
}

/** A count, or a dash while it is not known yet. */
function ChipCount({ value }: { value: number | null }) {
  return (
    <span className="font-heading text-[11px] font-semibold tabular-nums opacity-60">
      {value ?? "–"}
    </span>
  );
}

function StateTag({
  children,
  attention = false,
}: {
  children: ReactNode;
  attention?: boolean;
}) {
  return (
    <span
      className={cn(
        "shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 text-[9.5px] font-bold uppercase leading-none tracking-[0.06em]",
        attention
          ? "border-[var(--tb-warn-line)] bg-[var(--tb-warn-bg)] text-[var(--tb-warn-text)]"
          : "border-[var(--tb-line-2)] bg-[var(--tb-cell)] text-[var(--tb-muted-3)]",
      )}
    >
      {children}
    </span>
  );
}

/** Online-count trend since the page was opened. */
function Sparkline({ values }: { values: number[] }) {
  // A couple of samples is not a trend; wait until there is something to draw.
  if (values.length < 4) return null;
  const width = 72;
  const height = 24;
  const pad = 3;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const flat = max === min;
  const points = values.map((value, index) => {
    const x = pad + (index / (values.length - 1)) * (width - pad * 2);
    const y = flat
      ? height / 2
      : height - pad - ((value - min) / (max - min)) * (height - pad * 2);
    return [x, y] as const;
  });
  const last = points[points.length - 1];

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="shrink-0 text-[var(--tb-good)]"
      role="img"
      aria-label={`Online tenants since you opened this page: ${values[0]} to ${values[values.length - 1]}`}
    >
      <polyline
        points={points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.7"
      />
      <circle cx={last[0]} cy={last[1]} r="2" fill="currentColor" />
    </svg>
  );
}

function PulseTile({
  icon,
  label,
  value,
  sub,
  active,
  accent = "neutral",
  progress,
  title,
  onClick,
  children,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  sub: string;
  active: boolean;
  accent?: "accent" | "neutral" | "warn" | "bad";
  progress?: number;
  title: string;
  onClick: () => void;
  children?: ReactNode;
}) {
  const tone =
    accent === "accent"
      ? "text-[var(--tb-good)]"
      : accent === "warn"
        ? "text-[var(--tb-warn-text)]"
        : accent === "bad"
          ? "text-[var(--tb-bad-text)]"
          : "text-[var(--tb-ink-strong)]";
  const line =
    accent === "warn"
      ? "linear-gradient(90deg, transparent, var(--tb-warn), transparent)"
      : accent === "bad"
        ? "linear-gradient(90deg, transparent, var(--tb-bad), transparent)"
        : "linear-gradient(90deg, transparent, var(--tb-accent), transparent)";

  return (
    <button
      type="button"
      aria-pressed={active}
      title={title}
      onClick={onClick}
      className={cn(
        "relative flex min-w-0 flex-col overflow-hidden rounded-xl border px-3.5 py-3 text-left transition-[background-color,border-color,transform] duration-200",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tb-accent-line)]",
        active
          ? "border-[var(--tb-accent-line)] bg-[var(--tb-accent-soft)]"
          : "border-[var(--tb-line-strong)] bg-[var(--tb-panel)] hover:border-[var(--tb-line-3)] hover:bg-[var(--tb-hover)]",
      )}
    >
      <span
        aria-hidden
        className="absolute inset-x-0 top-0 h-px"
        style={{ background: line }}
      />
      <span className="flex w-full items-start justify-between gap-3">
        <span
          className={cn(
            "flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.16em]",
            "text-[var(--tb-muted-2)]",
          )}
        >
          <span
            className={cn(
              accent === "neutral"
                ? "text-[var(--tb-muted)]"
                : tone,
            )}
          >
            {icon}
          </span>
          {label}
        </span>
        {children}
      </span>
      <span
        className={cn(
          "mt-1.5 truncate text-[22px] font-black leading-none tracking-[-0.03em] tabular-nums sm:text-[25px]",
          tone,
        )}
      >
        {value}
      </span>
      <span className="mt-1 truncate text-[10.5px] text-[var(--tb-muted-2)]">
        {sub}
      </span>
      {progress != null ? (
        <span
          className="mt-2 block h-1 overflow-hidden rounded-full bg-[var(--tb-line)]"
          aria-hidden
        >
          <span
            className={cn("block h-full rounded-full", styles.barGrow)}
            style={{
              width: `${Math.min(100, Math.max(0, progress))}%`,
              backgroundColor:
                accent === "warn"
                  ? "var(--tb-warn)"
                  : accent === "bad"
                    ? "var(--tb-bad)"
                    : "var(--tb-accent)",
            }}
          />
        </span>
      ) : null}
    </button>
  );
}

function LivePulse({
  counts,
  presence,
  series,
  loading,
  filters,
  onFiltersChange,
  arrivals,
  now,
  onOpenTenant,
}: {
  counts: SegmentCounts;
  presence: PresenceIndex;
  series: number[];
  loading: boolean;
  filters: TenantFilters;
  onFiltersChange: (patch: Partial<TenantFilters>) => void;
  arrivals: TenantArrival[];
  now: number;
  onOpenTenant: (id: string) => void;
}) {
  const mode = liveModeOf(presence);
  const online =
    mode === "support"
      ? (presence.totalOnline ?? counts.online)
      : counts.online;
  const show = (value: number) => (loading ? "—" : String(value));
  // Never print a zero we do not know: no answer yet is not "nobody online".
  const showLive = (value: number) =>
    loading || mode === "unknown" ? "—" : String(value);

  // While the list loads there are no rows to count, so say nothing about it.
  const onlineSub = loading
    ? "checking…"
    : mode === "unknown"
      ? "status unavailable"
      : mode === "support"
        ? "from the live total"
        : counts.sessions > 0
          ? `${counts.sessions} live ${counts.sessions === 1 ? "connection" : "connections"}`
          : "nobody on the app";

  const togglePresence = (value: PresenceFilter) =>
    onFiltersChange({ presence: filters.presence === value ? "all" : value });
  const toggleStatus = (value: StatusFilter) =>
    onFiltersChange({ status: filters.status === value ? "all" : value });
  const share = (value: number) =>
    loading || mode === "unknown" || counts.all <= 0
      ? undefined
      : (value / counts.all) * 100;

  return (
    <section aria-label="Live tenants" className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2 @2xl:grid-cols-4">
        <PulseTile
          icon={<Wifi className="size-4" aria-hidden />}
          label="Online now"
          value={showLive(online)}
          sub={onlineSub}
          accent={
            mode === "unknown" || online === 0 ? "neutral" : "accent"
          }
          progress={mode === "support" ? undefined : share(counts.online)}
          active={filters.presence === "online"}
          title="Tenants with the app, till or dashboard open right now"
          onClick={() => togglePresence("online")}
        >
          <Sparkline values={series} />
        </PulseTile>
        <PulseTile
          icon={<Headset className="size-4" aria-hidden />}
          label="On support"
          value={showLive(counts.support)}
          sub="in the support chat"
          accent="neutral"
          progress={share(counts.support)}
          active={filters.presence === "support"}
          title="Online tenants who have the support chat open"
          onClick={() => togglePresence("support")}
        />
        <PulseTile
          icon={<TriangleAlert className="size-4" aria-hidden />}
          label="Stuck signups"
          value={show(counts.stuck)}
          sub="not set up yet"
          accent={counts.stuck > 0 ? "warn" : "neutral"}
          progress={share(counts.stuck)}
          active={filters.status === "stuck"}
          title="Tenants who signed up but have not finished setting up"
          onClick={() => toggleStatus("stuck")}
        />
        <PulseTile
          icon={<Sparkles className="size-4" aria-hidden />}
          label="New this week"
          value={show(counts.fresh)}
          sub={`joined in ${NEW_TENANT_DAYS} days`}
          accent={counts.fresh > 0 ? "accent" : "neutral"}
          progress={share(counts.fresh)}
          active={filters.status === "new"}
          title={`Tenants created in the last ${NEW_TENANT_DAYS} days`}
          onClick={() => toggleStatus("new")}
        />
      </div>

      {mode === "support" && !loading ? (
        <p
          role="note"
          className="flex items-start gap-1.5 rounded-lg border border-[var(--tb-line-2)] bg-[var(--tb-panel)] px-3 py-2 text-[11px] leading-snug text-[var(--tb-muted-2)]"
        >
          <Info className="mt-px size-3.5 shrink-0" aria-hidden />
          <span>
            The API only returns an online total, so just tenants on the support
            channel can be marked online. Deploy the updated backend to see
            every tenant who is online.
          </span>
        </p>
      ) : null}

      {arrivals.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-[var(--tb-accent-line)] bg-[var(--tb-accent-soft)] px-3 py-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-[0.14em] text-[var(--tb-good)]">
            <span
              aria-hidden
              className={cn(
                "size-1.5 rounded-full bg-[var(--tb-accent)]",
                styles.liveDot,
              )}
            />
            Just in
          </span>
          {arrivals.slice(0, 4).map((arrival) => (
            <button
              key={arrival.id}
              type="button"
              onClick={() => onOpenTenant(arrival.id)}
              className="inline-flex items-baseline gap-1.5 rounded-sm text-[var(--tb-ink)] underline-offset-2 hover:text-[var(--tb-accent)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tb-accent-line)]"
            >
              <span className="font-semibold">{arrival.name}</span>
              <span className="text-[10px] tabular-nums text-[var(--tb-muted-2)]">
                {formatAgo(arrival.at, now)}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

/** "Live · updated 4s ago", ticking on its own so the table does not re-render. */
function LiveClock({ at, failed }: { at: number | null; failed: boolean }) {
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  if (at === null) {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 whitespace-nowrap text-[11px]",
          failed ? ATTENTION : "text-[var(--tb-muted-2)]",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "size-1.5 rounded-full",
            failed ? "bg-[var(--tb-warn)]" : "bg-[var(--tb-faint)]",
          )}
        />
        {failed ? "Live status unavailable" : "Checking live status…"}
      </span>
    );
  }
  const seconds = Math.max(0, Math.round((tick - at) / 1000));
  const stale = failed || seconds > 35;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap text-[11px]",
        stale ? ATTENTION : "text-[var(--tb-muted-2)]",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "size-1.5 rounded-full",
          stale
            ? "bg-[var(--tb-warn)]"
            : cn("bg-[var(--tb-accent)]", styles.liveDot),
        )}
      />
      {stale ? "Live feed paused" : "Live"} · updated{" "}
      {seconds < 5 ? "just now" : `${seconds}s ago`}
    </span>
  );
}

function LiveStatus({
  live,
  now,
  mode,
}: {
  live: TenantPresence;
  now: number;
  mode: LiveMode;
}) {
  if (live.online) {
    return (
      <span className="inline-flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px]">
        <span
          aria-hidden
          className="size-1.5 shrink-0 rounded-full bg-[var(--tb-accent)]"
        />
        <span className="font-bold text-[var(--tb-good)]">Online</span>
        {live.sessions > 0 ? (
          <span
            className="font-mono text-[10px] tabular-nums text-[var(--tb-muted-2)]"
            title={`${live.sessions} open ${live.sessions === 1 ? "connection" : "connections"} (tabs, tills, apps)`}
          >
            {live.sessions} live
          </span>
        ) : null}
        {live.onSupport ? <StateTag>support</StateTag> : null}
      </span>
    );
  }
  if (mode === "unknown") {
    return (
      <span
        className="text-[12px] text-[var(--tb-muted-2)]"
        title="Live status is unavailable right now"
      >
        —
      </span>
    );
  }
  return (
    <span
      className="inline-flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] text-[var(--tb-muted-2)]"
      title={
        live.lastSeenAt
          ? new Date(live.lastSeenAt).toLocaleString("en-KE")
          : "No activity since the API last restarted"
      }
    >
      <span
        aria-hidden
        className="size-1.5 shrink-0 rounded-full border border-[var(--tb-faint-2)]"
      />
      {live.lastSeenAt
        ? `Seen ${formatAgo(live.lastSeenAt, now)}`
        : mode === "support"
          ? "Not on support"
          : "Offline"}
    </span>
  );
}

function TenantMark({ name, online }: { name: string; online: boolean }) {
  return (
    <span className="relative inline-grid size-9 shrink-0 place-items-center rounded-lg border border-[var(--tb-line-2)] bg-[var(--tb-cell-2)] text-[11.5px] font-bold tracking-[-0.02em] text-[var(--tb-ink-soft)]">
      {initialsOf(name)}
      {online ? (
        <span
          aria-hidden
          className="absolute -bottom-[3px] -right-[3px] size-[9px] rounded-full border-2 border-[var(--tb-panel)] bg-[var(--tb-accent)]"
        />
      ) : null}
    </span>
  );
}

function SkeletonRows() {
  return (
    <ul aria-hidden className="divide-y divide-[var(--tb-line)]">
      {Array.from({ length: 6 }, (_, index) => (
        <li key={index} className="flex items-center gap-3 px-4 py-3.5">
          <span className="size-9 shrink-0 rounded-lg bg-[var(--tb-line)] motion-safe:animate-pulse" />
          <span className="flex-1 space-y-2">
            <span className="block h-3 w-1/3 rounded-full bg-[var(--tb-line)] motion-safe:animate-pulse" />
            <span className="block h-2.5 w-1/2 rounded-full bg-[var(--tb-line)] motion-safe:animate-pulse" />
          </span>
        </li>
      ))}
    </ul>
  );
}

function EmptyState({
  filters,
  mode,
  totalCount,
  onReset,
}: {
  filters: TenantFilters;
  mode: LiveMode;
  totalCount: number;
  onReset: () => void;
}) {
  const query = filters.query.trim();
  // A search that finds nothing is about the search, whatever else is on.
  const liveOnly =
    !query && (filters.presence === "online" || filters.presence === "support");

  const title =
    totalCount === 0
      ? "No tenants yet."
      : query
        ? `No tenants match “${query}”.`
        : liveOnly && mode === "unknown"
          ? "Live status is unavailable."
          : liveOnly
            ? filters.presence === "support"
              ? "Nobody is on support right now."
              : "Nobody is online right now."
            : "No tenants in this view.";
  const hint =
    totalCount === 0
      ? "Create the first one with New tenant."
      : liveOnly && mode === "unknown"
        ? "The live feed could not be reached. This page tries again every 10 seconds."
        : liveOnly && mode === "support"
          ? "This API only reports tenants on the support channel. Deploy the updated backend to see everyone who is online."
          : liveOnly
            ? "Refreshes every 10 seconds. Clear the filter, then use the bell on a tenant to hear when they arrive."
            : "Try another search, or clear the filters.";

  return (
    <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      <span
        aria-hidden
        className="grid size-11 place-items-center rounded-full border border-[var(--tb-line-2)] bg-[var(--tb-cell)] text-[var(--tb-muted-2)]"
      >
        <Building2 className="size-5" />
      </span>
      <p className="font-heading text-[19px] font-semibold leading-tight tracking-[-0.02em] text-[var(--tb-ink-strong)]">
        {title}
      </p>
      <p className="max-w-[46ch] text-[12px] leading-relaxed text-[var(--tb-muted-2)]">
        {hint}
      </p>
      {totalCount > 0 && !filtersAreDefault(filters) ? (
        <button
          type="button"
          className={cn(OUTLINE_BUTTON, "mt-1")}
          onClick={onReset}
        >
          Clear filters
        </button>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Row                                                                 */
/* ------------------------------------------------------------------ */

function TenantRow({
  row,
  live,
  mode,
  stuck,
  now,
  active,
  checked,
  arrived,
  watched,
  activating,
  devices,
  devicesLoaded,
  printer,
  printersLoaded,
  onOpen,
  onToggleChecked,
  onToggleWatch,
  onActivate,
}: {
  row: SaBusinessRow;
  live: TenantPresence;
  mode: LiveMode;
  stuck: boolean;
  now: number;
  active: boolean;
  checked: boolean;
  arrived: boolean;
  watched: boolean;
  activating: boolean;
  devices: SaTenantDeviceSummary | undefined;
  devicesLoaded: boolean;
  printer: SaPrinterSummary | undefined;
  printersLoaded: boolean;
  onOpen: () => void;
  onToggleChecked: (checked: boolean) => void;
  onToggleWatch: () => void;
  onActivate: () => void;
}) {
  const whatsapp = whatsappHref(row.ownerPhone);
  const shopUrl = slugDerivedShopUrl(row.slug);
  const ownerName = row.ownerName?.trim() ?? "";
  const ownerEmail = row.ownerEmail?.trim() ?? "";
  const ownerPhone = row.ownerPhone?.trim() ?? "";
  const ownerPrimary = ownerName || ownerEmail;
  // The email is the first line when there is no name, so it is not repeated.
  const ownerSubEmail = ownerName ? ownerEmail : "";
  const created = Date.parse(row.createdAt);
  const fresh = isNewTenant(row, now);
  const suspended = isSuspendedTenant(row);

  return (
    <li>
      <div
        className={cn(
          // Phone: one column. Tablet: tenant and owner on the left, live and
          // actions on the right. Desktop: a compact roster row.
          "group relative grid grid-cols-[1.25rem_minmax(0,1fr)] items-start gap-x-3 gap-y-2 px-4 py-3.5 transition-colors duration-200",
          "@2xl:grid-cols-[1.25rem_minmax(0,1.35fr)_minmax(0,0.85fr)] @2xl:gap-y-1.5 @2xl:py-3",
          WIDE_COLUMNS,
          "@5xl:items-center @5xl:gap-y-0 @5xl:py-3",
          arrived && styles.rowFlash,
          active
            ? "bg-[var(--tb-accent-soft)]"
            : checked
              ? "bg-[var(--tb-cell)]"
              : "hover:bg-[var(--tb-hover)]",
        )}
        onClick={(event) => {
          // Anywhere on the row opens the tenant, except its own controls.
          if ((event.target as HTMLElement).closest("a,button,input,label")) {
            return;
          }
          onOpen();
        }}
      >

        <label className="flex h-9 items-center justify-center @2xl:col-start-1 @2xl:row-span-2 @2xl:row-start-1 @5xl:col-auto @5xl:row-auto @5xl:row-span-1">
          <input
            type="checkbox"
            className="size-4 [accent-color:var(--tb-accent)]"
            checked={checked}
            onChange={(event) => onToggleChecked(event.target.checked)}
            aria-label={`Select ${row.name}`}
          />
        </label>

        <div className="col-start-2 flex min-w-0 items-center gap-3 @2xl:row-start-1 @5xl:col-auto @5xl:row-auto">
          <TenantMark name={row.name} online={live.online} />
          <div className="min-w-0">
            <button
              type="button"
              onClick={onOpen}
              title={row.name}
              className="block max-w-full truncate rounded-lg text-left text-[13.5px] font-bold tracking-[-0.02em] text-[var(--tb-ink)] transition-colors hover:text-[var(--tb-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tb-accent-line)] sm:text-[14px]"
            >
              {row.name}
            </button>
            <p className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
              <span
                className="min-w-0 truncate font-mono text-[10.5px] text-[var(--tb-muted-2)]"
                title={row.slug}
              >
                {row.slug}
              </span>
              {row.blockedAt ? (
                <StateTag attention>Blocked</StateTag>
              ) : !row.active ? (
                <StateTag>Inactive</StateTag>
              ) : null}
              {!row.blockedAt && suspended ? (
                <StateTag attention>Suspended</StateTag>
              ) : null}
              {stuck ? <StateTag attention>Stuck</StateTag> : null}
              {fresh ? <StateTag>New</StateTag> : null}
            </p>
          </div>
        </div>

        <div className="col-start-2 min-w-0 @2xl:row-start-2 @5xl:col-auto @5xl:row-auto">
          {ownerPrimary ? (
            <>
              <p
                className="truncate text-[12.5px] font-semibold text-[var(--tb-ink)]"
                title={ownerPrimary}
              >
                {ownerPrimary}
              </p>
              {ownerSubEmail || ownerPhone ? (
                // The email gives way first; a phone number is never cut short.
                <p className="mt-0.5 flex min-w-0 items-baseline gap-1.5 text-[11px] text-[var(--tb-muted-2)]">
                  {ownerSubEmail ? (
                    <span className="min-w-0 truncate" title={ownerSubEmail}>
                      {ownerSubEmail}
                    </span>
                  ) : null}
                  {ownerSubEmail && ownerPhone ? (
                    <span aria-hidden className="shrink-0">
                      ·
                    </span>
                  ) : null}
                  {ownerPhone ? (
                    <span className="shrink-0 tabular-nums">{ownerPhone}</span>
                  ) : null}
                </p>
              ) : null}
            </>
          ) : ownerPhone ? (
            <p className="truncate text-[12.5px] font-semibold text-[var(--tb-ink)]">
              {ownerPhone}
            </p>
          ) : (
            <p className="text-[12px] text-[var(--tb-muted-2)]">
              No owner linked
            </p>
          )}
        </div>

        <div className="col-start-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 @2xl:col-start-3 @2xl:row-start-1 @2xl:flex-col @2xl:items-start @2xl:gap-y-1 @5xl:contents">
          <span className="flex min-w-0 items-center">
            <LiveStatus live={live} now={now} mode={mode} />
          </span>
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--tb-muted-2)] @5xl:hidden">
            <span className="capitalize">{row.subscriptionTier}</span>
            <span aria-hidden>·</span>
            <span
              title={
                Number.isNaN(created)
                  ? undefined
                  : new Date(created).toLocaleString("en-KE")
              }
            >
              Joined {formatAgo(created, now)}
            </span>
            <span aria-hidden>·</span>
            <span className="inline-flex min-w-0">
              <DeviceMix summary={devices} loaded={devicesLoaded} />
            </span>
            <span aria-hidden>·</span>
            <span className="inline-flex min-w-0">
              <PrinterState
                summary={printer}
                loaded={printersLoaded}
                now={now}
              />
            </span>
          </span>
          <div className="hidden min-w-0 flex-col gap-1 @5xl:flex">
            <span className="text-[11.5px] font-semibold capitalize text-[var(--tb-ink-soft)]">
              {row.subscriptionTier}
            </span>
            <span
              className="font-mono text-[10.5px] tabular-nums text-[var(--tb-muted-2)]"
              title={
                Number.isNaN(created)
                  ? undefined
                  : new Date(created).toLocaleString("en-KE")
              }
            >
              Joined {formatAgo(created, now)}
            </span>
          </div>
          <div className="hidden min-w-0 flex-col gap-1 @5xl:flex">
            <DeviceMix summary={devices} loaded={devicesLoaded} />
            <PrinterState summary={printer} loaded={printersLoaded} now={now} />
          </div>
        </div>

        <div className="col-start-2 flex items-center gap-0.5 @2xl:col-start-3 @2xl:row-start-2 @2xl:justify-end @2xl:self-center @5xl:col-auto @5xl:row-auto">
          {suspended ? (
            <button
              type="button"
              disabled={activating}
              onClick={onActivate}
              className="mr-1 inline-flex h-8 shrink-0 items-center rounded-lg bg-[var(--tb-accent)] px-2.5 text-[11px] font-black uppercase tracking-[0.06em] text-[var(--tb-accent-ink)] transition-[filter] hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tb-accent-line)] disabled:cursor-not-allowed disabled:opacity-60 @5xl:h-7 @5xl:px-2"
            >
              {activating ? "Activating…" : "Activate"}
            </button>
          ) : null}
          {whatsapp ? (
            <a
              href={whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              className={ICON_BUTTON}
              aria-label={`WhatsApp the owner of ${row.name}`}
              title="WhatsApp the owner"
            >
              <MessageCircle className="size-3.5" aria-hidden />
            </a>
          ) : (
            <span aria-hidden className={ICON_SLOT} />
          )}
          {shopUrl ? (
            <a
              href={shopUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={ICON_BUTTON}
              aria-label={`Open the ${row.name} shop in a new tab`}
              title="Open the shop"
            >
              <ExternalLink className="size-3.5" aria-hidden />
            </a>
          ) : (
            <span aria-hidden className={ICON_SLOT} />
          )}
          {!live.online ? (
            <button
              type="button"
              aria-pressed={watched}
              aria-label={
                watched
                  ? `Stop watching ${row.name}`
                  : `Tell me when ${row.name} comes online`
              }
              title={
                watched
                  ? "Watching: you will get a notice when they come online"
                  : "Tell me when they come online"
              }
              onClick={onToggleWatch}
              className={cn(
                ICON_BUTTON,
                watched && "text-[var(--tb-accent)]",
              )}
            >
              {watched ? (
                <BellRing className="size-3.5" aria-hidden />
              ) : (
                <Bell className="size-3.5" aria-hidden />
              )}
            </button>
          ) : (
            <span aria-hidden className={ICON_SLOT} />
          )}
          <button
            type="button"
            onClick={onOpen}
            className={ICON_BUTTON}
            aria-label={`Open ${row.name}`}
          >
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>
      </div>
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* Theatre                                                             */
/* ------------------------------------------------------------------ */

export type BusinessesTheatreProps = {
  /** Rows on the current leaf after search, filters, sorting and paging. */
  rows: SaBusinessRow[];
  /** Every tenant currently loaded, before filtering. */
  totalCount: number;
  /** Rows after search, filters and sorting, before paging. */
  matchedCount: number;
  page: number;
  pageCount: number;
  onPageChange: (nextPage: number) => void;
  counts: SegmentCounts;
  stuckIds: ReadonlySet<string>;
  onlineIds: string[];
  presence: PresenceIndex;
  /** When the live status was last refreshed (ms epoch), null before the first answer. */
  presenceAt: number | null;
  presenceFailed: boolean;
  /** Online-tenant totals since the page opened, oldest first. */
  onlineSeries: number[];
  arrivals: TenantArrival[];
  /** Tenants to highlight as "just came online". */
  arrivedIds: ReadonlySet<string>;
  watchedIds: ReadonlySet<string>;
  onToggleWatch: (row: SaBusinessRow) => void;
  /** Tenant whose Activate request is in flight, if any. */
  activatingId: string | null;
  onActivate: (row: SaBusinessRow) => void;
  /** Device mix per tenant id; null until it loads (or when it failed). */
  deviceSummary: ReadonlyMap<string, SaTenantDeviceSummary> | null;
  /** Printer state per tenant id; null until it loads (or when it failed). */
  printerSummary: ReadonlyMap<string, SaPrinterSummary> | null;
  /** ms epoch used for every "ago" label so the table stays consistent. */
  now: number;
  filters: TenantFilters;
  onFiltersChange: (patch: Partial<TenantFilters>) => void;
  onResetFilters: () => void;
  tiers: string[];
  loading: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  loadError: string;
  deleteError: string;
  selectedIds: string[];
  onToggleSelected: (id: string, checked: boolean) => void;
  onSelectPage: (checked: boolean) => void;
  onSelectedIdsChange: (ids: string[]) => void;
  selected: BusinessesPanel | null;
  selectedBusiness: SaBusinessRow | null;
  onSelect: (panel: BusinessesPanel) => void;
  onClearSelection: () => void;
  modalBody: ReactNode;
  modalFooter?: ReactNode;
};

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "online", label: "Online first" },
  { value: "seen", label: "Recently seen" },
  { value: "name", label: "Name A–Z" },
];

function PagerButton({
  label,
  onClick,
  disabled = false,
  active = false,
  className,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={active ? "page" : undefined}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex h-8 min-w-8 items-center justify-center rounded-md border px-1.5 text-[11.5px] font-bold tabular-nums transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tb-accent-line)] disabled:cursor-not-allowed disabled:opacity-35",
        active
          ? "border-[var(--tb-accent)] bg-[var(--tb-accent)] text-[var(--tb-accent-ink)]"
          : "border-[var(--tb-line-2)] bg-[var(--tb-cell)] text-[var(--tb-ink-soft)] hover:border-[var(--tb-accent)] hover:text-[var(--tb-accent)]",
        className,
      )}
    >
      {children}
    </button>
  );
}

function Pagination({
  page,
  pageCount,
  onPageChange,
}: {
  page: number;
  pageCount: number;
  onPageChange: (nextPage: number) => void;
}) {
  if (pageCount <= 1) return null;
  const items = paginationItems(page, pageCount);

  return (
    <nav
      aria-label="Tenant pages"
      className="flex flex-col gap-2.5 border-t border-[var(--tb-line-strong)] bg-[var(--tb-panel)] px-4 py-3 @2xl:flex-row @2xl:items-center @2xl:justify-between"
    >
      <p className="text-[9.5px] font-bold uppercase tracking-[0.16em] text-[var(--tb-muted-2)] tabular-nums">
        Page <span className="text-[var(--tb-ink-strong)]">{page}</span> of{" "}
        {pageCount}
      </p>
      <div className="flex flex-wrap items-center gap-1">
        <PagerButton
          label="First page"
          onClick={() => onPageChange(1)}
          disabled={page <= 1}
          className="hidden sm:inline-flex"
        >
          <ChevronsLeft className="size-3.5" aria-hidden />
        </PagerButton>
        <PagerButton
          label="Previous page"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
        >
          <ChevronLeft className="size-3.5" aria-hidden />
        </PagerButton>

        {items.map((item, index) =>
          item === "ellipsis" ? (
            <span
              key={`gap-${index}`}
              aria-hidden
              className="grid h-8 w-5 place-items-center text-[11px] text-[var(--tb-muted-2)]"
            >
              …
            </span>
          ) : (
            <PagerButton
              key={item}
              label={`Page ${item}`}
              active={item === page}
              onClick={() => onPageChange(item)}
            >
              {item}
            </PagerButton>
          ),
        )}

        <PagerButton
          label="Next page"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= pageCount}
        >
          <ChevronRight className="size-3.5" aria-hidden />
        </PagerButton>
        <PagerButton
          label="Last page"
          onClick={() => onPageChange(pageCount)}
          disabled={page >= pageCount}
          className="hidden sm:inline-flex"
        >
          <ChevronsRight className="size-3.5" aria-hidden />
        </PagerButton>
      </div>
    </nav>
  );
}

export function BusinessesTheatre({
  rows,
  totalCount,
  matchedCount,
  page,
  pageCount,
  onPageChange,
  counts,
  stuckIds,
  onlineIds,
  presence,
  presenceAt,
  presenceFailed,
  onlineSeries,
  arrivals,
  arrivedIds,
  watchedIds,
  onToggleWatch,
  activatingId,
  onActivate,
  deviceSummary,
  printerSummary,
  now,
  filters,
  onFiltersChange,
  onResetFilters,
  tiers,
  loading,
  refreshing,
  onRefresh,
  loadError,
  deleteError,
  selectedIds,
  onToggleSelected,
  onSelectPage,
  onSelectedIdsChange,
  selected,
  selectedBusiness,
  onSelect,
  onClearSelection,
  modalBody,
  modalFooter,
}: BusinessesTheatreProps) {
  const [theme, setTheme] = useState<Theme>("light");
  const listRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const stored = window.localStorage.getItem(THEME_KEY);
    if (stored === "light" || stored === "dark") setTheme(stored);
  }, []);

  const toggleTheme = () => {
    setTheme((current) => {
      const next: Theme = current === "dark" ? "light" : "dark";
      window.localStorage.setItem(THEME_KEY, next);
      return next;
    });
  };

  const changePage = (nextPage: number) => {
    if (nextPage === page) return;
    onPageChange(nextPage);
    window.requestAnimationFrame(() => {
      listRef.current?.scrollIntoView({
        block: "start",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
    });
  };

  const filtersActive = !filtersAreDefault(filters);
  const mode = liveModeOf(presence);
  // A count is only printed when it is known; otherwise a dash.
  const count = (value: number) => (loading ? null : value);
  const liveCount = (value: number) =>
    loading || mode === "unknown" ? null : value;
  const allVisibleSelected =
    rows.length > 0 && rows.every((row) => selectedIds.includes(row.id));
  const someVisibleSelected = rows.some((row) => selectedIds.includes(row.id));
  const firstOnPage =
    rows.length === 0 ? 0 : (page - 1) * TENANT_PAGE_SIZE + 1;
  const lastOnPage = rows.length === 0 ? 0 : firstOnPage + rows.length - 1;

  const togglePresence = (value: PresenceFilter) =>
    onFiltersChange({ presence: filters.presence === value ? "all" : value });
  const toggleStatus = (value: StatusFilter) =>
    onFiltersChange({ status: filters.status === value ? "all" : value });

  const selectPanel = (panel: BusinessesPanel) => {
    onSelect(panel);
    history.replaceState(
      null,
      "",
      panel.kind === "business" ? `#business-${panel.id}` : "#create",
    );
  };

  const clearSelection = () => {
    onClearSelection();
    history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search,
    );
  };

  const selectAllControl = (
    <input
      type="checkbox"
      className="size-4 [accent-color:var(--tb-accent)]"
      checked={allVisibleSelected}
      ref={(el) => {
        if (el) el.indeterminate = someVisibleSelected && !allVisibleSelected;
      }}
      onChange={(event) => onSelectPage(event.target.checked)}
      aria-label="Select all tenants on this page"
    />
  );

  const modalTitle =
    selected?.kind === "create"
      ? "New tenant"
      : (selectedBusiness?.name ?? "Tenant");
  const modalDescription =
    selected?.kind === "create"
      ? "Name and slug are required. Defaults use Nairobi / KES."
      : selectedBusiness
        ? `${selectedBusiness.slug} · ${
            selectedBusiness.blockedAt
              ? "blocked"
              : isSuspendedTenant(selectedBusiness)
                ? "suspended"
                : selectedBusiness.active
                  ? "active"
                  : "inactive"
          }`
        : "Tenant details";

  return (
    <div
      className={cn(
        "@container relative -mx-4 -mt-1 min-h-[calc(100dvh-7rem)] bg-[var(--tb-bg)] px-4 pb-10 pt-4 text-[var(--tb-ink)] antialiased sm:-mx-6 sm:px-6 sm:pt-6 lg:-mx-7 lg:px-8 lg:pt-7 xl:px-10",
        theme === "dark" ? styles.themeDark : styles.themeLight,
        styles.gridGlow,
      )}
    >
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-3">
        {/* ── Register header ──────────────────────────────────────── */}
        <header className="flex flex-col gap-3 py-1 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-[var(--tb-accent)] text-[var(--tb-accent-ink)] shadow-[0_0_34px_var(--tb-accent-glow)]">
              <Building2 className="size-6" strokeWidth={2.5} aria-hidden />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[20px] font-black uppercase leading-none tracking-[-0.02em] text-[var(--tb-ink-strong)] sm:text-[24px]">
                  Tenants
                </h1>
                <span className="rounded-full bg-[var(--tb-accent)] px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.16em] text-[var(--tb-accent-ink)]">
                  Live register
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-[var(--tb-muted)]">
                Who is online, who is stuck, who just joined.{" "}
                <span className="text-[var(--tb-muted-2)]">
                  {totalCount} {totalCount === 1 ? "shop" : "shops"} on Kiosk.
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-9 items-center rounded-full border border-[var(--tb-line-3)] bg-[var(--tb-panel)] px-3">
              <LiveClock at={presenceAt} failed={presenceFailed} />
            </span>
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing || loading}
              className={OUTLINE_BUTTON}
              aria-label="Refresh tenants"
            >
              <RefreshCw
                className={cn("size-3.5", refreshing && "animate-spin")}
                aria-hidden
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === "dark"
                  ? "Switch to light theme"
                  : "Switch to dark theme"
              }
              title={
                theme === "dark"
                  ? "Switch to light theme"
                  : "Switch to dark theme"
              }
              className={cn(OUTLINE_BUTTON, "size-9 px-0")}
            >
              {theme === "dark" ? (
                <Sun className="size-4" aria-hidden />
              ) : (
                <Moon className="size-4" aria-hidden />
              )}
            </button>
            {stuckIds.size > 0 ? (
              <Link
                href={`${APP_ROUTES.superAdminCampaignNew}?segment=stuck_signup`}
                aria-label={`Email ${stuckIds.size} stuck ${stuckIds.size === 1 ? "tenant" : "tenants"}`}
                className={OUTLINE_BUTTON}
              >
                <Mail className="size-3.5" aria-hidden />
                <span className="hidden sm:inline">Email stuck</span>
                <span className="tabular-nums">({stuckIds.size})</span>
              </Link>
            ) : null}
            <button
              type="button"
              onClick={() => selectPanel({ kind: "create" })}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[var(--tb-accent)] px-3.5 text-[12.5px] font-bold text-[var(--tb-accent-ink)] transition-[filter] hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tb-accent-line)]"
            >
              <Plus className="size-4" aria-hidden />
              New tenant
            </button>
          </div>
        </header>

        {loadError || deleteError ? (
          <div className="flex flex-col gap-2">
            {loadError ? (
              <div
                role="alert"
                className="flex items-center gap-3 rounded-xl border border-[var(--tb-bad-line)] bg-[var(--tb-bad-bg)] px-4 py-3 text-[12px] text-[var(--tb-bad-text)]"
              >
                <TriangleAlert className="size-4 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1">{loadError}</span>
                <button
                  type="button"
                  onClick={onRefresh}
                  className="shrink-0 rounded-md bg-[var(--tb-bad)] px-3 py-1.5 text-[11px] font-bold text-[var(--tb-bad-ink)]"
                >
                  Try again
                </button>
              </div>
            ) : null}
            {deleteError ? (
              <div
                role="alert"
                className="flex items-center gap-3 rounded-xl border border-[var(--tb-bad-line)] bg-[var(--tb-bad-bg)] px-4 py-3 text-[12px] text-[var(--tb-bad-text)]"
              >
                <TriangleAlert className="size-4 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1">{deleteError}</span>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* ── Live pulse ───────────────────────────────────────────── */}
        <LivePulse
          counts={counts}
          presence={presence}
          series={onlineSeries}
          loading={loading}
          filters={filters}
          onFiltersChange={onFiltersChange}
          arrivals={arrivals}
          now={now}
          onOpenTenant={(id) => selectPanel({ kind: "business", id })}
        />

        {/* ── Search, sort and filter controls ─────────────────────── */}
        <div className="sticky top-0 z-20 -mx-4 border-y border-[var(--tb-line-strong)] bg-[var(--tb-bg)] px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 xl:-mx-10 xl:px-10">
          <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative block min-w-[13rem] flex-1 @3xl:max-w-md">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--tb-muted-2)]"
                  aria-hidden
                />
                <input
                  type="search"
                  className={cn(
                    FIELD_CONTROL,
                    "w-full pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden",
                  )}
                  value={filters.query}
                  onChange={(event) =>
                    onFiltersChange({ query: event.target.value })
                  }
                  placeholder="Search name, owner, slug, phone, ID…"
                  aria-label="Search tenants"
                />
                {filters.query ? (
                  <button
                    type="button"
                    onClick={() => onFiltersChange({ query: "" })}
                    className="absolute right-1.5 top-1/2 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-[var(--tb-muted-2)] hover:bg-[var(--tb-hover)] hover:text-[var(--tb-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tb-accent-line)]"
                    aria-label="Clear search"
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                ) : null}
              </label>

              {tiers.length > 0 ? (
                <select
                  className={cn(
                    FIELD_CONTROL,
                    "w-auto min-w-[8.5rem] flex-1 cursor-pointer sm:flex-none",
                  )}
                  value={filters.tier}
                  onChange={(event) =>
                    onFiltersChange({ tier: event.target.value })
                  }
                  aria-label="Filter by plan"
                >
                  <option value="">All plans</option>
                  {tiers.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              ) : null}

              <select
                className={cn(
                  FIELD_CONTROL,
                  "w-auto min-w-[8.5rem] flex-1 cursor-pointer sm:flex-none",
                )}
                value={filters.sort}
                onChange={(event) =>
                  onFiltersChange({ sort: event.target.value as SortKey })
                }
                aria-label="Sort tenants"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>

              {filtersActive ? (
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="ml-auto h-9 shrink-0 rounded-lg px-2 text-[11px] font-bold text-[var(--tb-muted-3)] transition-colors hover:text-[var(--tb-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tb-accent-line)]"
                >
                  Clear
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* An API that only names support tenants cannot tell who is offline. */}
              {mode !== "support" || filters.presence === "offline" ? (
                <FilterChip
                  active={filters.presence === "offline"}
                  onClick={() => togglePresence("offline")}
                  title="Tenants with nothing open right now"
                >
                  Offline
                  <ChipCount value={liveCount(counts.offline)} />
                </FilterChip>
              ) : null}

              <span
                aria-hidden
                className="mx-1 h-4 w-px shrink-0 bg-[var(--tb-line-2)]"
              />

              <FilterChip
                active={filters.status === "active"}
                onClick={() => toggleStatus("active")}
              >
                Active
                <ChipCount value={count(counts.active)} />
              </FilterChip>
              <FilterChip
                active={filters.status === "inactive"}
                onClick={() => toggleStatus("inactive")}
                title="Tenants that are switched off"
              >
                Inactive
                <ChipCount value={count(counts.inactive)} />
              </FilterChip>
              <FilterChip
                active={filters.status === "suspended"}
                onClick={() => toggleStatus("suspended")}
                title="Shops whose sign-in and storefront are paused for unpaid billing"
              >
                Suspended
                <ChipCount value={count(counts.suspended)} />
              </FilterChip>
            </div>
          </div>
        </div>

        {/* ── The register ─────────────────────────────────────────── */}
        <section
          aria-label="Tenants"
          ref={listRef}
          className="scroll-mt-28 overflow-hidden rounded-xl border border-[var(--tb-line-strong)] bg-[var(--tb-panel-2)]"
        >
          {selectedIds.length > 0 ? (
            <div
              role="region"
              aria-label="Selected tenants"
              className="flex flex-wrap items-center gap-2 border-b border-[var(--tb-line)] bg-[var(--tb-accent-soft)] px-4 py-2"
            >
              <p className="mr-auto text-[10px] font-black uppercase tracking-[0.14em] text-[var(--tb-good)] tabular-nums">
                {selectedIds.length} selected
              </p>
              <Link
                href={`${APP_ROUTES.superAdminCampaignNew}?segment=selected_tenants&businessIds=${encodeURIComponent(selectedIds.join(","))}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--tb-accent)] px-2.5 text-[11px] font-bold text-[var(--tb-accent-ink)] transition-[filter] hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tb-accent-line)]"
              >
                <Mail className="size-3.5" aria-hidden />
                Email selected
              </Link>
              {onlineIds.length > 0 ? (
                <button
                  type="button"
                  onClick={() => onSelectedIdsChange(onlineIds)}
                  className="inline-flex h-8 items-center rounded-md px-2.5 text-[11px] font-bold text-[var(--tb-ink-soft)] transition-colors hover:bg-[var(--tb-hover)] hover:text-[var(--tb-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tb-accent-line)]"
                >
                  Select online
                </button>
              ) : null}
              {stuckIds.size > 0 ? (
                <button
                  type="button"
                  onClick={() => onSelectedIdsChange([...stuckIds])}
                  className="inline-flex h-8 items-center rounded-md px-2.5 text-[11px] font-bold text-[var(--tb-ink-soft)] transition-colors hover:bg-[var(--tb-hover)] hover:text-[var(--tb-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tb-accent-line)]"
                >
                  Select stuck
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => onSelectedIdsChange([])}
                className="inline-flex h-8 items-center rounded-md px-2.5 text-[11px] font-bold text-[var(--tb-muted-3)] transition-colors hover:text-[var(--tb-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tb-accent-line)]"
              >
                Clear
              </button>
            </div>
          ) : null}

          {/* Result count and page position */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-[var(--tb-line)] bg-[var(--tb-panel)] px-4 py-2 text-[10.5px] text-[var(--tb-muted-3)]">
            <label className="inline-flex items-center gap-1.5 @5xl:hidden">
              {selectAllControl}
              Select page
            </label>
            <p className="tabular-nums" aria-live="polite">
              {loading && totalCount === 0
                ? "Loading tenants…"
                : rows.length === 0
                  ? matchedCount === 0 && totalCount > 0
                    ? `No matches out of ${totalCount} ${totalCount === 1 ? "tenant" : "tenants"}`
                    : totalCount === 0
                      ? "No tenants yet"
                      : `0 of ${matchedCount}`
                  : `Showing ${firstOnPage}–${lastOnPage} of ${matchedCount}${
                      matchedCount !== totalCount ? ` · ${totalCount} total` : ""
                    }`}
            </p>
            <p className="hidden items-center gap-2 tabular-nums @2xl:inline-flex">
              {pageCount > 1 ? (
                <span>
                  Page {page} of {pageCount}
                </span>
              ) : null}
            </p>
          </div>

          {/* Column headings, wide containers only */}
          <div
            className={cn(
              "hidden items-center gap-x-3 border-b border-[var(--tb-line)] bg-[var(--tb-panel)] px-4 py-2 text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--tb-muted-2)]",
              rows.length > 0 && "@5xl:grid",
              WIDE_COLUMNS,
            )}
          >
            <span className="flex items-center justify-center">
              {selectAllControl}
            </span>
            <span>Tenant</span>
            <span>Owner</span>
            <span>Live</span>
            <span>Account</span>
            <span>Activity</span>
            <span className="sr-only">Actions</span>
          </div>

          {loading && rows.length === 0 && totalCount === 0 ? (
            <SkeletonRows />
          ) : rows.length === 0 ? (
            <EmptyState
              filters={filters}
              mode={mode}
              totalCount={totalCount}
              onReset={onResetFilters}
            />
          ) : (
            <ul
              key={page}
              className={cn(
                "divide-y divide-[var(--tb-line)]",
                styles.rowIn,
              )}
            >
              {rows.map((row) => (
                <TenantRow
                  key={row.id}
                  row={row}
                  live={presenceOf(presence, row.id)}
                  mode={mode}
                  stuck={stuckIds.has(row.id)}
                  now={now}
                  active={panelEquals(selected, {
                    kind: "business",
                    id: row.id,
                  })}
                  checked={selectedIds.includes(row.id)}
                  arrived={arrivedIds.has(row.id)}
                  watched={watchedIds.has(row.id)}
                  activating={activatingId === row.id}
                  devices={deviceSummary?.get(row.id)}
                  devicesLoaded={deviceSummary !== null}
                  printer={printerSummary?.get(row.id)}
                  printersLoaded={printerSummary !== null}
                  onOpen={() => selectPanel({ kind: "business", id: row.id })}
                  onToggleChecked={(checked) =>
                    onToggleSelected(row.id, checked)
                  }
                  onToggleWatch={() => onToggleWatch(row)}
                  onActivate={() => onActivate(row)}
                />
              ))}
            </ul>
          )}

          <Pagination
            page={page}
            pageCount={pageCount}
            onPageChange={changePage}
          />
        </section>

        <p className="px-1 text-[10px] leading-relaxed text-[var(--tb-muted-2)]">
          Presence refreshes every 10 seconds. {TENANT_PAGE_SIZE} tenants per
          page. Search, filters and the page number stay in the address bar.
        </p>
      </div>
      <Dialog
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) clearSelection();
        }}
      >
        <DialogContent
          side="right"
          className="w-[min(100%,31rem)] gap-0 p-0 sm:rounded-l-[24px]"
          showCloseButton={false}
        >
          <DialogHeader className="shrink-0 border-b border-border/60 px-5 pb-4 pt-5 pr-0">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <DialogTitle
                  className="text-[22px] font-semibold leading-tight tracking-[-0.03em] text-[#1a1a1a]"
                  style={{
                    fontFamily:
                      "var(--font-plus-jakarta), system-ui, sans-serif",
                  }}
                >
                  {modalTitle}
                </DialogTitle>
                <DialogDescription className="mt-0.5 text-[12px] text-[#6b6b6b]">
                  {modalDescription}
                </DialogDescription>
              </div>
              <DialogClose asChild>
                <button
                  type="button"
                  aria-label="Close"
                  className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-[#7a7a7a] transition-colors hover:bg-[#f4f4f4] hover:text-[#1a1a1a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a3328]/30"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </DialogClose>
            </div>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">
            {selected ? modalBody : null}
          </div>

          {modalFooter ? (
            <DialogFooter className="shrink-0 border-t border-border/60 px-5 py-4 sm:justify-end">
              <div className="flex flex-wrap justify-end gap-2">
                {modalFooter}
              </div>
            </DialogFooter>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
