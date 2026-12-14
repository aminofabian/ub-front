"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Banknote,
  ChevronDown,
  Copy,
  FolderOpen,
  HardDrive,
  Info,
  Loader2,
  Monitor,
  Network,
  Printer,
  RefreshCw,
  RotateCcw,
  Terminal,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";

import { useDashboard } from "@/components/dashboard-provider";
import { useDesktopLicense } from "@/components/desktop/desktop-license-provider";
import { showThemedConfirmToast } from "@/components/super-admin/themed-confirm-toast";
import {
  DASHBOARD_MAX,
  DASHBOARD_SECTION_SURFACE,
  DashboardFeedback,
  DashboardLoading,
  DashboardPageHero,
  dashboardInputClass,
  dashboardLabelClass,
} from "@/components/dashboard-page-ui";
import { Button } from "@/components/ui/button";
import { DesktopLanQr } from "@/components/desktop/desktop-lan-qr";
import { DESKTOP_LAN_STATUS_CHANGED_EVENT } from "@/components/desktop/desktop-lan-address-notice";
import { DesktopLicensePanel } from "@/components/desktop/desktop-license-panel";
import { DesktopUpdateCard } from "@/components/desktop/desktop-update-card";
import { PrintBridgeSitesCard } from "@/components/desktop/print-bridge-sites-card";
import {
  fetchDesktopBackups,
  fetchDesktopBridgeHealth,
  fetchDesktopLanStatus,
  fetchDesktopLogs,
  fetchDesktopMediaStatus,
  fetchDesktopPrinterConfig,
  fetchDesktopSetupStatus,
  fetchDesktopStorageStatus,
  fetchDesktopSyncPlan,
  fetchDesktopSyncStatus,
  kickDesktopCashDrawer,
  openDesktopDataFolder,
  printDesktopTestSlip,
  reconnectDesktop,
  refreshDesktopCloudSession,
  renewDesktopLicense,
  restartDesktopBackend,
  restoreDesktopBackup,
  runDesktopBackupNow,
  runDesktopSyncFull,
  saveDesktopPrinterConfig,
  sendDesktopDiagnostics,
  toggleDesktopLan,
  acknowledgeDesktopLanAddress,
  type DesktopBackupInfo,
  type DesktopBridgeHealth,
  type DesktopLanStatus,
  type DesktopLogFile,
  type DesktopMediaStatus,
  type DesktopPrinterConfig,
  type DesktopStorageStatus,
  type DesktopSyncPlan,
  type DesktopSyncStatus,
} from "@/lib/desktop-api";
import { ApiRequestError } from "@/lib/api";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";
import { CLIENT_BUILD_ID, IS_DESKTOP } from "@/lib/runtime";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";

function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "unknown";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** Human label for the live sync phase shown next to the Sync now button. */
function syncPhaseLabel(status: DesktopSyncStatus | null): string {
  if (!status || status.phase === "IDLE") return "Starting sync…";
  if (status.phase === "DOWNLOADING") return "Downloading shop data…";
  if (status.phase === "APPLYING") {
    return status.itemsTotal > 0
      ? `Updating products… ${status.itemsDone}/${status.itemsTotal}`
      : "Updating products…";
  }
  if (status.phase === "UPLOADING") return "Uploading sales…";
  return status.detail || "Syncing…";
}

const SHOP_TIME_ZONE = "Africa/Nairobi";

/** "4 Dec 2026, 14:05" in shop time. */
function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-KE", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: SHOP_TIME_ZONE,
  });
}

