"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Flag,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  X,
} from "lucide-react";

import {
  DASHBOARD_MAX_WIDE,
  DashboardAccessDenied,
  DashboardFeedback,
  dashboardInputClass,
} from "@/components/dashboard-page-ui";
import { OneOffExpenseDrawer } from "@/components/payments/one-off-expense-drawer";
import { Button } from "@/components/ui/button";
import { useDashboard } from "@/components/dashboard-provider";
import { useSessionBranch } from "@/hooks/use-session-scope";
import {
  fetchFinancePulse,
  fetchPaymentLedger,
  type PaymentLedgerRow,
} from "@/lib/api";
import { APP_ROUTES } from "@/lib/config";
import {
  getMark,
  loadPaymentLedgerMarks,
  savePaymentLedgerMarks,
  type PaymentLedgerMark,
  type PaymentLedgerMarksMap,
} from "@/lib/payment-ledger-marks";
import {
  formatPaymentMethodLabel,
  salePaymentCategories,
} from "@/lib/sale-payment-filter";
import { cn } from "@/lib/utils";

type MarkFilter = "all" | "unreviewed" | "flagged" | "reviewed";

type MethodChipId = "cash" | "mpesa" | "card" | "credit" | "wallet" | "loyalty";

const METHOD_CHIPS: {
  id: MethodChipId;
  label: string;
  short: string;
}[] = [
  { id: "cash", label: "Cash", short: "Cash" },
  { id: "mpesa", label: "M-Pesa", short: "M-Pesa" },
  { id: "credit", label: "Credit", short: "Credit" },
  { id: "card", label: "Card", short: "Card" },
  { id: "wallet", label: "Wallet", short: "Wallet" },
  { id: "loyalty", label: "Loyalty", short: "Loyalty" },
];

/** Primary filters — always shown when present. */
const PRIMARY_CHIPS: MethodChipId[] = ["cash", "mpesa", "credit"];

const TENDER_COLORS: Record<MethodChipId, string> = {
  cash: "#1d4b3b",
  mpesa: "#4d6b5b",
  credit: "#748679",
  card: "#9ba99f",
  wallet: "#bdc6bd",
  loyalty: "#c9bca7",
};

const DAY_RULE =
  "border-[color-mix(in_srgb,var(--op-ink,#121A16)_12%,transparent)]";
const DAY_SURFACE = "bg-[var(--op-surface,#FCFAF5)]";
const DAY_INK = "text-[var(--op-ink,#121A16)]";
const DAY_MUTED = "text-[var(--op-muted,#556159)]";
const DAY_FOCUS =
  "outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent,#1D4B3B)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--op-bg,#F4F1EA)]";
const DAY_FIELD_LABEL =
  "text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--op-muted,#556159)]";

function toNum(n: number | string | null | undefined): number {
  if (n == null) return 0;
  return typeof n === "number" ? n : Number(n);
}

function fmtKes(n: number | string | null | undefined): string {
  const v = toNum(n);
  return new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(v);
}

