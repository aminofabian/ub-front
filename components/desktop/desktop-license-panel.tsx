"use client";

import { useEffect, useState } from "react";
import { Check, ChevronDown, Copy, KeyRound, Loader2 } from "lucide-react";

import { dashboardInputClass } from "@/components/dashboard-page-ui";
import { Button } from "@/components/ui/button";
import type { DesktopLicenseStatus } from "@/lib/desktop-api";
import { cn } from "@/lib/utils";

import { DesktopLicensePurchaseDialog } from "./desktop-license-purchase-dialog";

const SHOP_TIME_ZONE = "Africa/Nairobi";
const DAY_MS = 86_400_000;
/** The last week of a period is shown in the highlight colour. */
const FINAL_STRETCH_MS = 7 * DAY_MS;

const INK = "text-[var(--order-ink,#121A16)]";
const MUTED = "text-[color-mix(in_srgb,var(--order-ink,#121A16)_55%,transparent)]";
const HAIRLINE = "border-[color-mix(in_srgb,var(--order-ink,#121A16)_12%,transparent)]";
const FOREST = "var(--pos-primary,#1D4B3B)";
const TERRACOTTA = "var(--kiosk-highlight,#A55237)";

function parse(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : t;
}

function fmtDate(ms: number): string {
  return new Date(ms).toLocaleDateString("en-KE", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: SHOP_TIME_ZONE,
  });
}

function fmtDateTime(ms: number): string {
  return new Date(ms).toLocaleString("en-KE", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: SHOP_TIME_ZONE,
  });
}

function planLabel(s: DesktopLicenseStatus): string {
  if (s.state === "trial" || s.state === "trial_expired") return "Free trial";
  if (!s.plan) return "Licence";
  return `${s.plan.charAt(0).toUpperCase()}${s.plan.slice(1)} licence`;
}

function stateLabel(s: DesktopLicenseStatus): string {
  switch (s.state) {
    case "active":
      return "Active";
    case "trial":
      return "Running";
    case "expired":
    case "trial_expired":
      return "Ended";
    case "invalid":
      return "Not valid";
    default:
      return s.state;
  }
}

/** Splits a duration into whole days, hours, minutes and seconds. */
function split(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return {
    d: Math.floor(total / 86_400),
    h: Math.floor((total % 86_400) / 3600),
    m: Math.floor((total % 3600) / 60),
    s: total % 60,
  };
}

function shortMachineId(id: string): string {
  const head = id.replace(/[^0-9a-f]/gi, "").slice(0, 16).toUpperCase();
  return head.match(/.{1,4}/g)?.join("-") ?? head;
}

/** Ticks once a second while mounted. Null until the first client render. */
function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

function CountdownUnit({ value, unit, pad }: { value: number; unit: string; pad: boolean }) {
  return (
    <div className="flex flex-col items-start">
      <span className="font-mono text-[34px] font-medium leading-none tracking-[-0.04em] tabular-nums sm:text-[44px]">
        {pad ? String(value).padStart(2, "0") : value}
      </span>
      <span className={cn("mt-1.5 text-[10px] uppercase tracking-[0.12em]", MUTED)}>{unit}</span>
    </div>
  );
}

function Countdown({ ms, tone }: { ms: number; tone: string }) {
  const { d, h, m, s } = split(ms);
  return (
    <div
      className="flex items-start gap-3 sm:gap-5"
      style={{ color: tone }}
      role="timer"
      aria-label={`${d} days, ${h} hours and ${m} minutes left`}
    >
      <CountdownUnit value={d} unit={d === 1 ? "day" : "days"} pad={false} />
      <span aria-hidden className="font-mono text-[34px] leading-none opacity-30 sm:text-[44px]">
        :
      </span>
      <CountdownUnit value={h} unit="hrs" pad />
      <span aria-hidden className="font-mono text-[34px] leading-none opacity-30 sm:text-[44px]">
        :
      </span>
      <CountdownUnit value={m} unit="min" pad />
      <span aria-hidden className="font-mono text-[34px] leading-none opacity-30 sm:text-[44px]">
        :
      </span>
      <CountdownUnit value={s} unit="sec" pad />
    </div>
  );
}

/**
 * The licence period as a line: renewal (or trial activation) on the left,
 * expiry on the right, the elapsed part filled in and a marker where today sits.
 */
