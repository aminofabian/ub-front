import type { Metadata } from "next";

import { RestockBriefDemo } from "@/components/inventory/restock-brief-demo";

export const metadata: Metadata = {
  title: "Restock brief · Kiosk design preview",
  description:
    "A preview of Kiosk's restock brief: today's restock cost split by supplier, with its daily WhatsApp PDF.",
  robots: { index: false, follow: false },
};

export default function RestockBriefPreviewPage() {
  return <RestockBriefDemo />;
}
