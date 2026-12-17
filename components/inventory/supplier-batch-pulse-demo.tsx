"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { KioskLogoMark } from "@/components/brand/kiosk-logo-mark";
import {
  buildSupplierPulse,
  type SupplierPulse,
} from "@/lib/supplier-batch-pulse";
import { buildSupplierPulseDemoData } from "@/lib/supplier-batch-pulse-demo";
import { cn } from "@/lib/utils";

import { SupplierPulseBoard } from "./supplier-batch-pulse-board";
import { SupplierPulseLoading, usePulseElapsed } from "./supplier-batch-pulse-loading";
import { SupplierPulseLogin } from "./supplier-batch-pulse-login";
import styles from "./supplier-batch-pulse.module.css";

const DEMO_LOAD_MS = 3600;
const DEMO_READY_HOLD_MS = 520;
const DEMO_REFRESH_MS = 1500;

type Phase = "login" | "loading" | "board";

function DemoLoadingScreen({ onDone }: { onDone: () => void }) {
  const elapsedMs = usePulseElapsed(true);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!ready && elapsedMs >= DEMO_LOAD_MS) setReady(true);
  }, [elapsedMs, ready]);

  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(onDone, DEMO_READY_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [onDone, ready]);

  const progress = ready
    ? 100
    : Math.min(99, Math.round((elapsedMs / DEMO_LOAD_MS) * 100));

  return (
    <main className={cn(styles.theme, styles.loaderPage)}>
      <div className={styles.loaderBar}>
        <div className={styles.loaderBarLeft}>
          <KioskLogoMark
            size={26}
            variant="auth"
            plain
            className={styles.brandMark}
          />
          <span className={styles.loaderBarWord}>Kiosk</span>
          <span className={styles.loaderBarShop}>Palmart · Westlands</span>
        </div>
        <span className={styles.loaderBarTag}>
          Design preview · Supplier pulse
        </span>
      </div>
      <SupplierPulseLoading elapsedMs={elapsedMs} progress={progress} />
    </main>
  );
}

function DemoBoard({
  pulse,
  updatedAt,
  email,
  refreshing,
  refreshElapsedMs,
  refreshProgress,
  onRefresh,
  onSignOut,
}: {
  pulse: SupplierPulse;
  updatedAt: Date | null;
  email: string;
  refreshing: boolean;
  refreshElapsedMs: number;
  refreshProgress: number;
  onRefresh: () => void;
  onSignOut: () => void;
}) {
  return (
    <div className={cn(styles.theme, styles.demoPage)}>
      <header className={styles.demoBar}>
        <div className={styles.demoBarInner}>
          <div className={styles.demoLeft}>
            <KioskLogoMark
              size={26}
              variant="auth"
              plain
              className={styles.brandMark}
            />
            <span className={styles.brandWord}>Kiosk</span>
            <span className={styles.demoCrumb}>
              <strong>Palmart</strong> · Westlands · Batch pulse
            </span>
          </div>
          <div className={styles.demoRight}>
            <span className={styles.previewBadge}>Design preview</span>
            <span className={styles.demoUser} title={email}>
              {email}
            </span>
            <button
              type="button"
              className={styles.demoSignOut}
              onClick={onSignOut}
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className={styles.boardMain}>
        <div className={styles.boardMainInner}>
          <SupplierPulseBoard
            pulse={pulse}
            updatedAt={updatedAt}
            branchName="Westlands branch"
            preview
            onRefresh={onRefresh}
            refreshing={refreshing}
            refreshElapsedMs={refreshElapsedMs}
            refreshProgress={refreshProgress}
            canSetSellingPrice
          />
        </div>
      </main>

      <footer className={styles.demoFoot}>
        <span>Design preview · local sample data</span>
        <span>Kiosk Inventory · Supplier pulse</span>
      </footer>
    </div>
  );
}

/**
 * Self-contained /dev/batch-pulse experience: animated sign-in, the slow-load
 * theatre, then the supplier board. The data is invented sample stock and
 * never calls the live API. Signing out replays the whole sequence.
 */
export function SupplierBatchPulseDemo() {
  const [phase, setPhase] = useState<Phase>("login");
  const [email, setEmail] = useState("");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const refreshElapsedMs = usePulseElapsed(refreshing);

  // Built once for the preview. The sample dates are relative to the visit so
  // "two days ago" reads correctly in the detail sheet.
  const [pulse] = useState<SupplierPulse>(() =>
    buildSupplierPulse(buildSupplierPulseDemoData()),
  );

  const previewRow = useMemo(
    () =>
      pulse.rows.find((row) => row.supplierName === "Gikomba Growers") ??
      pulse.rows[0] ??
      null,
    [pulse.rows],
  );

  useEffect(() => {
    if (!refreshing) return;
    const timer = window.setTimeout(() => {
      setUpdatedAt(new Date());
      setRefreshing(false);
    }, DEMO_REFRESH_MS);
    return () => window.clearTimeout(timer);
  }, [refreshing]);

  const handleLoaded = useCallback(() => {
    setUpdatedAt(new Date());
    setPhase("board");
  }, []);

  const handleRefresh = useCallback(() => {
    if (refreshing) return;
    setRefreshing(true);
  }, [refreshing]);

  const handleSignOut = useCallback(() => {
    setRefreshing(false);
    setUpdatedAt(null);
    setEmail("");
    setPhase("login");
  }, []);

  if (phase === "login") {
    return (
      <SupplierPulseLogin
        previewRow={previewRow}
        onSubmit={(nextEmail) => {
          setEmail(nextEmail);
          setPhase("loading");
        }}
      />
    );
  }

  if (phase === "loading") {
    return <DemoLoadingScreen onDone={handleLoaded} />;
  }

  const refreshProgress = refreshing
    ? Math.min(
        99,
        Math.round(
          (Math.min(refreshElapsedMs, DEMO_REFRESH_MS) / DEMO_REFRESH_MS) * 100,
        ),
      )
    : 0;

  return (
    <DemoBoard
      pulse={pulse}
      updatedAt={updatedAt}
      email={email}
      refreshing={refreshing}
      refreshElapsedMs={refreshElapsedMs}
      refreshProgress={refreshProgress}
      onRefresh={handleRefresh}
      onSignOut={handleSignOut}
    />
  );
}
