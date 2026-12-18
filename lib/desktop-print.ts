"use client";

import {
  apiRequest,
  fetchBranches,
  fetchSaleReceiptThermal,
  fetchWebOrderReceiptThermal,
  isAuthRecoveryError,
} from "@/lib/api";
import {
  attemptDrawerKick,
  createDrawerKickReporter,
} from "@/lib/cash-drawer-kick";
import {
  CASH_DRAWER_KICK_ARM_EVENT,
  CASH_DRAWER_KICK_CANCEL_EVENT,
  CASH_DRAWER_KICKED_EVENT,
  newDrawerEventId,
  type CashDrawerKickedDetail,
  type DrawerKickReason,
} from "@/lib/cash-drawer-watch";
import {
  fetchDesktopPrinterConfig,
  kickDesktopCashDrawer,
} from "@/lib/desktop-api";
import {
  appendCashTenderEscPos,
  drawerKickJobBytes,
  withoutTrailingDrawerKick,
  type CashTenderEscPos,
} from "@/lib/escpos-cash-tender";
import { IS_DESKTOP } from "@/lib/runtime";
import {
  printerConnectionOf,
  reportTillPrinterStatus,
} from "@/lib/till-printer-report";
import {
  buildSupplyInvoiceEscPos,
  type SupplyInvoiceReceiptSnapshot,
} from "@/lib/supply-invoice-receipt";
import { buildSupplyInvoiceRasterEscPos } from "@/lib/supply-invoice-raster";
import {
  buildGroceryInvoiceEscPos,
  type GroceryInvoiceReceiptSnapshot,
} from "@/lib/grocery-invoice-receipt";
import {
  buildTillSlipEscPos,
  type TillSlip,
  type TillSlipKind,
} from "@/lib/till-slip";
import {
  fetchTillCupsPrinters,
  getLocalTillCupsName,
  getLocalTillNetworkTarget,
  isTillBridgeRefusal,
  isTillPrintBridgeUp,
  kickCashDrawerViaTillBridge,
  printEscPosViaTillBridge,
  TILL_BRIDGE_START_HINT,
  TILL_PRINT_BRIDGE_URL,
  TILL_PRINT_TIMEOUT_ERROR,
} from "@/lib/till-print-bridge";
import { toast } from "sonner";

/** Default thermal roll width for ESC/POS and browser print (80mm). */
export const DESKTOP_THERMAL_WIDTH_MM = 80;

export type LocalReceiptPrinterTarget = {
  /** Spooler / CUPS / Windows printer name from branch settings. */
  cupsName?: string | null;
  /** Network ESC/POS host (Ethernet/Wi‑Fi, typically port 9100). */
  host?: string | null;
  port?: number | null;
  /** When set, re-fetch branch receipt settings if cupsName is missing. */
  branchId?: string | null;
};

export type PrintPosReceiptOptions = {
  /**
   * Open the cash drawer before the receipt is spooled. A separate job —
   * the pulse must not ride inside the receipt bytes.
   */
  openDrawer?: boolean;
  /** Why this pulse is being sent. A receipt button is a reprint. */
  drawerReason?: DrawerKickReason;
  /** Skip toasts — used for automatic post-sale print so cashiers can sell without a printer. */
  quiet?: boolean;
};

/**
 * Let the kick leave the printer buffer before the receipt job starts.
 * The pulse goes first: a kick glued on after the cut stalls these tills,
 * and a kick sent after a successful print is the one that never arrives.
 */
const DRAWER_BEFORE_RECEIPT_MS = 300;

async function openDrawerBeforeReceipt(
  printer: LocalReceiptPrinterTarget | null | undefined,
  notice: { reason: DrawerKickReason; saleId: string | null },
): Promise<void> {
  let opened = false;
  try {
    opened = await kickCashDrawer(printer, notice);
  } catch {
    return;
  }
  if (!opened) return;
  await new Promise((resolve) =>
    window.setTimeout(resolve, DRAWER_BEFORE_RECEIPT_MS),
  );
}

function hasCupsTarget(target?: LocalReceiptPrinterTarget | null): boolean {
  return Boolean(target?.cupsName?.trim());
}