function PeriodLine({
  start,
  startLabel,
  end,
  now,
  tone,
}: {
  start: number | null;
  startLabel: string;
  end: number;
  now: number;
  tone: string;
}) {
  const span = start != null ? end - start : 0;
  const pct =
    start != null && span > 0 ? Math.min(100, Math.max(0, ((now - start) / span) * 100)) : null;
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const id = window.requestAnimationFrame(() => setDrawn(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

  return (
    <div className="w-full">
      <div className="relative h-5">
        <div className={cn("absolute inset-x-0 top-1/2 border-t", HAIRLINE)} />
        {/* Day ticks for periods up to a quarter — a calendar's worth of hairlines. */}
        {start != null && span > 0 && span <= 92 * DAY_MS
          ? Array.from({ length: Math.floor(span / DAY_MS) - 1 }, (_, i) => (
              <span
                key={i}
                aria-hidden
                className="absolute top-1/2 h-1.5 w-px -translate-y-1/2 bg-[color-mix(in_srgb,var(--order-ink,#121A16)_14%,transparent)]"
                style={{ left: `${((i + 1) * DAY_MS * 100) / span}%` }}
              />
            ))
          : null}
        {pct != null ? (
          <>
            <div
              className="absolute left-0 top-1/2 h-[3px] -translate-y-1/2 transition-[width] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ width: drawn ? `${pct}%` : "0%", background: tone }}
            />
            <span
              aria-hidden
              className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-[var(--op-surface,#FCFAF5)] transition-[left] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ left: drawn ? `${pct}%` : "0%", borderColor: tone }}
            />
          </>
        ) : null}
        <span aria-hidden className="absolute left-0 top-1/2 h-3 w-px -translate-y-1/2 bg-[var(--order-ink,#121A16)]" />
        <span aria-hidden className="absolute right-0 top-1/2 h-3 w-px -translate-y-1/2 bg-[var(--order-ink,#121A16)]" />
      </div>
      <div className="mt-1.5 flex items-start justify-between gap-4 text-[12px]">
        <div>
          <p className={MUTED}>{startLabel}</p>
          <p className={cn("font-mono tabular-nums", INK)} title={start != null ? fmtDateTime(start) : undefined}>
            {start != null ? fmtDate(start) : "—"}
          </p>
        </div>
        {pct != null ? (
          <p className={cn("self-end font-mono tabular-nums", MUTED)}>{Math.floor(pct)}% used</p>
        ) : null}
        <div className="text-right">
          <p className={MUTED}>{now >= end ? "Expired" : "Expires"}</p>
          <p className={cn("font-mono tabular-nums", INK)} title={fmtDateTime(end)}>
            {fmtDate(end)}
          </p>
        </div>
      </div>
    </div>
  );
}

type Props = {
  license: DesktopLicenseStatus | null;
  /** Owner may paste a key. */
  canApplyKey: boolean;
  /** May buy a licence online. */
  canBuy: boolean;
  licenseKey: string;
  onLicenseKeyChange: (v: string) => void;
  applying: boolean;
  onApply: () => void;
  onInstalled: () => void;
};

/** Settings → Desktop & LAN → Licence: how long this till may keep selling. */
export function DesktopLicensePanel({
  license,
  canApplyKey,
  canBuy,
  licenseKey,
  onLicenseKeyChange,
  applying,
  onApply,
  onInstalled,
}: Props) {
  const now = useNow();
  const [buyOpen, setBuyOpen] = useState(false);
  // A locked till needs the key field, so it starts open; otherwise it stays folded away.
  const [keyOpen, setKeyOpen] = useState(() => Boolean(license?.readOnly));
  const [copied, setCopied] = useState(false);

  if (!license) return null;

  const start = parse(license.activatedAt);
  const end = parse(license.expiresAt);
  const left = end != null && now != null ? end - now : null;
  const ended =
    license.state === "expired" || license.state === "trial_expired" || (left != null && left <= 0);
  const invalid = license.state === "invalid";
  const lifetime = !ended && !invalid && end == null && license.state === "active";
  const finalStretch = left != null && left > 0 && left <= FINAL_STRETCH_MS;
  const tone = ended || invalid || finalStretch ? TERRACOTTA : FOREST;
  const trial = license.state === "trial" || license.state === "trial_expired";
  const startLabel = trial ? "Activated" : "Renewed";
  const machineId = license.machineId ?? "";

  async function copyMachineId() {
    if (!machineId) return;
    try {
      await navigator.clipboard.writeText(machineId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the id stays visible to read out.
    }
  }

  return (
    <section
      className={cn("rounded-[2px] border bg-[var(--op-surface,#FCFAF5)]", HAIRLINE)}
      aria-labelledby="licence-heading"
    >
      <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-8">
        {/* Left: what you have, and how long it lasts. */}
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 id="licence-heading" className={cn("font-serif text-[26px] leading-none", INK)}>
              {planLabel(license)}
            </h2>
            <span className="text-[12px] font-medium" style={{ color: tone }}>
              {stateLabel(license)}
            </span>
          </div>

          {lifetime ? (
            <p className={cn("text-sm", INK)}>Paid once — this licence never expires.</p>
          ) : left != null && left > 0 ? (
            <Countdown ms={left} tone={tone} />
          ) : ended && end != null ? (
            <p className="text-sm" style={{ color: TERRACOTTA }}>
              Ended {fmtDateTime(end)}. Sales and stock changes are paused; reports stay open.
            </p>
          ) : (
            <p className={cn("text-sm", invalid ? "" : MUTED)} style={invalid ? { color: TERRACOTTA } : undefined}>
              {license.message}
            </p>
          )}

          {finalStretch ? (
            <p className="text-[12px]" style={{ color: TERRACOTTA }}>
              Renew before it runs out — selling stops when the clock reaches zero.
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            {canBuy ? (
              <Button type="button" size="sm" onClick={() => setBuyOpen(true)}>
                {license.state === "active" ? "Add time" : "Get a licence"}
              </Button>
            ) : null}
            {canApplyKey ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-expanded={keyOpen}
                onClick={() => setKeyOpen((v) => !v)}
              >
                <KeyRound className="size-3.5" />
                I have a key
                <ChevronDown className={cn("size-3.5 transition-transform", keyOpen && "rotate-180")} />
              </Button>
            ) : null}
          </div>
        </div>

        {/* Right: the period as a line, then this machine. */}
        <div className="min-w-0 space-y-5 lg:border-l lg:pl-8 lg:border-[color-mix(in_srgb,var(--order-ink,#121A16)_12%,transparent)]">
          {end != null && now != null ? (
            <PeriodLine
              start={start}
              startLabel={startLabel}
              end={end}
              now={now}
              tone={tone}
            />
          ) : start != null ? (
            <div className="text-[12px]">
              <p className={MUTED}>{startLabel}</p>
              <p className={cn("font-mono tabular-nums", INK)}>{fmtDateTime(start)}</p>
            </div>
          ) : null}

          <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2 text-[12px]">
            {machineId ? (
              <>
                <dt className={MUTED}>Machine ID</dt>
                <dd className="flex min-w-0 items-center gap-2">
                  <span className={cn("truncate font-mono", INK)} title={machineId}>
                    {shortMachineId(machineId)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyMachineId()}
                    className={cn("inline-flex items-center gap-1 underline-offset-2 hover:underline", MUTED)}
                    aria-label="Copy the full machine ID"
                  >
                    {copied ? <Check className="size-3" aria-hidden /> : <Copy className="size-3" aria-hidden />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </dd>
              </>
            ) : null}
            {license.keySource ? (
              <>
                <dt className={MUTED}>Last checked</dt>
                <dd className={cn("min-w-0", license.keySyncOk === false ? "" : INK)}
                  style={license.keySyncOk === false ? { color: TERRACOTTA } : undefined}
                >
                  {license.keySource === "synced"
                    ? "Platform key"
                    : license.keySource === "baked"
                      ? "Built-in key"
                      : "Trial only"}
                  {license.keySyncedAt ? (
                    <span className={MUTED}> · checked {fmtDateTime(parse(license.keySyncedAt) ?? 0)}</span>
                  ) : null}
                  {license.keySyncOk === false ? " · last sync failed" : null}
                </dd>
              </>
            ) : null}
          </dl>
        </div>
      </div>

      {keyOpen && canApplyKey ? (
        <div className={cn("space-y-2 border-t p-4 sm:px-5", HAIRLINE)}>
          <label htmlFor="license-key" className={cn("text-[12px]", MUTED)}>
            Paste the licence key you were sent. It only works on this machine.
          </label>
          <textarea
            id="license-key"
            className={cn(dashboardInputClass(), "min-h-[4.5rem] py-2 font-mono text-xs sm:h-auto")}
            value={licenseKey}
            onChange={(e) => onLicenseKeyChange(e.target.value)}
            disabled={applying}
          />
          <Button type="button" size="sm" disabled={applying || !licenseKey.trim()} onClick={onApply}>
            {applying ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Checking…
              </>
            ) : (
              "Apply key"
            )}
          </Button>
        </div>
      ) : null}

      {canBuy ? (
        <DesktopLicensePurchaseDialog open={buyOpen} onOpenChange={setBuyOpen} onInstalled={onInstalled} />
      ) : null}
    </section>
  );
}
