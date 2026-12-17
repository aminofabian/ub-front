import type { Metadata } from "next";

import { SupplierBatchPulseDemo } from "@/components/inventory/supplier-batch-pulse-demo";

export const metadata: Metadata = {
  title: "Batch pulse · Kiosk design preview",
  description:
    "A preview of Kiosk's supplier pulse: every supplier's last ten stock batches on one colour-coded board.",
  robots: { index: false, follow: false },
};

export default function BatchPulsePreviewPage() {
  return <SupplierBatchPulseDemo />;
}
