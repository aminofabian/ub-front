"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { ArrowLeft, RefreshCw } from "lucide-react";

import {
  DASHBOARD_MAX_WIDE,
  DashboardAccessDenied,
} from "@/components/dashboard-page-ui";
import { useDashboard } from "@/components/dashboard-provider";
import { useSessionBranch } from "@/hooks/use-session-scope";
import {
  postRestockGenerateRun,
  postRestockRunAccept,
  type RestockAcceptResponse,
  type RestockCreatedPoRecord,
  type RestockRunRecord,
} from "@/lib/api";
import { APP_ROUTES } from "@/lib/config";
import { readTodayRestockRun } from "@/lib/restock-run-query";
import { hasPermission, Permission } from "@/lib/permissions";
import { cn } from "@/lib/utils";

import { OrderRunBoard } from "./order-run-board";
import styles from "./order-run.module.css";

function RunLoading() {
  return (
    <div
      className={cn(styles.theme, styles.root, styles.loadingRoot)}
      role="status"
      aria-live="polite"
    >
      <span className={styles.loadingKicker}>Order run</span>
      <h1 className={styles.loadingTitle}>Reading the round.</h1>
      <p className={styles.loadingCopy}>
        Finding who is short and what to put back.
      </p>
      <div className={styles.loadingCards} aria-hidden="true">
        {Array.from({ length: 3 }, (_, card) => (
          <div key={card} className={styles.loadingCard}>
            <span className={styles.loadingCardHead} />
            <span className={styles.loadingCardLine} />
            <span className={styles.loadingCardLine} />
            <span className={styles.loadingCardLine} />
            <span className={styles.loadingCardFoot} />
          </div>
        ))}
      </div>
      <span className={styles.srOnly}>Loading the order run.</span>
    </div>
  );
}

function RunError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className={cn(styles.theme, styles.root)}>
      <div className={styles.errorBox}>
        <span className={styles.loadingKicker}>Order run</span>
        <h1 className={styles.errorTitle}>Couldn&apos;t read the round.</h1>
        <p className={styles.errorText}>
          The supplier list did not arrive. Nothing on the shelf or in the
          ledger has changed — this is only the view.
        </p>
        <p className={styles.errorDetail}>{message}</p>
        <div className={styles.errorActions}>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={onRetry}
          >
            <RefreshCw size={14} aria-hidden="true" />
            Try again
          </button>
          <Link href={APP_ROUTES.inventoryRestock} className={styles.textLink}>
            Out of stock
          </Link>
        </div>
      </div>
    </div>
  );
}

/**
 * Live /inventory/order-run page.
 *
 * It reads the nightly restock digest for the branch selected in the header,
 * then exposes "generate draft purchase order" against the same accept API
 * the full digest page uses. Generating here is intentionally per-supplier or
 * all-pending PO lines; order-pad lines stay on the full digest list.
 */
