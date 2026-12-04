"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Download, Loader2, RefreshCw, RotateCcw } from "lucide-react";
import { toast } from "sonner";

import { DASHBOARD_SECTION_SURFACE } from "@/components/dashboard-page-ui";
import { showThemedConfirmToast } from "@/components/super-admin/themed-confirm-toast";
import { Button } from "@/components/ui/button";
import {
  checkDesktopUpdate,
  downloadDesktopUpdate,
  fetchDesktopUpdateStatus,
  installDesktopUpdate,
  type DesktopUpdateStatus,
} from "@/lib/desktop-update-api";
import { cn } from "@/lib/utils";

/** Poll while the shell is busy, so the progress and result show up on their own. */
const BUSY_POLL_MS = 1500;

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
}

function formatChecked(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleString("en-KE", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Nairobi",
  });
}

function headline(s: DesktopUpdateStatus): string {
  switch (s.state) {
    case "checking":
      return "Checking for updates…";
    case "up-to-date":
      return "Kiosk is up to date.";
    case "available":
      return `Version ${s.availableVersion} is available.`;
    case "downloading":
      return `Downloading version ${s.availableVersion}…`;
    case "ready":
      return `Version ${s.availableVersion} is downloaded and ready to install.`;
    case "installing":
      return "Installing — Kiosk will close and open again by itself.";
    case "error":
      return "Could not check for updates.";
    default:
      return "Not checked yet. Kiosk checks by itself when it is online.";
  }
}

/**
 * Settings → Desktop → Updates. The shell does the work (check, verified
 * download, clean stop of the till, install); this card only shows its state
 * and relays the owner's clicks. Selling is never blocked by any of it.
 */
export function DesktopUpdateCard() {
  const [status, setStatus] = useState<DesktopUpdateStatus | null>(null);
  const [acting, setActing] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setStatus(await fetchDesktopUpdateStatus());
    } catch {
      // While installing, the till is going down on purpose — keep saying so.
      setStatus((prev) =>
        prev?.state === "installing"
          ? prev
          : { enabled: false, state: "unavailable", disabledReason: null },
      );
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const busy =
    status?.state === "checking" ||
    status?.state === "downloading" ||
    status?.state === "installing";

  useEffect(() => {
    if (!busy) return;
    const id = window.setInterval(() => void refresh(), BUSY_POLL_MS);
    return () => window.clearInterval(id);
  }, [busy, refresh]);

  async function run(action: () => Promise<DesktopUpdateStatus>) {
    setActing(true);
    try {
      const next = await action();
      setStatus(next);
      if (next.rejected) toast.message(next.rejected);
    } catch {
      toast.error("The desktop app did not answer. Try again in a moment.");
    } finally {
      setActing(false);
    }
  }

  function onInstall() {
    showThemedConfirmToast({
      id: "desktop-install-update",
      title: `Install version ${status?.availableVersion ?? ""}?`,
      description:
        "Finish any open sale first. Kiosk closes, installs the update and opens again — usually one to three minutes. Saved and queued sales are kept.",
      confirmLabel: "Restart and install",
      onConfirm: async () => {
        try {
          const next = await installDesktopUpdate();
          setStatus(next);
          if (next.rejected) toast.message(next.rejected);
          else toast.message("Installing the update — Kiosk will reopen by itself.");
        } catch {
          // The till may already be going down; that is the expected path.
          toast.message("Installing the update — Kiosk will reopen by itself.");
        }
      },
    });
  }

  if (!status) return null;

  const received = status.receivedBytes ?? 0;
  const total = status.totalBytes ?? null;
  const percent = total && total > 0 ? Math.min(100, Math.round((received / total) * 100)) : null;

  return (
    <section className={cn(DASHBOARD_SECTION_SURFACE, "p-4")}>
      <div className="space-y-3">
          <div>
            <h2 className="flex items-center gap-2 text-[14px] font-semibold">
              <Download className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              Updates
            </h2>
            <p className="mt-0.5 pl-6 text-xs text-muted-foreground">
              {status.currentVersion
                ? `This PC runs Kiosk ${status.currentVersion}.`
                : "Kiosk version unknown."}{" "}
              Updates download while you keep selling; installing waits for you.
            </p>
          </div>

          {!status.enabled ? (
            <p className="text-xs text-muted-foreground">
              {status.state === "unavailable"
                ? "The desktop app did not answer, so updates cannot be checked right now."
                : `Automatic updates are off: ${status.disabledReason ?? "not available on this install."}`}
            </p>
          ) : (
            <>
              <p className="flex items-center gap-2 text-sm" aria-live="polite">
                {busy ? (
                  <Loader2 className="size-4 animate-spin text-muted-foreground" />
                ) : status.state === "up-to-date" ? (
                  <CheckCircle2 className="size-4 text-emerald-600" />
                ) : null}
                {headline(status)}
              </p>

              {status.state === "downloading" ? (
                <div className="space-y-1">
                  <div className="h-[3px] w-full overflow-hidden bg-muted">
                    <div
                      className="h-full bg-primary transition-[width] duration-500"
                      style={{ width: `${percent ?? 5}%` }}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {total ? `${formatMb(received)} of ${formatMb(total)}` : formatMb(received)}
                  </p>
                </div>
              ) : null}

              {status.error ? (
                <p className="text-sm text-amber-700 dark:text-amber-400">
                  {status.error}
                  {status.state === "error" ? " Selling is not affected." : null}
                </p>
              ) : null}

              {status.lastCheckedAt ? (
                <p className="text-xs text-muted-foreground">
                  Last checked {formatChecked(status.lastCheckedAt)}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center gap-2">
                {status.state === "ready" ? (
                  <Button type="button" size="sm" disabled={acting} onClick={onInstall}>
                    <RotateCcw className="size-3.5" />
                    Restart and install
                  </Button>
                ) : null}
                {status.state === "available" ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={acting}
                    onClick={() => void run(downloadDesktopUpdate)}
                  >
                    <Download className="size-3.5" />
                    Download update
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={acting || busy}
                  onClick={() => void run(checkDesktopUpdate)}
                >
                  <RefreshCw className="size-3.5" />
                  Check for updates
                </Button>
              </div>
            </>
          )}
      </div>
    </section>
  );
}
