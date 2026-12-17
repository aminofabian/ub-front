import type { Metadata } from "next";

import { OrderRunDemo } from "@/components/inventory/order-run-demo";

export const metadata: Metadata = {
  title: "Order run · Kiosk design preview",
  description:
    "A preview of Kiosk's order run: suppliers with stock out or running low, grouped with one draft-order action each.",
  robots: { index: false, follow: false },
};

export default function OrderRunPreviewPage() {
  return <OrderRunDemo />;
}
