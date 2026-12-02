import type { Metadata } from "next";
import { Suspense } from "react";

import { OrderReceivePageClient } from "./order-receive-page-client";

export const metadata: Metadata = {
  title: "Receive a delivery · Buying · Kiosk",
  description:
    "Count goods that arrived, against a purchase order or with no order. Stock goes up here.",
};

export default function OrderReceivePage() {
  return (
    <Suspense fallback={null}>
      <OrderReceivePageClient />
    </Suspense>
  );
}
