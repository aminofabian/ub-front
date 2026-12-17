"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, RefreshCw } from "lucide-react";

import {
  DASHBOARD_MAX_WIDE,
  DashboardAccessDenied,
} from "@/components/dashboard-page-ui";
import { useDashboard } from "@/components/dashboard-provider";
import { useSessionBranch } from "@/hooks/use-session-scope";
import { fetchSupplyBatches, type SupplyBatchSummaryRecord } from "@/lib/api";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";
import { buildSupplierPulse } from "@/lib/supplier-batch-pulse";
import { cn } from "@/lib/utils";

import { SupplierPulseBoard } from "./supplier-batch-pulse-board";
import {
  SupplierPulseLoading,
  approachingPulseProgress,
  usePulseElapsed,
} from "./supplier-batch-pulse-loading";
import styles from "./supplier-batch-pulse.module.css";

type LoadPhase = "idle" | "loading" | "finishing" | "ready" | "error";

/** Let the 100% frame land before the board appears. Short enough not to stall. */
const FINISH_HOLD_MS = 420;

/**
 * Live supplier pulse page.
 *
 * It reads the existing supply-batch summaries in one request and shapes the
 * last ten per supplier on the client. While that request is in flight (or
 * being refreshed), the page stays useful: a real clock, an approaching meter
 * and the colour legend as a filling strip. No stock is changed here.
 */
export function SupplierBatchPulsePage() {
  const { me, headerScopeReady } = useDashboard();
  const { branchId, branchName } = useSessionBranch();
  const allowed = hasPermission(me?.permissions, Permission.InventoryRead);
  const canSetSellingPrice = hasPermission(
    me?.permissions,
    Permission.PricingSellPriceSet,
  );

  const [rows, setRows] = useState<SupplyBatchSummaryRecord[] | null>(null);
  const [phase, setPhase] = useState<LoadPhase>("idle");
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  const requestSeq = useRef(0);
  const finishTimer = useRef<number | null>(null);
  // Include the session wait before the fetch starts, so the clock never looks
  // stuck while the dashboard is still resolving who this is. Once the manager
  // is known to lack access, the guard below leaves this clock switched off.
  const loadElapsed = usePulseElapsed(
    phase === "loading" ||
      phase === "finishing" ||
      me === null ||
      (allowed && phase === "idle"),
  );
  const refreshElapsed = usePulseElapsed(refreshing);

  const clearFinishTimer = useCallback(() => {
    if (finishTimer.current !== null) {
      window.clearTimeout(finishTimer.current);
      finishTimer.current = null;
    }
  }, []);

  const loadInitial = useCallback(async () => {
    const request = ++requestSeq.current;
    clearFinishTimer();
    setRows(null);
    setError("");
    setUpdatedAt(null);
    setRefreshing(false);
    setRefreshError(null);
    setPhase("loading");

    try {
      const data = await fetchSupplyBatches({
        branchId: branchId || undefined,
      });
      if (request !== requestSeq.current) return;
      setRows(data);
      setUpdatedAt(new Date());
      setPhase("finishing");
      finishTimer.current = window.setTimeout(() => {
        finishTimer.current = null;
        if (request === requestSeq.current) setPhase("ready");
      }, FINISH_HOLD_MS);
    } catch (cause) {
      if (request !== requestSeq.current) return;
      setError(
        cause instanceof Error
          ? cause.message
          : "Failed to load supplier batches.",
      );
      setPhase("error");
    }
  }, [branchId, clearFinishTimer]);

  useEffect(() => {
    if (!allowed || !headerScopeReady) return;
    void loadInitial();
    return () => {
      requestSeq.current += 1;
      clearFinishTimer();
    };
  }, [allowed, headerScopeReady, loadInitial, clearFinishTimer]);

  const refresh = useCallback(async () => {
    if (refreshing) return;
    const request = ++requestSeq.current;
    clearFinishTimer();
    setRefreshing(true);
    setRefreshError(null);
    try {
      const data = await fetchSupplyBatches({
        branchId: branchId || undefined,
      });
      if (request !== requestSeq.current) return;
      setRows(data);
      setUpdatedAt(new Date());
      setPhase("ready");
    } catch (cause) {
      if (request !== requestSeq.current) return;
      setRefreshError(
        cause instanceof Error
          ? cause.message
          : "Check your connection and try again.",
      );
    } finally {
      if (request === requestSeq.current) setRefreshing(false);
    }
  }, [branchId, clearFinishTimer, refreshing]);

  const pulse = useMemo(() => buildSupplierPulse(rows ?? []), [rows]);
  const progress =
    phase === "finishing" ? 100 : approachingPulseProgress(loadElapsed);
  const refreshProgress = approachingPulseProgress(refreshElapsed);

  if (me && !allowed) {
    return (
      <div className={cn(DASHBOARD_MAX_WIDE, styles.theme, "px-3 sm:px-5")}>
        <DashboardAccessDenied
          title="Batch pulse"
          description={
            <>
              You do not have permission to view stock batches. Ask an
              administrator to grant{" "}
              <code className="rounded bg-muted px-1 py-0.5 text-xs">
                {Permission.InventoryRead}
              </code>
              .
            </>
          }
          backHref={APP_ROUTES.business}
          backLabel="Business settings"
        />
      </div>
    );
  }

  if (phase === "error") {
    return (
      <div className={cn(DASHBOARD_MAX_WIDE, styles.theme, "px-3 sm:px-5")}>
        <div className={styles.pageError}>
          <Link
            href={APP_ROUTES.inventorySupplyBatches}
            className={styles.backLink}
          >
            <ArrowLeft size={12} aria-hidden="true" />
            Stock batches
          </Link>
          <div className={styles.pageErrorCard}>
            <h1 className={styles.pageErrorTitle}>
              Couldn&apos;t read the batch board.
            </h1>
            <p className={styles.pageErrorText}>
              The supplier deliveries did not arrive. Nothing on the shelf or
              in the ledger has changed — this is only the view.
            </p>
            <p className={styles.pageErrorDetail}>
              {error || "The request failed."}
            </p>
            <div className={styles.pageErrorActions}>
              <button
                type="button"
                className={styles.retryButton}
                onClick={() => void loadInitial()}
              >
                <RefreshCw size={13} aria-hidden="true" />
                Try again
              </button>
              <Link
                href={APP_ROUTES.inventorySupplyBatches}
                className={styles.emptySecondary}
              >
                Open stock batches
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (phase !== "ready") {
    return (
      <div className={cn(DASHBOARD_MAX_WIDE, styles.theme, "px-3 sm:px-5")}>
        <div className={styles.initialLoad}>
          <Link
            href={APP_ROUTES.inventorySupplyBatches}
            className={styles.backLink}
          >
            <ArrowLeft size={12} aria-hidden="true" />
            Stock batches
          </Link>
          <SupplierPulseLoading
            inline
            elapsedMs={loadElapsed}
            progress={progress}
          />
        </div>
      </div>
    );
  }

  return (
    <div className={cn(DASHBOARD_MAX_WIDE, styles.theme, "px-3 sm:px-5")}>
      <SupplierPulseBoard
        pulse={pulse}
        updatedAt={updatedAt}
        branchName={branchName || (branchId ? undefined : "All branches")}
        backHref={APP_ROUTES.inventorySupplyBatches}
        onRefresh={() => void refresh()}
        refreshing={refreshing}
        refreshElapsedMs={refreshElapsed}
        refreshProgress={refreshProgress}
        refreshError={refreshError}
        onDismissRefreshError={() => setRefreshError(null)}
        canSetSellingPrice={canSetSellingPrice}
      />
    </div>
  );
}
