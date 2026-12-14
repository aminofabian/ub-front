"use client";

import type { ReactNode } from "react";

import { KioskLogo } from "@/components/brand/kiosk-logo";
import { cn } from "@/lib/utils";

type DesktopBootShellProps = {
  message: string;
  title?: string;
  /** When omitted or idle, no progress dots (form-ready state). */
  status?: "loading" | "error" | "success" | "idle";
  children?: ReactNode;
  className?: string;
  /** Wider panel for multi-step setup wizards. */
  wide?: boolean;
  /** 0–100: shows the thick startup meter with the elapsed counter. */
  progress?: number;
  /** Milliseconds since this screen started, for the counter. */
  elapsedMs?: number;
};

function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/**
 * Branded splash for desktop first-run flows — setup wizard, backend boot,
 * and install-status probe. Matches the platform logomark used in the dock
 * icon and PWA manifest.
 */
export function DesktopBootShell({
  message,
  title,
  status = "loading",
  children,
  className,
  wide = false,
  progress,
  elapsedMs = 0,
}: DesktopBootShellProps) {
  const progressValue =
    typeof progress === "number"
      ? Math.min(100, Math.max(0, progress))
      : null;
  const showMeter = status === "loading" && progressValue !== null;
  const meterValue = progressValue ?? 0;

  return (
    <main
      className={cn(
        "premium-portal relative flex min-h-dvh items-center justify-center overflow-hidden px-5 py-10 sm:px-8",
        className,
      )}
      style={{
        background:
          "radial-gradient(120% 80% at 8% 0%, color-mix(in srgb, var(--op-accent) 7%, transparent) 0%, transparent 52%), radial-gradient(90% 70% at 100% 100%, color-mix(in srgb, var(--op-highlight, #a55237) 5%, transparent) 0%, transparent 48%), linear-gradient(165deg, #f7f4ed 0%, #f4f1ea 48%, #f7f4ed 100%)",
      }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.35]"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.45'/%3E%3C/svg%3E\")",
          backgroundSize: "180px 180px",
        }}
      />

      <div
        className={cn(
          "relative z-[1] flex w-full flex-col items-center gap-5 text-center",
          wide ? "max-w-lg" : "max-w-sm",
        )}
      >
        <KioskLogo
          size="lg"
          variant="auth"
          plain
          showTagline
          tagline="Point of sale"
          layout="inline"
          markClassName={cn(
            "saturate-50",
            status === "loading" && "animate-pulse",
          )}
        />

        <div className="space-y-1.5 px-1">
          {title ? (
            <h1
              className="text-[1.6rem] font-normal tracking-[-0.02em] text-[var(--op-ink)] sm:text-[2rem]"
              style={{
                fontFamily:
                  'var(--font-cormorant), Georgia, "Times New Roman", serif',
              }}
            >
              {title}
            </h1>
          ) : null}
          <p
            className="mx-auto max-w-[38ch] text-[13.5px] leading-[1.7] text-[var(--op-muted)]"
            role={status === "loading" ? "status" : undefined}
            aria-live="polite"
          >
            {message}
          </p>
        </div>

        {showMeter ? (
          <div className="w-full max-w-[26rem] text-left">
            <div className="mb-2 flex items-end justify-between gap-3">
              <span className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--op-muted)]">
                <span
                  className="size-1.5 rounded-full bg-[var(--op-highlight)] animate-pulse"
                  aria-hidden
                />
                Opening the shop
              </span>
              <span className="flex items-baseline gap-2">
                <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--op-muted)]">
                  elapsed
                </span>
                <span className="font-mono text-[1.7rem] leading-none tracking-[-0.04em] tabular-nums text-[var(--op-ink)]">
                  {formatElapsed(elapsedMs)}
                </span>
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Opening the shop"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(meterValue)}
              className="h-11 overflow-hidden rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] sm:h-12"
            >
              <div
                className="desktop-progress-fill h-full w-full origin-left bg-[var(--op-accent)]"
                style={{ transform: `scaleX(${meterValue / 100})` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--op-muted)]">
              <span>Starting on this PC</span>
              <span className="tabular-nums">{Math.round(meterValue)}%</span>
            </div>
          </div>
        ) : status === "loading" ? (
          <div className="flex items-center gap-1.5" aria-hidden>
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="h-1.5 w-1.5 rounded-full bg-[var(--op-accent)] animate-pulse"
                style={{ animationDelay: `${i * 180}ms` }}
              />
            ))}
          </div>
        ) : null}

        {children}
      </div>
    </main>
  );
}
