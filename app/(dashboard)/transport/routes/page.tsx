"use client";

import { Route } from "lucide-react";

import { DashboardAccessDenied, DashboardLoading } from "@/components/dashboard-page-ui";
import { useDashboard } from "@/components/dashboard-provider";
import { TransportPageShell } from "@/components/transport/transport-page-shell";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";

/** Routes and the fare matrix: stages in order, and what a passenger pays between them (M1 skeleton; records arrive in M3). */
export default function TransportRoutesPage() {
  const { me, loading } = useDashboard();
  const allowed = hasPermission(me?.permissions, Permission.TransportRoutesManage) ||
    hasPermission(me?.permissions, Permission.TransportFleetRead) ||
    hasPermission(me?.permissions, Permission.TransportTripsDispatch);

  if (loading) {
    return <DashboardLoading />;
  }
  if (!allowed) {
    return (
      <DashboardAccessDenied
        title="Routes are not available to you"
        description="Ask the owner or a manager for the routes permission."
        backHref={APP_ROUTES.overview}
        backLabel="Back to today"
      />
    );
  }

  return (
    <TransportPageShell
      icon={Route}
      title="Routes"
      description="Where your vehicles go, the stages they stop at, and the fares between them."
      bullets={[
        "A route from its first stage to its last, in the order passengers board and alight.",
        "The fare matrix: what a passenger pays from one stage to another, by date.",
        "A pair with no fare is refused by name — never sold at zero, never guessed.",
      ]}
      footNote="Routes and fares are not recorded yet. Adding a route is the second setup step."
    />
  );
}