function hasNetworkTarget(target?: LocalReceiptPrinterTarget | null): boolean {
  return Boolean(target?.host?.trim());
}

async function resolvePrinterTarget(
  printer?: LocalReceiptPrinterTarget | null,
): Promise<LocalReceiptPrinterTarget | null> {
  const localCups = getLocalTillCupsName();
  const localNet = getLocalTillNetworkTarget();

  // Per-machine override wins so a new till can use a different queue / IP.
  if (localCups || localNet) {
    return {
      cupsName: localCups || printer?.cupsName?.trim() || null,
      host: localNet?.host || printer?.host?.trim() || null,
      port: localNet?.port ?? printer?.port ?? null,
      branchId: printer?.branchId ?? null,
    };
  }

  if (hasCupsTarget(printer) || hasNetworkTarget(printer)) {
    return {
      cupsName: printer?.cupsName?.trim() || null,
      host: printer?.host?.trim() || null,
      port: printer?.port ?? null,
      branchId: printer?.branchId ?? null,
    };
  }

  const branchId = printer?.branchId?.trim();
  let cupsName: string | null = null;
  if (branchId) {
    try {
      const list = await fetchBranches();
      const branch = list.find((b) => b.id === branchId);
      cupsName = branch?.receipt?.printerCupsName?.trim() || null;
    } catch {
      // leave null
    }
  }
  return {
    cupsName,
    host: printer?.host?.trim() || null,
    port: printer?.port ?? null,
    branchId: branchId || printer?.branchId || null,
  };
}

/**
 * Retry a receipt once. Skipped for print timeouts, where the job may already be
 * spooled and a second attempt would hand the customer two receipts.
 */
async function withOneRetry(run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (e) {
    // A timeout may have printed; a refusal (ADR 0075) will be refused again.
    if ((e instanceof Error && e.name === TILL_PRINT_TIMEOUT_ERROR) || isTillBridgeRefusal(e)) {
      throw e;
    }
    await new Promise((resolve) => window.setTimeout(resolve, 600));
    await run();
  }
}

async function prepareThermalEscPos(
  saleId: string,
  widthMm: number,
  cashTender?: CashTenderEscPos | null,
): Promise<Blob> {
  const escpos = await fetchSaleReceiptThermal(
    saleId,
    widthMm,
    cashTender?.received ?? null,
  );
  let raw = withoutTrailingDrawerKick(new Uint8Array(await escpos.arrayBuffer()));
  if (cashTender && cashTender.received > 0) {
    raw = appendCashTenderEscPos(raw, cashTender, widthMm);
  }
  // Copy into a fresh ArrayBuffer. A subarray view is not a BlobPart under
  // the TypeScript lib this production build type-checks with.
  const copy = new ArrayBuffer(raw.byteLength);
  new Uint8Array(copy).set(raw);
  return new Blob([copy], { type: "application/octet-stream" });
}

/** Cached sidecar printer config so every sale does not re-read printer.json. */
let desktopPrinterCfgAt = 0;
let desktopPrinterCfgOk = false;
const DESKTOP_PRINTER_CFG_TTL_MS = 30_000;
let warnedNoDesktopPrinterAt = 0;

async function desktopPrinterIsConfigured(): Promise<boolean> {
  const now = Date.now();
  if (now - desktopPrinterCfgAt < DESKTOP_PRINTER_CFG_TTL_MS) return desktopPrinterCfgOk;
  try {
    const cfg = await fetchDesktopPrinterConfig();
    const mode = (cfg.mode || "").trim();
    desktopPrinterCfgOk =
      (mode === "cups" && Boolean(cfg.cupsName?.trim())) ||
      (mode === "network" && Boolean(cfg.host?.trim()));
  } catch {
    // Can't read the config — let the backend try; it reports its own error.
    desktopPrinterCfgOk = true;
  }
  desktopPrinterCfgAt = now;
  return desktopPrinterCfgOk;
}