/** "4 Dec 2026" in shop time. */
function formatDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-KE", { dateStyle: "medium", timeZone: SHOP_TIME_ZONE });
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString("en-KE")} ${n === 1 ? one : many}`;
}

/** One line for the last sync: what changed that a shop owner cares about. */
function syncSummary(s: DesktopSyncStatus): string {
  const parts: string[] = [];
  if (s.pull) parts.push(plural(s.pull.items, "product"));
  parts.push(`${plural(s.push?.salesPushed ?? 0, "sale")} uploaded`);
  if (s.ordersPulled) parts.push(plural(s.ordersPulled, "web order"));
  if (s.suppliesPulled) parts.push(plural(s.suppliesPulled, "supply receipt"));
  return parts.join(" · ");
}

/** Every count from the last sync, for the hover title. */
function syncDetail(s: DesktopSyncStatus): string {
  const lines = [
    s.pull
      ? `Refreshed: ${s.pull.items} items, ${s.pull.categories} categories, ${s.pull.taxRates} tax rates, ${s.pull.staff} staff, ${s.pull.images} images`
      : "",
    `Downloaded: ${s.suppliesPulled} supply receipts, ${s.ordersPulled} web orders`,
    `Uploaded: ${s.push?.salesPushed ?? 0} sales, ${s.push?.suppliesPushed ?? 0} supply receipts, ${s.push?.orderConfirmationsPushed ?? 0} order confirmations`,
    `Messages: ${s.messagePull?.messages ?? 0} messages, ${s.messagePull?.replies ?? 0} replies mirrored, ${s.messagePush?.repliesPushed ?? 0} queued replies sent`,
  ];
  return lines.filter(Boolean).join("\n");
}

const LAST_SYNC_KEY = "kiosk.desktop.lastSyncAt";

/** One cell of the at-a-glance strip. */
function Glance({
  label,
  children,
  mono,
  tone,
  title,
}: {
  label: string;
  children: React.ReactNode;
  mono?: boolean;
  tone?: "alert";
  title?: string;
}) {
  return (
    <div className="min-w-0" title={title}>
      <dt className={cn("text-[11px] text-muted-foreground", tone === "alert" && "text-[var(--kiosk-highlight,#A55237)]")}>
        {label}
      </dt>
      <dd
        className={cn(
          "mt-0.5 truncate text-[13px] font-medium",
          mono && "font-mono tabular-nums",
          tone === "alert" && "text-[var(--kiosk-highlight,#A55237)]",
        )}
      >
        {children}
      </dd>
    </div>
  );
}

/** Section title, a one-line hint, and the section's actions on the right. */
function SectionHead({
  icon: Icon,
  title,
  hint,
  hintTone,
  children,
}: {
  icon: LucideIcon;
  title: string;
  hint?: string;
  hintTone?: "alert";
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-[14px] font-semibold">
          <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          {title}
        </h2>
        {hint ? (
          <p
            className={cn(
              "mt-0.5 pl-6 text-xs text-muted-foreground",
              hintTone === "alert" && "text-[var(--kiosk-highlight,#A55237)]",
            )}
          >
            {hint}
          </p>
        ) : null}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-1.5">{children}</div> : null}
    </div>
  );
}

export default function DesktopSettingsPage() {
  const router = useRouter();
  const { me } = useDashboard();
  const { status: license, refresh: refreshLicense } = useDesktopLicense();
  const isOwner = me?.role?.key === "owner";
  const canBuyLicence = hasPermission(me?.permissions, Permission.BusinessManageSettings);
  const [lan, setLan] = useState<DesktopLanStatus | null>(null);
  const [printer, setPrinter] = useState<DesktopPrinterConfig | null>(null);
  const [backups, setBackups] = useState<DesktopBackupInfo[]>([]);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);

  const [licenseKey, setLicenseKey] = useState("");
  const [licenseSaving, setLicenseSaving] = useState(false);
  const [lanToggling, setLanToggling] = useState(false);
  const [lanAcknowledging, setLanAcknowledging] = useState(false);
  /** Show the IP instead of the `.local` name (some Android devices can't resolve it). */
  const [lanShareByIp, setLanShareByIp] = useState(false);
  // The name survives IP changes, so it's what we hand out when we have one.
  const shareUrl =
    (lanShareByIp ? lan?.lanUrl : lan?.hostUrl ?? lan?.lanUrl) ?? null;
  const [backupRunning, setBackupRunning] = useState(false);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [printerSaving, setPrinterSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<DesktopSyncStatus | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [cloudReachable, setCloudReachable] = useState<boolean | null>(null);
  const [mediaStatus, setMediaStatus] = useState<DesktopMediaStatus | null>(
    null,
  );
  const [cloudPlan, setCloudPlan] = useState<DesktopSyncPlan | null>(null);
  const [cloudOrigin, setCloudOrigin] = useState<string | null>(null);
  const [reconnectOpen, setReconnectOpen] = useState(false);
  const [reconnectOrigin, setReconnectOrigin] = useState("");
  const [reconnectEmail, setReconnectEmail] = useState("");
  const [reconnectPassword, setReconnectPassword] = useState("");
  const [reconnecting, setReconnecting] = useState(false);
  const [passwordReconnect, setPasswordReconnect] = useState(false);
  const [storage, setStorage] = useState<DesktopStorageStatus | null>(null);
  const [logs, setLogs] = useState<DesktopLogFile[]>([]);
  const [logsOpen, setLogsOpen] = useState(false);
  const [bridgeHealth, setBridgeHealth] = useState<DesktopBridgeHealth | null>(
    null,
  );
  const [printerTesting, setPrinterTesting] = useState(false);
  const [drawerTesting, setDrawerTesting] = useState(false);
  const [sendingLogs, setSendingLogs] = useState(false);

  const pollMediaStatus = useCallback(async () => {
    // Re-polls itself while a download runs; an inner function, because a
    // callback can't refer to its own variable while it is being declared.
    const poll = async (): Promise<void> => {
      try {
        const s = await fetchDesktopMediaStatus();
        setMediaStatus(s);
        if (s.downloading) {
          setTimeout(() => void poll(), 2000);
        }
      } catch {
        /* media status is best-effort */
      }
    };
    await poll();
  }, []);

  useEffect(() => {
    if (!IS_DESKTOP) {
      router.replace(APP_ROUTES.business);
    }
  }, [router]);

  // Remember the last successful sync across reloads so the "This install"
  // block can show when the till last reconciled — the live /sync/status resets
  // to IDLE on every page load.
  useEffect(() => {
    if (!IS_DESKTOP) return;
    try {
      const raw = window.localStorage.getItem(LAST_SYNC_KEY);
      const parsed = raw ? Number(raw) : NaN;
      if (Number.isFinite(parsed) && parsed > 0) {
        setLastSyncAt(parsed);
      }
    } catch {
      /* storage unavailable — leave the fact unset */
    }
  }, []);

  const reload = useCallback(async () => {
    setLoadError("");
    setLoading(true);
    try {
      const [
        lanStatus,
        backupList,
        printerCfg,
        plan,
        setup,
        storageStatus,
        logList,
        bridge,
      ] = await Promise.all([
        fetchDesktopLanStatus(),
        fetchDesktopBackups(),
        fetchDesktopPrinterConfig(),
        fetchDesktopSyncPlan(),
        fetchDesktopSetupStatus().catch(() => null),
        fetchDesktopStorageStatus().catch(() => null),
        fetchDesktopLogs().catch(() => []),
        fetchDesktopBridgeHealth().catch(() => null),
      ]);
      await refreshLicense();
      setLan(lanStatus);
      setBackups(backupList);
      setPrinter(printerCfg);
      setCloudPlan(plan);
      setStorage(storageStatus);
      setLogs(logList);
      setBridgeHealth(bridge);
      const origin = setup?.cloudOrigin?.trim() || "";
      if (origin) {
        setCloudOrigin(origin);
        setReconnectOrigin(origin);
      }
      void pollMediaStatus();
    } catch (e) {
      setLoadError(
        e instanceof Error ? e.message : "Could not load desktop settings.",
      );
    } finally {
      setLoading(false);
    }
  }, [refreshLicense, pollMediaStatus]);

  useEffect(() => {
    if (IS_DESKTOP) void reload();
  }, [reload]);

  useEffect(() => {
    const email = me?.email?.trim() ?? "";
    if (email && !reconnectEmail) {
      setReconnectEmail(email);
    }
  }, [me?.email, reconnectEmail]);

  async function onRenewLicense() {
    if (!licenseKey.trim()) {
      toast.error("Paste your license key first.");
      return;
    }
    setLicenseSaving(true);
    try {
      await renewDesktopLicense(licenseKey);
      await refreshLicense();
      setLicenseKey("");
      toast.success("License updated.");
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "License verification failed.",
      );
    } finally {
      setLicenseSaving(false);
    }
  }

  async function onToggleLan() {
    setLanToggling(true);
    try {
      const next = await toggleDesktopLan();
      setLan(next);
      if (next.restartRequired) {
        toast.message("Restart Kiosk Desktop to apply the network change.", {
          duration: 8000,
        });
      }
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Could not toggle LAN mode.",
      );
    } finally {
      setLanToggling(false);
    }
  }

  async function onAcknowledgeLanAddress() {
    setLanAcknowledging(true);
    try {
      setLan(await acknowledgeDesktopLanAddress());
      window.dispatchEvent(new Event(DESKTOP_LAN_STATUS_CHANGED_EVENT));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save that.");
    } finally {
      setLanAcknowledging(false);
    }
  }

  async function onBackupNow() {
    setBackupRunning(true);
    try {
      await runDesktopBackupNow();
      toast.success("Backup completed.");
      setBackups(await fetchDesktopBackups());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Backup failed.");
    } finally {
      setBackupRunning(false);
    }
  }

  function onRestore(filename: string) {
    showThemedConfirmToast({
      id: `desktop-restore-${filename}`,
      title: `Restore from “${filename}”?`,
      description:
        "This overwrites the current database. Kiosk will need a restart afterward.",
      confirmLabel: "Restore",
      onConfirm: async () => {
        setRestoring(filename);
        try {
          await restoreDesktopBackup(filename);
          toast.success("Restore finished. Restart Kiosk Desktop.");
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Restore failed.");
        } finally {
          setRestoring(null);
        }
      },
    });
  }

  async function onSavePrinter() {
    if (!printer) return;
    setPrinterSaving(true);
    try {
      const saved = await saveDesktopPrinterConfig(printer);
      setPrinter(saved);
      toast.success("Printer settings saved.");
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Could not save printer settings.",
      );
    } finally {
      setPrinterSaving(false);
    }
  }

  async function onPrintTest() {
    setPrinterTesting(true);
    try {
      // Save first so the test uses what's on screen — the sidecar reads
      // printer.json at print time, not the in-memory form.
      if (printer) {
        const saved = await saveDesktopPrinterConfig(printer);
        setPrinter(saved);
      }
      await printDesktopTestSlip();
      toast.success("Test slip sent — check the printer.");
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Could not print the test slip.",
      );
    } finally {
      setPrinterTesting(false);
    }
  }

  async function onTestDrawer() {
    setDrawerTesting(true);
    try {
      // Same as the receipt test: the sidecar reads printer.json when the pulse
      // fires, not the form on screen, so save what is shown first.
      let mode = printer?.mode;
      if (printer) {
        const saved = await saveDesktopPrinterConfig(printer);
        setPrinter(saved);
        mode = saved.mode;
      }
      await kickDesktopCashDrawer();
      if (mode === "file") {
        // In file mode the bridge answers 200 but only appends the pulse to a
        // log file; no printer, and so no drawer, ever sees it.
        toast.warning(
          "Pulse written to the output file only. Set Mode to USB / system printer or Network to open a real drawer.",
        );
      } else {
        toast.success(
          "Drawer pulse sent. If nothing opened, check the drawer's key lock and that its cable is in the printer's drawer port.",
        );
      }
    } catch (e) {
      console.error("[cash-drawer] test pulse failed", e);
      toast.error(
        e instanceof Error ? e.message : "Could not send the drawer pulse.",
      );
    } finally {
      setDrawerTesting(false);
    }
  }

  async function onSendLogs() {
    setSendingLogs(true);
    try {
      const res = await sendDesktopDiagnostics();
      if (res.sent) {
        toast.success(res.message);
      } else {
        toast.message(res.message);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send logs.");
    } finally {
      setSendingLogs(false);
    }
  }

  async function onOpenDataFolder() {
    try {
      await openDesktopDataFolder();
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Could not open the data folder.",
      );
    }
  }

  function onRestartBackend() {
    showThemedConfirmToast({
      id: "desktop-restart-backend",
      title: "Restart the till?",
      description:
        "Saved sales are safe. Kiosk restarts in place — the screen returns to the loading page for a few seconds.",
      confirmLabel: "Restart",
      onConfirm: async () => {
        try {
          await restartDesktopBackend();
          toast.success("Restarting the till…");
        } catch {
          // The backend often drops the connection as it goes down; that is the
          // expected shape of a successful restart, not a failure.
          toast.message("Restarting the till…");
        }
      },
    });
  }

  async function onCopyDiagnostics() {
    const lines = [
      "Kiosk Desktop — diagnostics",
      `App build: ${CLIENT_BUILD_ID}`,
      cloudOrigin ? `Online shop: ${cloudOrigin}` : "Online shop: not linked",
      cloudPlan?.tier
        ? `Shop plan: ${cloudPlan.tier}${
            cloudPlan.status ? ` (${cloudPlan.status.toLowerCase()})` : ""
          }`
        : "Shop plan: unknown",
      license
        ? `License: ${license.state}${
            license.daysRemaining != null
              ? ` · ${license.daysRemaining} day(s) left`
              : ""
          }${license.readOnly ? " · read-only" : ""}`
        : "License: unavailable",
      `Machine ID: ${license?.machineId ?? "unavailable"}`,
      `Cloud connection: ${
        cloudReachable === false
          ? "offline"
          : cloudReachable === true
            ? "reachable"
            : "unknown"
      }`,
      `Last sync: ${lastSyncAt ? new Date(lastSyncAt).toLocaleString() : "never"}`,
      backups.length > 0
        ? `Last backup: ${new Date(
            backups[0].modifiedAt,
          ).toLocaleString()} (${formatBytes(backups[0].sizeBytes)}), ${
            backups.length
          } kept`
        : "Last backup: none",
      `LAN sharing: ${lan?.enabled ? `on (${lan.lanUrl ?? "?"})` : "off"}`,
      `Receipt printer: ${printer?.mode ?? "unknown"}`,
      `Device bridge: ${
        bridgeHealth?.reachable
          ? "ready"
          : bridgeHealth
            ? "not running"
            : "unknown"
      }`,
      storage
        ? `Data folder: ${storage.appDataPath} — ${formatBytes(
            storage.databaseBytes + storage.mediaBytes + storage.backupsBytes,
          )} used, ${formatBytes(storage.diskFreeBytes)} free`
        : "Data folder: unknown",
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast.success("Diagnostics copied — paste them into your support message.");
    } catch {
      toast.error("Could not copy diagnostics. Select the details manually.");
    }
  }

  async function onSyncNow() {
    setSyncing(true);
    setSyncStatus(null);
    try {
      await runDesktopSyncFull();
    } catch (e) {
      setSyncing(false);
      setCloudReachable(false);
      toast.error(e instanceof Error ? e.message : "Could not start sync.");
      return;
    }
    void pollSyncStatus();
  }

  const syncPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  function stopSyncPolling() {
    if (syncPollRef.current) {
      clearInterval(syncPollRef.current);
      syncPollRef.current = null;
    }
  }

  useEffect(() => {
    return () => stopSyncPolling();
  }, []);

  const recordSync = useCallback((at: number) => {
    setLastSyncAt(at);
    setCloudReachable(true);
    try {
      window.localStorage.setItem(LAST_SYNC_KEY, String(at));
    } catch {
      /* storage unavailable — the in-memory value still shows this session */
    }
  }, []);

  // The full sync runs on a background thread (it can take minutes on a big
  // shop), so poll /sync/status and render the phase while it works. The
  // sync itself is never cancelled by a dropped poll — only DONE/ERROR stop
  // the loop.
  async function pollSyncStatus() {
    const tick = async (): Promise<boolean> => {
      try {
        const status = await fetchDesktopSyncStatus();
        setSyncStatus(status);
        if (status.phase === "DONE") {
          setSyncing(false);
          recordSync(Date.now());
          void pollMediaStatus();
          const pull = status.pull;
          if (pull) {
            const pushed =
              status.push && status.push.shiftsPushed > 0
                ? `Uploaded ${status.push.salesPushed} sale(s) from ${status.push.shiftsPushed} shift(s).`
                : "No pending sales to upload.";
            const suppliesPart =
              status.push && status.push.suppliesPushed > 0
                ? ` ${status.push.suppliesPushed} supply receipt(s) sent to your online shop.`
                : "";
            const confirmationsPart =
              status.push && status.push.orderConfirmationsPushed > 0
                ? ` ${status.push.orderConfirmationsPushed} order confirmation(s) sent — customers notified.`
                : "";
            const pulledPart =
              status.suppliesPulled > 0 || status.ordersPulled > 0
                ? ` ${status.suppliesPulled} supply receipt(s) and ${status.ordersPulled} web order(s) downloaded.`
                : "";
            const inbox =
              status.messagePull &&
              (status.messagePull.messages > 0 ||
                status.messagePull.replies > 0)
                ? `${status.messagePull.messages} message(s), ${status.messagePull.replies} reply(ies) mirrored from your online shop.`
                : status.messagePush && status.messagePush.repliesPushed > 0
                  ? `${status.messagePush.repliesPushed} queued reply(ies) sent.`
                  : "No new inbox messages.";
            toast.success(
              `Synced — ${pull.items} item(s), ${pull.categories} categor(ies), ${pull.staff} staff, ${pull.images} image(s) refreshed.${pulledPart} ${pushed}${suppliesPart}${confirmationsPart} ${inbox}`,
            );
          }
          return false;
        }
        if (status.phase === "ERROR") {
          setSyncing(false);
          setCloudReachable(false);
          toast.error(status.error || "Sync failed.");
          return false;
        }
      } catch {
        /* transient poll failure — keep polling; the server-side sync runs on */
      }
      return true;
    };
    if (!(await tick())) {
      return;
    }
    syncPollRef.current = setInterval(async () => {
      if (!(await tick())) {
        stopSyncPolling();
      }
    }, 1500);
  }

  async function onReconnect(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setReconnecting(true);
    try {
      // Prefer silent refresh from the stored token — no password needed.
      if (!passwordReconnect) {
        try {
          const refreshed = await refreshDesktopCloudSession();
          setReconnectOpen(false);
          setReconnectPassword("");
          setPasswordReconnect(false);
          toast.success(
            refreshed.message || "Refreshed connection to your online shop.",
          );
          void onSyncNow();
          return;
        } catch (err) {
          if (err instanceof ApiRequestError && err.status === 409) {
            setPasswordReconnect(true);
            toast.message(
              "This PC's saved online-shop session has expired. Enter the online shop owner password once — after that the till signs in by itself.",
            );
            return;
          }
          toast.error(
            "Could not reach the online shop. Check this PC's internet connection, then try again.",
          );
          return;
        }
      }
      const origin = (reconnectOrigin || cloudOrigin || "").trim();
      if (!origin) {
        toast.error("Missing online shop address. Enter it below.");
        return;
      }
      const res = await reconnectDesktop(
        origin,
        reconnectEmail,
        reconnectPassword,
      );
      setReconnectOpen(false);
      setReconnectPassword("");
      setPasswordReconnect(false);
      toast.success(res.message || "Reconnected to your online shop.");
      void onSyncNow();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Reconnect failed.");
    } finally {
      setReconnecting(false);
    }
  }

  function copyLanUrl() {
    const url = shareUrl;
    if (!url) return;
    void navigator.clipboard.writeText(url).then(
      () => toast.success("LAN URL copied."),
      () => toast.error("Could not copy to clipboard."),
    );
  }

  const dataBytes = storage
    ? storage.databaseBytes + storage.mediaBytes + storage.backupsBytes
    : 0;
  const diskLow =
    storage != null &&
    storage.diskFreeBytes >= 0 &&
    ((storage.diskTotalBytes > 0 &&
      storage.diskFreeBytes < storage.diskTotalBytes / 10) ||
      storage.diskFreeBytes < 1024 * 1024 * 1024);

  if (!IS_DESKTOP) {
    return null;
  }

  if (loading) {
    return <DashboardLoading label="Loading desktop settings…" />;
  }

  const cloudLabel =
    cloudReachable === false
      ? "Offline"
      : cloudReachable === true
        ? "Connected"
        : "Not checked";

  return (
    <div className={DASHBOARD_MAX}>
      <DashboardPageHero
        icon={Monitor}
        title="Desktop & LAN"
        description="Licence, sync, sharing, printer and backups for this till."
      />

      {loadError ? <DashboardFeedback kind="error" text={loadError} /> : null}

      <DesktopLicensePanel
        license={license}
        canApplyKey={isOwner}
        canBuy={canBuyLicence}
        licenseKey={licenseKey}
        onLicenseKeyChange={setLicenseKey}
        applying={licenseSaving}
        onApply={() => void onRenewLicense()}
        onInstalled={() => void refreshLicense()}
      />

      {/* At a glance: the four things that tell you this till is healthy. */}
      <dl
        className={cn(
          DASHBOARD_SECTION_SURFACE,
          "grid grid-cols-2 gap-px overflow-hidden bg-[color-mix(in_srgb,var(--order-ink,#121A16)_10%,transparent)] p-0 sm:grid-cols-4",
          "[&>div]:bg-[var(--op-surface,#FCFAF5)] [&>div]:px-4 [&>div]:py-3",
        )}
      >
        <Glance label="Online shop" tone={cloudReachable === false ? "alert" : undefined}>
          {cloudLabel}
        </Glance>
        <Glance label="Last sync" mono>
          {lastSyncAt ? formatWhen(new Date(lastSyncAt).toISOString()) : "Not yet"}
        </Glance>
        <Glance label="Last backup" mono>
          {backups.length > 0 ? formatWhen(backups[0].modifiedAt) : "None yet"}
        </Glance>
        <Glance
          label={diskLow ? "Disk free · low" : "Disk free"}
          mono
          tone={diskLow ? "alert" : undefined}
          title={
            storage && storage.diskTotalBytes > 0
              ? `${formatBytes(storage.diskFreeBytes)} free of ${formatBytes(storage.diskTotalBytes)}`
              : undefined
          }
        >
          {storage && storage.diskFreeBytes >= 0 ? formatBytes(storage.diskFreeBytes) : "Unknown"}
        </Glance>
      </dl>

      <div className="grid gap-1 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1">
        {/* Sync */}
        <section className={cn(DASHBOARD_SECTION_SURFACE, "space-y-3 p-4")}>
          <SectionHead
            icon={RefreshCw}
            title="Sync with online shop"
            hint="Runs by itself at start-up and every 30 minutes."
          >
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setReconnectOpen((v) => !v);
                setPasswordReconnect(false);
                if (cloudOrigin) setReconnectOrigin(cloudOrigin);
                if (me?.email?.trim()) setReconnectEmail(me.email.trim());
              }}
            >
              Reconnect…
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={syncing}
              onClick={() => void onSyncNow()}
            >
              {syncing ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <RefreshCw className="size-3.5" />
              )}
              {syncing ? "Syncing…" : "Sync now"}
            </Button>
          </SectionHead>

          <div className="space-y-1 text-xs text-muted-foreground">
            {syncing ? (
              <p className="flex items-center gap-2">
                <Loader2 className="size-3 animate-spin" />
                {syncPhaseLabel(syncStatus)}
              </p>
            ) : syncStatus?.phase === "DONE" && syncStatus.pull ? (
              <p title={syncDetail(syncStatus)}>
                Last run: {syncSummary(syncStatus)}
              </p>
            ) : null}
            {mediaStatus?.downloading ? (
              <p className="flex items-center gap-2 text-[var(--kiosk-highlight,#A55237)]">
                <Loader2 className="size-3 animate-spin" />
                Saving product photos {mediaStatus.done}/{mediaStatus.total} — keep
                this PC online.
              </p>
            ) : mediaStatus && mediaStatus.total > 0 ? (
              <p>{mediaStatus.done} product photos saved for offline use</p>
            ) : null}
            {cloudOrigin || cloudPlan?.tier ? (
              <p>
                {cloudOrigin ? <span className="font-mono">{cloudOrigin}</span> : null}
                {cloudPlan?.tier ? (
                  <span className="capitalize">
                    {cloudOrigin ? " · " : ""}
                    {cloudPlan.tier} plan
                    {cloudPlan.status ? `, ${cloudPlan.status.toLowerCase()}` : ""}
                  </span>
                ) : null}
                {cloudPlan?.expiresAt
                  ? ` · renews ${formatDay(cloudPlan.expiresAt)}`
                  : null}
              </p>
            ) : null}
          </div>

          {reconnectOpen ? (
            <form
              className="space-y-3 border-t border-border/60 pt-3"
              onSubmit={onReconnect}
            >
              <p className="text-xs text-muted-foreground">
                {passwordReconnect
                  ? "The saved session has expired. Sign in once with the owner password; the same online shop stays linked."
                  : "Refresh reuses the session already on this PC. A password is only needed if it has expired."}
              </p>
              {passwordReconnect ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  {!cloudOrigin ? (
                    <input
                      className={cn(dashboardInputClass(), "sm:col-span-2")}
                      placeholder="Online shop address, e.g. https://yourshop.kiosk.ke"
                      value={reconnectOrigin}
                      onChange={(e) => setReconnectOrigin(e.target.value)}
                      required
                    />
                  ) : null}
                  <input
                    className={dashboardInputClass()}
                    type="email"
                    placeholder="Owner email"
                    value={reconnectEmail}
                    onChange={(e) => setReconnectEmail(e.target.value)}
                    required
                  />
                  <input
                    className={dashboardInputClass()}
                    type="password"
                    placeholder="Password"
                    value={reconnectPassword}
                    onChange={(e) => setReconnectPassword(e.target.value)}
                    required
                    autoFocus
                  />
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" size="sm" disabled={reconnecting}>
                  {reconnecting ? <Loader2 className="size-3.5 animate-spin" /> : null}
                  {reconnecting
                    ? "Working…"
                    : passwordReconnect
                      ? "Reconnect"
                      : "Refresh connection"}
                </Button>
                {passwordReconnect ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={reconnecting}
                    onClick={() => setPasswordReconnect(false)}
                  >
                    Try without password
                  </Button>
                ) : null}
              </div>
            </form>
          ) : null}
        </section>

        {/* Printer */}
        <section className={cn(DASHBOARD_SECTION_SURFACE, "flex-1 space-y-3 p-4")}>
          <SectionHead
            icon={Printer}
            title="Receipt printer"
            hint={
              bridgeHealth?.reachable
                ? `Device bridge ready${bridgeHealth.platform ? ` (${bridgeHealth.platform})` : ""}`
                : bridgeHealth
                  ? "Device bridge not running — restart the till to print."
                  : "Device bridge status unknown."
            }
            hintTone={bridgeHealth && !bridgeHealth.reachable ? "alert" : undefined}
          />

          {printer ? (
            <>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className={printer.mode === "network" ? "sm:col-span-2" : undefined}>
                  <label className={dashboardLabelClass()} htmlFor="printer-mode">
                    Connection
                  </label>
                  <select
                    id="printer-mode"
                    className={dashboardInputClass()}
                    value={printer.mode}
                    onChange={(e) => setPrinter({ ...printer, mode: e.target.value })}
                  >
                    <option value="cups">USB / system printer</option>
                    <option value="network">Network (port 9100)</option>
                    <option value="file">File (testing)</option>
                    <option value="none">Off</option>
                  </select>
                </div>
                {printer.mode === "cups" ? (
                  <div>
                    <label className={dashboardLabelClass()} htmlFor="printer-cups">
                      Printer name
                    </label>
                    <input
                      id="printer-cups"
                      className={dashboardInputClass()}
                      value={printer.cupsName ?? ""}
                      onChange={(e) => setPrinter({ ...printer, cupsName: e.target.value })}
                      placeholder="XP-80C"
                      title="Easiest: Cashier → Connect a printer → Detect."
                    />
                  </div>
                ) : null}
                {printer.mode === "network" ? (
                  <>
                    <div>
                      <label className={dashboardLabelClass()} htmlFor="printer-host">
                        IP or hostname
                      </label>
                      <input
                        id="printer-host"
                        className={dashboardInputClass()}
                        value={printer.host}
                        onChange={(e) => setPrinter({ ...printer, host: e.target.value })}
                        placeholder="192.168.1.50"
                      />
                    </div>
                    <div>
                      <label className={dashboardLabelClass()} htmlFor="printer-port">
                        Port
                      </label>
                      <input
                        id="printer-port"
                        type="number"
                        className={dashboardInputClass()}
                        value={printer.port}
                        onChange={(e) =>
                          setPrinter({ ...printer, port: Number(e.target.value) || 9100 })
                        }
                      />
                    </div>
                  </>
                ) : null}
                {printer.mode === "file" ? (
                  <div>
                    <label className={dashboardLabelClass()} htmlFor="printer-path">
                      Output file
                    </label>
                    <input
                      id="printer-path"
                      className={dashboardInputClass()}
                      value={printer.path}
                      onChange={(e) => setPrinter({ ...printer, path: e.target.value })}
                      placeholder="receipts.log in the data folder"
                    />
                  </div>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={printerSaving}
                  onClick={() => void onSavePrinter()}
                >
                  {printerSaving ? <Loader2 className="size-3.5 animate-spin" /> : null}
                  Save
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={printerTesting || printer.mode === "none"}
                  onClick={() => void onPrintTest()}
                >
                  {printerTesting ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Printer className="size-3.5" />
                  )}
                  Test print
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={drawerTesting || printer.mode === "none"}
                  onClick={() => void onTestDrawer()}
                >
                  {drawerTesting ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Banknote className="size-3.5" />
                  )}
                  Open drawer
                </Button>
              </div>
            </>
          ) : null}
        </section>
        </div>
        <div className="flex min-w-0 flex-col gap-1">
        {/* LAN */}
        <section className={cn(DASHBOARD_SECTION_SURFACE, "space-y-3 p-4")}>
          <SectionHead
            icon={Network}
            title="Share on LAN"
            hint={
              lan?.enabled
                ? "Phones and tablets on this Wi‑Fi can open the till in a browser."
                : "Off. Only this PC can open the till."
            }
          >
            {/* Changing it needs business.manage_settings (enforced by the API too). */}
            {canBuyLicence ? (
              <Button
                type="button"
                size="sm"
                variant={lan?.enabled ? "outline" : "default"}
                disabled={lanToggling}
                onClick={() => void onToggleLan()}
              >
                {lanToggling ? <Loader2 className="size-3.5 animate-spin" /> : null}
                {lan?.enabled ? "Turn off" : "Turn on"}
              </Button>
            ) : null}
          </SectionHead>

          {lan?.enabled && shareUrl ? (
            <div className="flex items-center gap-4">
              <DesktopLanQr
                url={shareUrl}
                size={112}
                className="shrink-0 rounded-[2px] border border-border/60 bg-white p-1"
              />
              <div className="min-w-0 space-y-2">
                <p className="text-xs text-muted-foreground">Scan, or open:</p>
                <code className="block whitespace-nowrap font-mono text-sm" title={shareUrl}>
                  {hostOf(shareUrl)}
                </code>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={copyLanUrl}>
                    <Copy className="size-3.5" />
                    Copy link
                  </Button>
                  {lan.hostUrl && lan.lanUrl ? (
                    <button
                      type="button"
                      className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                      onClick={() => setLanShareByIp((v) => !v)}
                    >
                      {lanShareByIp ? "Use the name instead" : "Device can't open it? Use the number"}
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}

          {lan?.enabled && lan.lanUrl && lan.previousLanUrl ? (
            <div
              role="status"
              className="space-y-2 rounded-[2px] border border-amber-400/40 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-600/30 dark:bg-amber-950/35 dark:text-amber-50"
            >
              <p>
                <span className="font-semibold">This PC&apos;s network address changed</span>{" "}
                from <code className="font-mono">{hostOf(lan.previousLanUrl)}</code> to{" "}
                <code className="font-mono">{hostOf(lan.lanUrl)}</code>. Phones and tablets
                saved on the old number can&apos;t reach the till: scan the code above on
                each one.
              </p>
              {canBuyLicence ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={lanAcknowledging}
                  onClick={() => void onAcknowledgeLanAddress()}
                >
                  {lanAcknowledging ? <Loader2 className="size-3.5 animate-spin" /> : null}
                  Done, devices updated
                </Button>
              ) : null}
            </div>
          ) : null}

          {lan?.enabled && lan.lanUrl ? (
            <p className="text-xs text-muted-foreground">
              {lan.hostUrl
                ? "Devices that use the number instead of the name lose the till when it changes. To stop that, reserve "
                : "To keep this address from changing, reserve "}
              <code className="font-mono">{hostOf(lan.lanUrl).replace(/:\d+$/, "")}</code> for
              this PC in your Wi‑Fi router (often called DHCP reservation or a static lease).
            </p>
          ) : null}

          {lan?.restartRequired ? (
            <p className="flex items-center gap-1.5 text-xs text-[var(--kiosk-highlight,#A55237)]">
              <RotateCcw className="size-3.5 shrink-0" aria-hidden />
              Restart Kiosk Desktop to apply this change.
            </p>
          ) : null}
          {lan?.firewallNote ? (
            <p className="whitespace-pre-wrap break-words text-xs text-[var(--kiosk-highlight,#A55237)]">
              {lan.firewallNote}
            </p>
          ) : null}
          {lan &&
          lan.detectedAddresses.length > 0 &&
          (!lan.enabled || !lan.lanUrl || lan.detectedAddresses.length > 1) ? (
            <p className="font-mono text-[11px] text-muted-foreground">
              {lan.detectedAddresses.join(", ")} · port {lan.port}
            </p>
          ) : null}
        </section>

        {/* Backups */}
        <section className={cn(DASHBOARD_SECTION_SURFACE, "flex-1 space-y-3 p-4")}>
          <SectionHead
            icon={HardDrive}
            title="Backups"
            hint="Saved every night at 23:00. Back up before big changes."
          >
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={loading}
              onClick={() => void reload()}
              aria-label="Refresh the backup list"
            >
              <RefreshCw className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={backupRunning}
              onClick={() => void onBackupNow()}
            >
              {backupRunning ? <Loader2 className="size-3.5 animate-spin" /> : null}
              Back up now
            </Button>
          </SectionHead>

          {backups.length === 0 ? (
            <p className="text-xs text-muted-foreground">No backups yet.</p>
          ) : (
            <ul className="max-h-56 divide-y divide-border/60 overflow-y-auto border-y border-border/60">
              {backups.map((b) => (
                <li
                  key={b.filename}
                  className="flex items-center justify-between gap-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-mono tabular-nums" title={b.filename}>
                      {formatWhen(b.modifiedAt)}
                    </p>
                    <p className="text-muted-foreground">{formatBytes(b.sizeBytes)}</p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={restoring !== null}
                    onClick={() => void onRestore(b.filename)}
                  >
                    {restoring === b.filename ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : null}
                    Restore
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
        </div>
      </div>

      {/* Websites allowed to use this PC's printer helper (ADR 0075) */}
      <PrintBridgeSitesCard />

      {/* Updates — shell auto-update (kiosk.ke download build) */}
      <DesktopUpdateCard />

      {/* Support: what to quote, and the tools support asks for. */}
      <section className={cn(DASHBOARD_SECTION_SURFACE, "space-y-3 p-4")}>
        <SectionHead icon={Info} title="This install">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void onCopyDiagnostics()}
          >
            <Copy className="size-3.5" />
            Copy diagnostics
          </Button>
        </SectionHead>

        <dl className="grid gap-x-8 gap-y-2 text-xs sm:grid-cols-[auto_minmax(0,1fr)]">
          <dt className="text-muted-foreground">App build</dt>
          <dd className="font-mono">{CLIENT_BUILD_ID}</dd>
          <dt className="text-muted-foreground">Data folder</dt>
          <dd className="break-all font-mono">{storage?.appDataPath ?? "Unknown"}</dd>
          <dt className="text-muted-foreground">Data size</dt>
          <dd className="font-mono">{storage ? formatBytes(dataBytes) : "Unknown"}</dd>
        </dl>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void onOpenDataFolder()}
          >
            <FolderOpen className="size-3.5" />
            Open data folder
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onRestartBackend()}
          >
            <RotateCcw className="size-3.5" />
            Restart backend
          </Button>
          {logs.some((f) => f.bytes >= 0) ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-expanded={logsOpen}
                onClick={() => setLogsOpen((v) => !v)}
              >
                <Terminal className="size-3.5" />
                Logs
                <ChevronDown
                  className={cn("size-3.5 transition-transform", logsOpen && "rotate-180")}
                />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={sendingLogs}
                onClick={() => void onSendLogs()}
              >
                {sendingLogs ? <Loader2 className="size-3.5 animate-spin" /> : null}
                Send logs to support
              </Button>
            </>
          ) : null}
        </div>

        {logsOpen ? (
          <div className="space-y-3">
            {logs.map((f) => (
              <div key={f.name}>
                <p className="text-xs font-medium">
                  {f.name}
                  <span className="font-normal text-muted-foreground">
                    {f.bytes >= 0 ? ` · ${formatBytes(f.bytes)}, last 64 KB` : " · not present"}
                  </span>
                </p>
                <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-[2px] border border-border/60 bg-muted/40 p-3 text-[11px] leading-relaxed">
                  {f.bytes >= 0 ? f.tail.trim() || "(empty)" : "No such file yet."}
                </pre>
              </div>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}

/** {@code http://192.168.1.5:5050/} → {@code 192.168.1.5:5050}. */
function hostOf(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}
