/**
 * Client helpers for the Till Print Bridge (localhost ESC/POS on the till PC).
 *
 * Cloud Palmart cannot print to USB printers — the browser must POST raw bytes to
 * a process on the till machine (this bridge or Palmart Desktop's device server).
 *
 * Supports macOS/Linux (CUPS), Windows (PowerShell till bridge), and network ESC/POS (TCP 9100).
 */

import { drawerKickJobBytes } from "@/lib/escpos-cash-tender";
import { shareInflight } from "@/lib/share-inflight";

export const TILL_PRINT_BRIDGE_URL =
  (typeof process !== "undefined" &&
    process.env.NEXT_PUBLIC_TILL_PRINT_BRIDGE_URL?.trim()) ||
  "http://127.0.0.1:19500";

/** Machine-local printer name override when branch settings differ per till. */
const LOCAL_PRINTER_KEY = "palmart:till-printer-cups:v1";
/** Optional machine-local network raw target: { host, port }. */
const LOCAL_NETWORK_KEY = "palmart:till-printer-network:v1";

export type TillBridgeHealth = {
  ok?: boolean;
  platform?: string;
  cups?: boolean;
  lpstat?: boolean;
  spooler?: boolean;
  powershell?: boolean;
  networkRaw?: boolean;
  /** Windows raw engine id, e.g. v5-bypass-epson */
  printEngine?: string;
  /** Windows 10/11 USB discovery revision. Absent on older helpers. */
  listEngine?: string;
  /** Set by the Windows 7 helper. */
  win7?: boolean;
  /** Receipt queue the Windows installer picked, so no Detect click is needed. */
  printerName?: string | null;
  /**
   * "queue" once this helper can read the drawer switch through a named printer
   * queue. Older helpers omit it.
   */
  drawerSwitch?: string;
  /** True when this helper keeps itself up to date (installed macOS / Linux helpers). */
  selfUpdate?: boolean;
  /** Short fingerprint of the running helper. */
  build?: string;
  port?: number;
  /**
   * `false` when the helper refuses this site until someone allows it on this PC
   * (ADR 0075). Absent on helpers that do not check sites.
   */
  approved?: boolean;
};

/** Error name: the helper refuses this site until it is allowed on this PC (ADR 0075). */
export const TILL_BRIDGE_NOT_APPROVED_ERROR = "TillBridgeNotApprovedError";
/** Error name: the helper refuses that network printer address or port (ADR 0075). */
export const TILL_BRIDGE_TARGET_NOT_ALLOWED_ERROR = "TillBridgeTargetNotAllowedError";

/** True when the helper is running but this site has not been allowed on this PC. */
export function tillBridgeNeedsApproval(health: TillBridgeHealth | null): boolean {
  return Boolean(health?.ok) && health?.approved === false;
}

/** What to do when the helper refuses this site. */
export function tillBridgeApprovalHint(siteHost?: string | null): string {
  const site =
    siteHost?.trim() ||
    (typeof window !== "undefined" ? window.location.host : "") ||
    "this site";
  return `The printer helper on this PC has not allowed ${site} yet. On this computer, open Kiosk Print Bridge (or Kiosk POS → Settings → Desktop), allow ${site}, then try again.`;
}

export const TILL_BRIDGE_TARGET_HINT =
  "The printer helper only sends to printers on this shop's network (an address like 192.168.x.x) on ports 9100–9109. Check the printer's IP address and port.";

/**
 * The error to throw for a non-OK helper response. The two ADR 0075 refusals get a
 * named error and plain words; anything else keeps the helper's own text.
 */
export function tillBridgeErrorFromBody(
  status: number,
  text: string,
  fallback: string,
  siteHost?: string | null,
): Error {
  let code: unknown = null;
  try {
    code = (JSON.parse(text) as { error?: unknown } | null)?.error ?? null;
  } catch {
    // Plain-text error from an older helper.
  }
  if (status === 403 && code === "origin-not-approved") {
    const e = new Error(tillBridgeApprovalHint(siteHost));
    e.name = TILL_BRIDGE_NOT_APPROVED_ERROR;
    return e;
  }
  if (code === "printer-target-not-allowed") {
    const e = new Error(TILL_BRIDGE_TARGET_HINT);
    e.name = TILL_BRIDGE_TARGET_NOT_ALLOWED_ERROR;
    return e;
  }
  return new Error(text.trim() || fallback);
}

/** True for refusals that the same request can never get past (no point retrying). */
export function isTillBridgeRefusal(e: unknown): boolean {
  return (
    e instanceof Error &&
    (e.name === TILL_BRIDGE_NOT_APPROVED_ERROR || e.name === TILL_BRIDGE_TARGET_NOT_ALLOWED_ERROR)
  );
}

