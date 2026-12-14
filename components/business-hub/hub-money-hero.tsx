"use client";

import { useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";

import { ArrowDownRight, ArrowUpRight } from "lucide-react";

import type { HubKpi, HubKpiAction } from "@/components/business-hub/hub-kpi";
import { DailyAverageMilestone } from "@/components/business-hub/daily-average-milestone";
import {
  RevenueBarChart,
  type DayDrill,
} from "@/components/business-hub/revenue-bar-chart";
import {
  recapModelFromHero,
  ShareDailyRecap,
} from "@/components/business-hub/share-daily-recap";
import { HUB_BTN } from "@/lib/business-hub/constants";
import { buildMoneyStory, chartWindowStats } from "@/lib/business-hub/pulse-insights";
import type { DailyRevenuePoint } from "@/lib/business-hub/build-daily-revenue-series";
import { useFormatMoney } from "@/hooks/use-format-money";
import { cn } from "@/lib/utils";

const TENDERS = [
  { id: "mpesa", label: "M-Pesa", bar: "bg-[#5FD6A0]" },
  { id: "cash", label: "Cash", bar: "bg-[#D9E4DF]" },
  { id: "credit", label: "Credit", bar: "bg-[#F0B45B]" },
] as const;

type TenderTotal = { amount: number; count: number };

export type HeroTender = {
  cash: TenderTotal;
  mpesa: TenderTotal;
  credit: TenderTotal;
  format: (value: number) => string;
};

function useCountUp(target: number): number {
  const [shown, setShown] = useState(target);
  const played = useRef(false);

  useLayoutEffect(() => {
    if (!Number.isFinite(target) || target <= 0) {
      setShown(0);
      return;
    }
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (played.current || reduce) {
      setShown(target);
      played.current = true;
      return;
    }
    played.current = true;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 640);
      const eased = 1 - (1 - t) ** 3;
      setShown(target * eased);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target]);

  return shown;
}

function trendDirection(trend?: string | null): "up" | "down" | null {
  if (!trend) return null;
  return trend.startsWith("-") || trend.startsWith("<-") ? "down" : "up";
}

function HeroStat({ item, divided }: { item: HubKpi; divided?: boolean }) {
  const direction = trendDirection(item.trend);
  return (
    <div
      className={cn(
        "flex min-w-0 items-baseline justify-between gap-3 px-3 py-2",
        "sm:flex-col sm:items-stretch sm:justify-center sm:gap-0.5 sm:px-3.5 sm:py-2.5",
        divided &&
          "border-t border-[var(--hub-rule,#E7E3D8)] sm:border-t-0 sm:border-l",
      )}
    >
      <div className="flex min-w-0 flex-col sm:contents">
        <p className="truncate text-[12px] text-[var(--hub-muted,#5E6B65)] sm:order-1">
          {item.label}
        </p>
        {item.hint || direction ? (
          <p className="hidden truncate text-[12px] text-[var(--hub-muted,#5E6B65)] sm:order-3 sm:block">
            {direction ? (
              <span
                className={cn(
                  "font-semibold",
                  direction === "down" ? "text-[#B3261E]" : "text-[#0B6B43]",
                )}
              >
                {item.trend}
                {item.hint ? " " : ""}
              </span>
            ) : null}
            {item.hint}
          </p>
        ) : null}
      </div>
      <p
        className="shrink-0 text-right text-[15px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-[var(--hub-ink,#14211C)] [overflow-wrap:anywhere] sm:order-2 sm:text-left sm:text-[20px]"
        style={{ fontFamily: "var(--font-heading)" }}
      >
        {item.value}
      </p>
    </div>
  );
}

/**
 * The shop's money, top of the board. Forest holds the figure and the
 * fortnight. One paper sheet under it holds how the money arrived, the
 * supporting numbers, and the doors into sales.
 */
