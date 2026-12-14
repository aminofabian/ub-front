"use client";

import { apiRequest } from "@/lib/api";

/** {@code GET /api/v1/license/status} */
export type DesktopLicenseStatus = {
  state: "active" | "trial" | "expired" | "trial_expired" | "invalid" | string;
  message: string;
  plan: string | null;
  daysRemaining: number | null;
  expiresAt: string | null;
  /** When the current period began: the key's issue time, or trial setup (ISO). */
  activatedAt?: string | null;
  readOnly: boolean;
  /** This machine's fingerprint — send it to your vendor so they can issue a bound key. */
  machineId: string | null;
  /**
   * Which public key verification runs against: "synced" (console key synced
   * from the platform), "baked" (in-app fallback), or "none" (trial-only).
   */
  keySource?: "synced" | "baked" | "none" | null;
  /** When the till last attempted a key sync from the platform (ISO, null = never). */
  keySyncedAt?: string | null;
  /** Whether the last key-sync attempt reached the platform (null = never synced). */
  keySyncOk?: boolean | null;
};

/** {@code GET /api/v1/desktop/lan/status} */
export type DesktopLanStatus = {
  enabled: boolean;
  lanUrl: string | null;
  detectedAddresses: string[];
  port: number;
  restartRequired?: boolean;
  /**
   * Non-null when LAN is on but Windows Firewall has no inbound rule for the
   * port (other devices can't connect). Includes the admin command to open it.
   */
  firewallNote?: string | null;
  /**
   * Non-null when this PC's LAN address changed since the tablets were given
   * it (the router handed out a new one): the old URL. Devices saved on it
   * can't reach the till until they open `lanUrl`. Cleared by
   * {@link acknowledgeDesktopLanAddress}.
   */
  previousLanUrl?: string | null;
  /**
   * Name-based URL the desktop app advertises on the network, e.g.
   * `http://palmart.local:5050`. Keeps working when the router changes this
   * PC's IP. Null until the app restarts with sharing on, or if advertising
   * failed. Some Android devices can't open `.local` names; `lanUrl` is the
   * fallback.
   */
  hostUrl?: string | null;
};

/** {@code GET /api/v1/desktop/backups} */
export type DesktopBackupInfo = {
  filename: string;
  sizeBytes: number;
  modifiedAt: string;
};

export function fetchDesktopLicenseStatus(): Promise<DesktopLicenseStatus> {
  return apiRequest<DesktopLicenseStatus>("/api/v1/license/status", {
    requiresAuth: false,
    toast: false,
  });
}

export function renewDesktopLicense(token: string): Promise<DesktopLicenseStatus> {
  return apiRequest<DesktopLicenseStatus>("/api/v1/license", {
    method: "POST",
    body: { token: token.trim() },
  });
}

export function fetchDesktopLanStatus(
  options?: { toast?: boolean; softAuth?: boolean },
): Promise<DesktopLanStatus> {
  return apiRequest<DesktopLanStatus>("/api/v1/desktop/lan/status", options);
}

export function toggleDesktopLan(): Promise<DesktopLanStatus> {
  return apiRequest<DesktopLanStatus>("/api/v1/desktop/lan/toggle", {
    method: "POST",
    toast: false,
  });
}

/** The devices were re-pointed at the current address: stop flagging the change. */
export function acknowledgeDesktopLanAddress(): Promise<DesktopLanStatus> {
  return apiRequest<DesktopLanStatus>("/api/v1/desktop/lan/acknowledge-address", {
    method: "POST",
    toast: false,
  });
}

export function fetchDesktopBackups(): Promise<DesktopBackupInfo[]> {
  return apiRequest<DesktopBackupInfo[]>("/api/v1/desktop/backups");
}

export function runDesktopBackupNow(): Promise<DesktopBackupInfo> {
  return apiRequest<DesktopBackupInfo>("/api/v1/desktop/backups/now", {
    method: "POST",
  });
}

export function restoreDesktopBackup(filename: string): Promise<void> {
  return apiRequest<void>(
    `/api/v1/desktop/backups/restore/${encodeURIComponent(filename)}`,
    { method: "POST", toast: false },
  );
}

/** {@code GET /api/v1/desktop/sync/media-status} — background photo download progress. */
export type DesktopMediaStatus = {
  downloading: boolean;
  total: number;
  done: number;
};

