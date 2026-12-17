"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CircleAlert,
  ClipboardList,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";

import {
  DASHBOARD_MAX_WIDE,
  DashboardAccessDenied,
} from "@/components/dashboard-page-ui";
import { useDashboard } from "@/components/dashboard-provider";
import { useSessionBranch } from "@/hooks/use-session-scope";
import {
  fetchOpsAlertSettings,
  fetchRestockRunGroupPdf,
  postRestockGenerateRun,
  type OpsAlertSettingsRecord,
  type RestockRunRecord,
} from "@/lib/api";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";
import { readTodayRestockRun } from "@/lib/restock-run-query";
import { cn } from "@/lib/utils";

import {
  RestockBriefBoard,
  type RestockDailyState,
} from "./restock-brief-board";
import styles from "./restock-brief.module.css";

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function dailyStateFrom(settings: OpsAlertSettingsRecord): RestockDailyState {
  const on =
    settings.enabled &&
    settings.phoneVerified &&
    settings.alertRestockDigest &&
    settings.messagingReady;
  return {
    kind: on ? "on" : "off",
    phoneMasked: settings.phoneMasked,
  };
}

function stateError(cause: unknown, fallback: string): string {
  return cause instanceof Error && cause.message.trim()
    ? cause.message
    : fallback;
}

function RestockBriefLoading() {
  return (
    <div className={styles.root} aria-busy="true" aria-live="polite">
      <span className={styles.srOnly}>
        Loading today&apos;s restock brief.
      </span>
      <div className={styles.skeletonTop} aria-hidden="true" />
      <div className={styles.skeletonDeck} aria-hidden="true" />
      <div className={styles.skeletonPanel} aria-hidden="true">
        <div>
          <div className={styles.skeletonFigure} />
          <div className={styles.skeletonLine} />
          <div className={styles.skeletonLine} />
        </div>
        <div className={styles.skeletonSlip} />
      </div>
      <div className={styles.skeletonRows} aria-hidden="true">
        <div />
        <div />
      </div>
    </div>
  );
}

function BranchMissing() {
  return (
    <div className={styles.statePage}>
      <div className={styles.stateHeader}>
        <span className={styles.stateMark} aria-hidden="true">
          <ClipboardList className="size-4" />
        </span>
        <h1 className={styles.stateTitle}>
          Pick a <em>branch</em>.
        </h1>
        <p className={styles.stateDeck}>
          The restock brief is built for one shop at a time. Choose its branch
          from the branch switcher above, then the amounts will fill in here.
        </p>
        <div className={styles.stateLinkRow}>
          <Link href={APP_ROUTES.inventoryStock} className={styles.textLink}>
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Stock levels
          </Link>
        </div>
      </div>
    </div>
  );
}

function LoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className={styles.statePage}>
      <div className={styles.stateHeader}>
        <span className={styles.stateMark} aria-hidden="true">
          <CircleAlert className="size-4" />
        </span>
        <h1 className={styles.stateTitle}>
          The list <em>didn&apos;t load.</em>
        </h1>
        <p className={styles.stateDeck}>
          Nothing on the shelf or in the ledger has changed — this is only the
          view. {message}
        </p>
        <div className={styles.stateLinkRow}>
          <button type="button" className={styles.primaryButton} onClick={onRetry}>
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Try again
          </button>
          <Link href={APP_ROUTES.inventoryStock} className={styles.textLink}>
            Stock levels
          </Link>
        </div>
      </div>
    </div>
  );
}

function NoRunYet({
  branchName,
  canWrite,
  generating,
  onGenerate,
}: {
  branchName?: string;
  canWrite: boolean;
  generating: boolean;
  onGenerate: () => void;
}) {
  return (
    <div className={styles.statePage}>
      <div className={styles.stateHeader}>
        <span className={styles.stateMark} aria-hidden="true">
          <ClipboardList className="size-4" />
        </span>
        <h1 className={styles.stateTitle}>
          Restock <em>brief</em>
        </h1>
        <p className={styles.stateDeck}>
          {branchName
            ? `${branchName} has no list for today yet.`
            : "This branch has no list for today yet."}
        </p>
      </div>
      <div className={styles.emptyPanel}>
        <div>
          <h2>No list yet today.</h2>
          <p>
            The daily list is built from stock on hand, recent sales and
            supplier lead times. Once it exists, the amount needed for each
            supplier — and the WhatsApp PDF — appear here.
          </p>
        </div>
        <div className={styles.emptyActions}>
          {canWrite ? (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={onGenerate}
              disabled={generating}
            >
              {generating ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <ClipboardList className="size-3.5" aria-hidden="true" />
              )}
              {generating ? "Building today's list…" : "Build today's list"}
            </button>
          ) : null}
          <Link
            href={APP_ROUTES.inventoryRestockCorrections}
            className={styles.textLink}
          >
            Count corrections
          </Link>
        </div>
      </div>
      <p className={styles.deck}>
        Building the list does not send anything. It opens the itemised amounts
        for you to review first.
      </p>
    </div>
  );
}

