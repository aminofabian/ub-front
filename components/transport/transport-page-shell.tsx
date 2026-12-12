"use client";

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import {
  DASHBOARD_MAX,
  DASHBOARD_SECTION_SURFACE,
  DashboardPageHero,
  dashboardHintClass,
} from "@/components/dashboard-page-ui";
import { TransportSetupCard } from "@/components/transport/transport-setup-card";
import { cn } from "@/lib/utils";

/**
 * The shape of a transport screen whose records do not exist yet. It says what the page will do
 * and what has to be set up first, and never shows a zero dressed up as a number
 * (docs/scopes/TRANSPORT_MILESTONES.md, milestone M1).
 */
export function TransportPageShell({
  icon,
  title,
  description,
  bullets,
  footNote,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description: ReactNode;
  /** What this screen will show once the fleet exists. Plain sentences, no promises about dates. */
  bullets: readonly string[];
  footNote?: string;
  children?: ReactNode;
}) {
  return (
    <div className={DASHBOARD_MAX}>
      <DashboardPageHero icon={icon} title={title} description={description} />
      <div className="mt-3 grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className={DASHBOARD_SECTION_SURFACE}>
          <h2 className="text-[13px] font-semibold tracking-[-0.01em]">What this page will show</h2>
          <ul className="mt-2 space-y-1.5">
            {bullets.map((line) => (
              <li key={line} className="flex gap-2 text-sm leading-relaxed">
                <span aria-hidden className="mt-[7px] size-1 shrink-0 rounded-full bg-current opacity-40" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
          {footNote ? (
            <p className={cn("mt-3", dashboardHintClass())}>{footNote}</p>
          ) : null}
          {children}
        </section>
        <TransportSetupCard />
      </div>
    </div>
  );
}
