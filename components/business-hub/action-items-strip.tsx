"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { HubSectionLabel } from "@/components/business-hub/hub-section-label";
import { cn } from "@/lib/utils";

export type ActionItem = {
  id: string;
  label: string;
  detail?: string;
  href: string;
  tone?: "warning" | "info";
};

/**
 * Needs you: what the shop needs a person to look at, one hairline row per job. Attention is a
 * terracotta dot, never a filled warning card (DESIGN.md, operator shell); an informational row
 * keeps a forest dot.
 */
export function ActionItemsStrip({ items }: { items: ActionItem[] }) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section className="flex flex-col gap-1.5" aria-label="Needs you">
      <HubSectionLabel title="Needs you" meta={`${items.length} to look at`} />
      <ul
        className={cn(
          "m-0 grid list-none overflow-hidden rounded-[2px] border border-[var(--hub-rule,#E7E3D8)] bg-[var(--hub-paper,#FFFFFF)] p-0",
          // One job fills the row; two or more pair up from sm.
          items.length > 1 && "sm:grid-cols-2",
        )}
      >
        {items.map((item, index) => (
          <li
            key={item.id}
            className={cn(
              "border-[var(--hub-rule,#E7E3D8)]",
              index > 0 && "border-t",
              // Two columns from sm: the second row of a pair has no top rule of its own.
              items.length > 1 && index === 1 && "sm:border-t-0",
              items.length > 1 && index % 2 === 1 && "sm:border-l",
            )}
          >
            <Link
              href={item.href}
              className="group flex min-h-11 items-center gap-2.5 px-3 py-2 transition-colors duration-200 hover:bg-[color-mix(in_srgb,var(--hub-accent,#0F4A38)_4%,white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--hub-accent,#0F4A38)]/45"
            >
              <span
                aria-hidden
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  item.tone === "info"
                    ? "bg-[var(--hub-accent,#0F4A38)]"
                    : "bg-[var(--kiosk-highlight,#A55237)]",
                )}
              />
              <span className="min-w-0 flex-1">
                <span className="block text-[12.5px] font-semibold tracking-[-0.005em] text-[var(--hub-ink,#14211C)]">
                  {item.label}
                </span>
                {item.detail ? (
                  <span className="block truncate text-[11px] text-[var(--hub-muted,#5E6B65)]">
                    {item.detail}
                  </span>
                ) : null}
              </span>
              <ChevronRight
                className="size-4 shrink-0 text-[var(--hub-muted,#5E6B65)] transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:transform-none"
                strokeWidth={2}
                aria-hidden
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