export function fetchDesktopMediaStatus(): Promise<DesktopMediaStatus> {
  return apiRequest<DesktopMediaStatus>("/api/v1/desktop/sync/media-status", {
    toast: false,
  });
}

/** {@code GET /api/v1/desktop/sync/plan} — the online shop's subscription plan as last seen by the till. */
export type DesktopSyncPlan = {
  /** Cloud subscription tier, e.g. "growth" (null = not synced yet). */
  tier: string | null;
  /** Cloud billing status, e.g. "ACTIVE" (null = unknown). */
  status: string | null;
  /** Cloud billing period end (ISO), null when unknown/free. */
  expiresAt?: string | null;
};

export function fetchDesktopSyncPlan(): Promise<DesktopSyncPlan> {
  return apiRequest<DesktopSyncPlan>("/api/v1/desktop/sync/plan", {
    toast: false,
  });
}

/** {@code POST /api/v1/desktop/reconnect} — re-auth after the cloud session expires. */
export function reconnectDesktop(
  origin: string,
  email: string,
  password: string,
): Promise<{ businessId: string; message: string }> {
  return apiRequest<{ businessId: string; message: string }>(
    "/api/v1/desktop/reconnect",
    {
      method: "POST",
      body: { origin: origin.trim(), email: email.trim(), password },
      requiresAuth: false,
      toast: false,
    },
  );
}

/** {@code POST /api/v1/desktop/reconnect/refresh} — reuse stored refresh token. */
export function refreshDesktopCloudSession(): Promise<{
  businessId: string;
  message: string;
}> {
  return apiRequest<{ businessId: string; message: string }>(
    "/api/v1/desktop/reconnect/refresh",
    {
      method: "POST",
      toast: false,
    },
  );
}

export type DesktopSessionRepairStatus =
  | "REPAIRED"
  | "NEEDS_LOGIN"
  | "UNREACHABLE"
  | "FAILED"
  | "NOT_CONNECTED";

export type DesktopSessionRepairResult = {
  status: DesktopSessionRepairStatus;
  message?: string | null;
};

/**
 * {@code POST /api/v1/desktop/reconnect/auto} — the dashboard asks the till to
 * repair its own online-shop link. A logged-in owner/admin is repaired from the
 * remembered local sign-in; other staff get {@code NEEDS_LOGIN} so the UI can
 * show the shop sign-in dialog.
 */
export function repairDesktopCloudSessionAuto(): Promise<DesktopSessionRepairResult> {
  return apiRequest<DesktopSessionRepairResult>("/api/v1/desktop/reconnect/auto", {
    method: "POST",
    toast: false,
  });
}

/** {@code GET /api/v1/desktop/setup/status} — which shop this till is linked to. */
export type DesktopSetupStatus = {
  setupRequired: boolean;
  businessId?: string | null;
  shopName?: string | null;
  /** Custom domain when the shop has one, else `<slug>.kiosk.ke`. */
  shopHost?: string | null;
  cloudOrigin?: string | null;
  /** The shop's custom domain; null when its host is a kiosk.ke subdomain. */
  customDomain?: string | null;
};

export function fetchDesktopSetupStatus(): Promise<DesktopSetupStatus> {
  return apiRequest<DesktopSetupStatus>("/api/v1/desktop/setup/status", {
    requiresAuth: false,
    toast: false,
  });
}

/** Pull counts of a finished sync ({@code GET /api/v1/desktop/sync/status}). */
export type DesktopSyncPullResult = {
  branches: number;
  categories: number;
  items: number;
  taxRates: number;
  staff: number;
  images: number;
};

export type DesktopSyncPushResult = {
  shiftsPushed: number;
  salesPushed: number;
  suppliesPushed: number;
  orderConfirmationsPushed: number;
  configured: boolean;
};

/** Message-inbox pull counts of a finished sync (desktop ⇄ cloud relay). */
export type DesktopMessagePullResult = {
  messages: number;
  replies: number;
};

/** Message-reply relay counts of a finished sync. */
export type DesktopMessagePushResult = {
  repliesPushed: number;
  configured: boolean;
};

