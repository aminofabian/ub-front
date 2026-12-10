"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, Check, CheckCircle2, ChevronDown, Printer } from "lucide-react";
import { toast } from "sonner";

import { CashierPrinterGuideDrawer } from "@/components/cashier/cashier-printer-guide-drawer";
import {
  TillBridgeDownloadButton,
  TillBridgeTerminalInstall,
  useTillBridgeOs,
} from "@/components/cashier/till-bridge-download-button";
import { TillBridgeUpdateDialog } from "@/components/cashier/till-bridge-update-dialog";
import { CupsPrinterPicker } from "@/components/cups-printer-picker";
import { useDashboard } from "@/components/dashboard-provider";
import { Button } from "@/components/ui/button";
import { patchBranch } from "@/lib/api";
import {
  fetchDesktopPrinterConfig,
  saveDesktopPrinterConfig,
  type DesktopPrinterConfig,
} from "@/lib/desktop-api";
import { IS_DESKTOP } from "@/lib/runtime";
import { reportTillPrinterStatus } from "@/lib/till-printer-report";
import {
  tillBridgeInstallHint,
  type TillBridgeDownloadOs,
  type TillBridgeInstallVia,
} from "@/lib/till-print-bridge-download";
import {
  autoPickReceiptPrinter,
  fetchTillBridgeHealth,
  fetchTillCupsPrinters,
  getLocalTillCupsName,
  nudgeTillBridgeUpdate,
  tillBridgeNeedsDrawerUpdate,
  REQUIRED_WIN_LIST_ENGINE,
  REQUIRED_WIN_PRINT_ENGINE,
  setLocalTillCupsName,
  tillBridgeApprovalHint,
  tillBridgeNeedsApproval,
  type TillBridgeHealth,
} from "@/lib/till-print-bridge";
import { cn } from "@/lib/utils";

type TillPrinterStatusProps = {
  cupsName?: string | null;
  /** When set, Detect can save the printer name onto this branch (if permitted). */
  branchId?: string | null;
  className?: string;
  /** Slim ink-line treatment for the market-till command strip. */
  compact?: boolean;
  /** Called after a printer is chosen so the parent can refresh branch data. */
  onCupsNameChosen?: (cupsName: string) => void;
};

/**
 * Cashier printer chip — paper receipts are optional.
 * Cloud: Till Print Bridge download + Detect.
 * Desktop: built-in device bridge; Detect (CUPS) or network IP.
 */
/** Super Admin printer status (ADR 0065): this till now has a printer chosen. */
function reportPrinterPicked(name: string, branchId: string | null | undefined) {
  void reportTillPrinterStatus({
    outcome: "configured",
    connection: "system",
    printerName: name,
    branchId,
  });
}

