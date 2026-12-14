"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { Sparkles } from "lucide-react";

import { useFormatMoney } from "@/hooks/use-format-money";
import { cn } from "@/lib/utils";

import styles from "./daily-average-milestone.module.css";

/** Paper confetti in the shop's mint, ivory and terracotta. */
const CONFETTI = [
  { dx: -38, dy: -18, rot: -85, delay: 0, color: "#C6F6DC" },
  { dx: -26, dy: 20, rot: 130, delay: 40, color: "#F4F2EC" },
  { dx: -14, dy: -26, rot: -40, delay: 90, color: "#E4B8A6" },
  { dx: -6, dy: 30, rot: 210, delay: 20, color: "#C6F6DC" },
  { dx: 8, dy: -22, rot: 60, delay: 70, color: "#F4F2EC" },
  { dx: 18, dy: 24, rot: -150, delay: 110, color: "#E4B8A6" },
  { dx: 30, dy: -14, rot: 95, delay: 30, color: "#C6F6DC" },
  { dx: 40, dy: 18, rot: 170, delay: 80, color: "#F4F2EC" },
  { dx: -30, dy: 4, rot: 240, delay: 130, color: "#E4B8A6" },
  { dx: 24, dy: -4, rot: -110, delay: 60, color: "#C6F6DC" },
  { dx: -10, dy: 8, rot: 15, delay: 150, color: "#F4F2EC" },
  { dx: 12, dy: -8, rot: 190, delay: 100, color: "#E4B8A6" },
] as const;

/**
 * The one moment on the money board that says "you beat the average today".
 * The stamp stays for the rest of the day; the paper burst plays once per
 * browser session. The threshold is the dashed line the chart already draws.
 */
export function DailyAverageMilestone({
  average,
  today,
  openDay,
  day,
  shopName,
}: {
  average: number;
  today: number;
  openDay: boolean;
  day: string | null;
  shopName: string;
}) {
  const { formatMoneyCompact } = useFormatMoney();
  const [celebrate, setCelebrate] = useState(false);
  const beat = openDay && average > 0 && today > average;

  useEffect(() => {
    if (!beat || typeof window === "undefined") {
      setCelebrate(false);
      return;
    }
    const key = `kiosk.hub.dailyAverage.${shopName || "shop"}.${day ?? ""}`;
    let seen = false;
    try {
      seen = window.sessionStorage.getItem(key) === "1";
    } catch {
      // Private mode: play the moment rather than lose it.
    }
    if (seen) {
      setCelebrate(false);
      return;
    }
    setCelebrate(true);
    try {
      window.sessionStorage.setItem(key, "1");
    } catch {
      // Ignore; it simply plays again next mount.
    }
    const timer = window.setTimeout(() => setCelebrate(false), 2800);
    return () => window.clearTimeout(timer);
  }, [beat, day, shopName]);

  if (!openDay || average <= 0) return null;

  if (!beat) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] text-[rgba(244,242,236,0.72)]">
        <span
          aria-hidden
          className="size-1.5 rounded-full bg-[rgba(244,242,236,0.35)]"
        />
        {formatMoneyCompact(Math.max(0, average - today))} to daily average
      </span>
    );
  }

  return (
    <span
      role="status"
      aria-label={`Today has beaten the daily average by ${formatMoneyCompact(today - average)}.`}
      className={cn(
        styles.stamp,
        celebrate && styles.stampLive,
        "relative inline-flex items-center gap-1.5 rounded-[2px] border border-[rgba(228,184,166,0.6)] bg-[rgba(228,184,166,0.12)] px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#F4F2EC]",
      )}
    >
      {celebrate ? (
        <span className={styles.burst} aria-hidden>
          {CONFETTI.map((piece, index) => (
            <span
              key={index}
              className={styles.piece}
              style={
                {
                  "--dx": `${piece.dx}px`,
                  "--dy": `${piece.dy}px`,
                  "--rot": `${piece.rot}deg`,
                  "--delay": `${piece.delay}ms`,
                  backgroundColor: piece.color,
                } as CSSProperties
              }
            />
          ))}
        </span>
      ) : null}
      <Sparkles className="size-3" aria-hidden />
      <span>Daily average beaten</span>
      <span className="normal-case tracking-normal">
        +{formatMoneyCompact(today - average)}
      </span>
    </span>
  );
}
