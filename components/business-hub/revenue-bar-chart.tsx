"use client";

import { useEffect, useRef, useState } from "react";

import { useFormatMoney } from "@/hooks/use-format-money";
import type { DailyRevenuePoint } from "@/lib/business-hub/build-daily-revenue-series";
import { chartWindowStats } from "@/lib/business-hub/pulse-insights";
import { cn } from "@/lib/utils";

import styles from "./revenue-bar-chart.module.css";

export type DayDrill = {
  saleCount: number;
  peakHour: number | null;
  hours: { hour: number; revenue: number }[];
};

const BAR_QUIET = "rgba(244,242,236,0.34)";
const BAR_ABOVE = "rgba(244,242,236,0.72)";
const BAR_TODAY = "#C6F6DC";
const BAR_BEST = "#E4B8A6";

function dayOfMonth(isoDay: string): string {
  const day = isoDay.slice(8, 10);
  return day.startsWith("0") ? day.slice(1) : day;
}

function weekdayShort(isoDay: string): string {
  const date = new Date(`${isoDay}T12:00:00`);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { weekday: "short" });
}

function hourSpan(hour: number): string {
  const start = String(hour).padStart(2, "0");
  const end = String((hour + 1) % 24).padStart(2, "0");
  return `${start}:00–${end}:00`;
}

function fill(top: string, bottom: string): string {
  return `linear-gradient(to top, ${bottom}, ${top})`;
}

/**
 * Fortnight of takings. A dashed line is the daily average. Today is mint,
 * with a hollow up to that average while the day is still short of it. The
 * strongest finished day is terracotta. Tap or hover a day for its figure.
 */