/** Live progress of the background full sync. */
export type DesktopSyncStatus = {
  phase: "IDLE" | "DOWNLOADING" | "APPLYING" | "UPLOADING" | "DONE" | "ERROR";
  detail: string;
  startedAt: number;
  finishedAt: number;
  itemsDone: number;
  itemsTotal: number;
  suppliesPulled: number;
  ordersPulled: number;
  pull: DesktopSyncPullResult | null;
  push: DesktopSyncPushResult | null;
  messagePull: DesktopMessagePullResult | null;
  messagePush: DesktopMessagePushResult | null;
  error: string | null;
};

/**
 * {@code POST /api/v1/desktop/sync/full} — starts the background pull+push
 * sync. Returns immediately; poll {@link fetchDesktopSyncStatus} for progress.
 */
export function runDesktopSyncFull(): Promise<{ started: boolean }> {
  return apiRequest<{ started: boolean }>("/api/v1/desktop/sync/full", {
    method: "POST",
    toast: false,
  });
}

/**
 * {@code POST /api/v1/desktop/sync/flush} — incremental pull+push, inline.
 * Called when the till comes back online so pending sales leave at once.
 */
export function runDesktopSyncFlush(): Promise<{ ran: boolean }> {
  return apiRequest<{ ran: boolean }>("/api/v1/desktop/sync/flush", {
    method: "POST",
    toast: false,
  });
}

export type DesktopSyncSummary = {
  connected: boolean;
  pendingSales: number;
  lastFlushAt: number;
  lastOkAt: number;
  sessionExpired: boolean;
  lastError: string | null;
  /** Records the online shop refused, in cashier wording; null when none. */
  problem?: string | null;
};

/** {@code GET /api/v1/desktop/sync/summary} — pending uploads + sync health for the cashier pill. */
export function fetchDesktopSyncSummary(): Promise<DesktopSyncSummary> {
  return apiRequest<DesktopSyncSummary>("/api/v1/desktop/sync/summary", {
    toast: false,
  });
}

/** {@code GET /api/v1/desktop/sync/status} — live phase + counts. */
export function fetchDesktopSyncStatus(): Promise<DesktopSyncStatus> {
  return apiRequest<DesktopSyncStatus>("/api/v1/desktop/sync/status", {
    toast: false,
  });
}

/** {@code GET/PUT /api/v1/desktop/printer} */
export type DesktopPrinterConfig = {
  mode: "none" | "file" | "network" | "cups" | string;
  host: string;
  port: number;
  path: string;
  /** System / CUPS queue when mode is `cups`. */
  cupsName?: string;
};

export function fetchDesktopPrinterConfig(): Promise<DesktopPrinterConfig> {
  return apiRequest<DesktopPrinterConfig>("/api/v1/desktop/printer");
}

export function saveDesktopPrinterConfig(
  config: DesktopPrinterConfig,
): Promise<DesktopPrinterConfig> {
  return apiRequest<DesktopPrinterConfig>("/api/v1/desktop/printer", {
    method: "PUT",
    body: config,
  });
}

/** {@code GET /api/v1/desktop/devices/health} — is the local device bridge (printing) up? */
export type DesktopBridgeHealth = {
  reachable: boolean;
  /** Whether the sidecar found a CUPS/spooler tool (null = unknown). */
  cups: boolean | null;
  platform: string | null;
  error: string | null;
};

export function fetchDesktopBridgeHealth(): Promise<DesktopBridgeHealth> {
  return apiRequest<DesktopBridgeHealth>("/api/v1/desktop/devices/health", {
    toast: false,
  });
}

/**
 * {@code POST /api/v1/desktop/devices/restart} — ask the shell to reboot the
 * till stack (JVM + database). The connection may drop as the till goes down,
 * so callers should treat a failure as "probably fine".
 */
export function restartDesktopBackend(): Promise<void> {
  return apiRequest<void>("/api/v1/desktop/devices/restart", {
    method: "POST",
    toast: false,
  });
}

/** {@code POST /api/v1/desktop/devices/open-data-folder} — open APP_DATA in the OS file manager. */
export function openDesktopDataFolder(): Promise<void> {
  return apiRequest<void>("/api/v1/desktop/devices/open-data-folder", {
    method: "POST",
    toast: false,
  });
}

/** {@code POST /api/v1/desktop/devices/print/test} — print a short test slip. */
export function printDesktopTestSlip(widthMm = 58): Promise<void> {
  return apiRequest<void>(
    `/api/v1/desktop/devices/print/test?widthMm=${widthMm}`,
    { method: "POST" },
  );
}