async function bridgeResponseError(res: Response, fallback: string): Promise<Error> {
  const text = await res.text().catch(() => "");
  return tillBridgeErrorFromBody(res.status, text, fallback);
}

/** Health value once a named printer queue can answer the drawer switch. */
export const TILL_BRIDGE_DRAWER_SWITCH = "queue";

/** True when a running helper is too old to record a drawer opening with no sale. */
export function tillBridgeNeedsDrawerUpdate(health: TillBridgeHealth | null): boolean {
  if (!health?.ok) return false;
  return health.drawerSwitch !== TILL_BRIDGE_DRAWER_SWITCH;
}

/**
 * Ask a self-updating helper to look for its update now instead of at its next six-hourly
 * check. Sends nothing: the helper only ever fetches from its own fixed source.
 */
export async function nudgeTillBridgeUpdate(): Promise<void> {
  try {
    await fetch(`${TILL_PRINT_BRIDGE_URL}/update/check`, {
      ...LOOPBACK_FETCH,
      method: "POST",
    });
  } catch {
    // The helper checks on its own schedule anyway.
  }
}

/** Minimum Windows print engine required for Epson/ePOS USB receipts. */
export const REQUIRED_WIN_PRINT_ENGINE = "v5-bypass-epson";
/** Windows 10/11 helpers older than this miss USB Printing Support ports. */
export const REQUIRED_WIN_LIST_ENGINE = "usb-pnp-v2";

export type TillCupsPrinter = {
  name: string;
  uri: string;
  isDefault: boolean;
  likelyThermal: boolean;
};

export type TillCupsPrinterList = {
  ok: boolean;
  platform?: string | null;
  printers: TillCupsPrinter[];
  /** Best guess for a receipt printer (thermal hint, else default, else sole queue). */
  suggested: string | null;
  defaultName: string | null;
};

export type TillBridgePrintTarget = {
  /** Local spooler / CUPS / Windows printer name. */
  name?: string | null;
  /** Network ESC/POS host (Ethernet/Wi‑Fi printers). */
  host?: string | null;
  port?: number | null;
};

export type TillNetworkTarget = {
  host: string;
  port: number;
};

/**
 * Error name used when a print job timed out. The bytes may already be spooled, so a
 * job that fails this way must never be resent automatically.
 */
export const TILL_PRINT_TIMEOUT_ERROR = "TillPrintTimeoutError";

/** Health check must not hang the checkout — the bridge is on localhost. */
const BRIDGE_HEALTH_TIMEOUT_MS = 4_000;
/** Spooling a receipt can take a moment on a busy Windows queue. */
const BRIDGE_PRINT_TIMEOUT_MS = 25_000;
const BRIDGE_DRAWER_TIMEOUT_MS = 8_000;

/** Abort a bridge call rather than leaving the receipt hanging forever. */
function bridgeTimeoutSignal(timeoutMs: number): {
  signal: AbortSignal;
  done: () => void;
} {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  return { signal: controller.signal, done: () => window.clearTimeout(timer) };
}

/**
 * Chrome/Edge 142+ gate requests from an https page to 127.0.0.1 behind the
 * "Local Network Access" permission. Declaring the target as loopback makes
 * Chrome raise the permission prompt (and exempts the call from mixed-content
 * blocking); without it the request fails as a CORS error and looks like the
 * bridge is down. Browsers that do not know the option ignore it.
 */
const LOOPBACK_FETCH: RequestInit = {
  mode: "cors",
  cache: "no-store",
  ...({ targetAddressSpace: "loopback" } as object),
};

/**
 * State of the browser's loopback-network permission for this site, or null
 * where the browser has no such permission (Safari, Firefox, older Chrome).
 */
export async function queryLoopbackPermission(): Promise<PermissionState | null> {
  if (typeof navigator === "undefined" || !navigator.permissions?.query) {
    return null;
  }
  for (const name of ["loopback-network", "local-network"]) {
    try {
      const status = await navigator.permissions.query({
        name: name as PermissionName,
      });
      return status.state;
    } catch {
      // Unknown permission name in this browser — try the next.
    }
  }
  return null;
}

/** Copy to show instead of "bridge not running" when the browser is the blocker. */
export const LOOPBACK_BLOCKED_HINT =
  "This browser is blocking the printer helper on this PC. Click the lock icon next to the address, open Site settings, set Local network / Loopback to Allow, reload, then Detect again.";

/**
 * True when the till bridge responds on localhost (run `pnpm till-print-bridge`).
 * Retried once: a bridge still spooling the previous receipt can miss the first probe,
 * and a false negative here silently skips the auto-print.
 */
export async function isTillPrintBridgeUp(): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const health = await fetchTillBridgeHealth();
    if (health?.ok) {
      return true;
    }
    if (attempt === 0) {
      await new Promise((resolve) => window.setTimeout(resolve, 400));
    }
  }
  return false;
}

