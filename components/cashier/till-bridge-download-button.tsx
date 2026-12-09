"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import { toast } from "sonner";

import { MicrosoftStoreMark } from "@/components/brand/microsoft-store-mark";
import { Button } from "@/components/ui/button";
import {
  detectTillBridgeDownloadOs,
  downloadTillPrintBridge,
  tillBridgeDownloadHref,
  tillBridgeDownloadLabel,
  tillBridgeHasTerminalInstall,
  tillBridgeStoreUrl,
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
   * Called when a download starts, or the Microsoft Store page is opened (`via` "store").
   * A caller that then shows its own progress (waiting for the helper, connecting the
   * printer) passes this, and the toast is left out.
   */
  onDownloadStarted?: (os: TillBridgeDownloadOs, via?: "download" | "store") => void;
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
 * This computer's system, read after the page has loaded. The server cannot know it, so
 * reading it while rendering made the server and browser draw different buttons.
 * `null` until known.
 */
export function useTillBridgeOs(
  forced?: TillBridgeDownloadOs,
): TillBridgeDownloadOs | null {
  const [os, setOs] = useState<TillBridgeDownloadOs | null>(forced ?? null);
  useEffect(() => {
    setOs(forced ?? detectTillBridgeDownloadOs());
  }, [forced]);
  return os;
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
  const detected = useTillBridgeOs(os);
  if (!detected) return null;
  const resolved = detected;
  // A Mac never gets the downloaded installer: macOS blocks any unsigned file that came
  // through a browser ("Apple could not verify ..."). The Terminal line installs the same
  // helper and is never blocked, so on a Mac it is the only way offered.
  if (resolved === "macos") {
    return (
      <TillBridgeTerminalInstall
        os="macos"
        compact={compact}
        className={className}
        onCopied={onDownloadStarted}
      />
    );
  }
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
      onDownloadStarted(target, "download");
      return;
    }
    toast.message(toastForOs(target), { duration: 8_000 });
  };
  // Windows 10/11: the Microsoft Store app and the direct download, side by side.
  const storeUrl = tillBridgeStoreUrl(resolved);
  const onStore = () => {
    if (onDownloadStarted) {
      onDownloadStarted(resolved, "store");
      return;
    }
    toast.message(
      "Install Kiosk Print Bridge from the Microsoft Store, open it once, then Detect printers.",
      { duration: 8_000 },
    );
  };

  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <div className={cn("flex flex-wrap items-center gap-1.5", compact && "gap-1")}>
        {storeUrl ? (
          <Button
            asChild
            variant={compact || update ? "outline" : "default"}
            size={compact ? "xs" : "sm"}
          >
            <a href={storeUrl} target="_blank" rel="noopener noreferrer" onClick={onStore}>
              <MicrosoftStoreMark className="size-3.5" />
              Get it from Microsoft Store
            </a>
          </Button>
        ) : null}
        <Button
          type="button"
          variant={storeUrl || compact || update ? "outline" : "default"}
          size={compact ? "xs" : "sm"}
          onClick={() => onDownload(resolved === "windows7" ? "windows7" : resolved)}
        >
          <Download className="size-3.5" aria-hidden />
          {storeUrl ? (update ? "Update direct download" : "Direct download") : label}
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
  const detected = useTillBridgeOs(os);
  const [copied, setCopied] = useState(false);
  if (!detected || !tillBridgeHasTerminalInstall(detected)) return null;
  const resolved = detected;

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
          ? "Copy this line. Open Terminal (press Cmd+Space, type Terminal, press Return), paste it and press Return."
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

