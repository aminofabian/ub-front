import type { Metadata } from "next";
import { Suspense } from "react";

import { OrderPageLayout } from "./_components/order-page-layout";
import { PurchaseOrdersPageClient } from "./_components/purchase-orders-page-client";

export const metadata: Metadata = {
  title: "Purchase orders · Buying · Kiosk",
  description:
    "Pick a supplier, link the products you buy from them, then create an order or add supplies that already arrived.",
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