export async function fetchTillBridgeHealth(): Promise<TillBridgeHealth | null> {
  return shareInflight("till-bridge:health", async () => {
    const { signal, done } = bridgeTimeoutSignal(BRIDGE_HEALTH_TIMEOUT_MS);
    try {
      const res = await fetch(`${TILL_PRINT_BRIDGE_URL}/health`, {
        ...LOOPBACK_FETCH,
        method: "GET",
        signal,
      });
      if (!res.ok) return null;
      return (await res.json()) as TillBridgeHealth;
    } catch {
      return null;
    } finally {
      done();
    }
  });
}

/**
 * The receipt printer to connect without asking, or null when a person should choose.
 *
 * Only a certain answer is taken: exactly one queue that looks like a receipt printer.
 * The system default is deliberately ignored: on most computers that is an office A4
 * printer, and a receipt sent there wastes a page for every sale.
 */
export function autoPickReceiptPrinter(
  list: Pick<TillCupsPrinterList, "printers"> | null | undefined,
): string | null {
  const thermal = (list?.printers ?? []).filter(
    (p) => p.likelyThermal && p.name.trim(),
  );
  return thermal.length === 1 ? thermal[0].name.trim() : null;
}

/** List local printers on this machine via the till bridge. */
export async function fetchTillCupsPrinters(): Promise<TillCupsPrinterList> {
  const res = await fetch(`${TILL_PRINT_BRIDGE_URL}/printers`, {
    ...LOOPBACK_FETCH,
    method: "GET",
  });
  if (!res.ok) {
    throw await bridgeResponseError(
      res,
      `Till print bridge returned HTTP ${res.status} listing printers.`,
    );
  }
  const data = (await res.json()) as TillCupsPrinterList;
  return {
    ok: Boolean(data.ok),
    platform: typeof data.platform === "string" ? data.platform : null,
    printers: Array.isArray(data.printers) ? data.printers : [],
    suggested: typeof data.suggested === "string" ? data.suggested : null,
    defaultName: typeof data.defaultName === "string" ? data.defaultName : null,
  };
}

export function getLocalTillCupsName(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const v = window.localStorage.getItem(LOCAL_PRINTER_KEY)?.trim();
    return v || null;
  } catch {
    return null;
  }
}

export function setLocalTillCupsName(name: string | null): void {
  if (typeof window === "undefined") return;
  try {
    const t = name?.trim() || "";
    if (!t) window.localStorage.removeItem(LOCAL_PRINTER_KEY);
    else window.localStorage.setItem(LOCAL_PRINTER_KEY, t);
  } catch {
    // ignore quota / private mode
  }
}

export function getLocalTillNetworkTarget(): TillNetworkTarget | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_NETWORK_KEY)?.trim();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { host?: unknown; port?: unknown };
    const host = typeof parsed.host === "string" ? parsed.host.trim() : "";
    const port =
      typeof parsed.port === "number" && Number.isFinite(parsed.port)
        ? Math.trunc(parsed.port)
        : 9100;
    if (!host) return null;
    return { host, port: port > 0 && port <= 65535 ? port : 9100 };
  } catch {
    return null;
  }
}

export function setLocalTillNetworkTarget(
  target: TillNetworkTarget | null,
): void {
  if (typeof window === "undefined") return;
  try {
    if (!target?.host?.trim()) {
      window.localStorage.removeItem(LOCAL_NETWORK_KEY);
      return;
    }
    window.localStorage.setItem(
      LOCAL_NETWORK_KEY,
      JSON.stringify({
        host: target.host.trim(),
        port: target.port > 0 && target.port <= 65535 ? target.port : 9100,
      }),
    );
  } catch {
    // ignore
  }
}

