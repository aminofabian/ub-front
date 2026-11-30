import type { SaPrinterSummary } from "@/lib/super-admin-api";

import { formatAgo } from "./tenant-filters";

/** Window the printer summary covers; matches the API default. */
export const PRINTER_SUMMARY_DAYS = 90;

export type PrinterStatusTone = "ok" | "attention" | "muted";

export type PrinterStatus = {
  label: string;
  tone: PrinterStatusTone;
  /** Longer hover text with every count. */
  title: string;
};

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * One line for the businesses list (ADR 0065). Failing beats printing: a shop
 * whose till just failed needs a call even if another till printed today.
 */
export function printerStatusOf(
  summary: SaPrinterSummary | undefined,
  now: number,
): PrinterStatus {
  if (!summary) {
    return {
      label: "No reports",
      tone: "muted",
      title: `No till reported a printer in the last ${PRINTER_SUMMARY_DAYS} days.`,
    };
  }
  const parts: string[] = [];
  if (summary.tills > 0) {
    parts.push(
      `${plural(summary.tills, "web till", "web tills")}: ${summary.printing} printing, ` +
        `${summary.failing} failing, ${summary.configured} set up, ${summary.noPrinter} without a printer`,
    );
  }
  if (summary.desktopInstalls > 0) {
    parts.push(
      `${plural(summary.desktopInstalls, "desktop install", "desktop installs")}: ` +
        `${summary.desktopWithPrinter} with a printer`,
    );
  }
  const title = parts.join(". ") || "Nothing reported.";
  const printedAt = summary.lastPrintedAt ? Date.parse(summary.lastPrintedAt) : null;

  if (summary.failing > 0) {
    return {
      label:
        summary.printing > 0
          ? `Printing · ${summary.failing} failing`
          : `Failing on ${plural(summary.failing, "till", "tills")}`,
      tone: "attention",
      title,
    };
  }
  if (summary.printing > 0) {
    return { label: `Printing · ${formatAgo(printedAt, now)}`, tone: "ok", title };
  }
  if (summary.configured > 0) {
    return { label: "Set up, not printed yet", tone: "ok", title };
  }
  if (summary.desktopWithPrinter > 0) {
    return { label: "Desktop printer set", tone: "ok", title };
  }
  return { label: "No printer", tone: "muted", title };
}