/**
 * {@code POST /api/v1/desktop/devices/drawer/kick} — pulse the cash drawer once
 * through the receipt printer. Rejects with the bridge's own error text, so the
 * caller decides whether a failure is shown (Settings test) or only logged.
 */
export function kickDesktopCashDrawer(): Promise<void> {
  return apiRequest<void>("/api/v1/desktop/devices/drawer/kick", {
    method: "POST",
    toast: false,
  });
}

/** {@code GET /api/v1/desktop/diagnostics/storage} — where the till's data lives. */
export type DesktopStorageStatus = {
  appDataPath: string;
  databaseBytes: number;
  mediaBytes: number;
  backupsBytes: number;
  /** Usable space on the data volume (-1 = unknown). */
  diskFreeBytes: number;
  diskTotalBytes: number;
};

export function fetchDesktopStorageStatus(): Promise<DesktopStorageStatus> {
  return apiRequest<DesktopStorageStatus>(
    "/api/v1/desktop/diagnostics/storage",
    { toast: false },
  );
}

/** {@code GET /api/v1/desktop/diagnostics/logs} — bounded tails of the till's own logs. */
export type DesktopLogFile = {
  name: string;
  /** File size in bytes (-1 = not present yet). */
  bytes: number;
  tail: string;
};

export function fetchDesktopLogs(): Promise<DesktopLogFile[]> {
  return apiRequest<DesktopLogFile[]>("/api/v1/desktop/diagnostics/logs", {
    toast: false,
  });
}

/** {@code POST /api/v1/desktop/diagnostics/send-logs} — push the log bundle to support now. */
export type DesktopLogSendResult = { sent: boolean; message: string };

export function sendDesktopDiagnostics(): Promise<DesktopLogSendResult> {
  return apiRequest<DesktopLogSendResult>(
    "/api/v1/desktop/diagnostics/send-logs",
    { method: "POST", toast: false },
  );
}

// ── Self-serve licence purchase (ADR 0073) ────────────────────────────────

export type DesktopLicensePrice = {
  planCode: string;
  label: string;
  /** null = all-time */
  durationDays: number | null;
  priceKes: number;
};

export type DesktopLicenseOrder = {
  orderId: string;
  planCode: string | null;
  planLabel: string | null;
  amountKes: number | null;
  payUrl: string | null;
  linkExpiresAt: string | null;
};

export type DesktopLicenseOrderState = {
  orderId: string;
  /** AWAITING_PAYMENT | PAYING | ISSUED | EXPIRED */
  status: string;
  planLabel: string | null;
  amountKes: number | null;
  installed: boolean;
  licenseExpiresAt: string | null;
  message: string | null;
};

/** {@code GET /api/v1/desktop/license-purchase/prices} — from the online shop. */
export function fetchDesktopLicensePrices(): Promise<DesktopLicensePrice[]> {
  return apiRequest<DesktopLicensePrice[]>("/api/v1/desktop/license-purchase/prices", {
    toast: false,
  });
}

/** {@code POST /api/v1/desktop/license-purchase} — asks the online shop for a pay link. */
export function createDesktopLicenseOrder(plan: string): Promise<DesktopLicenseOrder> {
  return apiRequest<DesktopLicenseOrder>("/api/v1/desktop/license-purchase", {
    method: "POST",
    body: { plan },
    toast: false,
  });
}

/** {@code GET /api/v1/desktop/license-purchase/pending} — an order still waiting, if any. */
export function fetchPendingDesktopLicenseOrder(): Promise<DesktopLicenseOrder | null> {
  return apiRequest<DesktopLicenseOrder | null>("/api/v1/desktop/license-purchase/pending", {
    toast: false,
  });
}

/** {@code GET /api/v1/desktop/license-purchase/{id}} — installs the licence once paid. */
export function checkDesktopLicenseOrder(orderId: string): Promise<DesktopLicenseOrderState> {
  return apiRequest<DesktopLicenseOrderState>(
    `/api/v1/desktop/license-purchase/${encodeURIComponent(orderId)}`,
    { toast: false },
  );
}

/** {@code POST /api/v1/desktop/license-purchase/{id}/open} — opens the pay page in the browser. */
export function openDesktopLicensePayPage(orderId: string): Promise<void> {
  return apiRequest<void>(
    `/api/v1/desktop/license-purchase/${encodeURIComponent(orderId)}/open`,
    { method: "POST", toast: false },
  );
}
