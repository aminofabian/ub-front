"use client";

import { ApiRequestError, apiRequest } from "@/lib/api";

/**
 * {@code GET /api/v1/desktop/update} — the shell's updater state, relayed by
 * the till's JVM (desktop/src-tauri/src/updater.rs, docs/desktop/AUTO_UPDATE.md).
 */
export type DesktopUpdateStatus = {
  enabled: boolean;
  /** Why updates are off (Store copy, macOS, no key, shell unreachable). */
  disabledReason?: string | null;
  currentVersion?: string | null;
  state:
    | "disabled"
    | "unavailable"
    | "idle"
    | "checking"
    | "up-to-date"
    | "available"
    | "downloading"
    | "ready"
    | "installing"
    | "error";
  availableVersion?: string | null;
  notes?: string | null;
  receivedBytes?: number;
  totalBytes?: number | null;
  /** Unix seconds of the last finished check. */
  lastCheckedAt?: number | null;
  error?: string | null;
  /** Set on 409: why the action was refused. */
  rejected?: string | null;
};

export function fetchDesktopUpdateStatus(): Promise<DesktopUpdateStatus> {
  return apiRequest<DesktopUpdateStatus>("/api/v1/desktop/update", { toast: false });
}

/**
 * POST an updater action. A 409 still carries the current status (plus
 * `rejected`), so it is returned rather than thrown.
 */
async function postUpdateAction(
  action: "check" | "download" | "install",
): Promise<DesktopUpdateStatus> {
  try {
    return await apiRequest<DesktopUpdateStatus>(`/api/v1/desktop/update/${action}`, {
      method: "POST",
      toast: false,
    });
  } catch (e) {
    if (e instanceof ApiRequestError && e.status === 409 && e.payload && typeof e.payload === "object") {
      return e.payload as DesktopUpdateStatus;
    }
    throw e;
  }
}

export const checkDesktopUpdate = () => postUpdateAction("check");
export const downloadDesktopUpdate = () => postUpdateAction("download");
export const installDesktopUpdate = () => postUpdateAction("install");