/** At most once every few minutes — the cashier should not be nagged per sale. */
function warnNoDesktopPrinterOnce(): void {
  const now = Date.now();
  if (now - warnedNoDesktopPrinterAt < 5 * 60_000) return;
  warnedNoDesktopPrinterAt = now;
  toast.message(
    "No receipt printer is set up on this till. The receipt is on screen \u2014 set the printer under Settings \u2192 Desktop & LAN.",
    { duration: 8_000 },
  );
}

/** Encode raw ESC/POS for the desktop backend's JSON print endpoint. */
function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Send client-rendered ESC/POS through the shop computer. A LAN till cannot
 * reach the shop PC's sidecar on 127.0.0.1:19500; the backend forwards these
 * bytes to that sidecar, which owns the configured receipt printer.
 */
async function printEscPosOnDesktop(raw: Uint8Array): Promise<void> {
  await apiRequest<void>("/api/v1/desktop/devices/print/raw", {
    method: "POST",
    body: { dataBase64: bytesToBase64(raw) },
    toast: false,
  });
}

/**
 * Print a completed sale on the configured ESC/POS printer.
 *
 * Cloud (online) cashier:
 *   1. Java API builds ESC/POS + cut bytes
 *   2. Browser POSTs to Till Print Bridge on this PC (127.0.0.1:19500)
 *   3. Bridge sends raw to CUPS / Windows spooler / TCP 9100
 *
 * Palmart Desktop: JVM device bridge (Settings → Desktop & LAN).
 *
 * Pass `cashTender` when the on-screen receipt shows Received / Change so
 * thermal print matches even before the API has persisted cash_received.
 * Pass `opts.openDrawer` for cash tenders. The drawer pulse is its own job,
 * sent before the receipt, so the slip is not stalled and the kick is not
 * dropped on the way out.
 */
export async function printPosReceipt(
  saleId: string,
  widthMm: number = DESKTOP_THERMAL_WIDTH_MM,
  printer?: LocalReceiptPrinterTarget | null,
  cashTender?: CashTenderEscPos | null,
  opts?: PrintPosReceiptOptions,
): Promise<boolean> {
  const id = saleId.trim();
  const openDrawer = Boolean(opts?.openDrawer);
  const quiet = Boolean(opts?.quiet);
  const drawerNotice = {
    reason: opts?.drawerReason ?? "REPRINT",
    saleId: id || null,
  };
  if (!id) {
    window.print();
    return false;
  }

  if (IS_DESKTOP) {
    // The sidecar's default mode is `file` (receipts.log) and it answers 200
    // for it, so without this check a till with no printer configured shows
    // "Sent to receipt printer" while nothing prints.
    if (!(await desktopPrinterIsConfigured())) {
      if (!openDrawer) warnNoDesktopPrinterOnce();
      return false;
    }
    try {
      if (openDrawer) {
        await openDrawerBeforeReceipt(printer, drawerNotice);
      }
      const params = new URLSearchParams({ widthMm: String(widthMm) });
      if (cashTender?.received != null && cashTender.received > 0) {
        params.set("cashReceived", String(cashTender.received));
      }
      await apiRequest<void>(
        `/api/v1/desktop/devices/print/sale/${encodeURIComponent(id)}?${params}`,
        { method: "POST", toast: false },
      );
      if (!quiet) toast.success("Sent to receipt printer.");
      return true;
    } catch (e) {
      if (!quiet) {
        toast.error(
          e instanceof Error
            ? e.message
            : "Could not reach the printer. Check Settings → Desktop & LAN → Printer.",
        );
      }
      throw e;
    }
  }

  const resolved = await resolvePrinterTarget(printer);
  const cupsName = resolved?.cupsName?.trim() || "";
  const host = resolved?.host?.trim() || "";

  const kickTarget: LocalReceiptPrinterTarget = {
    cupsName: cupsName || null,
    host: host || null,
    port: resolved?.port ?? 9100,
    branchId: resolved?.branchId ?? printer?.branchId ?? null,
  };
  if (openDrawer) {
    await openDrawerBeforeReceipt(kickTarget, drawerNotice);
  }

  // Printer status for Super Admin (ADR 0065). Fire-and-forget, throttled.
  const reportBranch = kickTarget.branchId;
  const reportTarget = printerConnectionOf(kickTarget);

  if (!cupsName && !host) {
    void reportTillPrinterStatus({
      outcome: "no_printer",
      connection: "none",
      branchId: reportBranch,
    });
    if (!quiet && !openDrawer) {
      toast.message("No printer on this till. The receipt is on screen.", {
        duration: 6_000,
      });
    }
    return false;
  }

  const bridgeUp = await isTillPrintBridgeUp();
  if (!bridgeUp) {
    void reportTillPrinterStatus({
      outcome: "bridge_down",
      ...reportTarget,
      branchId: reportBranch,
    });
    if (!quiet) {
      toast.message(
        "Printer helper is not running. The receipt is on screen — you can still sell.",
        { duration: 7_000 },
      );
    }
    return false;
  }

  try {
    // Retried once: building the ESC/POS needs an API round-trip, so a single slow
    // response or bridge hiccup should not cost the cashier the automatic receipt.
    await withOneRetry(async () => {
      const escpos = await prepareThermalEscPos(id, widthMm, cashTender);
      await printEscPosViaTillBridge(escpos, {
        name: cupsName || null,
        host: host || null,
        port: resolved?.port ?? 9100,
      });
    });
    if (!quiet) toast.success("Sent to receipt printer.");
    void reportTillPrinterStatus({
      outcome: "printed",
      ...reportTarget,
      branchId: reportBranch,
    });
    return true;
  } catch (e) {
    // A timeout may still have printed, so it is not reported as a failure.
    if (!(e instanceof Error && e.name === TILL_PRINT_TIMEOUT_ERROR)) {
      void reportTillPrinterStatus({
        outcome: "failed",
        ...reportTarget,
        failure: e instanceof Error ? e.message : null,
        branchId: reportBranch,
      });
    }
    if (!quiet) {
      const msg =
        e instanceof Error ? e.message : "Could not reach the receipt printer.";
      toast.error(msg, { duration: 10_000 });
    }
    throw e;
  }
}

