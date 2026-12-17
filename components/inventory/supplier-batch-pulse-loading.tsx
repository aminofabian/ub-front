"use client";

import { useEffect, useState, type CSSProperties } from "react";

import { formatPulseElapsed } from "@/lib/supplier-batch-pulse";
import { cn } from "@/lib/utils";

import styles from "./supplier-batch-pulse.module.css";

/**
 * A tenth-of-a-second clock for a request that is allowed to be slow.
 *
 * The timer is deliberately CSS-independent: while the document is busy
 * loading, the interval still ticks and the user can see that something is
 * happening. It resets whenever the request stops being active.
 */
export function usePulseElapsed(active: boolean): number {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    if (!active) {
      setElapsedMs(0);
      return;
    }

    const startedAt = performance.now();
    setElapsedMs(0);
    const timer = window.setInterval(() => {
      setElapsedMs(performance.now() - startedAt);
    }, 100);

    return () => window.clearInterval(timer);
  }, [active]);

  return elapsedMs;
}

/**
 * Real requests do not report byte-level progress, so the bar approaches a
 * wait plateau instead of inventing a completion time. The board finishes the
 * last stretch only after the server has actually answered.
 */
export function approachingPulseProgress(elapsedMs: number): number {
  if (elapsedMs <= 0) return 0;
  return Math.min(94, Math.round(100 * (1 - Math.exp(-elapsedMs / 2600))));
}

type LoadingStage = {
  at: number;
  before: string;
  emphasis: string;
  after?: string;
  copy: string;
  step: number;
};

const LOADING_STAGES: LoadingStage[] = [
  {
    at: 0,
    before: "Finding every supplier's ",
    emphasis: "last ten.",
    copy: "Reading each delivery in turn — sold, left, closed.",
    step: 0,
  },
  {
    at: 34,
    before: "Turning the numbers into ",
    emphasis: "a story.",
    copy: "Colour is earned by what sold: red, amber, lime, then green.",
    step: 1,
  },
  {
    at: 72,
    before: "Laying the board out, ",
    emphasis: "quiet and clear.",
    copy: "Almost there. Every delivery is being put in its place.",
    step: 2,
  },
  {
    at: 100,
    before: "The board is ",
    emphasis: "ready.",
    copy: "Every supplier's last ten, in one place.",
    step: 2,
  },
];

const LOADING_STEPS = ["Read the ledger", "Sort the colours", "Lay the board"];

const LOADER_TONES = [
  { tone: "behind", className: styles.toneBehind },
  { tone: "behind", className: styles.toneBehind },
  { tone: "working", className: styles.toneWorking },
  { tone: "working", className: styles.toneWorking },
  { tone: "turning", className: styles.toneTurning },
  { tone: "turning", className: styles.toneTurning },
  { tone: "almost", className: styles.toneAlmost },
  { tone: "almost", className: styles.toneAlmost },
  { tone: "almost", className: styles.toneAlmost },
  { tone: "resolved", className: styles.toneResolved },
] as const;

function stageAt(progress: number): LoadingStage {
  let current = LOADING_STAGES[0];
  for (const stage of LOADING_STAGES) {
    if (progress >= stage.at) current = stage;
  }
  return current;
}

function loaderFill(index: number, progress: number): number {
  // Start filling the row from the oldest batch toward "Now". By the time the
  // meter reaches the plateau, every slot is carrying some colour.
  const startsAt = index * 5.5;
  const fill = (progress - startsAt) / 38;
  return Math.max(0, Math.min(1, fill));
}

export type SupplierPulseLoadingProps = {
  elapsedMs: number;
  /** 0–100. The caller decides how honest that number is. */
  progress: number;
  /**
   * `inline` is the dashboard-sized card. The demo wraps the default block in
   * its own full-screen stage.
   */
  inline?: boolean;
};

/**
 * The slow-load theatre: one sentence, a live clock, and the colour run filling
 * in before the real board arrives. Purely presentational — the caller owns
 * the request, its clock and its progress.
 */
export function SupplierPulseLoading({
  elapsedMs,
  progress,
  inline = false,
}: SupplierPulseLoadingProps) {
  const safeProgress = Math.min(100, Math.max(0, progress));
  const isReady = safeProgress >= 100;
  const isSlow = !isReady && elapsedMs > 8_000;
  const stage = stageAt(safeProgress);
  const stageTitle = `${stage.before}${stage.emphasis}${stage.after ?? ""}`;

  return (
    <div
      className={cn(styles.theme, styles.loaderMain, inline && styles.loaderMainInline)}
      aria-busy={!isReady}
      aria-label="Loading supplier batches"
    >
      <div className={styles.loaderInner}>
        <div className={styles.loaderHead}>
          <div className={styles.loaderHeadCopy}>
            <p className={styles.loaderKicker}>
              Supplier pulse · reading the ledger
            </p>
            <h1 className={styles.loaderTitle}>
              {stage.before}
              <span className={styles.loaderTitleItalic}>{stage.emphasis}</span>
              {stage.after ?? ""}
            </h1>
            <p className={styles.loaderCopy}>{stage.copy}</p>
          </div>

          <div className={styles.loaderClock}>
            <p className={styles.loaderClockLabel}>Time on the ledger</p>
            <p className={styles.loaderTimer} aria-hidden="true">
              {formatPulseElapsed(elapsedMs)}
            </p>
          </div>
        </div>

        <div className={styles.loaderRow} aria-hidden="true">
          {LOADER_TONES.map(({ tone, className }, index) => {
            const fill = loaderFill(index, safeProgress);
            return (
              <div
                key={`${tone}-${index}`}
                className={cn(styles.loaderSlot, className)}
                // The label sits at the top of the slot. Only ink it when the
                // fill has climbed high enough to sit behind that label.
                data-filled={fill >= 0.92}
                style={
                  {
                    "--slot-index": index,
                  } as CSSProperties
                }
              >
                <span
                  className={styles.loaderFill}
                  style={{ transform: `scaleY(${fill})` }}
                />
                <span className={styles.loaderSlotLabel}>
                  {index === 9 ? "Now" : `${9 - index} back`}
                </span>
              </div>
            );
          })}
        </div>

        <div className={styles.loaderMeter}>
          <div className={styles.loaderMeterTop}>
            <span>Reading supplier deliveries</span>
            <span className={styles.loaderMeterPercent}>
              {Math.round(safeProgress)}%
            </span>
          </div>
          <div
            className={styles.loaderTrack}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(safeProgress)}
            aria-label="Supplier batches loading progress"
          >
            <span
              className={styles.loaderTrackFill}
              style={{ transform: `scaleX(${safeProgress / 100})` }}
            />
          </div>
        </div>

        <ol className={styles.loaderSteps} aria-hidden="true">
          {LOADING_STEPS.map((label, index) => (
            <li
              key={label}
              className={styles.loaderStep}
              data-active={index === stage.step}
              data-done={index < stage.step}
            >
              <span className={styles.loaderStepMark} />
              {label}
            </li>
          ))}
        </ol>

        <div className={styles.loaderFoot}>
          <span>
            {isSlow
              ? "A busy connection takes its time. Keep this tab open — the board will open by itself."
              : "Your board opens by itself when the last supplier is in."}
          </span>
          <span>Up to 10 batches per supplier</span>
        </div>

        <p className={styles.srOnly} role="status" aria-live="polite">
          {stageTitle} {stage.copy}
        </p>
      </div>
    </div>
  );
}
