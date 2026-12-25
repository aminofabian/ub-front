"use client";

import { Package, Pill } from "lucide-react";
import { useId } from "react";

import {
  useRolledNumber,
  useShelfCountdown,
} from "@/components/products/use-shelf-load-clock";
import {
  shelfAnnouncement,
  shelfBaysFilled,
} from "@/lib/catalog-shelf-load";
import { cn } from "@/lib/utils";

import styles from "./onboarding-catalog-loader.module.css";

const POCKETS = 24;
const nf = (value: number) => value.toLocaleString("en-KE");

export type OnboardingShelfLoad = {
  loaded: number;
  total: number;
  /** `Date.now()` when this load began. */
  startedAt: number;
};

function milestone(percent: number | null, loaded: number): string {
  if (loaded <= 0) return "";
  if (percent != null && percent >= 75) return "Nearly there.";
  if (percent != null && percent >= 50) return "Halfway.";
  if (percent != null && percent >= 40) return "Nearly halfway.";
  if (percent != null && percent >= 25) return "A quarter in.";
  return "The first box is in.";
}

/**
 * The first-time moment before the starter shelf appears: a centred countdown, a blister strip
 * that fills with the medicines actually unpacked, and words that change as the pack arrives.
 * The seconds come from the measured load; a 30 second guide only stands in until there is
 * enough of the pack to know the real pace.
 */
export function OnboardingCatalogLoader({
  loaded,
  total,
  startedAt,
  isPharmacy,
}: {
  loaded: number;
  total: number;
  startedAt: number;
  isPharmacy: boolean;
}) {
  const headingId = useId();
  const countdown = useShelfCountdown(loaded, total, startedAt);
  const state = { loaded, total, done: false, elapsedMs: 0 };
  const shownLoaded = useRolledNumber(loaded);
  const filled = shelfBaysFilled(loaded, total, POCKETS);
  const percent =
    total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : null;
  const noun = isPharmacy ? "medicines" : "products";
  const singular = isPharmacy ? "medicine" : "product";
  const countedNoun = total === 1 ? singular : noun;
  const mark = milestone(percent, loaded);
  const detail =
    total > 0
      ? [mark, `You can choose your products when the last ${singular} lands.`]
          .filter(Boolean)
          .join(" ")
      : `The first ${noun} will land in a moment.`;
  const inMinutes = countdown != null && countdown >= 60;
  const countdownValue =
    countdown == null
      ? null
      : inMinutes
        ? Math.max(1, Math.ceil(countdown / 60))
        : countdown;
  const countdownUnit =
    countdownValue == null
      ? null
      : inMinutes
        ? countdownValue === 1
          ? "minute to go"
          : "minutes to go"
        : countdownValue === 1
          ? "second to go"
          : "seconds to go";
  const countdownLabel =
    countdownValue == null || countdownUnit == null
      ? "Still unpacking the starter shelf"
      : `About ${countdownValue} ${countdownUnit}`;

  return (
    <section
      className={styles.root}
      aria-labelledby={headingId}
    >
      <div className={styles.inner}>
        <span className={styles.iconWell} aria-hidden>
          {isPharmacy ? (
            <Pill className="size-[18px]" strokeWidth={1.7} />
          ) : (
            <Package className="size-[18px]" strokeWidth={1.7} />
          )}
        </span>

        <h3 id={headingId} className={styles.title}>
          {isPharmacy ? (
            <>
              Your pharmacy is <em>nearly</em> open.
            </>
          ) : (
            <>
              Your shelves are <em>nearly</em> ready.
            </>
          )}
        </h3>

        <p className={styles.lede}>
          {total > 0
            ? `We're checking ${nf(total)} ready-made ${countedNoun} for your starter shelf.`
            : `We're finding the first ${noun} for your starter shelf.`}
        </p>

        {countdownValue != null && countdownUnit != null ? (
          <div className={styles.clock} role="timer" aria-label={countdownLabel}>
            <span
              key={`${countdownValue}-${countdownUnit}`}
              className={styles.seconds}
              aria-hidden
            >
              {countdownValue}
            </span>
            <span className={styles.clockUnit} aria-hidden>
              {countdownUnit}
            </span>
          </div>
        ) : (
          <div className={styles.clock} role="timer" aria-label={countdownLabel}>
            <span className={styles.waiting} aria-hidden>
              Still unpacking…
            </span>
          </div>
        )}

        <div
          className={styles.blister}
          role="progressbar"
          aria-label="Starter shelf loading"
          aria-valuemin={0}
          aria-valuemax={total > 0 ? total : 100}
          aria-valuenow={total > 0 ? loaded : undefined}
          aria-valuetext={
            total > 0
              ? `${nf(loaded)} of ${nf(total)} ${noun} checked`
              : `Finding the first ${noun}`
          }
        >
          {Array.from({ length: POCKETS }, (_, index) => (
            <span
              key={index}
              className={cn(
                styles.pocket,
                index < filled && styles.pocketFull,
                index === filled && total > 0 && styles.pocketWait,
              )}
              aria-hidden
            >
              <span className={styles.capsule} />
            </span>
          ))}
          {total === 0 ? <span className={styles.scan} aria-hidden /> : null}
        </div>

        <div className={styles.meta}>
          <p className={styles.tally}>
            {total > 0 ? (
              <>
                <strong>{nf(shownLoaded)}</strong> of {nf(total)} checked
              </>
            ) : (
              <>Finding the first {noun}…</>
            )}
          </p>
          {percent != null ? <span className={styles.percent}>{percent}%</span> : null}
        </div>

        <p className={styles.detail}>
          <span key={detail} className={styles.detailText}>
            {detail}
          </span>
        </p>
      </div>

      <span className="sr-only" aria-live="polite">
        {shelfAnnouncement(state, noun, false) || "Opening your starter shelf."}
      </span>
    </section>
  );
}
