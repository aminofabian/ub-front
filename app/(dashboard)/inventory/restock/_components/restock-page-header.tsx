"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ArrowLeft, ClipboardList, PackageX, RefreshCw } from "lucide-react";

import { DashboardQuickLinks } from "@/components/dashboard-page-ui";
import { ActiveScopeSubtitle } from "@/components/active-scope-subtitle";
import { Button } from "@/components/ui/button";
import { APP_ROUTES } from "@/lib/config";
import type { MeResponse } from "@/lib/api";
import { inventoryQuickLinksForUser } from "@/lib/inventory-access";
import { cn } from "@/lib/utils";

export function RestockPageHeader({
  me,
  canShowQuickLinks,
  loading,
  onRefresh,
}: {
  me: MeResponse | null | undefined;
  canShowQuickLinks: boolean;
  loading: boolean;
  onRefresh: () => void;
}) {
  const quickLinks = useMemo(
    () =>
      inventoryQuickLinksForUser(me).filter(
        (link) => link.href !== APP_ROUTES.inventoryRestock,
      ),
    [me],
  );

  return (
    <header className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-2.5 py-1 sm:px-3">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-none border border-[var(--pos-primary,#0f766e)] bg-white text-[var(--pos-primary,#0f766e)]">
          <PackageX className="size-3.5" aria-hidden />
        </span>
        <h1 className="min-w-0 flex-1 truncate font-heading text-[15px] font-semibold tracking-[-0.02em] text-[var(--order-ink,#15231f)]">
          Count corrections
        </h1>
        <Button
          asChild
          variant="outline"
          size="sm"
          className="h-8 shrink-0 gap-1 rounded-none px-2.5 text-[11px] font-medium"
        >
          <Link href={APP_ROUTES.inventoryRestock}>
            <ArrowLeft className="size-3" aria-hidden />
            Restock brief
          </Link>
        </Button>
        <Button
          asChild
          variant="outline"
          size="sm"
          className="h-8 shrink-0 gap-1 rounded-none px-2.5 text-[11px] font-medium"
        >
          <Link href={APP_ROUTES.inventoryOrderRun}>
            <ClipboardList className="size-3" aria-hidden />
            Order run
          </Link>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 shrink-0 gap-1 rounded-none px-2.5 text-[11px] font-medium"
          disabled={loading}
          onClick={onRefresh}
          aria-label="Refresh out-of-stock list"
        >
          <RefreshCw
            className={cn("size-3", loading && "animate-spin")}
            aria-hidden
          />
          Refresh
        </Button>
      </div>
      <ActiveScopeSubtitle className="text-[11px] tracking-[-0.02em]" />
      <p className="w-full text-[11px] leading-snug text-[color-mix(in_srgb,var(--order-ink,#15231f)_62%,transparent)]">
        Use this page when the shelf count is wrong. Saving here corrects the
        count only: no supplier, no bill. Buying stock? The{" "}
        <Link
          href={APP_ROUTES.inventoryRestock}
          className="font-semibold text-[var(--pos-primary,#0f766e)] underline underline-offset-2"
        >
          restock brief
        </Link>{" "}
        has the daily list and supplier totals. For goods a supplier delivered,
        use{" "}
        <Link
          href={APP_ROUTES.orderReceive}
          className="font-semibold text-[var(--pos-primary,#0f766e)] underline underline-offset-2"
        >
          Receive delivery
        </Link>{" "}
        so the cost and the bill are recorded.
      </p>

      {canShowQuickLinks && quickLinks.length > 0 ? (
        <DashboardQuickLinks compact links={quickLinks} />
      ) : null}
    </header>
  );
}
