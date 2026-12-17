import type { Metadata } from "next";

import { RestockDigestDemo } from "@/components/inventory/restock-digest-demo";

export const metadata: Metadata = {
  title: "Restock digest · Kiosk design preview",
  description:
    "A preview of Kiosk's nightly restock digest: suppliers, pack-aware quantities and an order slip for one run.",
  robots: { index: false, follow: false },
};

export default function RestockDigestPreviewPage() {
  return <RestockDigestDemo />;
}
