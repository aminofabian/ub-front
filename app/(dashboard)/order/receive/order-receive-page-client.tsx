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
          <div data-receive-chrome="">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 sm:px-1">
              <h1 className="text-[15px] font-semibold tracking-[-0.02em] text-[var(--order-ink,#121A16)]">
                Receive a delivery
              </h1>
              <p className="min-w-0 flex-1 text-[12px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_58%,transparent)]">
                Count goods that have physically arrived. This is when your
                stock goes up.
              </p>
              {canRecordNoOrder ? (
                <ReceivePathSwitcher
                  active={walkInOpen ? "walk-in" : "against-order"}
                  onWalkIn={() => setWalkInOpen(true)}
                />
              ) : null}
            </div>
            <OrderReceiveStatsStrip compact={isStockFloor} />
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
