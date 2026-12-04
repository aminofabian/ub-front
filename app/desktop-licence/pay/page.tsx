import type { Metadata } from "next";
import { Suspense } from "react";

import { DesktopLicencePayPage } from "@/components/desktop-licence/desktop-licence-pay-page";

export const metadata: Metadata = {
  title: "Pay for your Kiosk desktop licence",
  robots: { index: false, follow: false },
};

export default function DesktopLicencePayRoute() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center px-4">
          <p className="text-sm text-muted-foreground">Opening your payment…</p>
        </div>
      }
    >
      <DesktopLicencePayPage />
    </Suspense>
  );
}
