"use client";

import { useState } from "react";

import { useFormatMoney } from "@/hooks/use-format-money";
import type { DailyRevenuePoint } from "@/lib/business-hub/build-daily-revenue-series";
import { cn } from "@/lib/utils";

const BAR_MUTED = "rgba(255,255,255,0.46)";
const BAR_PICKED = "rgba(255,255,255,0.72)";
const BAR_TODAY = "#C6F6DC";

function dayOfMonth(isoDay: string): string {
  const day = isoDay.slice(8, 10);
  return day.startsWith("0") ? day.slice(1) : day;
}

function weekdayNarrow(isoDay: string): string {
  const date = new Date(`${isoDay}T12:00:00`);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { weekday: "narrow" });
}

/**
 * The revenue shape: mint bars with today picked out in the accent, a faint
 * baseline to sit them on, and a readout for the tapped (or latest) day so the
 * exact figure is always legible instead of a clipped tooltip. Taller on
 * tablets/desktop; day labels carry a weekday when there is room for one.
 */
export function RevenueBarChart({
  points,
  ariaLabel,
}: {
  points: DailyRevenuePoint[];
  ariaLabel: string;
}) {
  const { formatMoneyCompact } = useFormatMoney();
  const [picked, setPicked] = useState<string | null>(null);

  if (points.length === 0) return null;

  const max = Math.max(...points.map((point) => point.value), 1);
  const todayDay = points[points.length - 1]?.day ?? null;
  const selected =
    points.find((point) => point.day === picked) ??
    points[points.length - 1] ??
    null;
  const isTodaySelected = selected?.day === todayDay;
  const showWeekday = points.length <= 8;
  const columns = {
    gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))`,
  } as const;

  return (
    <div role="group" aria-label={ariaLabel}>
      {selected ? (
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <span className="text-[12px] text-[rgba(244,242,236,0.78)]">
            {selected.label}
            {isTodaySelected ? " · Today" : ""}
          </span>
          <span className="text-[13px] font-semibold tabular-nums text-[#F4F2EC]">
            {formatMoneyCompact(selected.value)}
          </span>
        </div>
      ) : null}

      <div className="relative border-b border-white/25">
        <div
          className="grid h-28 items-stretch gap-1 sm:h-32"
          style={columns}
        >
          {points.map((point) => {
            const pct = point.value <= 0 ? 3 : Math.max(8, (point.value / max) * 100);
            const isToday = point.day === todayDay;
            const isPicked = selected?.day === point.day;
            return (
              <button
                key={point.day}
                type="button"
                onClick={() =>
                  setPicked((prev) => (prev === point.day ? null : point.day))
                }
                aria-pressed={isPicked}
                aria-label={`${point.label}: ${formatMoneyCompact(point.value)}`}
                className="flex h-full min-w-0 flex-col justify-end"
              >
                <span
                  className="block w-full rounded-t-[2px] transition-[height,background-color] duration-200"
                  style={{
                    height: `${pct}%`,
                    backgroundColor: isToday
                      ? BAR_TODAY
                      : isPicked
                        ? BAR_PICKED
                        : BAR_MUTED,
                  }}
                />
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-1.5 grid gap-1.5" style={columns}>
        {points.map((point) => {
          const isToday = point.day === todayDay;
          const weekday = weekdayNarrow(point.day);
          return (
            <span
              key={point.day}
              className={cn(
                "truncate text-center text-[12px] leading-[1.2] tabular-nums",
                isToday
                  ? "font-semibold text-[#C6F6DC]"
                  : "text-[rgba(244,242,236,0.72)]",
              )}
            >
              {showWeekday ? (
                <span className="sm:hidden">{weekday} </span>
              ) : null}
              {dayOfMonth(point.day)}
              <span className="hidden sm:inline">{weekday}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}