export function TillPrinterStatus({
  cupsName,
  branchId,
  className,
  compact = false,
  onCupsNameChosen,
}: TillPrinterStatusProps) {
  const { canManageBusinessSettings, me, refreshBranches } = useDashboard();
  const roleKey = me?.role?.key?.trim().toLowerCase() ?? "";
  const isOwnerOrAdmin = roleKey === "owner" || roleKey === "admin";
  const branchName = cupsName?.trim() || null;
  const [localName, setLocalName] = useState<string | null>(null);
  const [bridgeUp, setBridgeUp] = useState<boolean | null>(null);
  const [health, setHealth] = useState<TillBridgeHealth | null>(null);
  const [saving, setSaving] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [desktopCfg, setDesktopCfg] = useState<DesktopPrinterConfig | null>(
    null,
  );
  const thisOs = useTillBridgeOs();
  const [netHost, setNetHost] = useState("");
  const [netPort, setNetPort] = useState(9100);
  /** A helper download was started here: watch closely for it to come up. */
  const [installWait, setInstallWait] = useState<{
    os: TillBridgeDownloadOs;
    startedAt: number;
    /** Downloaded from the browser, the Terminal line was copied, or the Store opened. */
    via: TillBridgeInstallVia;
  } | null>(null);
  /** What the automatic printer search found once the helper was up. */
  const [autoPick, setAutoPick] = useState<
    "idle" | "looking" | "connected" | "choose"
  >("idle");

  useEffect(() => {
    setLocalName(getLocalTillCupsName());
  }, [branchName]);

  // The Windows installer records the queue it found; adopt it for this PC so
  // the cashier never has to click Detect. Branch-level save stays a deliberate
  // owner action (Detect / pick), so this only touches local storage.
  const adoptedRef = useRef<string | null>(null);
  useEffect(() => {
    if (IS_DESKTOP) return;
    const fromInstaller = health?.ok ? health.printerName?.trim() || "" : "";
    if (!fromInstaller) return;
    if (branchName || localName) return;
    if (adoptedRef.current === fromInstaller) return;
    adoptedRef.current = fromInstaller;
    setLocalTillCupsName(fromInstaller);
    setLocalName(fromInstaller);
    onCupsNameChosen?.(fromInstaller);
    reportPrinterPicked(fromInstaller, branchId);
    toast.success(`Receipt printer ready: ${fromInstaller}`, { duration: 6_000 });
  }, [health, branchName, localName, onCupsNameChosen, branchId]);

  useEffect(() => {
    let cancelled = false;

    const check = async () => {
      if (typeof document !== "undefined" && document.hidden) return;
      const h = await fetchTillBridgeHealth();
      if (cancelled) return;
      setHealth(h);
      setBridgeUp(Boolean(h?.ok));
    };

    void check();
    // Fixed cadence — do not depend on bridgeUp (that restarted the effect
    // and re-hit /health on every status flip during mount).
    const id = window.setInterval(() => void check(), 60_000);
    const onVis = () => {
      if (!document.hidden) void check();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  useEffect(() => {
    if (!IS_DESKTOP) return;
    let cancelled = false;
    void (async () => {
      try {
        const cfg = await fetchDesktopPrinterConfig();
        if (cancelled) return;
        setDesktopCfg(cfg);
        if (cfg.host?.trim()) setNetHost(cfg.host.trim());
        if (cfg.port > 0) setNetPort(cfg.port);
      } catch {
        // Settings page still works if this fails.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // After a download, the person is off in Downloads running the installer. Check every
  // few seconds (the normal check is once a minute) so the till notices the moment the
  // helper starts, for up to ten minutes.
  const awaitingHelper = installWait != null && bridgeUp !== true;
  useEffect(() => {
    if (!awaitingHelper || !installWait) return;
    let cancelled = false;
    const check = async () => {
      if (Date.now() - installWait.startedAt > 600_000) {
        setInstallWait(null);
        return;
      }
      const h = await fetchTillBridgeHealth();
      if (cancelled || !h?.ok) return;
      setHealth(h);
      setBridgeUp(true);
    };
    const id = window.setInterval(() => void check(), 2_500);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [awaitingHelper, installWait]);

  // The helper is running and this till has no printer yet: look once, and if exactly one
  // receipt printer is plugged in, use it. No Detect click. Like the Windows installer's
  // own pick above, this is remembered on this computer only; saving it to the branch
  // stays a deliberate owner action.
  const autoPickTriedRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  useEffect(() => {
    if (IS_DESKTOP || bridgeUp !== true || autoPickTriedRef.current) return;
    // The helper would refuse the list until this site is allowed (ADR 0075);
    // this runs again when the next health check says it is.
    if (tillBridgeNeedsApproval(health)) return;
    if (branchName || localName || health?.printerName?.trim()) return;
    autoPickTriedRef.current = true;
    // One attempt per page: it must survive this effect re-running on the next health
    // check, so it is only dropped when the component itself goes away.
    setAutoPick("looking");
    void fetchTillCupsPrinters()
      .then((list) => {
        if (!mountedRef.current) return;
        const pick = autoPickReceiptPrinter(list);
        if (!pick) {
          setAutoPick("choose");
          // Something to choose from, or nothing found: open the tools so the next
          // step is on screen instead of behind two taps.
          if (installWait) {
            setPanelOpen(true);
            setSetupOpen(true);
          }
          return;
        }
        setLocalTillCupsName(pick);
        setLocalName(pick);
        onCupsNameChosen?.(pick);
        reportPrinterPicked(pick, branchId);
        setAutoPick("connected");
        toast.success(`Receipt printer connected: ${pick}`, { duration: 6_000 });
      })
      .catch(() => {
        if (mountedRef.current) setAutoPick("choose");
      });
  }, [bridgeUp, branchName, localName, health, installWait, onCupsNameChosen, branchId]);

  const desktopCupsName =
    desktopCfg?.mode === "cups" ? desktopCfg.cupsName?.trim() || null : null;

  // Kiosk Desktop on Windows picks the receipt queue in the background on its
  // first start; once /health reports it, re-read printer.json so the widget
  // flips to ready without a reload.
  useEffect(() => {
    if (!IS_DESKTOP) return;
    const reported = health?.printerName?.trim() || "";
    if (!reported || desktopCupsName === reported) return;
    let cancelled = false;
    void (async () => {
      try {
        const cfg = await fetchDesktopPrinterConfig();
        if (!cancelled) setDesktopCfg(cfg);
      } catch {
        // next health tick retries
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [health, desktopCupsName]);
  const desktopNetworkReady =
    desktopCfg?.mode === "network" && Boolean(desktopCfg.host?.trim());
  const effectiveName =
    desktopCupsName || branchName || localName || null;
  const printerConfigured = Boolean(
    effectiveName || (IS_DESKTOP && desktopNetworkReady),
  );
  const winEngineStale =
    !IS_DESKTOP &&
    health?.platform === "win32" &&
    (health.printEngine !== REQUIRED_WIN_PRINT_ENGINE ||
      (health.win7 !== true && health.listEngine !== REQUIRED_WIN_LIST_ENGINE));
  const showInstallGuide =
    !IS_DESKTOP &&
    isOwnerOrAdmin &&
    (!printerConfigured || bridgeUp === false || winEngineStale);
  /** The helper is running but refuses this site until it is allowed on this PC (ADR 0075). */
  const needsApproval = !IS_DESKTOP && tillBridgeNeedsApproval(health);
  const printerReady = Boolean(
    bridgeUp &&
      !needsApproval &&
      !winEngineStale &&
      (effectiveName || (IS_DESKTOP && desktopNetworkReady)),
  );
  // A helper that updates itself is nudged to do it now and nobody is asked to download
  // anything. Only helpers that cannot (Windows, and anything installed before
  // self-update existed) still get the "update the printer helper" message.
  const helperOutdated = !IS_DESKTOP && tillBridgeNeedsDrawerUpdate(health);
  const helperSelfUpdates = health?.selfUpdate === true;
  const nudgedRef = useRef(false);
  /** The helper was asked to update itself and is still too old minutes later. */
  const [selfUpdateStuck, setSelfUpdateStuck] = useState(false);
  useEffect(() => {
    if (!helperOutdated || !helperSelfUpdates) {
      setSelfUpdateStuck(false);
      return;
    }
    if (!nudgedRef.current) {
      nudgedRef.current = true;
      void nudgeTillBridgeUpdate();
    }
    // It may be offline or its update may have failed: do not leave the till silently on
    // an old helper. Ask a person after five minutes, as for any other helper.
    const t = window.setTimeout(() => setSelfUpdateStuck(true), 300_000);
    return () => window.clearTimeout(t);
  }, [helperOutdated, helperSelfUpdates]);
  const updateDialog = (
    <TillBridgeUpdateDialog
      needed={helperOutdated && (!helperSelfUpdates || selfUpdateStuck)}
    />
  );

  const readyLabel = effectiveName
    ? effectiveName
    : desktopNetworkReady
      ? `${desktopCfg?.host}:${desktopCfg?.port || 9100}`
      : null;

  const openSetupFromGuide = useCallback(() => {
    setGuideOpen(false);
    setPanelOpen(true);
    setSetupOpen(true);
  }, []);

  const handleSelect = useCallback(
    async (name: string) => {
      const cups = name.trim();
      if (!cups) return;
      setLocalTillCupsName(cups);
      setLocalName(cups);
      onCupsNameChosen?.(cups);
      reportPrinterPicked(cups, branchId);

      if (IS_DESKTOP) {
        setSaving(true);
        try {
          const saved = await saveDesktopPrinterConfig({
            mode: "cups",
            host: "",
            port: 9100,
            path: "",
            cupsName: cups,
          });
          setDesktopCfg(saved);
          toast.success(`Using ${cups} on this till.`);
        } catch {
          toast.message(
            `Remembered ${cups} on this PC. Could not write Desktop printer settings — try Settings → Desktop & LAN.`,
            { duration: 10_000 },
          );
        } finally {
          setSaving(false);
        }
        return;
      }

      const bid = branchId?.trim();
      if (bid && canManageBusinessSettings) {
        setSaving(true);
        try {
          await patchBranch(bid, {
            receipt: { printerCupsName: cups },
          });
          await refreshBranches();
          toast.success(`Saved printer ${cups} for this branch.`);
        } catch {
          toast.message(
            `Using ${cups} on this PC. Could not save to branch — set it under Branches → Receipt details.`,
            { duration: 10_000 },
          );
        } finally {
          setSaving(false);
        }
      } else {
        toast.success(`Using ${cups} on this PC.`);
      }
    },
    [branchId, canManageBusinessSettings, onCupsNameChosen, refreshBranches],
  );

  const handleSaveNetwork = useCallback(async () => {
    const host = netHost.trim();
    if (!host) {
      toast.error("Enter the printer IP or hostname.");
      return;
    }
    setSaving(true);
    try {
      const saved = await saveDesktopPrinterConfig({
        mode: "network",
        host,
        port: netPort > 0 ? netPort : 9100,
        path: "",
        cupsName: "",
      });
      setDesktopCfg(saved);
      setLocalTillCupsName(null);
      setLocalName(null);
      toast.success(`Network printer ${host}:${saved.port} saved.`);
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Could not save network printer.",
      );
    } finally {
      setSaving(false);
    }
  }, [netHost, netPort]);

  const chipClass = cn(
    "inline-flex max-w-full items-center gap-1.5",
    compact && "h-6 px-2 text-[11px]",
  );

  const panelClass = cn(
    compact
      ? "flex flex-col gap-1.5 rounded-none border border-border/50 bg-background px-2.5 py-2 text-[11px]"
      : "flex flex-col gap-2 rounded-none border border-border/60 bg-background px-3 py-2.5 text-xs",
  );

  const setupTools = (
    <div className="flex flex-col gap-1.5 border-t border-border/50 pt-1.5">
      {IS_DESKTOP ? (
        <>
          {bridgeUp === false ? (
            <p className="leading-snug text-muted-foreground">
              Printer bridge is not running. Restart Kiosk Desktop, then try
              Detect again.
            </p>
          ) : null}
          {bridgeUp ? (
            <CupsPrinterPicker
              compact={compact}
              value={effectiveName}
              disabled={saving}
              onSelect={(n) => void handleSelect(n)}
            />
          ) : null}
          <div className="flex flex-col gap-1.5 border-t border-border/40 pt-1.5">
            <p className="font-medium text-foreground">
              Or network printer (Ethernet / Wi‑Fi)
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                className="h-7 min-w-[8rem] flex-1 border border-border bg-background px-2 text-[11px] outline-none focus-visible:ring-1 focus-visible:ring-ring"
                placeholder="192.168.1.50"
                value={netHost}
                disabled={saving}
                onChange={(e) => setNetHost(e.target.value)}
                aria-label="Printer IP or hostname"
              />
              <input
                className="h-7 w-16 border border-border bg-background px-2 text-[11px] outline-none focus-visible:ring-1 focus-visible:ring-ring"
                type="number"
                value={netPort}
                disabled={saving}
                onChange={(e) => setNetPort(Number(e.target.value) || 9100)}
                aria-label="Printer port"
              />
              <Button
                type="button"
                size={compact ? "xs" : "sm"}
                variant="outline"
                disabled={saving}
                onClick={() => void handleSaveNetwork()}
              >
                Save IP
              </Button>
            </div>
          </div>
        </>
      ) : (
        <>
          {needsApproval ? (
            <p role="status" className="leading-snug text-foreground">
              {tillBridgeApprovalHint()}
            </p>
          ) : null}
          {(!bridgeUp || winEngineStale) && !needsApproval ? (
            <TillBridgeDownloadButton
              compact={compact}
              update={Boolean(winEngineStale)}
              onDownloadStarted={(os, via) =>
                setInstallWait({ os, startedAt: Date.now(), via: via ?? "download" })
              }
            />
          ) : null}
          {/* On a Mac the button above is already the Terminal line. */}
          {!bridgeUp && thisOs === "linux" ? (
            <TillBridgeTerminalInstall
              compact={compact}
              onCopied={(os) =>
                setInstallWait({ os, startedAt: Date.now(), via: "terminal" })
              }
            />
          ) : null}
          {installWait ? (
            <InstallProgress
              os={installWait.os}
              via={installWait.via}
              helperUp={bridgeUp === true && !winEngineStale}
              printer={
                autoPick === "connected"
                  ? "connected"
                  : autoPick === "choose"
                    ? "choose"
                    : "waiting"
              }
            />
          ) : null}
          {bridgeUp && !needsApproval ? (
            <CupsPrinterPicker
              compact={compact}
              value={effectiveName}
              disabled={saving}
              onSelect={(n) => void handleSelect(n)}
            />
          ) : null}
        </>
      )}
    </div>
  );

  if (printerReady && readyLabel) {
    return (
      <div className={cn("inline-flex max-w-full flex-col gap-1", className)}>
        {updateDialog}
        <Button
          type="button"
          variant="outline"
          size={compact ? "xs" : "sm"}
          className={chipClass}
          aria-expanded={panelOpen}
          aria-controls="till-printer-panel"
          onClick={() => setPanelOpen((open) => !open)}
        >
          <CheckCircle2
            className={cn(
              "shrink-0 text-[var(--pos-primary)]",
              compact ? "size-3" : "size-3.5",
            )}
            aria-hidden
          />
          <Printer className={cn("shrink-0", compact ? "size-3" : "size-3.5")} aria-hidden />
          <span className="min-w-0 truncate font-medium">{readyLabel}</span>
          <ChevronDown
            className={cn(
              "size-3 shrink-0 text-muted-foreground transition-transform",
              panelOpen && "rotate-180",
            )}
            aria-hidden
          />
        </Button>
        {panelOpen ? (
          <div
            id="till-printer-panel"
            role="region"
            aria-label="Receipt printer options"
            className={panelClass}
          >
            <p className="text-muted-foreground">
              {IS_DESKTOP
                ? "Change printer — Detect a USB queue or save a network IP."
                : "Change printer, or update the helper on this PC."}
            </p>
            {IS_DESKTOP ? (
              setupTools
            ) : (
              <>
                <CupsPrinterPicker
                  compact={compact}
                  value={effectiveName}
                  disabled={saving}
                  onSelect={(n) => void handleSelect(n)}
                />
                <TillBridgeDownloadButton compact={compact} update />
              </>
            )}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className={cn("inline-flex max-w-full flex-col gap-1", className)}>
      {updateDialog}
      <div className="flex max-w-full flex-wrap items-center gap-1">
        <Button
          type="button"
          variant="ghost"
          size={compact ? "xs" : "sm"}
          className={cn(
            chipClass,
            "text-muted-foreground hover:text-foreground",
          )}
          aria-expanded={panelOpen}
          aria-controls="till-printer-panel"
          onClick={() => {
            setPanelOpen((open) => {
              if (open) setSetupOpen(false);
              return !open;
            });
          }}
        >
          <Printer className={cn("shrink-0", compact ? "size-3" : "size-3.5")} aria-hidden />
          <span className="min-w-0 truncate font-medium">
            {needsApproval ? "Allow printing on this PC" : "Receipts on screen"}
          </span>
          <ChevronDown
            className={cn(
              "size-3 shrink-0 text-muted-foreground/70 transition-transform",
              panelOpen && "rotate-180",
            )}
            aria-hidden
          />
        </Button>
        {showInstallGuide ? (
          <Button
            type="button"
            variant="outline"
            size={compact ? "xs" : "sm"}
            className={cn(chipClass, "font-medium text-foreground")}
            onClick={() => setGuideOpen(true)}
          >
            <BookOpen
              className={cn("shrink-0", compact ? "size-3" : "size-3.5")}
              aria-hidden
            />
            <span className="min-w-0 truncate">Install printer</span>
          </Button>
        ) : null}
      </div>
      {showInstallGuide ? (
        <CashierPrinterGuideDrawer
          open={guideOpen}
          onOpenChange={setGuideOpen}
          onStartSetup={openSetupFromGuide}
        />
      ) : null}
      {panelOpen ? (
        <div
          id="till-printer-panel"
          role="region"
          aria-label="Paper receipts are optional"
          className={panelClass}
        >
          <p className="font-medium text-foreground">You can sell without a printer.</p>
          <p className="leading-snug text-muted-foreground">
            After checkout, the receipt stays on this screen. Show the customer,
            or print later if you connect a printer.
          </p>
          {!setupOpen &&
          !IS_DESKTOP &&
          (!bridgeUp || winEngineStale) &&
          !needsApproval ? (
            <TillBridgeDownloadButton
              compact={compact}
              update={Boolean(winEngineStale)}
              onDownloadStarted={(os, via) => {
                setInstallWait({
                  os,
                  startedAt: Date.now(),
                  via: via ?? "download",
                });
                setSetupOpen(true);
              }}
            />
          ) : null}
          {!setupOpen ? (
            <div className="flex flex-col items-start gap-1">
              <button
                type="button"
                className="self-start text-left font-medium text-foreground underline-offset-2 hover:underline"
                onClick={() => setSetupOpen(true)}
              >
                Connect a printer
              </button>
              {showInstallGuide ? (
                <button
                  type="button"
                  className="self-start text-left text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                  onClick={() => setGuideOpen(true)}
                >
                  How to install — screenshots
                </button>
              ) : null}
            </div>
          ) : (
            setupTools
          )}
        </div>
      ) : null}
    </div>
  );
}

/**
 * What happens after "Download", as three lines that tick themselves off. The person only
 * does the middle one; the till notices the helper and finds the printer on its own.
 */
function InstallProgress({
  os,
  via,
  helperUp,
  printer,
}: {
  os: TillBridgeDownloadOs;
  via: TillBridgeInstallVia;
  helperUp: boolean;
  printer: "waiting" | "connected" | "choose";
}) {
  const steps: { done: boolean; text: string }[] = [
    {
      done: true,
      text:
        via === "terminal"
          ? "Install line copied."
          : via === "store"
            ? "Microsoft Store opened."
            : "Downloaded. It is in your Downloads folder.",
    },
    {
      done: helperUp,
      text: helperUp
        ? "Helper installed and running."
        : via === "terminal"
          ? "Open Terminal, paste the line and press Return. This page is watching for it."
          : via === "store"
            ? "Install Kiosk Print Bridge from the Store, then open it once. This page is watching for it."
            : `${tillBridgeInstallHint(os)} This page is watching for it.`,
    },
    {
      done: printer === "connected",
      text:
        printer === "connected"
          ? "Receipt printer connected."
          : !helperUp
            ? "The till then finds your receipt printer by itself."
            : printer === "choose"
              ? "Pick your receipt printer below."
              : "Looking for your receipt printer.",
    },
  ];
  return (
    <ol className="flex flex-col gap-1" aria-live="polite">
      {steps.map((step, i) => (
        <li key={i} className="flex items-start gap-1.5 leading-snug">
          <span
            aria-hidden
            className={cn(
              "mt-px flex size-3.5 shrink-0 items-center justify-center border text-[9px] font-semibold tabular-nums transition-colors duration-200",
              step.done
                ? "border-[var(--pos-primary,#1d4b3b)] bg-[var(--pos-primary,#1d4b3b)] text-white"
                : "border-border text-muted-foreground",
            )}
          >
            {step.done ? <Check className="size-2.5" strokeWidth={3} /> : i + 1}
          </span>
          <span className={step.done ? "text-muted-foreground" : "text-foreground"}>
            {step.text}
          </span>
        </li>
      ))}
    </ol>
  );
}
