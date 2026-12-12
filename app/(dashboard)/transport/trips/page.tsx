"use client";

import { CalendarClock } from "lucide-react";

import { DashboardAccessDenied, DashboardLoading } from "@/components/dashboard-page-ui";
import { useDashboard } from "@/components/dashboard-provider";
import { TransportPageShell } from "@/components/transport/transport-page-shell";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";

/** Today's trips, the crew on each, dispatch and the odometer (M1 skeleton; trips arrive in M4). */
export default function TransportTripsPage() {
  const { me, loading } = useDashboard();
  const allowed = hasPermission(me?.permissions, Permission.TransportTripsDispatch) ||
    hasPermission(me?.permissions, Permission.TransportFleetRead) ||
    hasPermission(me?.permissions, Permission.TransportCollectionsDeclare);

  if (loading) {
    return <DashboardLoading />;
  }
  if (!allowed) {
    return (
      <DashboardAccessDenied
        title="Trips are not available to you"
        description="Ask the owner, a manager or a dispatcher for the trips permission."
        backHref={APP_ROUTES.overview}
        backLabel="Back to today"
      />
    );
  }

  return (
    <TransportPageShell
      icon={CalendarClock}
      title="Trips"
      description="The day's departures: which vehicle, which crew, and where each trip has got to."
      bullets={[
        "Every trip by status — planned, assigned, departed, completed, reconciled, closed.",
        "A vehicle and a crew assigned to one trip only, checked in the same instant, with the clash named.",
        "Odometer out and in, so a day's distance is a fact rather than a guess.",
      ]}
      footNote="Trips are not recorded yet. They need a vehicle and a route first."
    />
  );
}