export function RestockBriefPage() {
  const { me, headerScopeReady } = useDashboard();
  const { branchId, branchName } = useSessionBranch();
  const canRead =
    hasPermission(me?.permissions, Permission.PurchasingPathARead) ||
    hasPermission(me?.permissions, Permission.OrderPadRead);
  const canWrite = hasPermission(
    me?.permissions,
    Permission.PurchasingPathAWrite,
  );
  const canReadDelivery =
    hasPermission(me?.permissions, Permission.CreditsSettingsWrite) ||
    hasPermission(me?.permissions, Permission.CreditsCustomersRead);

  const [run, setRun] = useState<RestockRunRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [daily, setDaily] = useState<RestockDailyState>({ kind: "loading" });
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!canRead || !branchId.trim()) return;
    const id = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const next = await readTodayRestockRun(branchId.trim());
      if (id !== seq.current) return;
      setRun(next);
    } catch (cause) {
      if (id !== seq.current) return;
      setError(stateError(cause, "Could not load today's restock brief."));
      setRun(null);
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, [branchId, canRead]);

  useEffect(() => {
    if (!canRead || !headerScopeReady || !branchId.trim()) return;
    setDownloading(false);
    setGenerating(false);
    void load();
    return () => {
      seq.current += 1;
    };
  }, [branchId, canRead, headerScopeReady, load]);

  useEffect(() => {
    if (!canReadDelivery) {
      setDaily({ kind: "unavailable" });
      return;
    }
    let cancelled = false;
    setDaily({ kind: "loading" });
    fetchOpsAlertSettings({ toast: false })
      .then((settings) => {
        if (!cancelled) setDaily(dailyStateFrom(settings));
      })
      .catch(() => {
        if (!cancelled) setDaily({ kind: "unavailable" });
      });
    return () => {
      cancelled = true;
    };
  }, [canReadDelivery]);

  const refresh = useCallback(async () => {
    if (refreshing || loading || !branchId.trim()) return;
    const id = ++seq.current;
    setRefreshing(true);
    setError(null);
    try {
      const next = await readTodayRestockRun(branchId.trim());
      if (id !== seq.current) return;
      setRun(next);
    } catch (cause) {
      if (id !== seq.current) return;
      toast.error(stateError(cause, "Could not refresh today's restock brief."));
    } finally {
      if (id === seq.current) setRefreshing(false);
    }
  }, [branchId, loading, refreshing]);

  const generate = useCallback(async () => {
    if (!canWrite || generating || !branchId.trim()) return;
    const id = ++seq.current;
    setGenerating(true);
    setError(null);
    try {
      const next = await postRestockGenerateRun(branchId.trim());
      if (id !== seq.current) return;
      setRun(next);
      toast.success("Today's restock brief is ready.");
    } catch (cause) {
      if (id !== seq.current) return;
      setError(stateError(cause, "Could not build today's restock brief."));
    } finally {
      if (id === seq.current) setGenerating(false);
    }
  }, [branchId, canWrite, generating]);

  const download = useCallback(async () => {
    if (!run || downloading) return;
    setDownloading(true);
    try {
      const blob = await fetchRestockRunGroupPdf(run.id);
      saveBlob(blob, `restock-list-${run.runDate}-by-supplier.pdf`);
    } catch (cause) {
      toast.error(stateError(cause, "Could not build today's PDF."));
    } finally {
      setDownloading(false);
    }
  }, [downloading, run]);

  if (me && !canRead) {
    return (
      <div className={cn(DASHBOARD_MAX_WIDE, styles.theme, "px-3 sm:px-5")}>
        <DashboardAccessDenied
          title="Restock brief"
          description={
            <>
              You need purchasing or order pad access to see today&apos;s
              restock costs by supplier. Your old{" "}
              <Link
                href={APP_ROUTES.inventoryRestockCorrections}
                className="font-semibold underline underline-offset-2"
              >
                count corrections
              </Link>{" "}
              are still available.
            </>
          }
          backHref={APP_ROUTES.inventoryStock}
          backLabel="Stock levels"
        />
      </div>
    );
  }

  if (error && !run && headerScopeReady) {
    return (
      <div className={cn(DASHBOARD_MAX_WIDE, styles.theme, "px-3 sm:px-5")}>
        <LoadError message={error} onRetry={() => void load()} />
      </div>
    );
  }

  if (headerScopeReady && me !== null && !branchId.trim()) {
    return (
      <div className={cn(DASHBOARD_MAX_WIDE, styles.theme, "px-3 sm:px-5")}>
        <BranchMissing />
      </div>
    );
  }

  const waitingForData =
    loading ||
    me === null ||
    !headerScopeReady ||
    (run !== null && branchId.trim() !== "" && run.branchId !== branchId);

  if (waitingForData) {
    return (
      <div className={cn(DASHBOARD_MAX_WIDE, styles.theme, "px-3 sm:px-5")}>
        <RestockBriefLoading />
      </div>
    );
  }

  if (!run) {
    return (
      <div className={cn(DASHBOARD_MAX_WIDE, styles.theme, "px-3 sm:px-5")}>
        <NoRunYet
          branchName={branchName}
          canWrite={canWrite}
          generating={generating}
          onGenerate={() => void generate()}
        />
      </div>
    );
  }

  return (
    <div className={cn(DASHBOARD_MAX_WIDE, styles.theme, "px-3 sm:px-5")}>
      {error ? (
        <div className={styles.errorPanel} role="alert">
          {error}
        </div>
      ) : null}
      <RestockBriefBoard
        run={run}
        branchName={branchName || run.branchName}
        daily={daily}
        refreshing={refreshing}
        downloading={downloading}
        onRefresh={() => void refresh()}
        onDownload={() => void download()}
      />
    </div>
  );
}
