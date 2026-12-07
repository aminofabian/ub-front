import type { Metadata } from "next";
import { Suspense } from "react";

import { OrderPageLayout } from "../_components/order-page-layout";
import { BuyingHistoryClient } from "../_components/buying-history-client";

export const metadata: Metadata = {
  title: "History · Buying · Kiosk",
  description:
    "Purchase orders you placed and supplies you received, for today, this week, or the last few days.",
};

export default function BuyingHistoryPage() {
  return (
    <Suspense fallback={null}>
      <OrderPageLayout mobileScroll>
        <BuyingHistoryClient />
      </OrderPageLayout>
    </Suspense>
  );
}
