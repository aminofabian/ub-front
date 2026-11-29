import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import { KioskWave } from "@/components/ui/kiosk-wave";

export type KioskTicketTone = "quiet" | "ok" | "warn" | "danger";

const TAG_TONE: Record<KioskTicketTone, string> = {
  quiet: "bg-muted text-muted-foreground",
  ok: "bg-emerald-50 text-emerald-700",
  warn: "bg-amber-50 text-amber-800",
  danger: "bg-red-50 text-red-700",
};

/** A status chip for a ticket: counts, differences, where a sale stands. */
export function KioskTicketTag({
  children,
  tone = "quiet",
}: {
  children: ReactNode;
  tone?: KioskTicketTone;
}) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full shrink-0 items-center truncate rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]",
        TAG_TONE[tone],
      )}
    >
      {children}
    </span>
  );
}

/**
 * The web ticket: a brand head and a paper stub with a wave along the join.
 *
 * The wave is a row of radial-gradient circles in `--card`, not a clip path or an SVG, so it renders in the last
 * Chrome that runs on Windows 7 (109) and in old Safari without a polyfill. The head is intentionally the only dark
 * band: count screens can show dozens of these at once, and the paper body keeps the figures readable.
 */
export function KioskTicket({
  title,
  meta,
  right,
  children,
  className,
  dense = false,
}: {
  title: ReactNode;
  meta?: ReactNode;
  right?: ReactNode;
  children?: ReactNode;
  className?: string;
  dense?: boolean;
}) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[14px] border border-border bg-card shadow-[0_10px_24px_-24px_rgba(15,23,20,0.55)]",
        className,
      )}
    >
      <div
        className={cn(
          "flex items-start gap-2 bg-primary text-primary-foreground",
          dense ? "px-3 py-2" : "px-4 py-3",
        )}
      >
        <div className="min-w-0 flex-1">
          <h3
            className={cn(
              "min-w-0 font-semibold leading-snug tracking-[-0.01em]",
              dense ? "line-clamp-2 text-[13.5px]" : "line-clamp-2 text-[15px]",
            )}
          >
            {title}
          </h3>
          {meta ? (
            <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-primary-foreground opacity-80">
              {meta}
            </p>
          ) : null}
        </div>
        {right ? <div className="shrink-0 pt-0.5">{right}</div> : null}
      </div>
      <div className={cn("relative bg-card", dense ? "px-3 pb-3 pt-4" : "px-4 pb-4 pt-5")}>
        <KioskWave
          className="absolute -top-[10px] left-0 h-[11px] w-full"
          style={{ color: "var(--card, #fff)" }}
        />
        {children}
      </div>
    </div>
  );
}
