"use client";

import Link from "next/link";

import { cn } from "@/lib/utils";

/**
 * The tab strip across a family of pages (Counts, Restock, How it's grouped) or a section's pages
 * (Setup, Online shop): one line, 44 px,
 * forest underline on the page you are on (DESIGN.md, operator shell). Only pages this person can
 * open are passed in; with fewer than two there is nothing to switch between, so nothing shows.
 */
export function NavTabStrip({
  label,
  tabs,
  activeHref,
}: {
  /** What the strip is, for screen readers ("Counts", "Setup"). */
  label: string;
  tabs: readonly { href: string; label: string }[];
  activeHref: string;
}) {
  if (tabs.length < 2) return null;
  return (
    <nav
      aria-label={label}
      className="-mt-1 mb-2 flex gap-0.5 overflow-x-auto border-b border-[var(--op-rule,var(--border))] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {tabs.map((tab) => {
        const active = tab.href === activeHref;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-11 flex-none items-center border-b-2 px-3 text-[13px] font-medium transition-colors duration-200",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--op-accent,#1D4B3B)]/35",
              active
                ? "border-[var(--op-accent,#1D4B3B)] text-[var(--op-ink,var(--foreground))]"
                : "border-transparent text-[var(--op-muted,var(--muted-foreground))] hover:text-[var(--op-ink,var(--foreground))]",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
