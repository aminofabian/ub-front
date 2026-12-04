"use client";

import { CheckCircle2 } from "lucide-react";

import { HUB_SURFACE } from "@/lib/business-hub/constants";
import { cn } from "@/lib/utils";

export function HubAllClear() {
  return (
    <section
      className={cn(
        HUB_SURFACE,
        "flex items-center gap-2 rounded-[2px] px-3 py-2 text-[13px] text-[var(--hub-ink,#14211C)]",
      )}
    >
      <CheckCircle2
        className="size-4 shrink-0 text-[var(--hub-accent,#0F4A38)]"
        aria-hidden
      />
      <span>Nothing needs you right now.</span>
    </section>
  );
}
