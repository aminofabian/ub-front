"use client";

import { useCallback, useEffect, useState } from "react";

import { formatAgo } from "@/app/super-admin/(console)/businesses/_components/tenant-filters";
import { SaShopPanel } from "@/components/super-admin/sa-tenant-shop-frame";
import {
  type SaBusinessPrinters,
  type SaTillPrinterOutcome,
  fetchSaBusinessPrinters,
} from "@/lib/super-admin-api";
import { cn } from "@/lib/utils";

const OUTCOME_LABEL: Record<SaTillPrinterOutcome, string> = {
  printed: "Printed",
  failed: "Print failed",
  bridge_down: "Print Bridge not running",
  no_printer: "No printer on this till",
  configured: "Printer chosen, not printed yet",
};

const CONNECTION_LABEL = {
  system: "USB / system printer",
  network: "Network printer",
  none: "None",
} as const;

const RULE = { borderColor: "var(--sa-shop-rule, #e6e8ec)" };

function when(iso: string | null | undefined, now: number) {
  const ms = iso ? Date.parse(iso) : null;
  return {
    text: formatAgo(ms, now),
    title: ms != null && !Number.isNaN(ms) ? new Date(ms).toLocaleString("en-KE") : undefined,
  };
}

/**
 * Super-admin → business → Receipt printers (ADR 0065): what each web till
 * last reported about its printer, and each connected Kiosk Desktop install.
 */
export function SaTenantPrintersPanel({ businessId }: { businessId: string }) {
  const [data, setData] = useState<SaBusinessPrinters | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await fetchSaBusinessPrinters(businessId));
    } catch (e) {
      setData(null);
      setError(e instanceof Error ? e.message : "Could not load printers.");
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    void load();
  }, [load]);

  const now = Date.now();
  const tills = data?.tills ?? [];
  const desktops = data?.desktopInstalls ?? [];

  return (
    <SaShopPanel
      title="Receipt printers"
      description="Web tills report after each print or when a printer is chosen. Desktop installs report once a day. Shown from when this tracking started, so an older setup appears after its next print."
    >
      {error ? (
        <p className="px-4 py-4 text-sm text-[#A55237] sm:px-5">{error}</p>
      ) : loading && data === null ? (
        <p className="px-4 py-4 text-sm text-[#5b6470] sm:px-5">Loading printers…</p>
      ) : tills.length === 0 && desktops.length === 0 ? (
        <p className="px-4 py-4 text-sm text-[#5b6470] sm:px-5">
          No till has reported a printer yet.
        </p>
      ) : (
        <div className="overflow-x-auto">
          {tills.length > 0 ? (
            <table className="w-full min-w-[40rem] text-left text-[12.5px]">
              <thead className="text-[11px] text-[#5b6470]">
                <tr>
                  <th className="px-4 py-2 font-semibold sm:px-5">Web till</th>
                  <th className="px-2 py-2 font-semibold">Printer</th>
                  <th className="px-2 py-2 font-semibold">Last result</th>
                  <th className="px-2 py-2 text-right font-semibold">Last printed</th>
                  <th className="px-4 py-2 text-right font-semibold sm:px-5">Reported</th>
                </tr>
              </thead>
              <tbody>
                {tills.map((t) => {
                  const failing = t.lastOutcome === "failed" || t.lastOutcome === "bridge_down";
                  const printed = when(t.lastPrintedAt, now);
                  const reported = when(t.reportedAt, now);
                  return (
                    <tr key={t.deviceKey} className="border-t align-top" style={RULE}>
                      <td className="max-w-[12rem] px-4 py-2 sm:px-5">
                        <p className="truncate text-[#15231f]">{t.branchName ?? "No branch"}</p>
                        <p className="truncate text-[11px] text-[#5b6470]">
                          {t.lastUserName ?? "Unknown user"} ·{" "}
                          <span className="font-mono" title={t.deviceKey}>
                            {t.deviceKey.slice(0, 8)}
                          </span>
                        </p>
                      </td>
                      <td className="max-w-[12rem] px-2 py-2">
                        <p className="truncate text-[#15231f]">
                          {t.printerName ?? CONNECTION_LABEL[t.connection] ?? t.connection}
                        </p>
                        <p className="truncate text-[11px] text-[#5b6470]">
                          {t.printerName ? CONNECTION_LABEL[t.connection] : null}
                          {t.bridgeVersion
                            ? `${t.printerName ? " · " : ""}Bridge ${t.bridgeVersion}${
                                t.bridgePlatform ? ` (${t.bridgePlatform})` : ""
                              }`
                            : null}
                        </p>
                      </td>
                      <td className="max-w-[14rem] px-2 py-2">
                        <p className={cn(failing ? "font-semibold text-[#A55237]" : "text-[#15231f]")}>
                          {OUTCOME_LABEL[t.lastOutcome] ?? t.lastOutcome}
                        </p>
                        {t.lastFailure ? (
                          <p className="truncate text-[11px] text-[#5b6470]" title={t.lastFailure}>
                            {t.lastFailure}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums text-[#5b6470]" title={printed.title}>
                        {t.lastPrintedAt ? printed.text : "Never"}
                      </td>
                      <td
                        className="px-4 py-2 text-right tabular-nums text-[#5b6470] sm:px-5"
                        title={reported.title}
                      >
                        {reported.text}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : null}

          {desktops.length > 0 ? (
            <table
              className={cn(
                "w-full min-w-[40rem] text-left text-[12.5px]",
                tills.length > 0 && "border-t-4",
              )}
              style={RULE}
            >
              <thead className="text-[11px] text-[#5b6470]">
                <tr>
                  <th className="px-4 py-2 font-semibold sm:px-5">Desktop install</th>
                  <th className="px-2 py-2 font-semibold">Printer</th>
                  <th className="px-4 py-2 text-right font-semibold sm:px-5">Last check-in</th>
                </tr>
              </thead>
              <tbody>
                {desktops.map((d) => {
                  const seen = when(d.lastSeenAt, now);
                  const printer =
                    d.printerMode == null
                      ? "Not reported (older app version)"
                      : d.printerMode === "none" || !d.printerConfigured
                        ? "No printer set up"
                        : CONNECTION_LABEL[d.printerMode];
                  return (
                    <tr key={d.installId} className="border-t" style={RULE}>
                      <td className="max-w-[14rem] px-4 py-2 sm:px-5">
                        <p className="truncate text-[#15231f]">{d.businessName}</p>
                        <p className="truncate text-[11px] text-[#5b6470]">
                          {[d.platform, d.appVersion && `v${d.appVersion}`].filter(Boolean).join(" · ") ||
                            "—"}
                        </p>
                      </td>
                      <td className="px-2 py-2 text-[#15231f]">{printer}</td>
                      <td
                        className="px-4 py-2 text-right tabular-nums text-[#5b6470] sm:px-5"
                        title={seen.title}
                      >
                        {seen.text}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : null}
        </div>
      )}
    </SaShopPanel>
  );
}