const reportDrawerKickFailure = createDrawerKickReporter({
  log: (level, line, cause) => {
    if (level === "error") console.error(line, cause);
    else console.warn(line);
  },
  toast: (kind, text, options) => {
    if (kind === "error") toast.error(text, options);
    else toast.message(text, options);
  },
  isAuthRecovery: isAuthRecoveryError,
});

/**
 * Desktop till: hand the padded pulse to the local device bridge as a normal
 * print job. The bridge forwards whatever body it receives, so this opens the
 * drawer on a shell that still substitutes a 10-byte pulse for `/drawer/kick`.
 */
async function kickDesktopDrawer(): Promise<void> {
  const raw = drawerKickJobBytes();
  const copy = new ArrayBuffer(raw.byteLength);
  new Uint8Array(copy).set(raw);
  try {
    const res = await fetch(`${TILL_PRINT_BRIDGE_URL}/print`, {
      method: "POST",
      mode: "cors",
      headers: { "Content-Type": "application/octet-stream" },
      body: new Blob([copy], { type: "application/octet-stream" }),
    });
    if (res.ok) return;
  } catch {
    // The shell's print port did not answer; try the Java kick below.
  }
  await kickDesktopCashDrawer();
}

/**
 * Open the cash drawer via the receipt printer (ESC/POS kick on RJ12).
 * Call for a cash (or cash-split) tender — independent of receipt print.
 *
 * Never rejects. A failure is logged to the console and shown as a toast (one
 * shared id, so repeated failures replace each other instead of stacking) so
 * the cashier knows to open the drawer by hand. A till with no printer at all
 * is told once per page load. Pass `quiet` to log only.
 */
function publishKick(name: string, detail: unknown) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

