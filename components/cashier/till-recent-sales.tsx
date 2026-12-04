"use client";

import { History } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { RecentTicksRail } from "@/components/business-hub/recent-ticks-rail";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useBusinessHubRealtime } from "@/hooks/use-business-hub-realtime";
import {
  ApiRequestError,
  fetchTillRecentSales,
  withSuppressedHttpErrorToasts,
} from "@/lib/api";
import type { RecentTick } from "@/lib/business-hub/ticks-from-transactions";
import {
  TILL_RECENT_SALES_COUNT,
  tillRecentTicks,
} from "@/lib/till-recent-sales";
import { cn } from "@/lib/utils";

/** How long the newest sale stays highlighted after a live update. */
const JUST_UPDATED_MS = 1600;

type LoadError = "off" | "failed" | null;

/**
 * Till pill that opens the latest five sales at this branch, kept current over
 * the POS realtime channel while open. Shown only when the business allows it
 * (`inventory.checkout.allowCashierRecentSales`, on by default) or the user can
 * already read sales intelligence; the server enforces the same rule.
 */
export function TillRecentSalesButton({
  branchId,
  currency,
  className,
}: {
  branchId: string;
  currency?: string | null;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [ticks, setTicks] = useState<RecentTick[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<LoadError>(null);
  const [justUpdated, setJustUpdated] = useState(false);
  const loadGen = useRef(0);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const branch = branchId.trim();

  const load = useCallback(
    async (live = false) => {
      const gen = ++loadGen.current;
      if (!live) setLoading(true);
      try {
        const rows = await withSuppressedHttpErrorToasts(() =>
          fetchTillRecentSales(branch || undefined),
        );
        if (gen !== loadGen.current) return;
        setTicks(tillRecentTicks(Array.isArray(rows) ? rows : []));
        setError(null);
        if (live) {
          setJustUpdated(true);
          if (flashTimer.current) clearTimeout(flashTimer.current);
          flashTimer.current = setTimeout(
            () => setJustUpdated(false),
            JUST_UPDATED_MS,
          );
        }
      } catch (e) {
        if (gen !== loadGen.current) return;
        // Keep the last good list on a live refresh that fails (flaky network).
        if (e instanceof ApiRequestError && e.status === 403) {
          setError("off");
          setTicks([]);
        } else if (!live) {
          setError("failed");
        }
      } finally {
        if (gen === loadGen.current) setLoading(false);
      }
    },
    [branch],
  );

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  useEffect(
    () => () => {
      if (flashTimer.current) clearTimeout(flashTimer.current);
    },
    [],
  );

  useBusinessHubRealtime({
    branchId: branch,
    enabled: open,
    onInvalidate: () => void load(true),
  });

  const subtitle =
    error === "off"
      ? "Turned off by an admin"
      : error === "failed"
        ? "Couldn’t load — check the connection"
        : loading && ticks.length === 0
          ? "Loading…"
          : `Last ${TILL_RECENT_SALES_COUNT} sales at this branch · live`;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-none border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_12%,transparent)] px-2 text-[11px] font-medium opacity-90",
          "transition-[opacity,background-color] hover:bg-[color-mix(in_srgb,var(--pos-ink,#1c1915)_5%,transparent)] hover:opacity-100",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f766e]/40",
          className,
        )}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <History className="size-3.5" aria-hidden />
        <span>Recent sales</span>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          side="right"
          className="gap-0 p-0"
          overlayClassName="supports-[backdrop-filter]:backdrop-blur-0"
        >
          <DialogTitle className="sr-only">Recent sales</DialogTitle>
          <DialogDescription className="sr-only">
            The latest {TILL_RECENT_SALES_COUNT} sales at this branch, updated
            as new sales come in.
          </DialogDescription>
          <RecentTicksRail
            ticks={ticks}
            currency={currency}
            justUpdated={justUpdated}
            title="Recent sales"
            subtitle={subtitle}
            fillViewport={false}
            showShiftsLink={false}
            className="h-full min-h-0 border-0"
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
