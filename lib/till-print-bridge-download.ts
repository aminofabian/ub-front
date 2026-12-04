/**
 * Download URLs + OS detection for the Till Print Bridge installer package.
 */

export type TillBridgeDownloadOs =
  | "macos"
  | "windows"
  | "windows7"
  | "linux"
  | "unknown";

export const TILL_BRIDGE_DOWNLOADS = {
  macos: "/downloads/kiosk-till-print-bridge-macos.zip",
  windows: "/downloads/kiosk-till-print-bridge-windows.zip",
  /** One-file Windows 10/11 installer: the zip embedded in a .cmd. */
  windowsOneClick: "/downloads/Install-Kiosk-Print-Bridge.cmd",
  windows7: "/downloads/kiosk-till-print-bridge-windows7.zip",
  linux: "/downloads/kiosk-till-print-bridge-linux.zip",
} as const;

/** True when UA looks like Windows 7 / Server 2008 R2. */
export function isWindows7UserAgent(
  ua = typeof navigator !== "undefined" ? navigator.userAgent : "",
): boolean {
  // NT 6.1 = Windows 7 / Server 2008 R2
  return /Windows NT 6\.1/i.test(ua || "");
}

export function detectTillBridgeDownloadOs(
  ua = typeof navigator !== "undefined" ? navigator.userAgent : "",
): TillBridgeDownloadOs {
  const s = ua || "";
  if (/Windows/i.test(s)) {
    return isWindows7UserAgent(s) ? "windows7" : "windows";
  }
  if (/Mac OS X|Macintosh/i.test(s)) return "macos";
  if (/Linux/i.test(s) && !/Android/i.test(s)) return "linux";
  return "unknown";
}

export function tillBridgeDownloadHref(
  os: TillBridgeDownloadOs = detectTillBridgeDownloadOs(),
): string {
  if (os === "windows7") return TILL_BRIDGE_DOWNLOADS.windows7;
  if (os === "windows") return TILL_BRIDGE_DOWNLOADS.windows;
  if (os === "linux") return TILL_BRIDGE_DOWNLOADS.linux;
  // Default to macOS package when unknown (common for our tills); user can pick others.
  return TILL_BRIDGE_DOWNLOADS.macos;
}

export function tillBridgeDownloadLabel(os: TillBridgeDownloadOs): string {
  switch (os) {
    case "windows7":
      return "Download for Windows 7";
    case "windows":
      return "Download for Windows";
    case "linux":
      return "Download for Linux";
    case "macos":
      return "Download for macOS";
    default:
      return "Download Print Bridge";
  }
}

/**
 * macOS and Linux: one line for Terminal that downloads the package and runs its installer.
 * A file fetched this way is not marked as a browser download, so macOS does not block the
 * unsigned installer ("Apple could not verify ..."). Always the platform's own host, like
 * the helper's updates.
 */
export const TILL_BRIDGE_TERMINAL_INSTALL =
  "curl -fsSL https://kiosk.ke/downloads/install-print-bridge.sh | bash";

/** True where the Terminal line applies. */
export function tillBridgeHasTerminalInstall(os: TillBridgeDownloadOs): boolean {
  return os === "macos" || os === "linux";
}

/**
 * Microsoft Store product ID of the Kiosk Print Bridge app, or null until the product
 * is reserved in Partner Center (docs/plans/PRINT_BRIDGE_MICROSOFT_STORE_PLAN.md).
 * While null, Windows shops see only the direct download.
 */
export const KIOSK_PRINT_BRIDGE_STORE_ID: string | null = null;

/**
 * The Store page for this system, or null. Windows 10/11 only: the Store app needs
 * Windows 10 1809 or later, so Windows 7 keeps the direct download alone. The direct
 * download stays offered beside it — both install the same kind of helper.
 */
export function tillBridgeStoreUrl(
  os: TillBridgeDownloadOs,
  storeId: string | null = KIOSK_PRINT_BRIDGE_STORE_ID,
): string | null {
  const id = storeId?.trim();
  if (os !== "windows" || !id || !/^[A-Za-z0-9]{12}$/.test(id)) return null;
  return `https://apps.microsoft.com/detail/${id}`;
}

/** How the person is installing the helper, for the progress steps. */
export type TillBridgeInstallVia = "download" | "terminal" | "store";

/** The one thing to do with the download, in the words of the system it was made for. */
export function tillBridgeInstallHint(os: TillBridgeDownloadOs): string {
  switch (os) {
    case "windows":
      return "Open Install-Kiosk-Print-Bridge.cmd in Downloads and click Run.";
    case "windows7":
      return "Unzip it and open Install-Kiosk-Print-Bridge-Win7.cmd.";
    case "macos":
      return "Unzip it and double-click Install Kiosk Print Bridge.command.";
    case "linux":
      return "Unzip it and run install-kiosk-print-bridge.sh.";
    default:
      return "Unzip it and run the installer inside.";
  }
}

function clickDownload(href: string, filename: string): void {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Placeholder the pack script leaves in the one-file installer. */
const ORIGIN_PLACEHOLDER = "__PALMART_ORIGIN__";

/**
 * Windows 10/11: hand out the single .cmd with this site's origin baked in, so
 * the installer can pre-grant browser local-network access for this tenant
 * (custom domains included) and open Cashier when it is done. Falls back to
 * the zip if the one-file installer is not deployed.
 */
export async function downloadTillPrintBridgeWindowsOneClick(): Promise<boolean> {
  if (typeof document === "undefined" || typeof window === "undefined") return false;
  try {
    const res = await fetch(TILL_BRIDGE_DOWNLOADS.windowsOneClick, { cache: "no-store" });
    if (!res.ok) return false;
    const text = await res.text();
    if (!text.includes(ORIGIN_PLACEHOLDER)) return false;
    const origin = window.location.origin;
    const safeOrigin = /^https?:\/\/[A-Za-z0-9.\-]+(:\d+)?$/.test(origin) ? origin : "";
    const body = text.replace(ORIGIN_PLACEHOLDER, safeOrigin);
    const url = URL.createObjectURL(new Blob([body], { type: "application/octet-stream" }));
    try {
      clickDownload(url, "Install-Kiosk-Print-Bridge.cmd");
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }
    return true;
  } catch {
    return false;
  }
}

/** Trigger a browser download of the installer for this OS. */
export async function downloadTillPrintBridge(
  os: TillBridgeDownloadOs = detectTillBridgeDownloadOs(),
): Promise<void> {
  if (typeof document === "undefined") return;
  if (os === "windows" && (await downloadTillPrintBridgeWindowsOneClick())) {
    return;
  }
  const href = tillBridgeDownloadHref(os);
  clickDownload(href, href.split("/").pop() || "kiosk-till-print-bridge.zip");
}
