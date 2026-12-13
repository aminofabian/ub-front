"use client";

import Link from "next/link";

import { HubSectionLabel } from "@/components/business-hub/hub-section-label";
import { cn } from "@/lib/utils";

export type ActionItem = {
  id: string;
  /** Short job name. The count or amount lives in `figure`. */
  label: string;
  /** Count or money, shown on the right. Omitted when the row has no measure. */
  figure?: string;
  href: string;
  tone?: "warning" | "info";
};

/**
 * Needs you: one hairline row per job, built for the right rail. Attention is a
 * terracotta dot, never a filled warning card (DESIGN.md, operator shell).
 */
export function ActionItemsStrip({ items }: { items: ActionItem[] }) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section className="flex flex-col gap-1.5" aria-label="Needs you">
      <HubSectionLabel title="Needs you" meta={String(items.length)} />
      <ul className="m-0 list-none overflow-hidden rounded-[2px] border border-[var(--hub-rule,#E7E3D8)] bg-[var(--hub-paper,#FFFFFF)] p-0">
        {items.map((item, index) => (
          <li
            key={item.id}
            className={cn(
              "border-[var(--hub-rule,#E7E3D8)]",
              index > 0 && "border-t",
            )}
          >
            <Link
              href={item.href}
              className="group flex min-h-11 items-center gap-2.5 px-3 transition-colors duration-200 hover:bg-[color-mix(in_srgb,var(--hub-accent,#0F4A38)_4%,white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--hub-accent,#0F4A38)]/45"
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
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium tracking-[-0.005em] text-[var(--hub-ink,#14211C)]">
                {item.label}
              </span>
              {item.figure ? (
                <span className="shrink-0 text-[13px] font-semibold tabular-nums tracking-[-0.01em] text-[var(--hub-ink,#14211C)]">
                  {item.figure}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