export async function kickCashDrawer(
  printer?: LocalReceiptPrinterTarget | null,
  opts?: { quiet?: boolean; reason?: DrawerKickReason; saleId?: string | null },
): Promise<boolean> {
  const clientEventId = newDrawerEventId();
  const openedAt = new Date().toISOString();
  publishKick(CASH_DRAWER_KICK_ARM_EVENT, { at: Date.parse(openedAt) });
  const result = await attemptDrawerKick({
    isDesktop: IS_DESKTOP,
    kickDesktop: kickDesktopDrawer,
    findPrinter: async () => {
      const resolved = await resolvePrinterTarget(printer);
      const name = resolved?.cupsName?.trim() || null;
      const host = resolved?.host?.trim() || null;
      if (!name && !host) return null;
      return { name, host, port: resolved?.port ?? 9100 };
    },
    isBridgeUp: isTillPrintBridgeUp,
    kickViaBridge: kickCashDrawerViaTillBridge,
  });
  if (result.ok) {
    const detail: CashDrawerKickedDetail = {
      clientEventId,
      openedAt,
      reason: opts?.reason ?? "UNKNOWN",
      saleId: opts?.saleId ?? null,
    };
    publishKick(CASH_DRAWER_KICKED_EVENT, detail);
    return true;
  }
  publishKick(CASH_DRAWER_KICK_CANCEL_EVENT, {});
  reportDrawerKickFailure(result, opts?.quiet);
  return false;
}

/**
 * Print a storefront web-order pickup ticket on the branch thermal printer.
 * Same till-bridge path as POS receipts. Quiet on missing printer when
 * `opts.quiet` is set (used for background auto-print).
 */
export async function printWebOrderReceipt(
  orderId: string,
  widthMm: number = DESKTOP_THERMAL_WIDTH_MM,
  printer?: LocalReceiptPrinterTarget | null,
  opts?: { quiet?: boolean },
): Promise<boolean> {
  const id = orderId.trim();
  if (!id) {
    return false;
  }

  const quiet = Boolean(opts?.quiet);

  if (IS_DESKTOP) {
    try {
      const params = new URLSearchParams({ widthMm: String(widthMm) });
      await apiRequest<void>(
        `/api/v1/desktop/devices/print/web-order/${encodeURIComponent(id)}?${params}`,
        { method: "POST", toast: false },
      );
      if (!quiet) toast.success("Web order sent to receipt printer.");
      return true;
    } catch (e) {
      toast.error(
        e instanceof Error
          ? e.message
          : "Could not auto-print web order. Check Settings → Desktop & LAN → Printer.",
        { duration: quiet ? 8_000 : 10_000 },
      );
      return false;
    }
  }

  const resolved = await resolvePrinterTarget(printer);
  const cupsName = resolved?.cupsName?.trim() || "";
  const host = resolved?.host?.trim() || "";

  if (!cupsName && !host) {
    toast.message(
      "Web order received, but no receipt printer is configured. Use Detect printers on the till, or set the printer name under Branches → Receipt details.",
      { duration: 10_000 },
    );
    return false;
  }

  const bridgeUp = await isTillPrintBridgeUp();
  if (!bridgeUp) {
    toast.error(
      `Web order received, but Till Print Bridge is not running. ${TILL_BRIDGE_START_HINT}`,
      { duration: 14_000 },
    );
    return false;
  }

  try {
    const escpos = await fetchWebOrderReceiptThermal(id, widthMm);
    await printEscPosViaTillBridge(escpos, {
      name: cupsName || null,
      host: host || null,
      port: resolved?.port ?? 9100,
    });
    if (!quiet) toast.success("Web order sent to receipt printer.");
    return true;
  } catch (e) {
    const msg =
      e instanceof Error ? e.message : "Could not auto-print web order.";
    toast.error(msg, { duration: 10_000 });
    return false;
  }
}

/**
 * Print a department-counter (GI-*) invoice on the till thermal printer.
 * Quiet when no printer / bridge — forwarding still succeeds without paper.
 */