export function HubMoneyHero({
  items,
  periodLabel,
  chartPoints,
  chartAriaLabel,
  tender,
  links = [],
  headlineValue,
  pace = null,
  loadDay,
  shopName = "",
}: {
  /** [0] is the headline (revenue); the rest form the supporting row. */
  items: HubKpi[];
  periodLabel: string;
  chartPoints: DailyRevenuePoint[];
  chartAriaLabel: string;
  tender?: HeroTender | null;
  /** Numeric headline, so the figure can count up once. */
  headlineValue?: number;
  /** Same-hour comparison against finished days in the window. */
  pace?: { trend: string; hourLabel: string } | null;
  loadDay?: (day: string) => Promise<DayDrill | null>;
  /** Shop name printed on the recap card. */
  shopName?: string;
  /** Where the figure leads (Sales, Receipts, Takings): quiet text links at the panel's foot. */
  links?: readonly { label: string; href: string }[];
}) {
  const { formatMoneyCompact } = useFormatMoney();
  const counted = useCountUp(headlineValue ?? 0);
  const hero = items[0];
  const supporting = items.slice(1);
  const actions: HubKpiAction[] = items.flatMap((item) => item.actions ?? []);
  const stats = chartWindowStats(chartPoints);
  if (!hero) return null;

  const direction = trendDirection(hero.trend);
  const TrendIcon = direction === "down" ? ArrowDownRight : ArrowUpRight;

  // The formatter joins currency and amount with a non-breaking space, so split
  // on any whitespace — a plain " " split left the prefix holding the whole
  // value and printed "Ksh 715" twice.
  const headlineText =
    headlineValue != null && headlineValue > 0
      ? formatMoneyCompact(Math.round(counted))
      : hero.value;
  const [currencyPrefix, ...amountParts] = headlineText.split(/\s+/);
  const amount = amountParts.join(" ") || currencyPrefix;

  const tenderValues = tender
    ? { cash: tender.cash, mpesa: tender.mpesa, credit: tender.credit }
    : null;
  const tenderTotal = tenderValues
    ? tenderValues.cash.amount +
      tenderValues.mpesa.amount +
      tenderValues.credit.amount
    : 0;

  const windowStats = [
    { label: "Window", value: formatMoneyCompact(stats.total) },
    { label: "Daily avg", value: formatMoneyCompact(stats.average) },
    { label: "Best day", value: stats.best?.label ?? "—" },
    { label: "Active days", value: String(stats.activeDays) },
  ];

  const paymentBlock =
    tender && tenderValues ? (
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-baseline lg:justify-between lg:gap-x-4 lg:gap-y-1.5">
          <h3 className="shrink-0 text-[13px] font-semibold tracking-[-0.01em] text-[var(--hub-ink,#14211C)]">
            How you got paid
          </h3>
          <dl className="m-0 flex flex-col gap-1.5 text-[12.5px] tabular-nums lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-4 lg:gap-y-1">
            {TENDERS.map((lane) => {
              const { amount, count } = tenderValues[lane.id];
              const share =
                tenderTotal > 0 ? Math.round((amount / tenderTotal) * 100) : 0;
              return (
                <div
                  key={lane.id}
                  className="flex items-center justify-between gap-2 lg:justify-start"
                >
                  <dt className="flex min-w-0 items-center gap-1.5 text-[var(--hub-ink,#14211C)]">
                    <span
                      className={cn("size-2 shrink-0 rounded-[2px]", lane.bar)}
                      aria-hidden
                    />
                    <span className="truncate">{lane.label}</span>
                  </dt>
                  <dd className="flex shrink-0 items-baseline gap-1.5">
                    <b className="font-semibold text-[var(--hub-ink,#14211C)]">
                      {tender.format(amount)}
                    </b>
                    <span className="text-[var(--hub-muted,#5E6B65)]">
                      {count} · {share}%
                    </span>
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
        <div
          className="flex h-2.5 w-full gap-[3px]"
          role="img"
          aria-label="Payment mix"
        >
          {tenderTotal > 0
            ? TENDERS.map((lane) => {
                const { amount } = tenderValues[lane.id];
                if (amount <= 0) return null;
                return (
                  <span
                    key={lane.id}
                    className={cn(
                      "h-full min-w-0 rounded-[2px]",
                      lane.bar,
                    )}
                    style={{ flex: `${amount} 1 0` }}
                    aria-hidden
                  />
                );
              })
            : null}
        </div>
      </div>
    ) : null;

  const periodPhrase = periodLabel.toLowerCase();
  const openDay = periodPhrase === "today";
  const latestPoint = chartPoints[chartPoints.length - 1] ?? null;
  const latestDay = latestPoint?.day ?? null;
  const latestValue = latestPoint?.value ?? 0;
  const story =
    chartPoints.length > 0
      ? buildMoneyStory({
          openDay,
          bestLabel: stats.best?.label ?? null,
          bestAmount: stats.best ? formatMoneyCompact(stats.best.value) : null,
          bestIsLatest: stats.best != null && stats.best.day === latestDay,
        })
      : null;
  const showFullDayTrend = !(openDay && direction === "down");

  const paperSheet = paymentBlock || links.length > 0 || supporting.length > 0;

  return (
    <div className="flex flex-col gap-3">
      <section className="flex flex-col gap-4 rounded-[2px] bg-[var(--hub-accent-deep,#0D3B2E)] px-4 py-4 text-[#F4F2EC] sm:px-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-[13px] text-[rgba(244,242,236,0.78)]">
              <span>
                {hero.label} {periodPhrase}
              </span>
              {openDay && pace ? (
                <span
                  className={cn(
                    "font-semibold tabular-nums",
                    pace.trend.startsWith("-") || pace.trend.startsWith("<")
                      ? "text-[#E4B8A6]"
                      : "text-[#C6F6DC]",
                  )}
                >
                  {pace.trend} vs {pace.hourLabel}
                </span>
              ) : openDay && direction === "down" ? (
                <span className="font-semibold text-[#C6F6DC]">Still open</span>
              ) : showFullDayTrend && direction ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-0.5 font-semibold tabular-nums",
                    direction === "down" ? "text-[#F0C2A8]" : "text-[#C6F6DC]",
                  )}
                >
                  <TrendIcon className="size-3.5" aria-hidden />
                  {hero.trend}
                </span>
              ) : null}
              <DailyAverageMilestone
                average={stats.average}
                today={latestValue}
                openDay={openDay}
                day={latestDay}
                shopName={shopName}
              />
            </p>
            <p className="mt-1 flex flex-wrap items-baseline gap-x-1.5 tabular-nums">
              <span className="text-[13px] font-medium text-[rgba(244,242,236,0.62)]">
                {currencyPrefix}
              </span>
              <span
                className="break-words text-[34px] font-semibold leading-none tracking-[-0.03em] text-[#F4F2EC] sm:text-[42px]"
                style={{ fontFamily: "var(--font-heading)" }}
              >
                {amount}
              </span>
            </p>
            {story ? (
              <p className="mt-2 max-w-[34rem] text-[13px] leading-snug text-[rgba(244,242,236,0.9)]">
                {story}
              </p>
            ) : null}
            {openDay && story && chartPoints.length > 0 ? (
              <ShareDailyRecap
                model={recapModelFromHero({
                  shopName,
                  amountLine: `Today so far: ${
                    headlineValue != null && headlineValue > 0
                      ? formatMoneyCompact(headlineValue)
                      : hero.value
                  }`,
                  story,
                  paceLine: pace
                    ? `${pace.trend} vs ${pace.hourLabel}`
                    : null,
                  bestLabel: stats.best?.label ?? null,
                  bestAmount: stats.best
                    ? formatMoneyCompact(stats.best.value)
                    : null,
                  windowLine: `Window ${formatMoneyCompact(stats.total)}`,
                  averageLine: `Daily average ${formatMoneyCompact(stats.average)}`,
                  bars: chartPoints.map((point) => ({
                    value: point.value,
                    isToday: point.day === latestDay,
                    isBest: point.day === stats.best?.day,
                  })),
                })}
              />
            ) : null}
          </div>
          {chartPoints.length > 0 ? (
            <dl className="m-0 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
              {windowStats.map((stat) => (
                <div key={stat.label} className="min-w-0">
                  <dt className="text-[11px] text-[rgba(244,242,236,0.68)]">
                    {stat.label}
                  </dt>
                  <dd className="text-[14px] font-semibold tabular-nums text-[#F4F2EC]">
                    {stat.value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>

        <RevenueBarChart
          points={chartPoints}
          ariaLabel={chartAriaLabel}
          loadDay={loadDay}
        />
      </section>

      {paperSheet ? (
        <section className="overflow-hidden rounded-[2px] border border-[var(--hub-rule,#E7E3D8)] bg-[var(--hub-paper,#FFFFFF)]">
          {paymentBlock ? <div className="px-4 py-3 sm:px-5">{paymentBlock}</div> : null}

          {supporting.length > 0 ? (
            <div
              className={cn(
                "sm:grid sm:grid-cols-3 lg:grid-cols-[repeat(3,minmax(0,1fr))_11rem]",
                paymentBlock && "border-t border-[var(--hub-rule,#E7E3D8)]",
              )}
            >
              {supporting.map((item, index) => (
                <HeroStat key={item.id} item={item} divided={index > 0} />
              ))}
              {actions.length > 0 ? (
                <div className="grid grid-cols-2 gap-1.5 border-t border-[var(--hub-rule,#E7E3D8)] p-2 sm:col-span-3 lg:col-span-1 lg:grid-cols-1 lg:border-l lg:border-t-0">
                  {actions.map((action) => (
                    <button
                      key={action.label}
                      type="button"
                      onClick={action.onClick}
                      className={cn(
                        HUB_BTN,
                        "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-[2px] px-3 text-[12.5px] font-semibold transition-colors",
                        action.emphasize
                          ? "bg-[var(--hub-accent,#0F4A38)] text-white hover:bg-[var(--hub-accent-deep,#0D3B2E)]"
                          : "border border-[var(--hub-rule,#E7E3D8)] bg-transparent text-[var(--hub-ink,#14211C)] hover:bg-[color-mix(in_srgb,var(--hub-ink,#14211C)_4%,white)]",
                      )}
                    >
                      {action.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {links.length > 0 ? (
            <nav
              aria-label="Behind these figures"
              className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--hub-rule,#E7E3D8)] px-4 py-2 sm:px-5"
            >
              {links.map((link) => (
                <Link
                  key={`${link.label}-${link.href}`}
                  href={link.href}
                  className="group inline-flex min-h-9 items-center gap-1 text-[13px] font-medium text-[var(--hub-accent,#0F4A38)] transition-colors duration-200 hover:text-[var(--hub-accent-deep,#0D3B2E)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--hub-accent,#0F4A38)]/40"
                >
                  {link.label}
                  <ArrowUpRight
                    className="size-3.5 opacity-70 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-px group-hover:translate-x-px group-hover:opacity-100 motion-reduce:transition-none motion-reduce:group-hover:transform-none"
                    aria-hidden
                  />
                </Link>
              ))}
            </nav>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
