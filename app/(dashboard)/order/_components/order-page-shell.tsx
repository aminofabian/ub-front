"use client";

import { useSearchParams } from "next/navigation";

import { OrderBuilderIntro } from "./order-builder-intro";
import { TenantOrderWorkspace } from "./tenant-order-workspace";

/**
 * Client-side search-params reader for the order page.
 *
 * The page used to be an async server component that awaited `searchParams`,
 * which cannot be statically exported (`output: 'export'`, desktop SKU).
 * Reading the query client-side via `useSearchParams()` inside a Suspense
 * boundary is the documented pattern for static exports and behaves the same:
 * the workspace mounts with the URL's `ticket` / `o` / `sid` / `msid` / `r`
 * values when present, plus `edit` (a draft to keep editing) and `reorder`
 * (a past order to copy).
 */
export function OrderPageShell() {
  const sp = useSearchParams();
  const ticket = sp.get("ticket") ?? sp.get("o");

  return (
    <>
      <OrderBuilderIntro
        editing={Boolean(sp.get("edit"))}
        supplierReady={Boolean(sp.get("sid") || sp.get("msid"))}
      />
      <TenantOrderWorkspace
        initialTicket={ticket}
        initialSupplierId={sp.get("sid")}
        initialMarketplaceSupplierId={sp.get("msid")}
        initialRoundTo10={sp.get("r") === "10"}
        initialEditPoId={sp.get("edit")}
        initialReorderPoId={sp.get("reorder")}
        initialSlipOpen={sp.get("slip") === "1"}
      />
    </>
  );
}