export async function printGroceryInvoiceReceipt(
  snapshot: GroceryInvoiceReceiptSnapshot,
  widthMm: number = DESKTOP_THERMAL_WIDTH_MM,
  printer?: LocalReceiptPrinterTarget | null,
  opts?: { quiet?: boolean },
): Promise<boolean> {
  const quiet = Boolean(opts?.quiet);

  if (IS_DESKTOP) {
    if (!(await desktopPrinterIsConfigured())) {
      if (!quiet) {
        toast.message(
          "No receipt printer configured — set one under Settings → Desktop & LAN → Printer.",
          { duration: 9_000 },
        );
      }
      return false;
    }
    try {
      const raw = buildGroceryInvoiceEscPos(snapshot, widthMm);
      await printEscPosOnDesktop(raw);
      if (!quiet) toast.success("Invoice sent to receipt printer.");
      return true;
    } catch (e) {
      const msg =
        e instanceof Error ? e.message : "Could not print department invoice.";
      if (!quiet) toast.error(msg, { duration: 10_000 });
      return false;
    }
  }

  const resolved = await resolvePrinterTarget(printer);
  const cupsName = resolved?.cupsName?.trim() || "";
  const host = resolved?.host?.trim() || "";

  if (!cupsName && !host) {
    if (!quiet) {
      toast.message(
        "No receipt printer configured — use Detect printers on this counter, or set one under Branches → Receipt details.",
        { duration: 9_000 },
      );
    }
    return false;
  }

  const bridgeUp = await isTillPrintBridgeUp();
  if (!bridgeUp) {
    if (!quiet) {
      toast.message(
        `Till Print Bridge is not running — slip not printed. ${TILL_BRIDGE_START_HINT}`,
        { duration: 12_000 },
      );
    }
    return false;
  }

  try {
    const raw = buildGroceryInvoiceEscPos(snapshot, widthMm);
    const escpos = new Blob([new Uint8Array(raw)], {
      type: "application/octet-stream",
    });
    await printEscPosViaTillBridge(escpos, {
      name: cupsName || null,
      host: host || null,
      port: resolved?.port ?? 9100,
    });
    if (!quiet) toast.success("Invoice sent to receipt printer.");
    return true;
  } catch (e) {
    const msg =
      e instanceof Error ? e.message : "Could not print department invoice.";
    if (!quiet) toast.error(msg, { duration: 10_000 });
    return false;
  }
}

/** Designed raster when the browser can draw it; plain text otherwise. */
async function supplyInvoiceBytes(
  snapshot: SupplyInvoiceReceiptSnapshot,
  widthMm: number,
): Promise<Uint8Array> {
  try {
    return (
      (await buildSupplyInvoiceRasterEscPos(snapshot, widthMm)) ??
      buildSupplyInvoiceEscPos(snapshot, widthMm)
    );
  } catch {
    return buildSupplyInvoiceEscPos(snapshot, widthMm);
  }
}

/**
 * Print a Path B supply invoice on the till thermal printer (client-built ESC/POS).
 * Quiet when no printer / bridge — receive till still succeeds without paper.
 */
export async function printSupplyInvoiceReceipt(
  snapshot: SupplyInvoiceReceiptSnapshot,
  widthMm: number = DESKTOP_THERMAL_WIDTH_MM,
  printer?: LocalReceiptPrinterTarget | null,
  opts?: { quiet?: boolean },
): Promise<boolean> {
  const quiet = Boolean(opts?.quiet);

  if (IS_DESKTOP) {
    if (!(await desktopPrinterIsConfigured())) {
      if (!quiet) {
        toast.message(
          "Supply posted. No receipt printer configured — set one under Settings → Desktop & LAN → Printer.",
          { duration: 9_000 },
        );
      }
      return false;
    }
    try {
      const raw = await supplyInvoiceBytes(snapshot, widthMm);
      await printEscPosOnDesktop(raw);
      if (!quiet) toast.success("Supply invoice sent to printer.");
      return true;
    } catch (e) {
      const msg =
        e instanceof Error ? e.message : "Could not print supply invoice.";
      if (!quiet) toast.error(msg, { duration: 10_000 });
      return false;
    }
  }

  const resolved = await resolvePrinterTarget(printer);
  const cupsName = resolved?.cupsName?.trim() || "";
  const host = resolved?.host?.trim() || "";

  if (!cupsName && !host) {
    if (!quiet) {
      toast.message(
        "Supply posted. No receipt printer configured — set one under Branches → Receipt details, or use Detect printers.",
        { duration: 9_000 },
      );
    }
    return false;
  }

  const bridgeUp = await isTillPrintBridgeUp();
  if (!bridgeUp) {
    if (!quiet) {
      toast.message(
        `Supply posted. Till Print Bridge is not running — slip not printed. ${TILL_BRIDGE_START_HINT}`,
        { duration: 12_000 },
      );
    }
    return false;
  }

  try {
    const raw = await supplyInvoiceBytes(snapshot, widthMm);
    const escpos = new Blob([new Uint8Array(raw)], {
      type: "application/octet-stream",
    });
    await printEscPosViaTillBridge(escpos, {
      name: cupsName || null,
      host: host || null,
      port: resolved?.port ?? 9100,
    });
    if (!quiet) toast.success("Supply invoice sent to printer.");
    return true;
  } catch (e) {
    const msg =
      e instanceof Error ? e.message : "Could not print supply invoice.";
    toast.error(msg, { duration: 10_000 });
    return false;
  }
}

