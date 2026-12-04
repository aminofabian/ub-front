"use client";

import { ApiRequestError, apiRequest } from "@/lib/api";

/**
 * Sites allowed to use this PC's print bridge (ADR 0075), relayed by the till's
 * JVM to the shell (`PrintBridgeSitesController` → `desktop/src-tauri/src/devices.rs`).
 * Times are Unix milliseconds.
 */
export type PrintBridgeSites = {
  approved: { origin: string; approvedAt: number }[];
  pending: { origin: string; firstSeen: number; lastSeen: number; requests: number }[];
  /** The desktop app did not answer, or is too old to have the list. */
  unavailable?: boolean;
  /** Set on 400: why the site cannot be allowed. */
  rejected?: string;
};

const BASE = "/api/v1/desktop/devices/print-bridge-sites";

export function fetchPrintBridgeSites(): Promise<PrintBridgeSites> {
  return apiRequest<PrintBridgeSites>(BASE, { toast: false });
}

/** A 400 carries `rejected`, so it is returned rather than thrown. */
async function postSiteAction(
  action: "approve" | "remove" | "dismiss",
  origin: string,
): Promise<PrintBridgeSites> {
  try {
    return await apiRequest<PrintBridgeSites>(`${BASE}/${action}`, {
      method: "POST",
      toast: false,
      body: { origin },
    });
  } catch (e) {
    if (e instanceof ApiRequestError && e.status === 400 && e.payload && typeof e.payload === "object") {
      const rejected = (e.payload as { rejected?: unknown }).rejected;
      if (typeof rejected === "string") {
        return { approved: [], pending: [], rejected };
      }
    }
    throw e;
  }
}

export const allowPrintBridgeSite = (origin: string) => postSiteAction("approve", origin);
export const removePrintBridgeSite = (origin: string) => postSiteAction("remove", origin);
export const dismissPrintBridgeSite = (origin: string) => postSiteAction("dismiss", origin);

/**
 * What a person typed → the origin the bridge stores, or null with a reason.
 * Accepts `shop.example.co.ke` or a full link; keeps only `https://host[:port]`.
 */
export function normaliseSiteInput(raw: string): { origin: string } | { error: string } {
  const text = raw.trim();
  if (!text) return { error: "Type the shop's web address." };
  if (/^http:\/\//i.test(text)) {
    return { error: "Only secure (https) addresses can be allowed." };
  }
  let url: URL;
  try {
    url = new URL(/^https:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return { error: "That does not look like a web address." };
  }
  const host = url.hostname.toLowerCase();
  if (!host.includes(".") || url.username || url.password) {
    return { error: "That does not look like a web address." };
  }
  if (host === "kiosk.ke" || host.endsWith(".kiosk.ke")) {
    return { error: "kiosk.ke sites can always print — no need to allow them." };
  }
  return { origin: `https://${host}${url.port ? `:${url.port}` : ""}` };
}
