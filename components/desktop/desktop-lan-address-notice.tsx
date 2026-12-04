"use client";

import Link from "next/link";
import { Network } from "lucide-react";
import { useEffect, useState } from "react";

import { APP_ROUTES } from "@/lib/config";
import { fetchDesktopLanStatus } from "@/lib/desktop-api";
import { isRemoteDesktopClient } from "@/lib/host-reachability";
import { IS_DESKTOP } from "@/lib/runtime";
import { cn } from "@/lib/utils";

/** The router usually reassigns on reboot or lease renewal; minutes is plenty. */
const RECHECK_MS = 5 * 60_000;
/**
 * Window focus re-checks at most this often: each status call runs `netsh`
 * on Windows, and cashiers alt-tab a lot.
 */
const FOCUS_RECHECK_MIN_MS = 60_000;

/** Fired by Settings after the LAN status changed, so the strip re-checks now. */
export const DESKTOP_LAN_STATUS_CHANGED_EVENT = "kiosk:desktop-lan-status-changed";

/**
 * Desktop window only: this PC's LAN address changed since the tablets were
 * given it, so every device saved on the old one has lost the till (they
 * can't be told the new address — they can't reach us). Point the person at
 * the computer to Settings, where the new code and the router advice are.
 * Hidden once someone confirms the devices were updated there.
 */
export function DesktopLanAddressNotice() {
  const [newHost, setNewHost] = useState<string | null>(null);

  useEffect(() => {
    // Only the desktop window itself (127.0.0.1); a LAN till can't be on a
    // changed address — it's reached us.
    if (!IS_DESKTOP || isRemoteDesktopClient()) {
      return;
    }
    let cancelled = false;
    let inFlight = false;
    let lastCheckAt = 0;
    const check = () => {
      if (inFlight) return;
      inFlight = true;
      lastCheckAt = Date.now();
      fetchDesktopLanStatus({ toast: false, softAuth: true })
        .then((status) => {
          if (cancelled) return;
          const changed = status.enabled && status.lanUrl && status.previousLanUrl;
          setNewHost(changed ? hostOf(status.lanUrl!) : null);
        })
        .catch(() => {
          /* best effort: say nothing rather than guess */
        })
        .finally(() => {
          inFlight = false;
        });
    };
    check();
    const timer = window.setInterval(check, RECHECK_MS);
    const onFocus = () => {
      if (Date.now() - lastCheckAt >= FOCUS_RECHECK_MIN_MS) check();
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener(DESKTOP_LAN_STATUS_CHANGED_EVENT, check);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(DESKTOP_LAN_STATUS_CHANGED_EVENT, check);
    };
  }, []);

  if (!newHost) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="shrink-0 border-b border-amber-400/35 bg-amber-50 text-amber-950 dark:border-amber-600/30 dark:bg-amber-950/35 dark:text-amber-50"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1.5 sm:px-4">
        <Network className="size-3.5 shrink-0 opacity-80" aria-hidden />
        <p className="min-w-0 flex-1 text-[11px] leading-snug sm:text-xs">
          <span className="font-semibold">Some tablets and phones may have lost the till.</span>{" "}
          This PC&apos;s network number changed to{" "}
          <code className="font-mono">{newHost}</code>; devices saved on the old one
          can&apos;t reach it.
        </p>
        <Link
          href={APP_ROUTES.desktopSettings}
          className={cn(
            "shrink-0 text-[11px] font-semibold underline underline-offset-2",
            "decoration-amber-700/50 hover:decoration-amber-900 dark:decoration-amber-200/50",
          )}
        >
          Show the new code →
        </Link>
      </div>
    </div>
  );
}

function hostOf(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}
