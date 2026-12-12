"use client";

import { ChartColumn } from "lucide-react";

import { DashboardAccessDenied, DashboardLoading } from "@/components/dashboard-page-ui";
import { useDashboard } from "@/components/dashboard-provider";
import { TransportPageShell } from "@/components/transport/transport-page-shell";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";

/** Fleet, route and crew reports, all derived from the rows behind them (M1 skeleton; reports arrive in M6). */
export default function TransportReportsPage() {
  const { me, loading } = useDashboard();
  const allowed = hasPermission(me?.permissions, Permission.TransportReportsRead) ||
    hasPermission(me?.permissions, Permission.TransportFleetRead);

  if (loading) {
    return <DashboardLoading />;
  }
  if (!allowed) {
    return (
      <DashboardAccessDenied
        title="Transport reports are not available to you"
        description="Ask the owner or a manager for the reports permission."
        backHref={APP_ROUTES.overview}
        backLabel="Back to today"
      />
    );
  }

  return (
    <TransportPageShell
      icon={ChartColumn}
      title="Reports"
      description="What each vehicle earned, what it cost, and what it handed over."
      bullets={[
        "Fleet profitability per vehicle: fares in, fuel and repairs out, per trip and per kilometre.",
        "Route performance: trips run, average takings, how often a departure left on time.",
        "Crew productivity and variance, grounded in the trips they worked.",
      ]}
      footNote="Reports are not built yet: there is nothing to report on until trips and collections exist."
    />
  );
}
