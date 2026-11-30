"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  TillBridgeTerminalInstall,
  useTillBridgeOs,
} from "@/components/cashier/till-bridge-download-button";
import {
  downloadTillPrintBridge,
  tillBridgeInstallHint,
  type TillBridgeDownloadOs,
} from "@/lib/till-print-bridge-download";

const DISMISS_KEY = "kiosk.till-bridge-update.drawer-queue";

function updateWasDismissed(): boolean {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

function rememberDismiss(): void {
  try {
    sessionStorage.setItem(DISMISS_KEY, "1");
  } catch {
    // Private mode. The message simply returns on the next page load.
  }
}

/** Asks whoever is at the till to download and run the printer-helper update. */
export function TillBridgeUpdateDialog({ needed }: { needed: boolean }) {
  const [dismissed, setDismissed] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const os = useTillBridgeOs() ?? "unknown";

  useEffect(() => {
    setDismissed(updateWasDismissed());
  }, []);

  const dismiss = () => {
    rememberDismiss();
    setDismissed(true);
  };

  return (
    <Dialog open={needed && !dismissed} onOpenChange={(next) => { if (!next) dismiss(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Update the printer helper</DialogTitle>
          <DialogDescription>
            This computer&apos;s printer helper cannot record a drawer opening that has no sale and no drawout. Anyone at this till can update it.
          </DialogDescription>
        </DialogHeader>
        {os === "macos" ? (
          // No download on a Mac: macOS would block the unsigned installer.
          <TillBridgeTerminalInstall os="macos" />
        ) : (
          <>
            {downloaded ? <UpdateSteps os={os} /> : <BeforeDownload os={os} />}
            <TillBridgeTerminalInstall os={os} />
          </>
        )}
        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="outline" onClick={dismiss}>
            Not now
          </Button>
          {os === "macos" ? null : (
            <Button type="button" onClick={() => void startDownload(setDownloaded)}>
              {downloaded ? "Download again" : "Download the update"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BeforeDownload({ os }: { os: TillBridgeDownloadOs }) {
  return (
    <p className="text-[13px] leading-snug text-[var(--op-muted,#556159)]">
      The helper runs on this computer, next to the printer. Download puts the update in Downloads. {tillBridgeInstallHint(os)} Selling can continue.
    </p>
  );
}

function UpdateSteps({ os }: { os: TillBridgeDownloadOs }) {
  return (
    <ol className="list-decimal space-y-1 pl-5 text-[13px] leading-snug text-[var(--op-ink,#121A16)]">
      {stepsFor(os).map((step) => (
        <li key={step}>{step}</li>
      ))}
    </ol>
  );
}

function stepsFor(os: TillBridgeDownloadOs): string[] {
  if (os === "windows") {
    return [
      "Open Downloads.",
      "Open Install-Kiosk-Print-Bridge.cmd and click Run.",
      "Leave this page open. This message closes when the helper has restarted.",
    ];
  }
  const last =
    "Leave this page open. This message closes when the helper has restarted.";
  if (os === "macos") {
    return [
      "Open Downloads and double-click kiosk-till-print-bridge-macos.zip to unzip it.",
      "In that folder, double-click Install Kiosk Print Bridge.command.",
      "If macOS says it could not verify the file: click Done, open System Settings, Privacy & Security, scroll to Security and click Open Anyway.",
      last,
    ];
  }
  if (os === "linux") {
    return [
      "Open Downloads and unzip kiosk-till-print-bridge-linux.zip.",
      "In that folder, run: bash install-kiosk-print-bridge.sh",
      last,
    ];
  }
  if (os === "windows7") {
    return [
      "Open Downloads and unzip the file.",
      "Open Install-Kiosk-Print-Bridge-Win7.cmd in that folder.",
      last,
    ];
  }
  return [
    "Open Downloads and unzip the file.",
    "Run the installer in that folder.",
    last,
  ];
}

async function startDownload(markDownloaded: (done: boolean) => void): Promise<void> {
  await downloadTillPrintBridge();
  markDownloaded(true);
}
