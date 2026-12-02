"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";

import { NewSupplyDrawer } from "@/app/(dashboard)/supplies/_components/new-supply-drawer";
import { useDashboard } from "@/components/dashboard-provider";
import { ReceivePathSwitcher } from "@/components/procurement/receive-path-switcher";
import { OrderPageLayout } from "../_components/order-page-layout";
import { OrderReceivePanel } from "../_components/order-receive-panel";
import { OrderReceiveStatsStrip } from "../_components/order-receive-stats-strip";

export function OrderReceivePageClient() {
  const searchParams = useSearchParams();
  const [walkInOpen, setWalkInOpen] = useState(
    () => searchParams.get("path") === "no-order",
  );
  const { me } = useDashboard();
  const isStockFloor =
    me?.role?.key?.trim().toLowerCase() === "stock_manager";

  return (
    <>
      <OrderPageLayout
        mobileScroll
        className="receive-desk"
        header={
          <div data-receive-chrome="">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 sm:px-1">
              <h1 className="text-[15px] font-semibold tracking-[-0.02em] text-[var(--order-ink,#121A16)]">
                Receive a delivery
              </h1>
              <p className="min-w-0 flex-1 text-[12px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_58%,transparent)]">
                Count goods that have physically arrived. This is when your
                stock goes up.
              </p>
              <ReceivePathSwitcher
                active={walkInOpen ? "walk-in" : "against-order"}
                onWalkIn={() => setWalkInOpen(true)}
              />
            </div>
            <OrderReceiveStatsStrip compact={isStockFloor} />
          </div>
        }
      >
        <OrderReceivePanel
          floorMode={isStockFloor}
          initialPurchaseOrderId={searchParams.get("po")}
        />
      </OrderPageLayout>

      <NewSupplyDrawer
        open={walkInOpen}
        onOpenChange={setWalkInOpen}
        onPosted={() => setWalkInOpen(false)}
      />
    </>
  );
}
