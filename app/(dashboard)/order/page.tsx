import type { Metadata } from "next";
import { Suspense } from "react";

import { OrderPageLayout } from "./_components/order-page-layout";
import { PurchaseOrdersPageClient } from "./_components/purchase-orders-page-client";

export const metadata: Metadata = {
  title: "Purchase orders · Buying · Kiosk",
  description:
    "What you have asked suppliers to send, and what is still to come. Stock goes up when you receive the delivery.",
};

export default function PurchaseOrdersPage() {
  return (
    <Suspense fallback={null}>
      <OrderPageLayout mobileScroll>
        <PurchaseOrdersPageClient />
      </OrderPageLayout>
    </Suspense>
  );
}