export function OrderRunPage() {
  const { me, headerScopeReady } = useDashboard();
  const { branchId, branchName } = useSessionBranch();
  const canRead =
    hasPermission(me?.permissions, Permission.PurchasingPathARead) ||
    hasPermission(me?.permissions, Permission.OrderPadRead);
  const canWritePo = hasPermission(
    me?.permissions,
    Permission.PurchasingPathAWrite,
  );

  const [run, setRun] = useState<RestockRunRecord | null>(null);
  const [recentOrders, setRecentOrders] = useState<RestockCreatedPoRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      setError(
        cause instanceof Error ? cause.message : "Could not read the order run.",
      );
      setRun(null);
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, [branchId, canRead]);

  useEffect(() => {
    if (!canRead || !headerScopeReady || !branchId.trim()) return;
    setRecentOrders([]);
    void load();
    return () => {
      seq.current += 1;
    };
  }, [branchId, canRead, headerScopeReady, load]);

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
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not refresh the order run.",
      );
    } finally {
      if (id === seq.current) setRefreshing(false);
    }
  }, [branchId, loading, refreshing]);

  const generateRun = useCallback(async () => {
    if (!canWritePo || !branchId.trim() || generating) return;
    const id = ++seq.current;
    setGenerating(true);
    setError(null);
    try {
      const next = await postRestockGenerateRun(branchId.trim());
      if (id !== seq.current) return;
      setRun(next);
      setRecentOrders([]);
      setRefreshing(false);
    } catch (cause) {
      if (id !== seq.current) return;
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not build today's order run.",
      );
    } finally {
      if (id === seq.current) setGenerating(false);
    }
  }, [branchId, canWritePo, generating]);

  const accept = useCallback(
    async (lineIds: string[]): Promise<RestockAcceptResponse> => {
      if (!run) throw new Error("There is no order run to draft from.");
      if (!canWritePo) {
        throw new Error(
          "You need purchasing write access to generate orders.",
        );
      }
      const response = await postRestockRunAccept(run.id, {
        lineIds,
        mode: "po",
      });
      // An in-flight refresh is older than this accept. Invalidate it so it
      // cannot move the board back to a pre-order state.
      seq.current += 1;
      setRefreshing(false);
      setRun(response.run);
      setRecentOrders((previous) => [
        ...previous,
        ...response.purchaseOrders,
      ]);
      return response;
    },
    [canWritePo, run],
  );

  if (me && !canRead) {
    return (
      <div className={cn(DASHBOARD_MAX_WIDE, styles.theme, "px-3 sm:px-5")}>
        <DashboardAccessDenied
          title="Order run"
          description={
            <>
              You need purchasing or order pad access to see the order run.
              Ask an administrator for{" "}
              <code className="rounded bg-muted px-1 py-0.5 text-xs">
                {Permission.PurchasingPathARead}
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

  if (error && !run) {
    return (
      <div className={cn(DASHBOARD_MAX_WIDE, styles.theme, "px-3 sm:px-5")}>
        <RunError message={error} onRetry={() => void load()} />
      </div>
    );
  }

  const waitingForBranch =
    headerScopeReady && me !== null && !branchId.trim();
  const waitingForData =
    loading ||
    me === null ||
    !headerScopeReady ||
    (run !== null && branchId.trim() !== "" && run.branchId !== branchId);

  if (waitingForBranch) {
    return (
      <div className={cn(DASHBOARD_MAX_WIDE, styles.theme, "px-3 sm:px-5")}>
        <div className={styles.branchMissing}>
          <Link
            href={APP_ROUTES.inventoryRestock}
            className={styles.backLink}
          >
            <ArrowLeft size={12} aria-hidden="true" />
            Out of stock
          </Link>
          <h1 className={styles.loadingTitle}>Pick a branch first.</h1>
          <p className={styles.loadingCopy}>
            The order run belongs to one branch. Choose it from the branch
            switcher in the header.
          </p>
        </div>
      </div>
    );
  }

  if (waitingForData) {
    return (
      <div className={cn(DASHBOARD_MAX_WIDE, styles.theme, "px-3 sm:px-5")}>
        <RunLoading />
      </div>
    );
  }

  return (
    <div className={cn(DASHBOARD_MAX_WIDE, styles.theme, "px-3 sm:px-5")}>
      {error && run ? (
        <div className={styles.pageNotice} role="status">
          <span>Order run: {error}</span>
          <button
            type="button"
            className={styles.noticeButton}
            onClick={() => setError(null)}
          >
            Dismiss
          </button>
        </div>
      ) : null}
      <OrderRunBoard
        run={run}
        canWritePo={canWritePo}
        branchName={branchName}
        backHref={APP_ROUTES.inventoryRestock}
        digestHref={
          run ? `/inventory/restock-digest/${encodeURIComponent(run.id)}` : null
        }
        refreshing={refreshing}
        generating={generating}
        onRefresh={() => void refresh()}
        onGenerateRun={() => void generateRun()}
        onAccept={accept}
        recentOrders={recentOrders}
      />
    </div>
  );
}
