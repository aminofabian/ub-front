"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { APP_ROUTES } from "@/lib/config";

import { PurchaseOrdersWorkspace } from "./purchase-orders-workspace";

/** Query keys that belong to the order builder; old `/order?…` links keep working. */
const BUILDER_KEYS = ["ticket", "o", "sid", "msid", "r", "edit", "reorder", "slip"];

export function PurchaseOrdersPageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const forBuilder = BUILDER_KEYS.some((key) => searchParams.has(key));

  useEffect(() => {
    if (!forBuilder) return;
    router.replace(`${APP_ROUTES.orderNew}?${searchParams.toString()}`);
  }, [forBuilder, router, searchParams]);

  if (forBuilder) return null;
  return <PurchaseOrdersWorkspace />;
}
