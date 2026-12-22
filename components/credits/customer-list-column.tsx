"use client";

import { Search } from "lucide-react";

import {
  BoardFilterButton,
  CrmBar,
  WhiteCard,
} from "@/components/credits/customer-board-theme";
import { dashboardInputClass } from "@/components/dashboard-page-ui";
import {
  CRM_TOUCH_HIT,
  customerTableCheckboxClass,
} from "@/components/credits/customer-crm-ui";
import { customerPrimaryPhone } from "@/components/credits/customer-phone-flag";
import type { CustomerRecord } from "@/lib/api";
import { cn } from "@/lib/utils";

const salesMute = "text-[var(--op-muted)]";
const salesSurface =
  "min-w-0 rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)]";

type DateOption = { id: string; label: string };

type Props = {
  rows: CustomerRecord[];
  loading: boolean;
  focusedId: string | null;
  selectedIds: Set<string>;
  canSelect: boolean;
  search: string;
  onSearch: (v: string) => void;
  dateOptions: DateOption[];
  datePreset: string;
  onDatePreset: (id: string) => void;
  periodLabel: string;
  outstandingOnly: boolean;
  onOutstandingOnly: (v: boolean) => void;
  originFilter: "all" | "inferred" | "verified";
  onOriginFilter: (v: "all" | "inferred" | "verified") => void;
  onFocus: (id: string) => void;
  onToggleSelect: (id: string) => void;
  formatKes: (n: number | string) => string;
  maxOwed: number;
};

export function CustomerListColumn({
  rows,
  loading,
  focusedId,
  selectedIds,
  canSelect,
  search,
  onSearch,
  dateOptions,
  datePreset,
  onDatePreset,
  periodLabel,
  outstandingOnly,
  onOutstandingOnly,
  originFilter,
  onOriginFilter,
  onFocus,
  onToggleSelect,
  formatKes,
  maxOwed,
}: Props) {
  return (
    <div className="flex min-h-0 flex-col gap-1.5">
      <div className={cn(salesSurface, "shrink-0 space-y-1.5 p-2")}>
        <label className="relative block">
          <Search
            className="pointer-events-none absolute top-1/2 left-2 size-3 -translate-y-1/2 text-[var(--op-muted)]"
            aria-hidden
          />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder="Name, C-no, phone"
            aria-label="Search customers"
            className={dashboardInputClass(false, "pl-7 text-[13px] sm:text-[11px]")}
          />
        </label>

        <div className="flex flex-wrap items-center gap-1">
          <div
            className="flex flex-wrap gap-0.5"
            role="group"
            aria-label="Origin filter"
          >
            {(
              [
                ["all", "All"],
                ["inferred", "Inferred"],
                ["verified", "Verified"],
              ] as const
            ).map(([id, label]) => (
              <BoardFilterButton
                key={id}
                selected={originFilter === id}
                onClick={() => onOriginFilter(id)}
              >
                {label}
              </BoardFilterButton>
            ))}
          </div>
          <label
            className={cn(
              "ml-auto flex cursor-pointer items-center gap-1.5 text-[12px]",
              "max-sm:min-h-11 [@media(pointer:coarse)]:min-h-11",
              salesMute,
            )}
          >
            <input
              type="checkbox"
              checked={outstandingOnly}
              onChange={(e) => onOutstandingOnly(e.target.checked)}
              className={customerTableCheckboxClass()}
            />
            Tab only
          </label>
        </div>

        <div>
          <p className={cn("mb-1 px-0.5 text-[10px] font-semibold", salesMute)}>
            Joined · {periodLabel}
          </p>
          <div
            className="flex flex-wrap gap-1"
            role="group"
            aria-label="Joined date filter"
          >
            {dateOptions.map(({ id, label }) => (
              <BoardFilterButton
                key={id}
                selected={datePreset === id}
                onClick={() => onDatePreset(id)}
              >
                {label}
              </BoardFilterButton>
            ))}
          </div>
        </div>
      </div>

      <WhiteCard className="min-h-0 flex-1 !rounded-[2px] ring-1 ring-black/[0.05]">
        {loading ? (
          <p className="px-2.5 py-5 text-[11px] text-[var(--op-muted)]">
            Loading…
          </p>
        ) : rows.length === 0 ? (
          <p className="px-2.5 py-5 text-[11px] text-[var(--op-muted)]">
            No matches.
          </p>
        ) : (
          <ul>
            {rows.map((row, index) => {
              const focused = focusedId === row.id;
              const selected = selectedIds.has(row.id);
              const owed = Number(row.credit.balanceOwed ?? 0);
              const pct = Math.max((owed / maxOwed) * 100, owed > 0 ? 4 : 0);
              return (
                <li
                  key={row.id}
                  className={cn(
                    "border-b border-[color-mix(in_srgb,var(--op-ink)_10%,transparent)] last:border-0",
                    focused &&
                      "bg-[color-mix(in_srgb,var(--op-accent)_8%,var(--op-surface))]",
                  )}
                >
                  <div className="grid gap-1 px-1.5 py-1.5 sm:grid-cols-[auto_minmax(0,1fr)]">
                    {canSelect ? (
                      <label className={cn(CRM_TOUCH_HIT, "-m-1 self-start")}>
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => onToggleSelect(row.id)}
                          className={customerTableCheckboxClass()}
                          aria-label={`Select ${row.name}`}
                        />
                      </label>
                    ) : null}
                    <button
                      type="button"
                      className="max-sm:min-h-11 min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent)] focus-visible:ring-inset"
                      onClick={() => onFocus(row.id)}
                    >
                      <div className="flex items-start gap-1.5">
                        <span
                          className={cn(
                            "flex size-5 shrink-0 items-center justify-center text-[9px] font-bold tabular-nums",
                            focused
                              ? "bg-[var(--op-accent)] text-white"
                              : "border border-[color-mix(in_srgb,var(--op-ink)_14%,transparent)] text-[var(--op-muted)]",
                          )}
                        >
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-1 gap-y-0">
                            <p className="text-[12px] font-medium leading-tight text-[var(--op-ink)]">
                              {row.name}
                            </p>
                            {row.customerNo != null ? (
                              <span className="text-[11px] tabular-nums text-[var(--op-muted)]">
                                C-{row.customerNo}
                              </span>
                            ) : null}
                          </div>
                          {owed > 0 ? (
                            <div className="mt-0.5">
                              <CrmBar pct={pct} className="h-0.5" />
                            </div>
                          ) : null}
                          <p className="mt-0.5 text-[12px] leading-snug text-[var(--op-muted)]">
                            {customerPrimaryPhone(row.phones) || "No phone"}
                            {owed > 0 ? (
                              <span className="font-semibold text-[var(--op-highlight)]">
                                {` · ${formatKes(owed)}`}
                              </span>
                            ) : null}
                          </p>
                        </div>
                      </div>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </WhiteCard>
    </div>
  );
}
