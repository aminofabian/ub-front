"use client";

import { useEffect, useState, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";

import { WaitingBoxes } from "@/components/auth/waiting-boxes";
import styles from "@/components/auth/waiting-boxes.module.css";
import { Button } from "@/components/ui/button";
import { hardReloadTill } from "@/lib/stale-client";

/** Soft copy change — still waiting, no action yet. */
const NUDGE_MS = 5_000;
/** Show a refresh escape hatch — never leave cashiers stranded. */
const STUCK_MS = 10_000;

type Phase = "waiting" | "nudge" | "stuck";

type SessionWaitScreenProps = {
  title: string;
  message: string;
  footer?: ReactNode;
};

export function SessionWaitScreen({
  title,
  message,
  footer,
}: SessionWaitScreenProps) {
  const [phase, setPhase] = useState<Phase>("waiting");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const nudge = window.setTimeout(() => setPhase("nudge"), NUDGE_MS);
    const stuck = window.setTimeout(() => setPhase("stuck"), STUCK_MS);
    return () => {
      window.clearTimeout(nudge);
      window.clearTimeout(stuck);
    };
  }, []);

  const displayTitle =
    phase === "stuck"
      ? "The till didn't open"
      : phase === "nudge"
        ? "Still packing up"
        : title;

  const displayMessage =
    phase === "stuck"
      ? "A reload starts it again. Open tickets stay on this till."
      : phase === "nudge"
        ? "Taking a little longer. Move a crate if you like."
        : message;

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#f4f1ea] px-4 py-10 text-[#121a16]">
      <div className="w-full max-w-[40rem] text-center" role="status">
        <WaitingBoxes hold={phase === "stuck"}>
          <div key={phase} className={phase === "waiting" ? undefined : styles.swap}>
            <h1 className="font-serif mt-4 text-[clamp(1.85rem,4.8vw,2.35rem)] font-medium leading-none tracking-[-0.02em]">
              {displayTitle}
            </h1>
            <p
              className="mt-2.5 text-[clamp(0.875rem,2.2vw,1.03rem)] leading-snug text-[#556159]"
              aria-live="polite"
            >
              {displayMessage}
            </p>
          </div>
        </WaitingBoxes>
        {phase === "stuck" ? (
          <div className="mt-6 space-y-3">
            <Button
              type="button"
              className="w-full gap-2"
              disabled={busy}
              aria-busy={busy}
              onClick={() => {
                setBusy(true);
                void hardReloadTill();
              }}
            >
              <RefreshCw
                className={`size-4 shrink-0 ${busy ? "animate-spin" : ""}`}
                aria-hidden
              />
              {busy ? "Reloading…" : "Reload the till"}
            </Button>
            <p className="text-xs text-[#556159]">
              Or use the browser's refresh. Same thing.
            </p>
          </div>
        ) : null}
        {footer ? (
          <div className={phase === "stuck" ? "mt-3" : "mt-6"}>{footer}</div>
        ) : null}
      </div>
    </div>
  );
}