function fmtAmt(n: number | string | null | undefined): string {
  const v = toNum(n);
  return new Intl.NumberFormat("en-KE", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(v);
}

function pctOf(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.round((part / whole) * 1000) / 10;
}

function todayIsoLocal(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function shiftDay(iso: string, delta: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y!, m! - 1, d!);
  dt.setDate(dt.getDate() + delta);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function formatDayShort(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y!, m! - 1, d!);
  const today = todayIsoLocal();
  if (iso === today) return "Today";
  if (iso === shiftDay(today, -1)) return "Yesterday";
  return dt.toLocaleDateString("en-KE", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

function formatDayControl(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString("en-KE", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

function formatDayLong(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString("en-KE", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("en-KE", {
    hour: "numeric",
    minute: "2-digit",
  });
}

function hourBucketLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d
    .toLocaleTimeString("en-KE", { hour: "numeric", hour12: true })
    .replace(/\s+/g, " ")
    .toUpperCase();
}

function hourKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "unknown";
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}-${d.getHours()}`;
}

function matchesMethodChip(method: string, chip: MethodChipId): boolean {
  if (chip === "card") {
    return method.trim().toLowerCase() === "card";
  }
  return salePaymentCategories(method, method).has(chip);
}

function isMpesaRow(row: PaymentLedgerRow): boolean {
  return matchesMethodChip(row.method, "mpesa");
}

function isMpesaVerified(row: PaymentLedgerRow): boolean {
  return Boolean(row.mpesaVerified);
}

function receiptLabel(row: PaymentLedgerRow): string {
  if (row.receiptNo != null) return `#${row.receiptNo}`;
  const id = row.saleId.trim();
  return id.length <= 8 ? id.toUpperCase() : id.slice(-8).toUpperCase();
}

function rowSearchBlob(row: PaymentLedgerRow): string {
  return [
    row.method,
    row.reference ?? "",
    row.cashierName,
    row.customerName,
    receiptLabel(row),
    String(row.amount),
  ]
    .join(" ")
    .toLowerCase();
}

function filterButtonClass(active: boolean, className?: string): string {
  return cn(
    "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-[2px] border px-3 text-[12px] font-semibold transition-colors sm:h-10",
    DAY_FOCUS,
    active
      ? "border-[var(--op-accent,#1D4B3B)] bg-[var(--op-accent,#1D4B3B)] text-white"
      : cn(
          DAY_RULE,
          "bg-[var(--op-surface,#FCFAF5)] text-[var(--op-muted,#556159)]",
          "hover:border-[color-mix(in_srgb,var(--op-accent,#1D4B3B)_45%,transparent)] hover:text-[var(--op-ink,#121A16)]",
        ),
    className,
  );
}

function ledgerTagClass(
  tone: "neutral" | "verified" | "unverified" | "refund",
): string {
  if (tone === "verified") {
    return "border-[color-mix(in_srgb,var(--op-accent,#1D4B3B)_30%,transparent)] bg-[color-mix(in_srgb,var(--op-accent,#1D4B3B)_5%,var(--op-surface,#FCFAF5))] text-[var(--op-accent,#1D4B3B)]";
  }
  if (tone === "unverified") {
    return "border-[color-mix(in_srgb,var(--op-highlight,#A55237)_35%,transparent)] bg-[color-mix(in_srgb,var(--op-highlight,#A55237)_5%,var(--op-surface,#FCFAF5))] text-[var(--op-highlight,#A55237)]";
  }
  if (tone === "refund") {
    return "border-[color-mix(in_srgb,var(--op-highlight,#A55237)_35%,transparent)] text-[var(--op-highlight,#A55237)]";
  }
  return cn(DAY_RULE, "bg-[var(--op-bg,#F4F1EA)] text-[var(--op-ink,#121A16)]");
}

function LedgerTag({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "verified" | "unverified" | "refund";
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-[22px] shrink-0 items-center gap-1 rounded-[2px] border px-1.5 text-[11px] font-semibold leading-none",
        ledgerTagClass(tone),
      )}
    >
      {children}
    </span>
  );
}

function TenderMixSummary({
  chips,
  totals,
  grand,
  methodFilters,
  onSelect,
}: {
  chips: typeof METHOD_CHIPS;
  totals: Record<MethodChipId, { count: number; total: number }>;
  grand: number;
  methodFilters: Set<MethodChipId>;
  onSelect: (id: MethodChipId) => void;
}) {
  if (chips.length === 0) {
    return (
      <p className={cn("mt-3 text-[12px] leading-relaxed", DAY_MUTED)}>
        No tender mix available for this day.
      </p>
    );
  }

  return (
    <div className="mt-3">
      <div
        className="flex h-1.5 overflow-hidden rounded-[1px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_8%,transparent)]"
        aria-hidden
      >
        {chips.map((chip) => {
          const share = pctOf(totals[chip.id].total, grand);
          const dim = methodFilters.size > 0 && !methodFilters.has(chip.id);
          return (
            <span
              key={chip.id}
              style={{
                width: `${share}%`,
                backgroundColor: TENDER_COLORS[chip.id],
                opacity: dim ? 0.3 : 1,
              }}
            />
          );
        })}
      </div>
      <ul className="mt-1 grid grid-cols-1 gap-x-3 min-[390px]:grid-cols-2 sm:gap-x-5 lg:gap-x-3">
        {chips.map((chip) => {
          const stats = totals[chip.id];
          const share = pctOf(stats.total, grand);
          const selected = methodFilters.has(chip.id);
          return (
            <li key={chip.id}>
              <button
                type="button"
                onClick={() => onSelect(chip.id)}
                aria-pressed={selected}
                aria-label={`${chip.label}: ${share}% of takings, ${fmtKes(stats.total)}`}
                className={cn(
                  "flex h-11 w-full items-center gap-1.5 rounded-[2px] text-left text-[12px] transition-colors sm:h-8 sm:gap-2",
                  DAY_FOCUS,
                  selected
                    ? "font-semibold text-[var(--op-accent,#1D4B3B)]"
                    : "text-[var(--op-ink,#121A16)] hover:text-[var(--op-accent,#1D4B3B)]",
                )}
              >
                <span
                  className="size-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: TENDER_COLORS[chip.id] }}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate font-medium">
                  {chip.label}
                </span>
                <span
                  className={cn(
                  "w-8 shrink-0 text-right text-[11px] tabular-nums sm:w-9",
                    DAY_MUTED,
                  )}
                >
                  {share}%
                </span>
                <span className="shrink-0 text-right text-[11px] font-medium tabular-nums sm:text-[12px]">
                  {fmtKes(stats.total)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function PaymentRow({
  row,
  mark,
  noteOpen,
  onToggleReviewed,
  onToggleFlag,
  onToggleNote,
  onNoteChange,
  onNoteClose,
}: {
  row: PaymentLedgerRow;
  mark: PaymentLedgerMark;
  noteOpen: boolean;
  onToggleReviewed: () => void;
  onToggleFlag: () => void;
  onToggleNote: () => void;
  onNoteChange: (note: string) => void;
  onNoteClose: () => void;
}) {
  const refunded = (row.status ?? "").toLowerCase().includes("refund");
  const mpesa = isMpesaRow(row);
  const verified = mpesa && isMpesaVerified(row);
  const unverified = mpesa && !isMpesaVerified(row);
  const methodLabel = formatPaymentMethodLabel(row.method);
  const customer = row.customerName?.trim() || null;
  const cashier = row.cashierName?.trim() || null;
  const reference = row.reference?.trim() || null;
  const receipt = receiptLabel(row);
  const partialSale =
    toNum(row.saleGrandTotal) !== toNum(row.amount) &&
    toNum(row.saleGrandTotal) > 0;

  const detailParts = [
    cashier ? `Cashier ${cashier}` : null,
    reference ? `Ref ${reference}` : null,
    partialSale ? `Sale ${fmtKes(row.saleGrandTotal)}` : null,
  ].filter(Boolean) as string[];
  const detailLine = detailParts.join(" · ");
  const receiptLine = customer ? `${receipt} · ${customer}` : receipt;

  const tags = (
    <>
      <LedgerTag>{methodLabel}</LedgerTag>
      {verified ? (
        <LedgerTag tone="verified">
          <ShieldCheck className="size-3" aria-hidden />
          Verified
        </LedgerTag>
      ) : null}
      {unverified ? (
        <LedgerTag tone="unverified">
          <ShieldAlert className="size-3" aria-hidden />
          Unverified
        </LedgerTag>
      ) : null}
      {refunded ? <LedgerTag tone="refund">Refund</LedgerTag> : null}
    </>
  );

  return (
    <li
      className={cn(
        "group border-b last:border-0 transition-colors",
        DAY_RULE,
        "hover:bg-[color-mix(in_srgb,var(--op-ink,#121A16)_2.5%,var(--op-surface,#FCFAF5))]",
        mark.reviewed &&
          "bg-[color-mix(in_srgb,var(--op-accent,#1D4B3B)_4%,var(--op-surface,#FCFAF5))]",
        mark.flagged &&
          !mark.reviewed &&
          "bg-[color-mix(in_srgb,var(--op-highlight,#A55237)_5%,var(--op-surface,#FCFAF5))]",
        unverified &&
          !mark.reviewed &&
          !mark.flagged &&
          "bg-[color-mix(in_srgb,var(--op-highlight,#A55237)_3%,var(--op-surface,#FCFAF5))]",
      )}
    >
      <div
        className={cn(
          "grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 px-3 py-2.5 sm:px-4 md:grid-cols-[2.5rem_minmax(0,1fr)_auto_auto] lg:min-h-[3.75rem] lg:grid-cols-[2.5rem_4.25rem_6.5rem_10.5rem_minmax(0,1fr)_10rem] lg:items-center lg:gap-3 lg:px-5 lg:py-2.5",
        )}
      >
        <button
          type="button"
          onClick={onToggleReviewed}
          className={cn(
            "col-start-1 row-start-1 flex size-10 items-center justify-center rounded-[2px] lg:size-8",
            DAY_FOCUS,
          )}
          aria-label={
            mark.reviewed ? "Mark as not reviewed" : "Mark as reviewed"
          }
          aria-pressed={mark.reviewed}
        >
          <span
            className={cn(
              "flex size-[18px] items-center justify-center rounded-[2px] border transition-colors",
              mark.reviewed
                ? "border-[var(--op-accent,#1D4B3B)] bg-[var(--op-accent,#1D4B3B)] text-white"
                : "border-[color-mix(in_srgb,var(--op-ink,#121A16)_28%,transparent)] bg-transparent text-transparent group-hover:border-[var(--op-accent,#1D4B3B)]",
            )}
          >
            <Check className="size-3" strokeWidth={3} aria-hidden />
          </span>
        </button>

        <span
          className={cn(
            "hidden text-[12px] tabular-nums lg:col-start-2 lg:row-start-1 lg:block",
            DAY_MUTED,
          )}
        >
          {formatTime(row.soldAt)}
        </span>

        <div className="col-start-2 row-start-1 min-w-0 lg:hidden">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <span className={cn("text-[12px] tabular-nums", DAY_MUTED)}>
              {formatTime(row.soldAt)}
            </span>
            {tags}
          </div>
          <p
            className={cn("mt-1 truncate text-[12px] font-medium", DAY_INK)}
            title={receiptLine}
          >
            <span className="font-mono text-[11px]">{receipt}</span>
            {customer ? <span> · {customer}</span> : null}
          </p>
          {detailLine ? (
            <p
              className={cn("mt-0.5 text-[11px] leading-snug", DAY_MUTED)}
              title={detailLine}
            >
              {detailLine}
            </p>
          ) : null}
        </div>

        <span
          className={cn(
            "col-start-3 row-start-1 text-right text-[15px] font-semibold tabular-nums tracking-[-0.02em]",
            refunded
              ? "text-[var(--op-highlight,#A55237)]"
              : mark.reviewed
                ? "text-[var(--op-muted,#556159)]"
                : "text-[var(--op-ink,#121A16)]",
          )}
        >
          <span className="sr-only">{fmtKes(row.amount)}</span>
          <span aria-hidden>{fmtAmt(row.amount)}</span>
        </span>

        <div className="hidden lg:col-start-4 lg:row-start-1 lg:flex lg:flex-wrap lg:items-center lg:gap-1.5">
          {tags}
        </div>

        <div className="hidden min-w-0 lg:col-start-5 lg:row-start-1 lg:block">
          <p
            className={cn("truncate text-[12px] font-medium", DAY_INK)}
            title={receiptLine}
          >
            <span className="font-mono text-[11px]">{receipt}</span>
            {customer ? <span> · {customer}</span> : null}
          </p>
          {detailLine ? (
            <p
              className={cn("mt-0.5 truncate text-[11px]", DAY_MUTED)}
              title={detailLine}
            >
              {detailLine}
            </p>
          ) : null}
        </div>

        <div className="col-span-2 col-start-2 row-start-2 flex items-center justify-end gap-0.5 md:col-span-1 md:col-start-4 md:row-start-1 lg:col-start-6">
          <button
            type="button"
            onClick={onToggleNote}
            aria-expanded={noteOpen}
            className={cn(
              "inline-flex h-10 items-center whitespace-nowrap rounded-[2px] px-2 text-[12px] font-semibold transition-colors lg:h-8",
              DAY_FOCUS,
              mark.note || noteOpen
                ? "text-[var(--op-ink,#121A16)]"
                : "text-[var(--op-muted,#556159)] hover:text-[var(--op-ink,#121A16)]",
            )}
          >
            {mark.note ? "Edit note" : "Add note"}
          </button>
          <button
            type="button"
            onClick={onToggleFlag}
            aria-label={
              mark.flagged
                ? "Remove flag from payment"
                : "Flag payment for follow-up"
            }
            aria-pressed={mark.flagged}
            className={cn(
              "inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-[2px] px-2 text-[12px] font-semibold transition-colors lg:h-8",
              DAY_FOCUS,
              mark.flagged
                ? "text-[var(--op-highlight,#A55237)]"
                : "text-[var(--op-muted,#556159)] hover:text-[var(--op-ink,#121A16)]",
            )}
          >
            <Flag
              className="size-3.5"
              fill={mark.flagged ? "currentColor" : "none"}
              aria-hidden
            />
            {mark.flagged ? "Flagged" : "Flag"}
          </button>
        </div>
      </div>

      {noteOpen || mark.note ? (
        <div
          className={cn(
            "border-t px-3 py-2.5 sm:px-4 lg:px-5",
            DAY_RULE,
            "bg-[color-mix(in_srgb,var(--op-bg,#F4F1EA)_55%,var(--op-surface,#FCFAF5))]",
          )}
        >
          {noteOpen ? (
            <input
              autoFocus
              type="text"
              value={mark.note}
              placeholder="Add a note about this payment…"
              onChange={(event) => onNoteChange(event.target.value)}
              onBlur={onNoteClose}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === "Escape") {
                  onNoteClose();
                }
              }}
              className={cn(
                dashboardInputClass(),
                "h-10 max-w-xl py-1 text-[12px] sm:h-8",
              )}
            />
          ) : (
            <button
              type="button"
              className={cn(
                "w-full rounded-[2px] text-left text-[12px] italic",
                DAY_MUTED,
                "hover:text-[var(--op-ink,#121A16)]",
                DAY_FOCUS,
              )}
              onClick={onToggleNote}
            >
              {mark.note}
            </button>
          )}
        </div>
      ) : null}
    </li>
  );
}

export function DayLedgerPage() {
  const {
    business,
    branches,
    canViewSalesIntelligence,
    canReadFinanceExpenses,
    canWriteFinanceExpenses,
  } = useDashboard();
  const { branchId, branchName } = useSessionBranch();
  const businessId = business?.id?.trim() || "default";
  const allowed = canViewSalesIntelligence;

  const [day, setDay] = useState(todayIsoLocal);
  const [rows, setRows] = useState<PaymentLedgerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [methodFilters, setMethodFilters] = useState<Set<MethodChipId>>(
    () => new Set(),
  );
  const [markFilter, setMarkFilter] = useState<MarkFilter>("all");
  const [search, setSearch] = useState("");
  const [marks, setMarks] = useState<PaymentLedgerMarksMap>({});
  const [noteDraftId, setNoteDraftId] = useState<string | null>(null);
  const [showUnverifiedList, setShowUnverifiedList] = useState(false);
  const [expensesTotal, setExpensesTotal] = useState<number | null>(null);
  const [expenseDrawerOpen, setExpenseDrawerOpen] = useState(false);
  const [expenseFeedback, setExpenseFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    setMarks(loadPaymentLedgerMarks(businessId, day));
    setShowUnverifiedList(false);
  }, [businessId, day]);

  const persistMarks = useCallback(
    (next: PaymentLedgerMarksMap) => {
      setMarks(next);
      savePaymentLedgerMarks(businessId, day, next);
    },
    [businessId, day],
  );

  const patchMark = useCallback(
    (paymentId: string, patch: Partial<PaymentLedgerMark>) => {
      const current = getMark(marks, paymentId);
      const nextMark = { ...current, ...patch };
      const next = { ...marks };
      if (!nextMark.reviewed && !nextMark.flagged && !nextMark.note.trim()) {
        delete next[paymentId];
      } else {
        next[paymentId] = nextMark;
      }
      persistMarks(next);
    },
    [marks, persistMarks],
  );

  const load = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!allowed) return;
      const silent = opts?.silent ?? false;
      if (!silent) setLoading(true);
      else setRefreshing(true);
      setError(null);
      try {
        const [data, pulse] = await Promise.all([
          fetchPaymentLedger(day, day, branchId.trim() || undefined),
          canReadFinanceExpenses
            ? fetchFinancePulse(day, branchId.trim() || undefined).catch(
                () => null,
              )
            : Promise.resolve(null),
        ]);
        setRows(Array.isArray(data) ? data : []);
        setExpensesTotal(pulse ? Number(pulse.expensesTotal) : null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load payments.");
        if (!silent) setRows([]);
        setExpensesTotal(null);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [allowed, branchId, day, canReadFinanceExpenses],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const chipTotals = useMemo(() => {
    const out: Record<MethodChipId, { count: number; total: number }> = {
      cash: { count: 0, total: 0 },
      mpesa: { count: 0, total: 0 },
      card: { count: 0, total: 0 },
      credit: { count: 0, total: 0 },
      wallet: { count: 0, total: 0 },
      loyalty: { count: 0, total: 0 },
    };
    for (const row of rows) {
      for (const chip of METHOD_CHIPS) {
        if (matchesMethodChip(row.method, chip.id)) {
          out[chip.id].count += 1;
          out[chip.id].total += toNum(row.amount);
        }
      }
    }
    return out;
  }, [rows]);

  const grandTotal = useMemo(
    () => rows.reduce((sum, r) => sum + toNum(r.amount), 0),
    [rows],
  );

  const mpesaRows = useMemo(() => rows.filter(isMpesaRow), [rows]);
  const unverifiedMpesa = useMemo(
    () => mpesaRows.filter((r) => !isMpesaVerified(r)),
    [mpesaRows],
  );
  const unverifiedMpesaTotal = useMemo(
    () => unverifiedMpesa.reduce((s, r) => s + toNum(r.amount), 0),
    [unverifiedMpesa],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (methodFilters.size > 0) {
        let hit = false;
        for (const chip of methodFilters) {
          if (matchesMethodChip(row.method, chip)) {
            hit = true;
            break;
          }
        }
        if (!hit) return false;
      }
      const mark = getMark(marks, row.paymentId);
      if (markFilter === "unreviewed" && mark.reviewed) return false;
      if (markFilter === "reviewed" && !mark.reviewed) return false;
      if (markFilter === "flagged" && !mark.flagged) return false;
      if (q && !rowSearchBlob(row).includes(q)) return false;
      return true;
    });
  }, [rows, methodFilters, markFilter, marks, search]);

  const reviewedCount = useMemo(() => {
    let n = 0;
    for (const row of rows) {
      if (getMark(marks, row.paymentId).reviewed) n += 1;
    }
    return n;
  }, [rows, marks]);

  const flaggedCount = useMemo(() => {
    let n = 0;
    for (const row of rows) {
      if (getMark(marks, row.paymentId).flagged) n += 1;
    }
    return n;
  }, [rows, marks]);

  const hourGroups = useMemo(() => {
    const groups: { key: string; label: string; rows: PaymentLedgerRow[] }[] =
      [];
    const index = new Map<string, number>();
    for (const row of filtered) {
      const key = hourKey(row.soldAt);
      let i = index.get(key);
      if (i == null) {
        i = groups.length;
        index.set(key, i);
        groups.push({ key, label: hourBucketLabel(row.soldAt), rows: [] });
      }
      groups[i]!.rows.push(row);
    }
    return groups;
  }, [filtered]);

  const filteredTotal = useMemo(
    () => filtered.reduce((sum, r) => sum + toNum(r.amount), 0),
    [filtered],
  );

  const mixChips = useMemo(() => {
    const primary = METHOD_CHIPS.filter(
      (c) => PRIMARY_CHIPS.includes(c.id) && chipTotals[c.id].count > 0,
    );
    const rest = METHOD_CHIPS.filter(
      (c) => !PRIMARY_CHIPS.includes(c.id) && chipTotals[c.id].count > 0,
    );
    return [...primary, ...rest];
  }, [chipTotals]);

  const toggleMethod = (id: MethodChipId) => {
    setMethodFilters((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectOnlyMethod = (id: MethodChipId) => {
    setMethodFilters(new Set([id]));
    if (id === "mpesa" && unverifiedMpesa.length > 0) {
      setShowUnverifiedList(true);
    }
  };

  const markAllVisibleReviewed = () => {
    const next = { ...marks };
    for (const row of filtered) {
      const cur = getMark(next, row.paymentId);
      next[row.paymentId] = { ...cur, reviewed: true };
    }
    persistMarks(next);
  };

  const hasActiveFilters =
    methodFilters.size > 0 || markFilter !== "all" || search.trim().length > 0;
  const allFilteredReviewed =
    filtered.length > 0 &&
    filtered.every((row) => getMark(marks, row.paymentId).reviewed);
  const clearFilters = () => {
    setSearch("");
    setMarkFilter("all");
    setMethodFilters(new Set<MethodChipId>());
  };

  if (!allowed) {
    return (
      <DashboardAccessDenied
        title="Day ledger"
        description="You need sales intelligence access to view the day payment ledger."
        backHref={APP_ROUTES.sales}
        backLabel="Sales"
      />
    );
  }

  const isToday = day === todayIsoLocal();
  const progress =
    rows.length === 0 ? 0 : Math.round((reviewedCount / rows.length) * 100);
  const openCount = rows.length - reviewedCount;
  const chooseDay = (next: string) => {
    if (!next || next === day) return;
    setNoteDraftId(null);
    setLoading(true);
    setDay(next);
  };

  const dayNav = (
    <div className="flex flex-wrap items-center gap-2">
      <div
        className={cn(
          "inline-flex h-11 items-center overflow-hidden rounded-[2px] border bg-[var(--op-surface,#FCFAF5)] sm:h-10",
          DAY_RULE,
        )}
      >
        <button
          type="button"
          className={cn(
            "flex size-11 shrink-0 items-center justify-center transition-colors hover:bg-[color-mix(in_srgb,var(--op-ink,#121A16)_5%,transparent)] disabled:cursor-not-allowed disabled:opacity-35 sm:size-10",
            DAY_FOCUS,
            DAY_INK,
          )}
          onClick={() => chooseDay(shiftDay(day, -1))}
          aria-label="Previous day"
        >
          <ChevronLeft className="size-4" aria-hidden />
        </button>
        <label
          className={cn(
            "relative flex h-11 cursor-pointer items-center justify-center gap-1.5 border-x px-3 text-[12px] font-semibold tabular-nums focus-within:ring-2 focus-within:ring-[var(--op-accent,#1D4B3B)] focus-within:ring-inset sm:h-10",
            DAY_RULE,
            DAY_INK,
          )}
        >
          <CalendarDays className="size-3.5 opacity-60" aria-hidden />
          <span className="min-w-[4.75rem] text-center">
            {formatDayControl(day)}
          </span>
          <span className="sr-only">Choose a date</span>
          <input
            type="date"
            value={day}
            max={todayIsoLocal()}
            onChange={(e) => {
              const v = e.target.value;
              if (v) chooseDay(v);
            }}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
        <button
          type="button"
          className={cn(
            "flex size-11 shrink-0 items-center justify-center transition-colors hover:bg-[color-mix(in_srgb,var(--op-ink,#121A16)_5%,transparent)] disabled:cursor-not-allowed disabled:opacity-35 sm:size-10",
            DAY_FOCUS,
            DAY_INK,
          )}
          disabled={isToday}
          onClick={() => chooseDay(shiftDay(day, 1))}
          aria-label="Next day"
        >
          <ChevronRight className="size-4" aria-hidden />
        </button>
      </div>
      <button
        type="button"
        onClick={() => chooseDay(todayIsoLocal())}
        aria-pressed={isToday}
        className={filterButtonClass(isToday)}
      >
        Today
      </button>
      {isToday ? (
        <span
          className={cn(
            "inline-flex items-center gap-1.5 pl-1 text-[11px] font-medium",
            DAY_MUTED,
          )}
        >
          <span
            className="size-1.5 rounded-full bg-[var(--op-accent,#1D4B3B)]"
            aria-hidden
          />
          Live day
        </span>
      ) : null}
    </div>
  );

  const summary = (
    <div
      className={cn(
        "overflow-hidden rounded-[2px] border bg-[var(--op-surface,#FCFAF5)]",
        DAY_RULE,
      )}
    >
      <section
        aria-label="Day summary"
        className="grid grid-cols-2 gap-px bg-[color-mix(in_srgb,var(--op-ink,#121A16)_12%,transparent)] lg:grid-cols-[minmax(0,1fr)_minmax(0,0.66fr)_minmax(0,1.2fr)]"
      >
        <div className={cn(DAY_SURFACE, "min-w-0 p-3.5 sm:p-5")}>
          <div className="flex items-start justify-between gap-3">
            <h2 className={DAY_FIELD_LABEL}>Taken</h2>
            <span className={cn("shrink-0 text-[11px]", DAY_MUTED)}>
              {rows.length} payment{rows.length === 1 ? "" : "s"}
            </span>
          </div>
          <p
            className={cn(
              "mt-2 whitespace-nowrap text-[1.65rem] font-semibold leading-none tracking-[-0.04em] tabular-nums sm:text-[2.3rem]",
              DAY_INK,
            )}
          >
            {fmtKes(grandTotal)}
          </p>
          <p className={cn("mt-2 text-[12px]", DAY_MUTED)}>
            {formatDayShort(day)} takings, across every tender.
          </p>
        </div>

        <div className={cn(DAY_SURFACE, "min-w-0 p-3.5 sm:p-5")}>
          <div className="flex items-start justify-between gap-3">
            <h2 className={DAY_FIELD_LABEL}>Reviewed</h2>
            <span className={cn("text-[11px] tabular-nums", DAY_MUTED)}>
              {reviewedCount}/{rows.length}
            </span>
          </div>
          <p
            className={cn(
              "mt-2 text-[1.65rem] font-semibold leading-none tracking-[-0.04em] tabular-nums sm:text-[2.3rem]",
              DAY_INK,
            )}
          >
            {progress}%
          </p>
          <div className="mt-3 flex items-center gap-2">
            <div
              className="h-1.5 flex-1 overflow-hidden bg-[color-mix(in_srgb,var(--op-ink,#121A16)_8%,transparent)]"
              role="progressbar"
              aria-label="Payments reviewed"
              aria-valuemin={0}
              aria-valuemax={rows.length}
              aria-valuenow={reviewedCount}
              aria-valuetext={`${reviewedCount} of ${rows.length} payments reviewed`}
            >
              <div
                className="h-full bg-[var(--op-accent,#1D4B3B)] transition-[width] duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
            <span className={cn("shrink-0 text-[11px]", DAY_MUTED)}>
              {reviewedCount} of {rows.length}
            </span>
          </div>
          <div
            className={cn(
              "mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]",
              DAY_MUTED,
            )}
          >
            {openCount > 0 ? (
              <button
                type="button"
                onClick={() => setMarkFilter("unreviewed")}
                className={cn(
                  "rounded-[2px] underline-offset-2 hover:text-[var(--op-ink,#121A16)] hover:underline",
                  DAY_FOCUS,
                )}
              >
                {openCount} still open
              </button>
            ) : (
              <span>All checked</span>
            )}
            {flaggedCount > 0 ? (
              <button
                type="button"
                onClick={() => setMarkFilter("flagged")}
                className={cn(
                  "rounded-[2px] text-[var(--op-highlight,#A55237)] underline-offset-2 hover:underline",
                  DAY_FOCUS,
                )}
              >
                {flaggedCount} flagged
              </button>
            ) : null}
          </div>
        </div>

        <div
          className={cn(DAY_SURFACE, "col-span-2 p-3.5 sm:p-5 lg:col-span-1")}
        >
          <h2 className={DAY_FIELD_LABEL}>Tender mix</h2>
          <TenderMixSummary
            chips={mixChips}
            totals={chipTotals}
            grand={grandTotal}
            methodFilters={methodFilters}
            onSelect={selectOnlyMethod}
          />
        </div>
      </section>

      {mpesaRows.length > 0 ? (
        <div className={cn("border-t", DAY_RULE)}>
          {unverifiedMpesa.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setShowUnverifiedList((v) => !v);
                if (!methodFilters.has("mpesa")) {
                  setMethodFilters(new Set(["mpesa"]));
                }
              }}
              aria-expanded={showUnverifiedList}
              className={cn(
                "flex w-full items-start justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--op-highlight,#A55237)_4%,transparent)] sm:px-5",
                DAY_FOCUS,
              )}
            >
              <span className="flex min-w-0 items-start gap-2.5">
                <ShieldAlert
                  className="mt-0.5 size-4 shrink-0 text-[var(--op-highlight,#A55237)]"
                  aria-hidden
                />
                <span className="min-w-0">
                  <span className="block text-[12px] font-semibold text-[var(--op-ink,#121A16)]">
                    {unverifiedMpesa.length} unverified M-Pesa
                  </span>
                  <span
                    className={cn(
                      "mt-0.5 block text-[11px] leading-snug",
                      DAY_MUTED,
                    )}
                  >
                    {fmtKes(unverifiedMpesaTotal)} without gateway check.
                  </span>
                </span>
              </span>
              <ChevronDown
                className={cn(
                  "mt-0.5 size-4 shrink-0 text-[var(--op-highlight,#A55237)] transition-transform",
                  showUnverifiedList && "rotate-180",
                )}
                aria-hidden
              />
            </button>
          ) : (
            <div className="flex items-start gap-2.5 px-4 py-3 sm:px-5">
              <ShieldCheck
                className="mt-0.5 size-4 shrink-0 text-[var(--op-accent,#1D4B3B)]"
                aria-hidden
              />
              <div className="min-w-0">
                <p className="text-[12px] font-semibold text-[var(--op-ink,#121A16)]">
                  All M-Pesa verified
                </p>
                <p className={cn("mt-0.5 text-[11px]", DAY_MUTED)}>
                  Gateway receipt on every tender.
                </p>
              </div>
            </div>
          )}

          {showUnverifiedList && unverifiedMpesa.length > 0 ? (
            <ul className={cn("border-t", DAY_RULE)}>
              {unverifiedMpesa.map((row) => (
                <li
                  key={row.paymentId}
                  className={cn(
                    "grid grid-cols-[4.25rem_5.25rem_minmax(0,1fr)_auto] items-center gap-2 border-b px-4 py-2 text-[12px] last:border-0 sm:px-5",
                    DAY_RULE,
                  )}
                >
                  <span className={cn("tabular-nums", DAY_MUTED)}>
                    {formatTime(row.soldAt)}
                  </span>
                  <span className="text-right font-semibold tabular-nums">
                    {fmtAmt(row.amount)}
                  </span>
                  <span className={cn("min-w-0 truncate", DAY_MUTED)}>
                    {receiptLabel(row)}
                  </span>
                  <button
                    type="button"
                    className={cn(
                      "rounded-[2px] px-1.5 py-1 text-[11px] font-semibold text-[var(--op-accent,#1D4B3B)] underline-offset-2 hover:underline",
                      DAY_FOCUS,
                    )}
                    aria-label={`Find payment ${receiptLabel(row)}`}
                    onClick={() => {
                      setMethodFilters(new Set(["mpesa"]));
                      setMarkFilter("all");
                      setSearch(receiptLabel(row));
                      setShowUnverifiedList(false);
                    }}
                  >
                    Find
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {canReadFinanceExpenses &&
      expensesTotal != null &&
      expensesTotal > 0 ? (
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 sm:px-5",
            DAY_RULE,
          )}
        >
          <div className="min-w-0">
            <p
              className={cn(
                "text-[12px] font-semibold tracking-[-0.01em]",
                DAY_INK,
              )}
            >
              {fmtKes(expensesTotal)} in expenses
            </p>
            <p className={cn("mt-0.5 text-[11px]", DAY_MUTED)}>
              Rent, bills, and petty cash posted to finance.
            </p>
          </div>
          <Link
            href={`${APP_ROUTES.fixedCosts}?tab=history`}
            className={cn(
              "inline-flex h-11 items-center gap-0.5 rounded-[2px] px-1 text-[12px] font-semibold text-[var(--op-accent,#1D4B3B)] underline-offset-4 hover:underline sm:h-9",
              DAY_FOCUS,
            )}
          >
            View expenses
            <ChevronRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      ) : null}
    </div>
  );

  const statusFilters = (
    [
      ["all", "All", rows.length],
      ["unreviewed", "Open", openCount],
      ["reviewed", "Done", reviewedCount],
      ["flagged", "Flagged", flaggedCount],
    ] as const
  ).map(([id, label, count]) => (
    <button
      key={id}
      type="button"
      onClick={() => setMarkFilter(id)}
      aria-pressed={markFilter === id}
      className={filterButtonClass(markFilter === id)}
    >
      {label}
      <span
        className={cn(
          "text-[11px] tabular-nums",
          markFilter === id ? "text-white/70" : "opacity-60",
        )}
      >
        {count}
      </span>
    </button>
  ));

  const tableColumns =
    "lg:grid-cols-[2.5rem_4.25rem_6.5rem_10.5rem_minmax(0,1fr)_10rem]";

  const paymentsSection = (
    <section
      aria-label="Payments"
      className={cn(
        "overflow-hidden rounded-[2px] border bg-[var(--op-surface,#FCFAF5)]",
        DAY_RULE,
      )}
    >
      <div
        className={cn(
          "flex flex-wrap items-end justify-between gap-2 border-b px-4 py-4 sm:px-5",
          DAY_RULE,
        )}
      >
        <div className="min-w-0">
          <h2 className="font-serif text-[1.7rem] font-semibold leading-none tracking-[-0.02em] text-[var(--op-ink,#121A16)]">
            Payments
          </h2>
          <p
            className={cn("mt-2 text-[12px] tabular-nums", DAY_MUTED)}
            aria-live="polite"
          >
            {hasActiveFilters
              ? `${filtered.length} of ${rows.length} · ${fmtKes(filteredTotal)}`
              : `${rows.length} payment${rows.length === 1 ? "" : "s"} · ${fmtKes(grandTotal)}`}
            {hasActiveFilters ? (
              <>
                <span aria-hidden> · </span>
                <button
                  type="button"
                  onClick={clearFilters}
                  className={cn(
                    "rounded-[2px] font-semibold text-[var(--op-accent,#1D4B3B)] underline-offset-2 hover:underline",
                    DAY_FOCUS,
                  )}
                >
                  Clear filters
                </button>
              </>
            ) : null}
          </p>
        </div>
        <Link
          href={APP_ROUTES.salesTransactions}
          className={cn(
            "inline-flex h-11 items-center gap-0.5 rounded-[2px] px-2 text-[12px] font-semibold text-[var(--op-accent,#1D4B3B)] underline-offset-4 hover:underline sm:h-10",
            DAY_FOCUS,
          )}
        >
          Transactions
          <ChevronRight className="size-3.5" aria-hidden />
        </Link>
      </div>

      <div
        className={cn(
          "flex flex-col gap-3 border-b px-4 py-3.5 sm:px-5",
          DAY_RULE,
        )}
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 basis-64">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--op-muted,#556159)]"
              aria-hidden
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Receipt, customer, M-Pesa code…"
              className={cn(
                dashboardInputClass(),
                "h-11 py-0 pl-8 pr-10 text-[13px] sm:h-10 [&::-webkit-search-cancel-button]:appearance-none",
              )}
              aria-label="Search payments"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className={cn(
                  "absolute right-0 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-[2px] text-[var(--op-muted,#556159)] transition-colors hover:text-[var(--op-ink,#121A16)] sm:size-10",
                  DAY_FOCUS,
                )}
              >
                <X className="size-3.5" aria-hidden />
              </button>
            ) : null}
          </div>
          <div
            role="group"
            aria-label="Review status"
            className="flex flex-wrap gap-1.5"
          >
            {statusFilters}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className={cn("text-[11px] font-semibold", DAY_MUTED)}>
            Tender
          </span>
          <div
            role="group"
            aria-label="Tender type"
            className="flex flex-wrap gap-1.5"
          >
            {mixChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => toggleMethod(chip.id)}
                aria-pressed={methodFilters.has(chip.id)}
                className={filterButtonClass(methodFilters.has(chip.id))}
              >
                {chip.short}
              </button>
            ))}
          </div>
          {methodFilters.size > 0 ? (
            <button
              type="button"
              onClick={() => setMethodFilters(new Set<MethodChipId>())}
              className={cn(
                "inline-flex h-11 items-center rounded-[2px] px-1.5 text-[11px] font-semibold underline-offset-4 hover:underline sm:h-10",
                DAY_MUTED,
                DAY_FOCUS,
              )}
            >
              Clear tender
            </button>
          ) : null}
          <button
            type="button"
            disabled={filtered.length === 0 || allFilteredReviewed}
            onClick={markAllVisibleReviewed}
            className={cn(
              "ml-auto inline-flex h-11 items-center gap-1.5 rounded-[2px] border px-3 text-[12px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 sm:h-10",
              DAY_RULE,
              "bg-[var(--op-surface,#FCFAF5)] text-[var(--op-ink,#121A16)] hover:border-[var(--op-accent,#1D4B3B)] hover:text-[var(--op-accent,#1D4B3B)]",
              DAY_FOCUS,
            )}
          >
            <Check className="size-3.5" strokeWidth={2.5} aria-hidden />
            Mark visible reviewed
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="px-5 py-16 text-center">
          <p className="font-serif text-[1.8rem] font-semibold leading-none text-[var(--op-ink,#121A16)]">
            No payments match.
          </p>
          <p
            className={cn(
              "mx-auto mt-2 max-w-md text-[13px] leading-relaxed",
              DAY_MUTED,
            )}
          >
            Try a different search, method or review status.
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className={cn(
              "mt-4 inline-flex h-11 items-center rounded-[2px] border px-3 text-[12px] font-semibold hover:border-[var(--op-accent,#1D4B3B)] hover:text-[var(--op-accent,#1D4B3B)] sm:h-10",
              DAY_RULE,
              DAY_INK,
              DAY_FOCUS,
            )}
          >
            Clear filters
          </button>
        </div>
      ) : (
        <>
          <div
            className={cn(
              "hidden items-center gap-3 border-b px-4 py-2 sm:px-5 lg:grid",
              tableColumns,
              DAY_RULE,
              "bg-[color-mix(in_srgb,var(--op-bg,#F4F1EA)_50%,var(--op-surface,#FCFAF5))]",
            )}
          >
            <span aria-hidden />
            <span className={DAY_FIELD_LABEL}>Time</span>
            <span className={cn(DAY_FIELD_LABEL, "text-right")}>Amount</span>
            <span className={DAY_FIELD_LABEL}>Tender</span>
            <span className={DAY_FIELD_LABEL}>Details</span>
            <span className={cn(DAY_FIELD_LABEL, "text-right")}>Actions</span>
          </div>

          {hourGroups.map((group) => {
            const hourTotal = group.rows.reduce(
              (s, r) => s + toNum(r.amount),
              0,
            );
            return (
              <div key={group.key}>
                <div
                  className={cn(
                    "flex items-center justify-between gap-2 border-b px-4 py-2 sm:px-5",
                    DAY_RULE,
                    "bg-[color-mix(in_srgb,var(--op-bg,#F4F1EA)_55%,var(--op-surface,#FCFAF5))]",
                  )}
                >
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--op-muted,#556159)]">
                    {group.label}
                  </h3>
                  <p
                    className={cn("text-[11px] tabular-nums", DAY_MUTED)}
                  >
                    {group.rows.length} payment
                    {group.rows.length === 1 ? "" : "s"} ·{" "}
                    {fmtKes(hourTotal)}
                  </p>
                </div>
                <ul>
                  {group.rows.map((row) => {
                    const mark = getMark(marks, row.paymentId);
                    const noteOpen = noteDraftId === row.paymentId;
                    return (
                      <PaymentRow
                        key={row.paymentId}
                        row={row}
                        mark={mark}
                        noteOpen={noteOpen}
                        onToggleReviewed={() =>
                          patchMark(row.paymentId, {
                            reviewed: !mark.reviewed,
                          })
                        }
                        onToggleFlag={() =>
                          patchMark(row.paymentId, {
                            flagged: !mark.flagged,
                          })
                        }
                        onToggleNote={() =>
                          setNoteDraftId(noteOpen ? null : row.paymentId)
                        }
                        onNoteChange={(note) =>
                          patchMark(row.paymentId, { note })
                        }
                        onNoteClose={() => setNoteDraftId(null)}
                      />
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </>
      )}
    </section>
  );

  const loadingState = (
    <>
      <div role="status" className="sr-only">
        Loading the day ledger…
      </div>
      <div
        aria-hidden
        className={cn(
          "grid grid-cols-2 gap-px overflow-hidden rounded-[2px] border bg-[color-mix(in_srgb,var(--op-ink,#121A16)_12%,transparent)] lg:grid-cols-[minmax(0,1fr)_minmax(0,0.66fr)_minmax(0,1.2fr)]",
          DAY_RULE,
        )}
      >
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className={cn(
              DAY_SURFACE,
              "min-w-0 p-3.5 sm:p-5",
              i === 2 && "col-span-2 lg:col-span-1",
            )}
          >
            <div className="h-2.5 w-20 animate-pulse rounded-[1px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_10%,transparent)]" />
            <div className="mt-4 h-8 w-44 max-w-full animate-pulse rounded-[1px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_8%,transparent)]" />
            <div className="mt-4 h-1.5 w-full animate-pulse rounded-[1px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_6%,transparent)]" />
          </div>
        ))}
      </div>
      <div
        aria-hidden
        className={cn(
          "overflow-hidden rounded-[2px] border bg-[var(--op-surface,#FCFAF5)]",
          DAY_RULE,
        )}
      >
        <div className={cn("border-b px-5 py-4", DAY_RULE)}>
          <div className="h-5 w-32 animate-pulse rounded-[1px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_9%,transparent)]" />
        </div>
        <div className={cn("border-b px-5 py-4", DAY_RULE)}>
          <div className="h-10 w-full animate-pulse rounded-[1px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_6%,transparent)]" />
        </div>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            className={cn(
              "flex items-center gap-3 border-b px-5 py-4 last:border-0",
              DAY_RULE,
            )}
          >
            <div className="size-5 animate-pulse rounded-[1px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_7%,transparent)]" />
            <div className="h-3 w-12 animate-pulse rounded-[1px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_6%,transparent)]" />
            <div className="h-3 flex-1 animate-pulse rounded-[1px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_6%,transparent)]" />
            <div className="h-4 w-16 animate-pulse rounded-[1px] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_8%,transparent)]" />
          </div>
        ))}
      </div>
    </>
  );

  const errorPanel = error ? (
    <section
      className={cn(
        "rounded-[2px] border bg-[var(--op-surface,#FCFAF5)] px-6 py-14 text-center",
        DAY_RULE,
      )}
    >
      <div
        className={cn(
          "mx-auto flex size-12 items-center justify-center rounded-[2px] border bg-[var(--op-bg,#F4F1EA)]",
          DAY_RULE,
          DAY_MUTED,
        )}
      >
        <ShieldAlert className="size-5" aria-hidden />
      </div>
      <h2 className="mt-4 font-serif text-[1.9rem] font-semibold leading-none text-[var(--op-ink,#121A16)]">
        The ledger didn&apos;t load.
      </h2>
      <p
        className={cn(
          "mx-auto mt-2 max-w-md text-[13px] leading-relaxed",
          DAY_MUTED,
        )}
      >
        {error}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="mt-5 h-11 gap-1.5 rounded-[2px] shadow-none sm:h-10"
        onClick={() => void load()}
      >
        <RefreshCw className="size-3.5" aria-hidden />
        Try again
      </Button>
    </section>
  ) : null;

  const emptyPanel = (
    <section
      className={cn(
        "flex flex-col items-center rounded-[2px] border bg-[var(--op-surface,#FCFAF5)] px-6 py-16 text-center sm:py-20",
        DAY_RULE,
      )}
    >
      <div
        className={cn(
          "flex size-12 items-center justify-center rounded-[2px] border bg-[var(--op-bg,#F4F1EA)]",
          DAY_RULE,
          DAY_MUTED,
        )}
      >
        <Wallet className="size-5" aria-hidden />
      </div>
      <h2 className="mt-4 font-serif text-[2rem] font-semibold leading-none text-[var(--op-ink,#121A16)]">
        Nothing on the ledger.
      </h2>
      <p
        className={cn(
          "mx-auto mt-2 max-w-md text-[13px] leading-relaxed",
          DAY_MUTED,
        )}
      >
        No payments were recorded on {formatDayLong(day)}.
      </p>
      {!isToday ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-5 h-11 rounded-[2px] shadow-none sm:h-10"
          onClick={() => chooseDay(todayIsoLocal())}
        >
          Back to today
        </Button>
      ) : null}
    </section>
  );

  return (
    <div className={cn(DASHBOARD_MAX_WIDE, "gap-4 pb-10 lg:gap-5")}>
      <header
        className={cn(
          "flex flex-col gap-4 border-b pb-5 lg:flex-row lg:items-end lg:justify-between",
          DAY_RULE,
        )}
      >
        <div className="min-w-0">
          <h1 className="font-serif text-[2.25rem] font-semibold leading-[0.95] tracking-[-0.02em] text-[var(--op-ink,#121A16)] sm:text-[2.5rem]">
            Day ledger
          </h1>
          <p
            className={cn(
              "mt-2 text-[13px] leading-relaxed",
              DAY_MUTED,
            )}
          >
            <span className={cn("font-medium", DAY_INK)}>
              {branchName || "All branches"}
            </span>
            <span aria-hidden> · </span>
            <span>{formatDayLong(day)}</span>
            <span aria-hidden> · </span>
            <span>Check every tender.</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dayNav}
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-11 gap-1.5 rounded-[2px] px-3 shadow-none sm:h-10"
              onClick={() => void load({ silent: true })}
              disabled={refreshing || loading}
            >
              {refreshing ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <RefreshCw className="size-3.5" aria-hidden />
              )}
              Refresh
            </Button>
            {canWriteFinanceExpenses ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-11 gap-1.5 rounded-[2px] px-3 shadow-none sm:h-10"
                onClick={() => setExpenseDrawerOpen(true)}
              >
                <Plus className="size-3.5" aria-hidden />
                Record expense
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      {error && rows.length > 0 ? (
        <DashboardFeedback kind="error" text={error} />
      ) : null}
      {expenseFeedback ? (
        <DashboardFeedback
          kind={expenseFeedback.kind}
          text={expenseFeedback.text}
        />
      ) : null}

      {loading
        ? loadingState
        : error && rows.length === 0
          ? errorPanel
          : rows.length === 0
            ? emptyPanel
            : (
                <>
                  {summary}
                  {paymentsSection}
                </>
              )}

      <OneOffExpenseDrawer
        open={expenseDrawerOpen}
        onOpenChange={setExpenseDrawerOpen}
        expenseDate={day}
        branches={branches.map((b) => ({ id: b.id, name: b.name }))}
        canManage={canWriteFinanceExpenses}
        onSaved={() => {
          setExpenseFeedback({ kind: "success", text: "Expense recorded." });
          void load({ silent: true });
        }}
        onError={(text) => setExpenseFeedback({ kind: "error", text })}
      />
    </div>
  );
}
