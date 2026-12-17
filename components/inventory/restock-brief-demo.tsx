"use client";

import { useEffect, useState } from "react";

import { KioskLogoMark } from "@/components/brand/kiosk-logo-mark";
import type { RestockRunRecord } from "@/lib/api";
import { buildOrderRunDemo } from "@/lib/order-run-demo";
import { cn } from "@/lib/utils";

import {
  RestockBriefBoard,
  type RestockDailyState,
} from "@/app/(dashboard)/inventory/restock/_components/restock-brief-board";
import styles from "@/app/(dashboard)/inventory/restock/_components/restock-brief.module.css";

const DEMO_DAILY: RestockDailyState = {
  kind: "on",
  phoneMasked: "07•••• 70",
};

/**
 * Self-contained /dev/restock preview: sample suppliers and costs, the real
 * restock brief board, no API calls and nothing sent.
 */
export function RestockBriefDemo() {
  const [run, setRun] = useState<RestockRunRecord | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    setRun(buildOrderRunDemo());
  }, []);

  if (!run) {
    return (
      <div className={cn(styles.theme, "min-h-screen bg-[#f4f1ea] px-4 py-16")}>
        <p className="mx-auto max-w-[1200px] font-mono text-[10px] uppercase tracking-[0.12em] text-[#556159]">
          Restock brief preview · opening the sample
        </p>
      </div>
    );
  }

  return (
    <div className={cn(styles.theme, "min-h-screen bg-[#f4f1ea]")}>
      <header className="border-b border-[rgba(18,26,22,0.12)]">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-4 py-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <KioskLogoMark size={25} variant="auth" plain />
            <span className="text-[13px] font-semibold tracking-[-0.02em] text-[#121a16]">
              Kiosk
            </span>
            <span className="text-[11px] text-[#556159]">
              <strong className="font-semibold text-[#121a16]">Palmart</strong>{" "}
              · Westlands · Restock brief
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="border border-[rgba(18,26,22,0.16)] bg-[#ddf46b] px-1.5 py-0.5 font-mono text-[8px] font-semibold uppercase tracking-[0.1em] text-[#1b2811]">
              Design preview
            </span>
            <button
              type="button"
              className="border border-[rgba(18,26,22,0.23)] bg-[#fcfaf5] px-2 py-1 text-[11px] font-semibold text-[#121a16]"
              onClick={() => {
                setRun(buildOrderRunDemo());
                setNote("");
              }}
            >
              Restart sample
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1400px] px-3 pt-3 sm:px-5">
        <RestockBriefBoard
          run={run}
          branchName="Westlands branch"
          daily={DEMO_DAILY}
          refreshing={refreshing}
          downloading={downloading}
          preview
          onRefresh={() => {
            setRefreshing(true);
            window.setTimeout(() => {
              setRun(buildOrderRunDemo());
              setRefreshing(false);
            }, 450);
          }}
          onDownload={() => {
            setDownloading(true);
            window.setTimeout(() => {
              setDownloading(false);
              setNote("Design preview — the real page downloads today's supplier PDF.");
            }, 450);
          }}
        />
        {note ? (
          <p
            role="status"
            className="mx-auto mt-2 max-w-[1400px] border border-[rgba(18,26,22,0.12)] bg-[#fcfaf5] px-3 py-2 text-[11px] text-[#556159]"
          >
            {note}
          </p>
        ) : null}
      </main>
    </div>
  );
}
