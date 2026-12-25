"use client";

import { useEffect, useRef, useState } from "react";

import {
  shelfCountdownAfterSample,
  shelfCountdownGuideSeconds,
  shelfSecondsLeft,
} from "@/lib/catalog-shelf-load";

/**
 * Counts up to `target` instead of jumping, so a slice of 500 arriving reads as progress.
 * Dynamic and interruptible, so it is driven from script; with reduced motion it simply shows
 * the number.
 */
export function useRolledNumber(target: number): number {
  const [shown, setShown] = useState(target);
  const fromRef = useRef(target);
  useEffect(() => {
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || typeof requestAnimationFrame === "undefined") {
      fromRef.current = target;
      setShown(target);
      return;
    }
    const from = fromRef.current;
    if (from === target) return;
    const start = performance.now();
    const duration = 450;
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      // Ease-out: fast at first, settling on the number.
      const eased = 1 - Math.pow(1 - t, 4);
      const value = Math.round(from + (target - from) * eased);
      fromRef.current = value;
      setShown(value);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return shown;
}

/** Re-renders once a second while a load runs, so "about a minute left" keeps up. */
export function useElapsed(startedAt: number, running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running, startedAt]);
  return Math.max(0, now - startedAt);
}

/**
 * A smooth countdown: the 30 second guide ticks down until a sample can give a measured
 * pace. That sample is turned into a deadline rather than recomputed on every tick, so the
 * number falls steadily instead of creeping upward between slices. A missed deadline means
 * the estimate was too optimistic; show the still-loading state instead of zero.
 */
export function useShelfCountdown(
  loaded: number,
  total: number,
  startedAt: number,
): number | null {
  const elapsedMs = useElapsed(startedAt, true);
  const [sample, setSample] = useState<{
    seconds: number;
    sampledAt: number;
  } | null>(null);

  useEffect(() => {
    const now = Date.now();
    const seconds = shelfSecondsLeft({
      loaded,
      total,
      done: false,
      elapsedMs: now - startedAt,
    });
    setSample(seconds == null ? null : { seconds, sampledAt: now });
  }, [loaded, total, startedAt]);

  if (sample) {
    return shelfCountdownAfterSample(
      sample.seconds,
      elapsedMs - (sample.sampledAt - startedAt),
    );
  }
  return shelfCountdownGuideSeconds(elapsedMs);
}