export function RevenueBarChart({
  points,
  ariaLabel,
  loadDay,
}: {
  points: DailyRevenuePoint[];
  ariaLabel: string;
  /** One day's hours, loaded when that bar is tapped. */
  loadDay?: (day: string) => Promise<DayDrill | null>;
}) {
  const { formatMoneyCompact } = useFormatMoney();
  const [picked, setPicked] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [drill, setDrill] = useState<DayDrill | null>(null);
  const [drillState, setDrillState] = useState<"idle" | "loading" | "missing">(
    "idle",
  );

  useEffect(() => {
    if (!picked || !loadDay) {
      setDrill(null);
      setDrillState("idle");
      return;
    }
    let cancel = false;
    setDrill(null);
    setDrillState("loading");
    void loadDay(picked).then((next) => {
      if (cancel) return;
      setDrill(next);
      setDrillState(next ? "idle" : "missing");
    });
    return () => {
      cancel = true;
    };
  }, [picked, loadDay]);

  const autoPicked = useRef(false);
  useEffect(() => {
    if (autoPicked.current || points.length === 0) return;
    autoPicked.current = true;
    setPicked(points[points.length - 1]?.day ?? null);
  }, [points]);

  useEffect(() => {
    if (
      picked &&
      points.length > 0 &&
      !points.some((point) => point.day === picked)
    ) {
      setPicked(points[points.length - 1]?.day ?? null);
    }
  }, [picked, points]);

  if (points.length === 0) return null;

  const stats = chartWindowStats(points);
  const max = Math.max(...points.map((point) => point.value), 1);
  const average = stats.average;
  const avgPct = average > 0 ? Math.min(100, (average / max) * 100) : 0;
  const todayDay = points[points.length - 1]?.day ?? null;
  const todayValue = points[points.length - 1]?.value ?? 0;
  const bestDay = stats.best?.day ?? null;
  const activeDay = hovered ?? picked;
  const selected =
    points.find((point) => point.day === activeDay) ??
    points[points.length - 1] ??
    null;
  const pickedPoint = picked
    ? points.find((point) => point.day === picked) ?? null
    : null;
  const selectedDrill =
    drill && picked && selected && picked === selected.day ? drill : null;
  const drillPeak = drill
    ? Math.max(...drill.hours.map((row) => row.revenue), 1)
    : 1;
  const drillPeakRevenue =
    drill?.peakHour != null
      ? (drill.hours.find((row) => row.hour === drill.peakHour)?.revenue ?? 0)
      : 0;
  const isTodaySelected = selected?.day === todayDay;
  const columns = {
    gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))`,
  } as const;

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      onMouseLeave={() => setHovered(null)}
    >
      <span className="sr-only">
        A dashed line marks the daily average
        {average > 0 ? `, ${formatMoneyCompact(average)}` : ""}. Mint is today.
        Terracotta is the strongest day.
      </span>
      {selected ? (
        <div className="mb-2 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span className="block text-[12px] text-[rgba(244,242,236,0.86)]">
              {weekdayShort(selected.day)} {selected.label}
              {isTodaySelected ? " · so far" : ""}
              {selected.day === bestDay ? " · strongest" : ""}
            </span>
            {selectedDrill ? (
              <span className="mt-0.5 block text-[11px] text-[rgba(244,242,236,0.72)]">
                {selectedDrill.saleCount.toLocaleString("en-KE")}{" "}
                {selectedDrill.saleCount === 1 ? "sale" : "sales"}
                {selected.units > 0
                  ? ` · ${selected.units.toLocaleString("en-KE")} units`
                  : ""}
              </span>
            ) : null}
          </div>
          <span className="shrink-0 text-[13px] font-semibold tabular-nums text-[#F4F2EC]">
            {formatMoneyCompact(selected.value)}
          </span>
        </div>
      ) : null}

      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[rgba(244,242,236,0.72)]">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-[1px] bg-[#C6F6DC]" />
          Today{" "}
          <span className="font-semibold text-[#F4F2EC]">
            {formatMoneyCompact(todayValue)}
          </span>
        </span>
        {average > 0 ? (
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className="h-0 w-4 border-t border-dashed border-[rgba(244,242,236,0.62)]"
            />
            Daily average{" "}
            <span className="font-semibold text-[#F4F2EC]">
              {formatMoneyCompact(average)}
            </span>
          </span>
        ) : null}
      </div>

      <div className="border-b border-white/25">
        <div className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-1.5">
          <div className="relative pt-8">
            <div className="relative h-28 sm:h-32">
              {avgPct > 0 ? (
                <span
                  className="absolute right-0 text-[10px] font-medium leading-none text-[rgba(244,242,236,0.86)]"
                  style={{
                    bottom:
                      avgPct > 88
                        ? `calc(${avgPct}% - 0.85rem)`
                        : `calc(${avgPct}% + 2px)`,
                  }}
                >
                  avg
                </span>
              ) : null}
            </div>
          </div>
          <div className="relative pt-8">
            <div className="relative h-28 sm:h-32">
          <div className="grid h-full items-stretch gap-1" style={columns}>
            {points.map((point, index) => {
              const isToday = point.day === todayDay;
              const isBest = point.day === bestDay;
              const isPicked = selected?.day === point.day && activeDay != null;
              const above = average > 0 && point.value >= average;
              const showTip = activeDay === point.day;
              const shortOfAverage =
                isToday && average > 0 && point.value < average;
              const ghostPct = shortOfAverage ? avgPct : 0;
              const solidPct = shortOfAverage
                ? 0
                : point.value <= 0
                  ? 3
                  : (point.value / max) * 100;
              const fillInGhost =
                shortOfAverage && average > 0
                  ? (point.value / average) * 100
                  : 0;
              const solidColor = isToday
                ? BAR_TODAY
                : isBest
                  ? BAR_BEST
                  : above
                    ? BAR_ABOVE
                    : BAR_QUIET;
              const solidDeep = isToday
                ? "#7DCEAA"
                : isBest
                  ? "#C48970"
                  : above
                    ? "rgba(244,242,236,0.48)"
                    : "rgba(244,242,236,0.2)";
              const units =
                point.units > 0
                  ? `${point.units.toLocaleString("en-KE")} units`
                  : "";
              const tipEdge =
                index === 0
                  ? "left-0"
                  : index === points.length - 1
                    ? "right-0"
                    : "left-1/2 -translate-x-1/2";

              return (
                <button
                  key={point.day}
                  type="button"
                  onClick={() => setPicked(point.day)}
                  onMouseEnter={() => setHovered(point.day)}
                  onFocus={() => setHovered(point.day)}
                  onBlur={() =>
                    setHovered((prev) => (prev === point.day ? null : prev))
                  }
                  aria-pressed={picked === point.day}
                  aria-label={`${weekdayShort(point.day)} ${point.label}: ${formatMoneyCompact(point.value)}${units ? `, ${units}` : ""}${isToday ? ", today, so far" : ""}${isBest ? ", strongest day" : ""}`}
                  className="relative flex h-full min-w-0 flex-col justify-end rounded-[2px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C6F6DC]"
                >
                  {showTip ? (
                    <span
                      className={cn(
                        "pointer-events-none absolute bottom-full z-10 mb-1.5 whitespace-nowrap rounded-[2px] bg-[#F4F2EC] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-[#14211C]",
                        tipEdge,
                      )}
                    >
                      {formatMoneyCompact(point.value)}
                      {isToday ? " so far" : ""}
                      {units ? ` · ${units}` : ""}
                    </span>
                  ) : isBest ? (
                    <span
                      className={cn(
                        "pointer-events-none absolute bottom-full z-10 mb-1.5 whitespace-nowrap rounded-[2px] bg-[#E4B8A6] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#14211C]",
                        tipEdge,
                      )}
                    >
                      {formatMoneyCompact(point.value)}
                    </span>
                  ) : null}
                  {shortOfAverage ? (
                    <span
                      className={cn(
                        "relative block w-full border-x border-dashed border-[#C6F6DC]/80",
                        styles.rise,
                      )}
                      style={{ height: `${ghostPct}%` }}
                    >
                      <span
                        className="absolute inset-x-0 bottom-0 block"
                        style={{
                          height: `${fillInGhost}%`,
                          backgroundImage: fill(BAR_TODAY, "#7DCEAA"),
                          boxShadow: isPicked
                            ? "inset 0 0 0 1px rgba(244,242,236,0.95)"
                            : undefined,
                        }}
                      />
                    </span>
                  ) : (
                    <span
                      className={cn(
                        "relative block w-full rounded-t-[2px]",
                        styles.rise,
                      )}
                      style={{
                        height: `${solidPct}%`,
                        backgroundColor: solidColor,
                        backgroundImage: fill(solidColor, solidDeep),
                        boxShadow: isPicked
                          ? "inset 0 0 0 1px rgba(244,242,236,0.95)"
                          : undefined,
                      }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {avgPct > 0 ? (
            <div
              className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[rgba(244,242,236,0.62)]"
              style={{ bottom: `${avgPct}%` }}
              aria-hidden
            />
          ) : null}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-1.5 grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-1.5">
        <span aria-hidden />
        <div className="grid gap-1" style={columns}>
        {points.map((point) => {
          const isToday = point.day === todayDay;
          const isBest = point.day === bestDay;
          return (
            <span
              key={point.day}
              className={cn(
                "flex flex-col items-center leading-[1.15] tabular-nums",
                isToday
                  ? "font-semibold text-[#C6F6DC]"
                  : isBest
                    ? "font-semibold text-[#E4B8A6]"
                    : "text-[rgba(244,242,236,0.78)]",
              )}
            >
              <span className="text-[11px]">{dayOfMonth(point.day)}</span>
              <span className="hidden text-[10px] font-medium sm:block">
                {weekdayShort(point.day)}
              </span>
            </span>
          );
        })}
        </div>
      </div>

      {picked && loadDay ? (
        <div className="mt-3">
          {drillState === "loading" ? (
            <p className="text-[12px] text-[rgba(244,242,236,0.86)]">
              Reading that day…
            </p>
          ) : drill && drill.hours.length > 0 ? (
            <>
              <p className="text-[12px] leading-snug text-[rgba(244,242,236,0.9)]">
                {drill.saleCount.toLocaleString("en-KE")}{" "}
                {drill.saleCount === 1 ? "sale" : "sales"}
                {pickedPoint
                  ? ` · ${formatMoneyCompact(pickedPoint.value)}`
                  : ""}
                {drill.peakHour != null
                  ? ` · busiest ${hourSpan(drill.peakHour)}${
                      drillPeakRevenue > 0
                        ? ` (${formatMoneyCompact(drillPeakRevenue)})`
                        : ""
                    }`
                  : ""}
              </p>
              <div
                className="mt-1.5 flex h-7 items-end gap-px"
                aria-hidden
              >
                {drill.hours.map((hour) => {
                  return (
                    <span
                      key={hour.hour}
                      className="min-w-0 flex-1 rounded-t-[1px]"
                      style={{
                        height: `${Math.max(12, (hour.revenue / drillPeak) * 100)}%`,
                        backgroundColor:
                          hour.hour === drill.peakHour
                            ? "#C6F6DC"
                            : "rgba(244,242,236,0.45)",
                      }}
                    />
                  );
                })}
              </div>
            </>
          ) : (
            <p className="text-[12px] text-[rgba(244,242,236,0.86)]">
              No sales landed in an hour that day.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
