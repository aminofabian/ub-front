"use client";

import { Download } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  detectTillBridgeDownloadOs,
  downloadTillPrintBridge,
  tillBridgeDownloadHref,
  tillBridgeDownloadLabel,
  TILL_BRIDGE_DOWNLOADS,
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
