"use client";

import { useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  detectTillBridgeDownloadOs,
  downloadTillPrintBridge,
  tillBridgeDownloadHref,
  tillBridgeDownloadLabel,
  tillBridgeHasTerminalInstall,
  TILL_BRIDGE_DOWNLOADS,
  TILL_BRIDGE_TERMINAL_INSTALL,
  type TillBridgeDownloadOs,
} from "@/lib/till-print-bridge-download";
import { cn } from "@/lib/utils";

type TillBridgeDownloadButtonProps = {
  compact?: boolean;
  className?: string;
  /** Force a specific package; default = detect from user agent. */
  os?: TillBridgeDownloadOs;
  /** When the bridge is already installed — label as update/reinstall. */
  update?: boolean;
  /**
   * Called when a download starts. A caller that then shows its own progress (waiting for
   * the helper, connecting the printer) passes this, and the toast is left out.
   */
  onDownloadStarted?: (os: TillBridgeDownloadOs) => void;
};

function toastForOs(os: TillBridgeDownloadOs): string {
  if (os === "windows7") {
    return "Download started. Unzip and run the Windows 7 installer, then Detect printers.";
  }
  if (os === "windows") {
    return "Download started. Open Install-Kiosk-Print-Bridge.cmd and click Run. It finds the printer and brings you back here.";
  }
  if (os === "macos") {
    return "Download started. Unzip it, double-click Install Kiosk Print Bridge.command, then Detect printers.";
  }
  if (os === "linux") {
    return "Download started. Unzip it, run install-kiosk-print-bridge.sh, then Detect printers.";
  }
  return "Download started. Unzip, run the installer once, then Detect printers.";
}

/**
 * Starts a zip download of the Till Print Bridge installer for this OS.
 */
export function TillBridgeDownloadButton({
  compact = false,
  className,
  os,
  update = false,
  onDownloadStarted,
}: TillBridgeDownloadButtonProps) {
  const resolved = os ?? detectTillBridgeDownloadOs();
  const label = update
    ? resolved === "windows7"
      ? "Update helper (Windows 7)"
      : resolved === "windows"
        ? "Update printer helper"
        : `Update helper (${tillBridgeDownloadLabel(resolved)})`
    : tillBridgeDownloadLabel(resolved);
  const onDownload = (target: TillBridgeDownloadOs) => {
    void downloadTillPrintBridge(target);
    if (onDownloadStarted) {
      onDownloadStarted(target);
      return;
    }
    toast.message(toastForOs(target), { duration: 8_000 });
  };

  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <div className={cn("flex flex-wrap items-center gap-1.5", compact && "gap-1")}>
        <Button
          type="button"
          variant={compact || update ? "outline" : "default"}
          size={compact ? "xs" : "sm"}
          onClick={() => onDownload(resolved === "windows7" ? "windows7" : resolved)}
        >
          <Download className="size-3.5" aria-hidden />
          {label}
        </Button>
      </div>
      {!compact ? (
        <p className="text-[10px] text-muted-foreground">
          Or:{" "}
          <a className="underline" href={TILL_BRIDGE_DOWNLOADS.macos} download>
            macOS
          </a>
          {" · "}
          <a className="underline" href={TILL_BRIDGE_DOWNLOADS.windows} download>
            Windows 10/11
          </a>
          {" · "}
          <a
            className="underline"
            href={TILL_BRIDGE_DOWNLOADS.windows7}
            download
          >
            Windows 7
          </a>
          {" · "}
          <a className="underline" href={TILL_BRIDGE_DOWNLOADS.linux} download>
            Linux
          </a>
          {" - "}
          <a
            className="underline"
            href={tillBridgeDownloadHref(resolved)}
            download
          >
            direct link
          </a>
        </p>
      ) : null}
    </div>
  );
}

/**
 * macOS / Linux: the install as one line to paste into Terminal. Offered beside the
 * download because macOS blocks the downloaded installer until it is allowed in System
 * Settings; this way there is nothing to allow. Renders nothing on other systems.
 */
export function TillBridgeTerminalInstall({
  os,
  compact = false,
  onCopied,
  className,
}: {
  os?: TillBridgeDownloadOs;
  compact?: boolean;
  /** Called once the line is on the clipboard, so the caller can start watching. */
  onCopied?: (os: TillBridgeDownloadOs) => void;
  className?: string;
}) {
  const resolved = os ?? detectTillBridgeDownloadOs();
  const [copied, setCopied] = useState(false);
  if (!tillBridgeHasTerminalInstall(resolved)) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(TILL_BRIDGE_TERMINAL_INSTALL);
    } catch {
      toast.message("Select the line and copy it by hand.", { duration: 6_000 });
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 4_000);
    onCopied?.(resolved);
  };

  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <p className={cn("leading-snug text-muted-foreground", compact ? "text-[10.5px]" : "text-[11.5px]")}>
        {resolved === "macos"
          ? "Skips the macOS warning: open Terminal, paste this line and press Return."
          : "Or open a terminal, paste this line and press Enter."}
      </p>
      <div className="flex items-stretch gap-1">
        <code
          className="min-w-0 flex-1 select-all overflow-x-auto whitespace-nowrap border border-border bg-background px-2 py-1.5 font-mono text-[10.5px] text-foreground"
        >
          {TILL_BRIDGE_TERMINAL_INSTALL}
        </code>
        <Button
          type="button"
          variant="outline"
          size={compact ? "xs" : "sm"}
          className="h-auto shrink-0"
          onClick={() => void copy()}
          aria-label="Copy the install line"
        >
          {copied ? (
            <Check className="size-3.5" aria-hidden />
          ) : (
            <Copy className="size-3.5" aria-hidden />
          )}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}

