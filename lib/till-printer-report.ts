/**
 * Tells the platform what this browser till knows about its receipt printer
 * (ADR 0065), so Super Admin can see which tenants have printing working.
 *
 * Best-effort by design: never throws, never toasts, never waits on a sale.
 * Offline reports are dropped, not queued — the next print reports again.
 * A report goes out only when the state changes, or at most once an hour while
 * it stays the same. Kiosk Desktop reports through its own check-in instead.
 */

import { apiRequest } from "@/lib/api";
import { IS_DESKTOP } from "@/lib/runtime";
import { fetchTillBridgeHealth } from "@/lib/till-print-bridge";

export type TillPrinterOutcome =
  | "printed"
  | "failed"
  | "no_printer"
  | "bridge_down"
  | "configured";

export type TillPrinterConnection = "system" | "network" | "none";

export type TillPrinterReport = {
  outcome: TillPrinterOutcome;
  connection: TillPrinterConnection;
  /** OS queue name. Never a network printer's address. */
  printerName?: string | null;
  /**
   * Network printers only: the TCP port (ADR 0075 measures which ports shops
   * use). The host is never reported.
   */
  printerPort?: number | null;
  failure?: string | null;
  branchId?: string | null;
};

type LastSent = { key: string; at: number };

const LAST_SENT_KEY = "ub.tillPrinterReport.last";
export const REPORT_REPEAT_MS = 60 * 60_000;

/** What makes two reports "the same" for throttling. */
export function printerReportKey(report: TillPrinterReport): string {
  return [
    report.outcome,
    report.connection,
    report.connection === "none" ? "" : (report.printerName?.trim() ?? ""),
    report.connection === "network" ? String(report.printerPort ?? "") : "",
  ].join("|");
}

/** Send when the state changed, or when the same state was last sent an hour ago. */
export function shouldSendPrinterReport(
  last: LastSent | null,
  report: TillPrinterReport,
  now: number,
): boolean {
  if (!last) return true;
  if (last.key !== printerReportKey(report)) return true;
  return now - last.at >= REPORT_REPEAT_MS;
}

/** The connection a resolved print target uses. */
export function printerConnectionOf(target: {
  cupsName?: string | null;
  host?: string | null;
  port?: number | null;
}): {
  connection: TillPrinterConnection;
  printerName: string | null;
  printerPort: number | null;
} {
  const cups = target.cupsName?.trim() || "";
  if (cups) return { connection: "system", printerName: cups, printerPort: null };
  if (target.host?.trim()) {
    return { connection: "network", printerName: null, printerPort: networkPort(target.port) };
  }
  return { connection: "none", printerName: null, printerPort: null };
}

/** The port the bridge will use: the bridge client falls back to 9100 the same way. */
function networkPort(port: number | null | undefined): number {
  return typeof port === "number" && Number.isInteger(port) && port > 0 && port <= 65535
    ? port
    : 9100;
}

function readLastSent(): LastSent | null {
  try {
    const raw = window.localStorage.getItem(LAST_SENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastSent>;
    return typeof parsed.key === "string" && typeof parsed.at === "number"
      ? { key: parsed.key, at: parsed.at }
      : null;
  } catch {
    return null;
  }
}

function writeLastSent(value: LastSent): void {
  try {
    window.localStorage.setItem(LAST_SENT_KEY, JSON.stringify(value));
  } catch {
    // Private mode / full storage: we may report a little more often. Fine.
  }
}

let inflight = false;

export async function reportTillPrinterStatus(
  report: TillPrinterReport,
): Promise<void> {
  if (IS_DESKTOP || typeof window === "undefined") return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  const now = Date.now();
  if (inflight || !shouldSendPrinterReport(readLastSent(), report, now)) return;
  inflight = true;
  try {
    const health =
      report.connection === "none" ? null : await fetchTillBridgeHealth().catch(() => null);
    await apiRequest<void>("/api/v1/till-printer-status", {
      method: "POST",
      toast: false,
      softAuth: true,
      body: {
        branchId: report.branchId?.trim() || null,
        connection: report.connection,
        printerName:
          report.connection === "none"
            ? null
            : report.printerName?.trim().slice(0, 191) || null,
        printerPort:
          report.connection === "network" ? networkPort(report.printerPort) : null,
        bridgeVersion: health?.build?.slice(0, 32) || null,
        bridgePlatform: health?.platform?.slice(0, 32) || null,
        outcome: report.outcome,
        failure: report.outcome === "failed" ? report.failure?.slice(0, 500) || null : null,
        reportedAt: new Date(now).toISOString(),
      },
    });
    writeLastSent({ key: printerReportKey(report), at: now });
  } catch {
    // Best-effort: the next print tries again.
  } finally {
    inflight = false;
  }
}