/** Send raw ESC/POS bytes to the till bridge (local spooler or TCP 9100). */
export async function printEscPosViaTillBridge(
  escpos: Blob,
  target: string | TillBridgePrintTarget,
): Promise<void> {
  const opts: TillBridgePrintTarget =
    typeof target === "string" ? { name: target } : target ?? {};
  const name = opts.name?.trim() || "";
  const host = opts.host?.trim() || "";
  const port =
    opts.port != null && Number.isFinite(opts.port)
      ? Math.trunc(opts.port)
      : 9100;

  if (!host && !name) {
    throw new Error("No receipt printer configured for this branch.");
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/octet-stream",
  };
  if (host) {
    headers["X-Printer-Host"] = host;
    headers["X-Printer-Port"] = String(port > 0 ? port : 9100);
  }
  if (name) {
    headers["X-Printer-Cups-Name"] = name;
  }

  const { signal, done } = bridgeTimeoutSignal(BRIDGE_PRINT_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${TILL_PRINT_BRIDGE_URL}/print`, {
      ...LOOPBACK_FETCH,
      method: "POST",
      headers,
      body: escpos,
      signal,
    });
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") {
      // The job may already be spooled — callers must not retry and print twice.
      const timeout = new Error(
        "The receipt printer did not respond. Check that it is on, has paper, and is not paused.",
      );
      timeout.name = TILL_PRINT_TIMEOUT_ERROR;
      throw timeout;
    }
    throw e;
  } finally {
    done();
  }
  if (!res.ok) {
    throw await bridgeResponseError(
      res,
      `Till print bridge returned HTTP ${res.status}. Is the till print bridge running?`,
    );
  }
}

/**
 * Pulse the cash drawer via the receipt printer RJ12 port.
 * Posted to `/print` with the kick bytes in the body, so a till bridge that
 * can print a receipt can open the drawer even when it has no `/drawer/kick`.
 */
export async function kickCashDrawerViaTillBridge(
  target: string | TillBridgePrintTarget,
): Promise<void> {
  const opts: TillBridgePrintTarget =
    typeof target === "string" ? { name: target } : target ?? {};
  const name = opts.name?.trim() || "";
  const host = opts.host?.trim() || "";
  const port =
    opts.port != null && Number.isFinite(opts.port)
      ? Math.trunc(opts.port)
      : 9100;

  if (!host && !name) {
    throw new Error("No receipt printer configured for this branch.");
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/octet-stream",
  };
  if (host) {
    headers["X-Printer-Host"] = host;
    headers["X-Printer-Port"] = String(port > 0 ? port : 9100);
  }
  if (name) {
    headers["X-Printer-Cups-Name"] = name;
  }

  const raw = drawerKickJobBytes();
  const copy = new ArrayBuffer(raw.byteLength);
  new Uint8Array(copy).set(raw);

  const { signal, done } = bridgeTimeoutSignal(BRIDGE_DRAWER_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${TILL_PRINT_BRIDGE_URL}/print`, {
      ...LOOPBACK_FETCH,
      method: "POST",
      headers,
      body: new Blob([copy], { type: "application/octet-stream" }),
      signal,
    });
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") {
      throw new Error("The printer did not answer in time.");
    }
    throw e;
  } finally {
    done();
  }
  if (!res.ok) {
    throw await bridgeResponseError(
      res,
      `Till print bridge returned HTTP ${res.status} kicking the cash drawer.`,
    );
  }
}

export type DrawerSwitchReading =
  | { readable: true; pinHigh: boolean }
  | { readable: false; reason: "queue" | "timeout" | "no-printer" | "bridge-down" };

const STATUS_REASONS = new Set(["queue", "timeout", "no-printer"]);

/**
 * Ask the till bridge whether the drawer's open switch is high.
 * A CUPS or Windows queue cannot answer; only a raw network printer can.
 */
export async function readDrawerSwitch(
  target: { host: string; port: number } | null,
  printerName?: string | null,
): Promise<DrawerSwitchReading> {
  const headers: Record<string, string> = {};
  if (target?.host) {
    headers["X-Printer-Host"] = target.host;
    headers["X-Printer-Port"] = String(target.port > 0 ? target.port : 9100);
  }
  const queue = printerName?.trim();
  if (queue) headers["X-Printer-Cups-Name"] = queue;
  const { signal, done } = bridgeTimeoutSignal(BRIDGE_DRAWER_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${TILL_PRINT_BRIDGE_URL}/drawer/status`, {
      ...LOOPBACK_FETCH,
      method: "POST",
      headers,
      signal,
    });
  } catch {
    return { readable: false, reason: "bridge-down" };
  } finally {
    done();
  }
  if (res.status === 404) return { readable: false, reason: "no-printer" };
  if (!res.ok) return { readable: false, reason: "bridge-down" };
  const body = (await res.json().catch(() => null)) as {
    readable?: boolean;
    pinHigh?: boolean;
    reason?: string;
  } | null;
  if (body?.readable === true && typeof body.pinHigh === "boolean") {
    return { readable: true, pinHigh: body.pinHigh };
  }
  const reason = body?.reason && STATUS_REASONS.has(body.reason) ? body.reason : "no-printer";
  return { readable: false, reason: reason as "queue" | "timeout" | "no-printer" };
}

export const TILL_BRIDGE_START_HINT =
  "The bridge must run on THIS computer (the one with the printer), not another PC. Windows 10/11: unzip and run Install-Kiosk-Print-Bridge.cmd (no Node.js). Windows 7: download the Windows 7 package and run Install-Kiosk-Print-Bridge-Win7.cmd. macOS: Install Kiosk Print Bridge.command. Linux: bash install-kiosk-print-bridge.sh.";
