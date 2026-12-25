"use client";

import { Check, Flag } from "lucide-react";

import { cn } from "@/lib/utils";

import styles from "./onboarding-opening-quest.module.css";

export type OpeningDayStep = 1 | 2 | 3;

const STEPS: { step: OpeningDayStep; label: string }[] = [
  { step: 1, label: "Unpack" },
  { step: 2, label: "Stock" },
  { step: 3, label: "Open" },
];

/**
 * One small game HUD for the whole starter-shelf run: unpack the shelf, choose the stock,
 * open the doors. It is tied to the real phases of the drawer, not a decorative streak.
 */
export function OnboardingOpeningQuest({
  step,
  complete = false,
}: {
  step: OpeningDayStep;
  complete?: boolean;
}) {
  return (
    <div
      className={styles.band}
      role="group"
      aria-label={
        complete ? "Opening day complete" : `Opening day progress, step ${step} of 3`
      }
    >
      <span className={styles.opening}>
        <Flag className="size-3.5" strokeWidth={1.8} aria-hidden />
        <span className={styles.openingText}>Opening day</span>
      </span>

      <ol className={styles.trail}>
        {STEPS.map((item, index) => {
          const done = complete || item.step < step;
          const current = !complete && item.step === step;
          return (
            <li
              key={item.step}
              aria-current={current ? "step" : undefined}
              className={cn(
                styles.step,
                done && styles.done,
                current && styles.current,
              )}
            >
              <span className={styles.node} aria-hidden>
                {done ? (
                  <Check className="size-3" strokeWidth={3} />
                ) : (
                  item.step
                )}
              </span>
              <span className={styles.stepLabel}>
                {item.label}
                {done ? <span className="sr-only">, done</span> : null}
              </span>
              {index < STEPS.length - 1 ? (
                <span
                  className={cn(styles.connector, done && styles.connectorDone)}
                  aria-hidden
                />
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
