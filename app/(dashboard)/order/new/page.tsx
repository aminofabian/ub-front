import type { Metadata } from "next";
import { Suspense } from "react";

import { OrderPageLayout } from "../_components/order-page-layout";
import { OrderPageShell } from "../_components/order-page-shell";
import { OrderStatsStrip } from "../_components/order-stats-strip";

export const metadata: Metadata = {
  title: "New purchase order · Buying · Kiosk",
  description:
    "Pick a supplier, choose what you need and send the purchase order. Stock goes up only when you receive the delivery.",
};

export default function NewPurchaseOrderPage() {
  return (
    <Suspense fallback={null}>
      <OrderPageLayout
        mobileScroll
        hideHubOnPhone
        hubEnd={<OrderStatsStrip />}
      >
        <OrderPageShell />
      </OrderPageLayout>
    </Suspense>
  );
}
