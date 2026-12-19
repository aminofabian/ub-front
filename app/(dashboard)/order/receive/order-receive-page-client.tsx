"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { NewSupplyDrawer } from "@/app/(dashboard)/supplies/_components/new-supply-drawer";
import { useDashboard } from "@/components/dashboard-provider";
import { APP_ROUTES } from "@/lib/config";
import { ReceivePathSwitcher } from "@/components/procurement/receive-path-switcher";
import { OrderPageLayout } from "../_components/order-page-layout";
import { OrderReceivePanel } from "../_components/order-receive-panel";
import { OrderReceiveStatsStrip } from "../_components/order-receive-stats-strip";

export function OrderReceivePageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const wantsNoOrder = searchParams.get("path") === "no-order";
  const [walkInOpen, setWalkInOpen] = useState(wantsNoOrder);
  // A link to ?path=no-order while already on this page does not remount it;
  // open the drawer whenever the query newly asks for it.
  const [prevWantsNoOrder, setPrevWantsNoOrder] = useState(wantsNoOrder);
  if (wantsNoOrder !== prevWantsNoOrder) {
    setPrevWantsNoOrder(wantsNoOrder);
    if (wantsNoOrder) setWalkInOpen(true);
  }
  const { me, canPathBWrite, canViewSuppliers, canViewCategories } =
    useDashboard();
  const isStockFloor =
    me?.role?.key?.trim().toLowerCase() === "stock_manager";
  // Same gate as Deliveries & bills: posting a no-order delivery is a Path B write.
  const canRecordNoOrder = canPathBWrite && canViewSuppliers && canViewCategories;
  const dropNoOrderParam = () => {
    if (!wantsNoOrder) return;
    const params = new URLSearchParams(searchParams.toString());
    params.delete("path");
    const q = params.toString();
    router.replace(q ? `${APP_ROUTES.orderReceive}?${q}` : APP_ROUTES.orderReceive, {
      scroll: false,
    });
  };

  return (
    <>
      <OrderPageLayout
        mobileScroll
        className="receive-desk"
        header={
          <div data-receive-chrome="" className="pt-1">
            <section className="border border-[var(--op-rule)] bg-[var(--op-surface)]">
              <div className="grid gap-3 px-4 py-3.5 sm:px-5 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,32rem)] lg:items-center lg:gap-6 lg:py-4">
                <div className="min-w-0">
                  <h1 className="text-[30px] leading-none tracking-[-0.03em] text-[var(--op-ink)] sm:text-[36px]">
                    Receive a delivery
                  </h1>
                  <p className="mt-1.5 max-w-[62ch] text-[13px] leading-relaxed text-[var(--op-muted)]">
                    Count what actually arrived. Short deliveries are fine, and stock goes up only when you add it to stock.
                  </p>
                </div>
                {canRecordNoOrder ? (
                  <div className="min-w-0">
                    <p className="mb-1.5 text-[11px] font-semibold text-[var(--op-muted)]">
                      How goods arrived
                    </p>
                    <ReceivePathSwitcher
                      active={walkInOpen ? "walk-in" : "against-order"}
                      onWalkIn={() => setWalkInOpen(true)}
                    />
                  </div>
                ) : null}
              </div>
              <OrderReceiveStatsStrip compact={isStockFloor} />
            </section>
          </div>
        }
      >
        <OrderReceivePanel
          floorMode={isStockFloor}
          initialPurchaseOrderId={searchParams.get("po")}
          onNoOrderDelivery={
            canRecordNoOrder ? () => setWalkInOpen(true) : undefined
          }
        />
      </OrderPageLayout>

      {canRecordNoOrder ? (
        <NewSupplyDrawer
          open={walkInOpen}
          onOpenChange={(open) => {
            setWalkInOpen(open);
            // Drop ?path=no-order (keep ?po=) so the same link opens the drawer again later.
            if (!open) dropNoOrderParam();
          }}
          onPosted={() => {
            setWalkInOpen(false);
            dropNoOrderParam();
          }}
        />
      ) : null}
    </>
  );
}
