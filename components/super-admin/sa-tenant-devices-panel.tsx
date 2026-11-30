"use client";

import { useCallback, useEffect, useState } from "react";

import { formatAgo } from "@/app/super-admin/(console)/businesses/_components/tenant-filters";
import { SaShopPanel } from "@/components/super-admin/sa-tenant-shop-frame";
import {
  SA_DEVICE_KIND_LABEL,
  SA_DEVICE_KIND_ORDER,
  type SaTenantDevice,
  fetchSaTenantDevices,
} from "@/lib/super-admin-api";
import { cn } from "@/lib/utils";

const WINDOWS = [30, 90, 365] as const;

/**
 * Super-admin → business → Devices: which devices each of the tenant's users
 * signed in from, read from the browser/app agent stored on their sessions.
 */
export function SaTenantDevicesPanel({ businessId }: { businessId: string }) {
  const [days, setDays] = useState<(typeof WINDOWS)[number]>(30);
  const [rows, setRows] = useState<SaTenantDevice[] | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setRows(await fetchSaTenantDevices(businessId, days));
    } catch (e) {
      setRows(null);
      setError(e instanceof Error ? e.message : "Could not load devices.");
    } finally {
      setLoading(false);
    }
  }, [businessId, days]);

  useEffect(() => {
    void load();
  }, [load]);

  const now = Date.now();
  const totals = SA_DEVICE_KIND_ORDER.flatMap((kind) => {
    const users = new Set(
      (rows ?? []).filter((r) => r.kind === kind).map((r) => r.userId),
    );
    return users.size > 0 ? [`${SA_DEVICE_KIND_LABEL[kind]} ${users.size}`] : [];
  });

  return (
    <SaShopPanel
      title="Devices"
      description="What each user signed in from, by browser or app. iPads often show as a Mac computer. Includes support sessions opened from this console."
      headerRight={
        <div className="flex items-center gap-1" role="group" aria-label="Time window">
          {WINDOWS.map((w) => (
            <button
              key={w}
              type="button"
              aria-pressed={days === w}
              onClick={() => setDays(w)}
              className={cn(
                "h-7 rounded-[6px] px-2 text-[12px] tabular-nums transition-colors",
                days === w
                  ? "bg-[#15231f] text-white"
                  : "text-[#5b6470] hover:bg-[#15231f]/[0.06]",
              )}
            >
              {w} days
            </button>
          ))}
        </div>
      }
    >
      {error ? (
        <p className="px-4 py-4 text-sm text-[#A55237] sm:px-5">{error}</p>
      ) : loading && rows === null ? (
        <p className="px-4 py-4 text-sm text-[#5b6470] sm:px-5">Loading devices…</p>
      ) : !rows || rows.length === 0 ? (
        <p className="px-4 py-4 text-sm text-[#5b6470] sm:px-5">
          No sign-ins in the last {days} days.
        </p>
      ) : (
        <>
          <p className="border-b px-4 py-2.5 text-[12.5px] text-[#15231f] sm:px-5" style={{ borderColor: "var(--sa-shop-rule, #e6e8ec)" }}>
            <span className="text-[#5b6470]">Users by device: </span>
            {totals.join(" · ")}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-left text-[12.5px]">
              <thead className="text-[11px] text-[#5b6470]">
                <tr>
                  <th className="px-4 py-2 font-semibold sm:px-5">User</th>
                  <th className="px-2 py-2 font-semibold">Device</th>
                  <th className="px-2 py-2 font-semibold">System</th>
                  <th className="px-2 py-2 font-semibold">Browser</th>
                  <th className="px-2 py-2 text-right font-semibold">Sign-ins</th>
                  <th className="px-4 py-2 text-right font-semibold sm:px-5">Last seen</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const seen = row.lastSeenAt ? Date.parse(row.lastSeenAt) : null;
                  return (
                    <tr
                      key={`${row.userId}|${row.kind}|${row.os ?? ""}|${row.browser ?? ""}`}
                      className="border-t"
                      style={{ borderColor: "var(--sa-shop-rule, #e6e8ec)" }}
                    >
                      <td className="max-w-[14rem] truncate px-4 py-2 text-[#15231f] sm:px-5">
                        {row.userName ?? "Removed user"}
                      </td>
                      <td className="px-2 py-2">{SA_DEVICE_KIND_LABEL[row.kind] ?? row.kind}</td>
                      <td className="px-2 py-2 text-[#5b6470]">{row.os ?? "—"}</td>
                      <td className="px-2 py-2 text-[#5b6470]">{row.browser ?? "—"}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{row.sessionCount}</td>
                      <td
                        className="px-4 py-2 text-right tabular-nums text-[#5b6470] sm:px-5"
                        title={seen != null ? new Date(seen).toLocaleString("en-KE") : undefined}
                      >
                        {formatAgo(seen, now)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </SaShopPanel>
  );
}
