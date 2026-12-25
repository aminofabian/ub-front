"use client";

import Link from "next/link";
import { ArrowUpRight, Pill, Stethoscope } from "lucide-react";
import { useEffect, useState } from "react";

import { APP_ROUTES } from "@/lib/config";
import type { CareTheme } from "@/lib/care-theme";
import {
  fetchMedicineCounts,
  type MedicineClassCounts,
} from "@/lib/pharmacy-api";
import { cn } from "@/lib/utils";

/**
 * The one health-specific line on the catalogue page. It is a real link into the
 * dispensary and real class counts, not a generic "pharmacy mode" banner.
 */
export function CareCatalogBand({ theme }: { theme: CareTheme }) {
  const [counts, setCounts] = useState<MedicineClassCounts | null>(null);
  const clinic = theme === "clinic";

  useEffect(() => {
    let live = true;
    setCounts(null);
    fetchMedicineCounts()
      .then((next) => {
        if (live) setCounts(next);
      })
      .catch(() => {
        // The band still names the care workspace if the summary is unavailable.
      });
    return () => {
      live = false;
    };
  }, [theme]);

  const href = clinic
    ? APP_ROUTES.clinic
    : `${APP_ROUTES.pharmacy}?tab=medicines`;

  return (
    <aside
      aria-label={clinic ? "Clinic dispensary" : "Pharmacy dispensary"}
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 rounded-none border-y px-2 py-2",
        "border-[color-mix(in_srgb,var(--catalog-primary,#1d4b3b)_16%,transparent)]",
        "bg-[color-mix(in_srgb,var(--catalog-primary,#1d4b3b)_5%,var(--catalog-shelf,#fcfaf5))]",
      )}
    >
      <span className="inline-flex shrink-0 items-center gap-2 font-serif text-[1.18rem] font-medium leading-none text-[var(--catalog-primary,#1d4b3b)]">
        <span
          className="grid size-7 place-items-center rounded-full border border-[color-mix(in_srgb,var(--catalog-primary,#1d4b3b)_24%,transparent)] bg-[var(--catalog-shelf,#fcfaf5)]"
          aria-hidden
        >
          {clinic ? (
            <Stethoscope className="size-3.5" strokeWidth={1.7} />
          ) : (
            <Pill className="size-3.5" strokeWidth={1.7} />
          )}
        </span>
        {clinic ? "Clinic" : "Dispensary"}
      </span>

      <p className="min-w-[12rem] flex-1 text-[12px] leading-relaxed text-[var(--op-muted)]">
        {clinic
          ? "Medicines and supplies used across the clinic."
          : "The medicines shelf, alongside the front shop."}
        {counts && counts.total > 0 ? (
          <span aria-live="polite" className="text-foreground/75">
            {" "}
            {counts.total.toLocaleString("en-KE")}{" "}
            {counts.total === 1 ? "medicine" : "medicines"}
            {counts.unclassified > 0
              ? ` · ${counts.unclassified.toLocaleString("en-KE")} need a class`
              : ""}
            {counts.prescriptionOnly > 0
              ? ` · ${counts.prescriptionOnly.toLocaleString("en-KE")} prescription only`
              : ""}
          </span>
        ) : null}
      </p>

      <Link
        href={href}
        className="inline-flex min-h-9 shrink-0 items-center gap-1 text-[12px] font-semibold text-[var(--catalog-primary,#1d4b3b)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--catalog-primary,#1d4b3b)]"
      >
        {clinic ? "Open the clinic" : "Open the dispensary"}
        <ArrowUpRight className="size-3.5" strokeWidth={1.8} aria-hidden />
      </Link>
    </aside>
  );
}
