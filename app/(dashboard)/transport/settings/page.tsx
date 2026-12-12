"use client";

import { Settings2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import {
  DASHBOARD_MAX,
  DASHBOARD_SECTION_SURFACE,
  DashboardAccessDenied,
  DashboardFeedback,
  DashboardLoadError,
  DashboardLoading,
  DashboardPageHero,
  dashboardHintClass,
  dashboardInputClass,
  dashboardLabelClass,
  dashboardSelectClass,
} from "@/components/dashboard-page-ui";
import { useDashboard } from "@/components/dashboard-provider";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";
import {
  fetchTransportSettings,
  saveTransportSettings,
  TRANSPORT_CATEGORY_OPTIONS,
  type TransportSettingsRecord,
} from "@/lib/transport-api";
import { cn } from "@/lib/utils";

/** Minutes after midnight to "HH:mm" for the time input, and back. */
function minutesToTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function timeToMinutes(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * How this transport business runs (milestone M1). Only the settings whose feature exists are
 * shown: a switch that does nothing is a lie the owner finds later. Targets ship with trips,
 * dispatch blocking with vehicle documents.
 */
export default function TransportSettingsPage() {
  const { me, loading } = useDashboard();
  const canRead =
    hasPermission(me?.permissions, Permission.TransportSettingsManage) ||
    hasPermission(me?.permissions, Permission.TransportFleetRead);
  const canSave = hasPermission(me?.permissions, Permission.TransportSettingsManage);

  const [record, setRecord] = useState<TransportSettingsRecord | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setRecord(await fetchTransportSettings());
    } catch {
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => {
    if (canRead) void load();
  }, [canRead, load]);

  if (loading) {
    return <DashboardLoading />;
  }
  if (!canRead) {
    return (
      <DashboardAccessDenied
        title="Transport settings are not available to you"
        description="Ask the owner or a manager to change how transport runs."
        backHref={APP_ROUTES.overview}
        backLabel="Back to today"
      />
    );
  }
  if (loadFailed) {
    return (
      <DashboardLoadError
        title="Could not load transport settings"
        message="Check the connection and try again."
        onRetry={() => void load()}
      />
    );
  }
  if (!record) {
    return <DashboardLoading label="Loading transport settings…" />;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!record || !canSave) return;
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const next = await saveTransportSettings({
        dayStartsAtMinute: record.dayStartsAtMinute,
        collectionsRequireVerification: record.collectionsRequireVerification,
        documentWarningDays: record.documentWarningDays,
        defaultTransportCategory: record.defaultTransportCategory ?? "",
      });
      setRecord(next);
      setSaved(true);
    } catch {
      setError("Could not save. Check the values and try again.");
    } finally {
      setSaving(false);
    }
  }

  const disabled = !canSave || saving;

  return (
    <div className={DASHBOARD_MAX}>
      <DashboardPageHero
        icon={Settings2}
        title="Transport settings"
        description="When your service day starts, what your crews run, and how a handover is checked."
      />

      <form onSubmit={submit} className={cn(DASHBOARD_SECTION_SURFACE, "mt-3 p-3")}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className={dashboardLabelClass()}>What you run</span>
            <select
              className={cn(dashboardSelectClass(disabled), "mt-1")}
              value={record.defaultTransportCategory ?? ""}
              disabled={disabled}
              onChange={(e) =>
                setRecord({
                  ...record,
                  defaultTransportCategory:
                    e.target.value === ""
                      ? null
                      : (e.target.value as TransportSettingsRecord["defaultTransportCategory"]),
                })
              }
            >
              <option value="">Not chosen</option>
              {TRANSPORT_CATEGORY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <p className={cn("mt-1", dashboardHintClass())}>
              Picks the wording and which trip fields the screens show. It never changes how money is
              posted.
            </p>
          </label>

          <label className="block">
            <span className={dashboardLabelClass()}>The service day starts at</span>
            <input
              type="time"
              className={cn(dashboardInputClass(disabled), "mt-1")}
              value={minutesToTime(record.dayStartsAtMinute)}
              disabled={disabled}
              onChange={(e) => {
                const minutes = timeToMinutes(e.target.value);
                if (minutes != null) setRecord({ ...record, dayStartsAtMinute: minutes });
              }}
            />
            <p className={cn("mt-1", dashboardHintClass())}>
              A 23:40 departure belongs to the day that started here, not to the next one.
            </p>
          </label>

          <label className="block">
            <span className={dashboardLabelClass()}>Flag papers this many days early</span>
            <input
              type="number"
              min={1}
              max={365}
              className={cn(dashboardInputClass(disabled), "mt-1")}
              value={record.documentWarningDays}
              disabled={disabled}
              onChange={(e) =>
                setRecord({ ...record, documentWarningDays: Number(e.target.value || 30) })
              }
            />
            <p className={cn("mt-1", dashboardHintClass())}>
              A paper that expires today is still valid today; this only decides when the fleet starts
              warning you.
            </p>
          </label>
        </div>

        <label className="mt-3 flex items-start gap-2 rounded-[2px] border px-2 py-2">
          <input
            type="checkbox"
            className="mt-0.5 size-4"
            checked={record.collectionsRequireVerification}
            disabled={disabled}
            onChange={(e) =>
              setRecord({ ...record, collectionsRequireVerification: e.target.checked })
            }
          />
          <span>
            <span className="block text-sm font-medium">A second person verifies a handover</span>
            <span className={cn("block", dashboardHintClass())}>
              On: a crew&apos;s declaration is only money once a supervisor has counted it. Turn it off
              only if one person runs the fleet and also takes the fares.
            </span>
          </span>
        </label>

        <p className={cn("mt-3", dashboardHintClass())}>
          Crew targets and blocking a dispatch on an expired document are set here once trips can be
          dispatched.
        </p>

        {canSave ? (
          <div className="mt-3 flex items-center gap-2">
            <button
              type="submit"
              className="h-9 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-3 text-sm font-medium text-white disabled:opacity-60"
              disabled={saving}
            >
              {saving ? "Saving…" : "Save settings"}
            </button>
            {saved ? <DashboardFeedback kind="success" text="Saved." /> : null}
            {error ? <DashboardFeedback kind="error" text={error} /> : null}
          </div>
        ) : (
          <p className={cn("mt-3", dashboardHintClass())}>
            You can see these settings. Only an owner or a manager can change them.
          </p>
        )}
      </form>
    </div>
  );
}
