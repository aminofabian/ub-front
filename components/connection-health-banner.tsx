"use client";

import { useEffect, useState } from "react";

import {
  getConnectionHealth,
  subscribeConnectionHealth,
  type ConnectionHealth,
} from "@/lib/connection-health";
import { isRemoteDesktopClient, requestHostProbe } from "@/lib/host-reachability";
import { cn } from "@/lib/utils";

const COPY: Record<
  Exclude<ConnectionHealth, "ok">,
  { label: string; hint: string }
> = {
  offline: {
    label: "You're offline",
    hint: "Your work is safe. This will catch up when the network is back.",
  },
  unstable: {
    label: "Reconnecting",
    hint: "The server is slow to answer. Retrying on its own — nothing to do.",
  },
};

/**
 * LAN till (another device on `http://<lan-ip>:5050`) whose shop computer
 * stopped answering. No Reload here: over plain http the page can't be cached,
 * so a reload lands on the browser's "can't reach this site" page.
 */
const LAN_HOST_DOWN_COPY = {
  label: "Can't reach the till computer",
  hint: "Your work is safe on this device and sends when it's back. Don't refresh this page.",
};

/**
 * Ambient connection strip. Replaces the "Request failed" toast for transport
 * failures: it never interrupts, it disappears on its own when a request
 * succeeds, and it never blames the user for a gateway timeout.
 */
export function ConnectionHealthBanner() {
  const [state, setState] = useState<ConnectionHealth>("ok");
  // Read after mount: the desktop static export renders without `window`.
  const [lanTill, setLanTill] = useState(false);

  useEffect(() => {
    setLanTill(isRemoteDesktopClient());
    setState(getConnectionHealth());
    return subscribeConnectionHealth(setState);
  }, []);

  const lanHostDown = lanTill && state === "offline";

  // While the till computer is down, confirm before leaving the page. Desktop
  // and Android browsers honour this; iPad Safari mostly ignores it, hence the
  // copy.
  useEffect(() => {
    if (!lanHostDown) {
      return;
    }
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Older browsers need returnValue set to show the prompt.
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [lanHostDown]);

  if (state === "ok") {
    return null;
  }

  const copy = lanHostDown ? LAN_HOST_DOWN_COPY : COPY[state];

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "shrink-0 border-b px-4 py-2 sm:px-6",
        "border-border bg-muted/60 text-foreground",
        "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200",
      )}
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className={cn(
            "size-2 shrink-0 rounded-full bg-muted-foreground",
            state === "unstable" && "motion-safe:animate-pulse",
          )}
        />
        <p className="min-w-0 text-sm">
          <span className="font-medium">{copy.label}</span>
          <span className="text-muted-foreground"> — {copy.hint}</span>
        </p>
        <button
          type="button"
          onClick={() => (lanHostDown ? void requestHostProbe() : window.location.reload())}
          className="ml-auto shrink-0 text-sm font-medium underline underline-offset-4 hover:no-underline"
        >
          {lanHostDown ? "Check again" : "Reload"}
        </button>
      </div>
    </div>
  );
}