/**
 * One copy. A timeout counts as sent — the bytes may already be on the spool,
 * and a second attempt would print the slip again.
 */
export type TillSlipPrintResult = "printed" | "failed" | "maybe";

/**
 * Print a purchase order or goods receipt aimed at this till.
 * Does not retry. The caller decides whether a definite failure may try once more.
 */
export async function printTillSlip(
  slip: TillSlip,
  kind: TillSlipKind,
  widthMm: number = DESKTOP_THERMAL_WIDTH_MM,
  printer?: LocalReceiptPrinterTarget | null,
  opts?: { quiet?: boolean },
): Promise<TillSlipPrintResult> {
  const quiet = Boolean(opts?.quiet);
  const label =
    kind === "invoice" ? "Receipt" : kind === "receipt" ? "Goods receipt" : "Purchase order";

  if (IS_DESKTOP) {
    if (!(await desktopPrinterIsConfigured())) {
      if (!quiet) {
        toast.message(
          `${label} is on this till, but no receipt printer is set. Set one under Settings → Desktop & LAN → Printer.`,
          { duration: 12_000 },
        );
      }
      return "failed";
    }
    try {
      const raw = buildTillSlipEscPos(slip, kind, widthMm);
      await printEscPosOnDesktop(raw);
      if (!quiet) toast.success(`${label} ${slip.reference} printed.`);
      return "printed";
    } catch (e) {
      if (!quiet) {
        const msg =
          e instanceof Error
            ? e.message
            : `Could not print ${label.toLowerCase()}.`;
        toast.error(msg, { duration: 10_000 });
      }
      return "failed";
    }
  }

  const resolved = await resolvePrinterTarget(printer);
  let cupsName = resolved?.cupsName?.trim() || "";
  const host = resolved?.host?.trim() || "";

  // Same machine as Sell: if the branch name is missing, use the printer
  // the local helper already detected.
  if (!cupsName && !host) {
    try {
      const detected = await fetchTillCupsPrinters();
      cupsName =
        detected.suggested?.trim() || detected.defaultName?.trim() || "";
    } catch (e) {
      if (!quiet) {
        toast.error(
          isTillBridgeRefusal(e)
            ? `${label} is on this till. ${(e as Error).message}`
            : `${label} is on this till, but the printer helper is not running. ${TILL_BRIDGE_START_HINT}`,
          { duration: 14_000 },
        );
      }
      return "failed";
    }
  }

  if (!cupsName && !host) {
    if (!quiet) {
      toast.message(
        `${label} is on this till, but no receipt printer is set. Use Detect printers on Sell.`,
        { duration: 12_000 },
      );
    }
    return "failed";
  }

  try {
    const raw = buildTillSlipEscPos(slip, kind, widthMm);
    const escpos = new Blob([new Uint8Array(raw)], {
      type: "application/octet-stream",
    });
    await printEscPosViaTillBridge(escpos, {
      name: cupsName || null,
      host: host || null,
      port: resolved?.port ?? 9100,
    });
    if (!quiet) toast.success(`${label} ${slip.reference} printed.`);
    return "printed";
  } catch (e) {
    if (e instanceof Error && e.name === TILL_PRINT_TIMEOUT_ERROR) {
      return "maybe";
    }
    if (!quiet) {
      const msg =
        e instanceof Error
          ? e.message
          : `Could not print ${label.toLowerCase()}.`;
      toast.error(msg, { duration: 10_000 });
    }
    return "failed";
  }
}
