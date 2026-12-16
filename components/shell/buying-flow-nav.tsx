"use client";

import Link from "next/link";
import { Check } from "lucide-react";

import { APP_ROUTES } from "@/lib/config";
import { cn } from "@/lib/utils";

type FlowItem = {
  href: string;
  label: string;
};

/** One plain line per step, so the path can be read without opening the page. */
const STEP_HINT: Partial<Record<string, string>> = {
  [APP_ROUTES.suppliers]: "Add who you buy from",
  [APP_ROUTES.order]: "Ask them for goods",
  [APP_ROUTES.orderReceive]: "Count what arrived",
  [APP_ROUTES.purchasingAddSupplies]: "See what you still owe",
};

export function BuyingFlowNav({
  items,
  activeIndex,
  badgeByHref,
  onDismiss,
}: {
  items: readonly FlowItem[];
  activeIndex: number;
  badgeByHref?: Readonly<Record<string, number>>;
  onDismiss?: () => void;
}) {
  const onAStep = activeIndex >= 0;

  return (
    <div className="px-1 py-1">
      <header className="mb-2 flex items-baseline justify-between gap-2 px-2">
        <h2 className="text-[13px] font-medium text-[var(--order-ink,#121A16)]">
          In this order
        </h2>
        {onAStep ? (
          <span className="text-[11px] tabular-nums text-muted-foreground">
            {activeIndex + 1} of {items.length}
          </span>
        ) : null}
      </header>

      <ol className="relative m-0 list-none p-0">
        {items.length > 1 ? (
          <span
            className="pointer-events-none absolute bottom-5 left-[22px] top-5 w-px -translate-x-1/2 bg-[color-mix(in_srgb,var(--order-ink,#121A16)_14%,transparent)]"
            aria-hidden
          />
        ) : null}
        {items.map((item, index) => {
          const done = onAStep && index < activeIndex;
          const current = index === activeIndex;
          const hint = STEP_HINT[item.href];
          const badge = badgeByHref?.[item.href] ?? 0;

          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "relative z-10 flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left outline-none",
                  "focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#1D4B3B)]/30",
                  current
                    ? "bg-white text-[var(--order-ink,#121A16)]"
                    : "text-[color-mix(in_srgb,var(--order-ink,#121A16)_72%,transparent)] hover:bg-white/80",
                )}
              >
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-medium",
                    done
                      ? "bg-[var(--pos-primary,#1D4B3B)] text-white"
                      : current
                        ? "bg-[var(--order-ink,#121A16)] text-white"
                        : "border border-[color-mix(in_srgb,var(--order-ink,#121A16)_18%,transparent)] bg-[var(--op-surface,#fcfaf5)] text-muted-foreground",
                  )}
                  aria-hidden
                >
                  {done ? (
                    <Check className="size-3.5" strokeWidth={2.5} />
                  ) : (
                    index + 1
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span
                      className={cn(
                        "block truncate text-[13px] leading-tight",
                        current ? "font-semibold" : "font-medium",
                      )}
                    >
                      {item.label}
                    </span>
                    {badge > 0 ? (
                      <span className="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-[var(--order-ink,#121A16)] px-1 text-[10px] font-bold leading-none text-white">
                        {badge > 9 ? "9+" : badge}
                      </span>
                    ) : null}
                  </span>
                  {hint ? (
                    <span
                      className={cn(
                        "mt-0.5 block truncate text-[11px] font-normal leading-tight",
                        current
                          ? "text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]"
                          : "text-muted-foreground",
                      )}
                    >
                      {hint}
                    </span>
                  ) : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>

      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          className="mt-1 px-2 text-[11px] text-muted-foreground outline-none hover:text-[var(--order-ink,#121A16)] focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#1D4B3B)]/30"
        >
          Hide these steps
        </button>
      ) : null}
    </div>
  );
}
