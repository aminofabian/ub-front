"use client";

import { Wallet } from "lucide-react";

import { DashboardAccessDenied, DashboardLoading } from "@/components/dashboard-page-ui";
import { useDashboard } from "@/components/dashboard-provider";
import { TransportPageShell } from "@/components/transport/transport-page-shell";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";

/** Declared and verified daily collections, handovers and variance (M1 skeleton; money arrives in M5). */
export default function TransportCollectionsPage() {
  const { me, loading } = useDashboard();
  const allowed = hasPermission(me?.permissions, Permission.TransportCollectionsDeclare) ||
    hasPermission(me?.permissions, Permission.TransportFleetRead) ||
    hasPermission(me?.permissions, Permission.TransportCollectionsVerify);

  if (loading) {
    return <DashboardLoading />;
  }
  if (!allowed) {
    return (
      <DashboardAccessDenied
        title="Collections are not available to you"
        description="Ask the owner or a manager for the collections permission."
        backHref={APP_ROUTES.overview}
        backLabel="Back to today"
      />
    );
  }

  return (
    <TransportPageShell
      icon={Wallet}
      title="Collections"
      description="What each trip or day took, who counted it, and what was handed over."
      bullets={[
        "One number per trip — cash, M-Pesa, and why if either is zero.",
        "A supervisor verifies what a crew declares; only then is it money.",
        "A short handover is owed by the crew member, never a silent adjustment.",
        "A verified collection is never edited: it is reversed and re-keyed, with the reason.",
      ]}
      footNote="Collections are not recorded yet. They come after trips can run."
    />
  );
}
