"use client";

import Link from "next/link";
import { ArrowRight, CircleCheck, Circle } from "lucide-react";
import { useEffect, useState } from "react";

import { DASHBOARD_SECTION_SURFACE, dashboardHintClass } from "@/components/dashboard-page-ui";
import { APP_ROUTES } from "@/lib/config";
import {
  fetchTransportSetupStatus,
  type TransportSetupStatus,
} from "@/lib/transport-api";
import { cn } from "@/lib/utils";

/** Where each setup step is finished once its screen exists. */
const STEP_HREF: Record<string, string> = {
  fleet: APP_ROUTES.transportFleet,
  routes: APP_ROUTES.transportRoutes,
  fares: APP_ROUTES.transportRoutes,
  crew: APP_ROUTES.users,
};

/**
 * What stands between a transport tenant and its first trip. The list is the server's, in the
 * order the work is done; the first unfinished step is the one to act on. Renders nothing when
 * everything is done — a finished checklist is not news.
 */
export function TransportSetupCard({ className }: { className?: string }) {
  const [status, setStatus] = useState<TransportSetupStatus | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchTransportSetupStatus()
      .then((next) => {
        if (alive) setStatus(next);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (failed || !status || status.ready) {
    return null;
  }

  const firstOpen = status.steps.find((step) => !step.done) ?? status.steps[0];

  return (
    <section className={cn(DASHBOARD_SECTION_SURFACE, "p-3", className)}>
      <h2 className="text-[13px] font-semibold tracking-[-0.01em]">Set up your fleet</h2>
      <p className={cn("mt-0.5", dashboardHintClass())}>
        A day of trips needs a vehicle, a route, its fares and a crew.
      </p>
      <ol className="mt-2 space-y-1.5">
        {status.steps.map((step) => {
          const done = step.done;
          const current = !done && step.key === firstOpen?.key;
          return (
            <li
              key={step.key}
              className={cn(
                "flex items-start gap-2 rounded-[2px] border px-2 py-1.5 text-sm",
                current
                  ? "border-[color-mix(in_srgb,var(--op-ink,#121A16)_25%,transparent)] bg-[var(--op-surface,#FCFAF5)]"
                  : "border-transparent",
              )}
            >
              {done ? (
                <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
              ) : (
                <Circle className="mt-0.5 size-4 shrink-0 opacity-40" aria-hidden />
              )}
              <div className="min-w-0">
                <p className={cn("font-medium", done && "line-through opacity-60")}>{step.label}</p>
                <p className={cn("mt-0.5", dashboardHintClass())}>{step.detail}</p>
                {current ? (
                  <Link
                    href={STEP_HREF[step.key] ?? APP_ROUTES.transportFleet}
                    className="mt-1 inline-flex items-center gap-1 text-[13px] font-medium underline-offset-2 hover:underline"
                  >
                    Start here
                    <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
