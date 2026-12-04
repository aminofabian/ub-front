"use client";

import { ReportDeliveryManager } from "@/components/reports/report-delivery-manager";
import { ReportDownloadButton } from "@/components/reports/report-download-button";
import { ReportSummaryPanel } from "@/components/reports/report-summary-panel";
import { HUB_BORDER, HUB_DIVIDE, HUB_MUTED, HUB_SECTION } from "@/lib/business-hub/constants";
import { toISODate } from "@/lib/analytics-date-range";
import { cn } from "@/lib/utils";

/**
 * The downloadable reports — sales by category, supplier spend, stock value — and their scheduled
 * delivery. Lives on Sales (it moved off Today, which links here). Sales figures follow the range
 * and branch the page is showing; stock value is always as of today.
 */
export function ReportsExportPanel({
  range,
  branchId,
  className,
}: {
  range: { from: string; to: string } | null;
  branchId?: string;
  className?: string;
}) {
  const salesInput = () => (range ? { from: range.from, to: range.to, branchId } : null);
  const supplierInput = () => (range ? { from: range.from, to: range.to } : null);
  const inventoryInput = () => {
    const today = toISODate(new Date());
    return { from: today, to: today, branchId };
  };

  const rows = [
    {
      key: "sales_by_category" as const,
      title: "Sales by category",
      detail: "Revenue & profit by category",
      input: salesInput,
      summary: true,
    },
    {
      key: "supplier_spend" as const,
      title: "Supplier spend",
      detail: "What you paid each supplier",
      input: supplierInput,
      summary: false,
    },
    {
      key: "inventory_valuation" as const,
      title: "Inventory valuation",
      detail: "Stock on hand at cost, today",
      input: inventoryInput,
      summary: true,
    },
  ];

  return (
    <section
      id="reports"
      className={cn("rounded-[2px] border bg-[var(--hub-paper,#FCFAF5)]", HUB_BORDER, className)}
    >
      <div className={cn("flex items-center justify-between gap-3 border-b px-3 py-2", HUB_BORDER)}>
        <h2 className={cn(HUB_SECTION)}>Reports</h2>
        <ReportDeliveryManager />
      </div>
      <div className={cn("divide-y bg-white", HUB_DIVIDE)}>
        {rows.map((row) => (
          <div key={row.key} className="flex items-center gap-2.5 px-3 py-2">
            <span className="size-1.5 shrink-0 rounded-full bg-[var(--hub-accent,#1D4B3B)]" />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold text-[var(--order-ink,#15231f)]">{row.title}</div>
              <div className={cn("text-[11px]", HUB_MUTED)}>{row.detail}</div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <ReportDownloadButton reportKey={row.key} input={row.input} />
              {row.summary ? <ReportSummaryPanel reportKey={row.key} input={row.input} /> : null}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
