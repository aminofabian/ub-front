"use client";

import { useCallback, useEffect, useState } from "react";

import { KioskLogoMark } from "@/components/brand/kiosk-logo-mark";
import type {
  RestockAcceptResponse,
  RestockCreatedPoRecord,
  RestockRunRecord,
} from "@/lib/api";
import {
  acceptOrderRunDemo,
  buildOrderRunDemo,
} from "@/lib/order-run-demo";
import { cn } from "@/lib/utils";

import { OrderRunBoard } from "./order-run-board";
import styles from "./order-run.module.css";

/**
 * Self-contained /dev/order-run preview: invented shelves, the real board,
 * and a local accept that stamps draft POs without calling the API.
 */
export function OrderRunDemo() {
  // Build the sample after mount: its dates are relative to the visit, and
  // server/client clocks must not disagree during hydration.
  const [run, setRun] = useState<RestockRunRecord | null>(null);
  const [recentOrders, setRecentOrders] = useState<RestockCreatedPoRecord[]>([]);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    setRun(buildOrderRunDemo());
  }, []);

  const accept = useCallback(
    async (lineIds: string[]): Promise<RestockAcceptResponse> => {
      if (!run) throw new Error("The sample run is still opening.");
      const response = acceptOrderRunDemo(run, lineIds);
      setRun(response.run);
      setRecentOrders((previous) => [
        ...previous,
        ...response.purchaseOrders,
      ]);
      return response;
    },
    [run],
  );

  const restart = () => {
    setRun(buildOrderRunDemo());
    setRecentOrders([]);
    setVersion((value) => value + 1);
  };

  return (
    <div className={cn(styles.theme, styles.demoPage)}>
      <header className={styles.demoBar}>
        <div className={styles.demoBarInner}>
          <div className={styles.demoBrand}>
            <KioskLogoMark
              size={26}
              variant="auth"
              plain
              className={styles.brandMark}
            />
            <span className={styles.demoBrandWord}>Kiosk</span>
            <span className={styles.demoCrumb}>
              <strong>Palmart</strong> · Westlands · Order run
            </span>
          </div>
          <div className={styles.demoRight}>
            <span className={styles.previewBadge}>Design preview</span>
            <button
              type="button"
              className={styles.demoReset}
              onClick={restart}
            >
              Restart sample
            </button>
          </div>
        </div>
      </header>

      <main className={styles.demoMain}>
        <div key={version} className={styles.demoMainInner}>
          {run ? (
            <OrderRunBoard
              run={run}
              canWritePo
              preview
              branchName="Westlands branch"
              onAccept={accept}
              recentOrders={recentOrders}
            />
          ) : (
            <div
              className={styles.loadingRoot}
              role="status"
              aria-live="polite"
            >
              <span className={styles.loadingKicker}>Order run preview</span>
              <h1 className={styles.loadingTitle}>Opening the sample.</h1>
              <p className={styles.loadingCopy}>
                Setting out today&apos;s stops and draft orders.
              </p>
            </div>
          )}
        </div>
      </main>

      <footer className={styles.demoFoot}>
        <span>Design preview · local sample data · nothing is sent</span>
        <span>Kiosk Inventory · Order run</span>
      </footer>
    </div>
  );
}
