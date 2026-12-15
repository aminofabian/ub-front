"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { APP_ROUTES } from "@/lib/config";

/** One thin line above the builder: where you are, what this does, the way back. */
export function OrderBuilderIntro({
  editing = false,
  supplierReady = false,
}: {
  editing?: boolean;
  /** The order page already chose the supplier, so this screen starts on products. */
  supplierReady?: boolean;
}) {
  const guidance = editing
    ? "Change this draft, then send it."
    : supplierReady
      ? "Add what you need, then send it."
      : "Pick a supplier, add what you need, then send it.";

  return (
    <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-1.5 sm:px-1">
      <Link
        href={APP_ROUTES.order}
        className="inline-flex min-h-8 items-center gap-1 text-[12px] font-semibold text-[var(--pos-primary,#1D4B3B)] hover:underline"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        Purchase orders
      </Link>
      <h1 className="text-[15px] font-semibold tracking-[-0.02em] text-[var(--order-ink,#121A16)]">
        {editing ? "Edit draft order" : "New purchase order"}
      </h1>
      <p className="min-w-0 text-[12px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_58%,transparent)]">
        {guidance}
      </p>
    </div>
  );
}
