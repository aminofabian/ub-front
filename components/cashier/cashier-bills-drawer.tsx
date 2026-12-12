"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Banknote,
  Loader2,
  Phone,
  Receipt,
  RotateCcw,
  Send,
  Smartphone,
} from "lucide-react";

import { FormDrawer } from "@/components/form-drawer";
import { showThemedConfirmToast } from "@/components/super-admin/themed-confirm-toast";
import tool from "@/components/cashier/cashier-tool-button.module.css";
import { useDashboard } from "@/components/dashboard-provider";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { kickCashDrawer, printPosReceipt } from "@/lib/desktop-print";
import { toast } from "sonner";
import {
  cancelGroceryInvoice,
  getGroceryInvoice,
  listGroceryInvoices,
  payGroceryInvoice,
  resendRemoteInvoiceStk,
  toastCaughtGroceryError,
  type GroceryInvoiceLineResponse,
  type GroceryInvoiceSummaryResponse,
} from "@/lib/grocery-api";
import { nextIdempotencyKey } from "@/lib/idempotency-key";
import { formatMoney } from "@/lib/money";
import { hasPermission, Permission } from "@/lib/permissions";
import { getRealtimeClient, type RealtimeFrame } from "@/lib/realtime";
import { cn } from "@/lib/utils";

type CashierBillsButtonProps = {
  refreshKey?: number;
  onOpen: () => void;
};

function isOpenBill(inv: GroceryInvoiceSummaryResponse): boolean {
  return inv.status === "pending_payment" || inv.status === "expired";
}

function billTitle(inv: GroceryInvoiceSummaryResponse): string {
  const notes = inv.notes?.trim();
  if (notes) return notes;
  if (inv.customerPhone?.trim()) return inv.customerPhone.trim();
  return "No name";
}

function formatRelativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "";
  const mins = Math.floor((Date.now() - then) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function listening(inv: GroceryInvoiceSummaryResponse): boolean {
  const s = String(inv.lastStkStatus ?? "").toUpperCase();
  return s === "PENDING" || s === "SENT";
}

export function CashierBillsButton({
  refreshKey = 0,
  onOpen,
}: CashierBillsButtonProps) {
  const { branchId, me } = useDashboard();
  const online = useOnlineStatus();
  const canList = hasPermission(me?.permissions, Permission.GroceryInvoicesRead);
  const [count, setCount] = useState(0);

  useEffect(() => {
    const bid = branchId?.trim();
    if (!bid || !online || !canList) {
      setCount(0);
      return;
    }
    let live = true;
    void listGroceryInvoices(bid, undefined, {
      remote: true,
      suppressToast: true,
    })
      .then((result) => {
        if (!live) return;
        setCount((result.invoices ?? []).filter(isOpenBill).length);
      })
      .catch(() => {
        if (live) setCount(0);
      });
    return () => {
      live = false;
    };
  }, [branchId, online, canList, refreshKey]);

  if (!canList) return null;

  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(tool.tool, count > 0 && tool.on)}
    >
      <Receipt className={tool.icon} aria-hidden />
      <span>Bills</span>
      {count > 0 ? (
        <span key={count} className={tool.count}>
          {count > 9 ? "9+" : count}
        </span>
      ) : null}
    </button>
  );
}

type CashierBillsDrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  refreshKey?: number;
  onSettled?: () => void;
};

export function CashierBillsDrawer({
  open,
  onOpenChange,
  refreshKey = 0,
  onSettled,
}: CashierBillsDrawerProps) {
  const { branchId, me, business } = useDashboard();
  const online = useOnlineStatus();
  const currency = business?.currency?.trim() || "KES";
  const canPay = hasPermission(me?.permissions, Permission.GroceryInvoicesPay);
  const canCancel = hasPermission(me?.permissions, Permission.GroceryInvoicesCancel);
  const [bills, setBills] = useState<GroceryInvoiceSummaryResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [lane, setLane] = useState<"out" | "settled">("out");
  const [openId, setOpenId] = useState<string | null>(null);
  const [lines, setLines] = useState<GroceryInvoiceLineResponse[]>([]);
  const [linesBusy, setLinesBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [mpesaRef, setMpesaRef] = useState("");

  const load = useCallback(async () => {
    const bid = branchId?.trim();
    if (!bid || !online) return;
    setLoading(true);
    try {
      const result = await listGroceryInvoices(bid, undefined, {
        remote: true,
        suppressToast: true,
      });
      setBills(result.invoices ?? []);
    } catch (e) {
      toastCaughtGroceryError(e, "Could not load bills");
    } finally {
      setLoading(false);
    }
  }, [branchId, online]);

  useEffect(() => {
    if (!open) return;
    void load();
  }, [open, load, refreshKey]);

  useEffect(() => {
    if (!open) return;
    const client = getRealtimeClient();
    const unregister = client.registerListener("cashier-bills-drawer", {
      channels: ["grocery"],
      onGroceryInvoiceCreated: () => {
        void load();
      },
      onGroceryInvoicePaid: () => {
        void load();
      },
      onGroceryInvoiceCancelled: () => {
        void load();
      },
      onGroceryInvoiceStk: (frame: RealtimeFrame) => {
        const invoiceId = String(frame.data.invoiceId ?? "");
        const stkStatus = String(frame.data.stkStatus ?? frame.data.lastStkStatus ?? "");
        if (!invoiceId) return;
        setBills((prev) =>
          prev.map((row) =>
            row.id === invoiceId
              ? { ...row, lastStkStatus: stkStatus || row.lastStkStatus }
              : row,
          ),
        );
      },
    });
    return unregister;
  }, [open, load]);

  useEffect(() => {
    if (!openId) {
      setLines([]);
      return;
    }
    let live = true;
    setLinesBusy(true);
    void getGroceryInvoice(openId)
      .then((invoice) => {
        if (live) setLines(invoice.lines ?? []);
      })
      .catch(() => {
        if (live) setLines([]);
      })
      .finally(() => {
        if (live) setLinesBusy(false);
      });
    return () => {
      live = false;
    };
  }, [openId]);

  const openBills = useMemo(() => bills.filter(isOpenBill), [bills]);
  const settledBills = useMemo(
    () => bills.filter((inv) => inv.status === "paid" || inv.status === "cancelled"),
    [bills],
  );
  const shown = lane === "out" ? openBills : settledBills;
  const owed = openBills.reduce((sum, inv) => sum + Number(inv.grandTotal || 0), 0);

  const markPaid = async (
    inv: GroceryInvoiceSummaryResponse,
    method: "cash" | "mpesa_manual",
  ) => {
    if (!online || !canPay || busyId) return;
    setBusyId(inv.id);
    try {
      const paid = await payGroceryInvoice(
        inv.id,
        {
          payments: [
            {
              method,
              amount: Number(inv.grandTotal),
              reference:
                method === "mpesa_manual" && mpesaRef.trim()
                  ? mpesaRef.trim()
                  : undefined,
            },
          ],
        },
        nextIdempotencyKey(),
      );
      if (method === "cash") {
        void kickCashDrawer(
          { branchId: branchId?.trim() || null },
          { reason: "CASH_SALE", saleId: paid.saleId },
        );
      }
      const printed = await printPosReceipt(
        paid.saleId,
        undefined,
        { branchId: branchId?.trim() || null },
        null,
        { quiet: true },
      ).catch(() => false);
      if (!printed) {
        toast.message("Sale recorded. The receipt did not print.");
      }
      setMpesaRef("");
      setOpenId(null);
      onSettled?.();
      await load();
    } catch (e) {
      toastCaughtGroceryError(e, "Could not record this bill as a sale");
    } finally {
      setBusyId(null);
    }
  };

  const markReturned = (inv: GroceryInvoiceSummaryResponse) => {
    if (!canCancel || !online) return;
    showThemedConfirmToast({
      id: `return-bill-${inv.id}`,
      title: `Returned · ${billTitle(inv)}?`,
      description:
        "The goods came back unpaid. This closes the bill and does not record a sale. Stock was not taken when the bill went out.",
      confirmLabel: "Mark returned",
      confirmVariant: "destructive",
      onConfirm: () => {
        void (async () => {
          setBusyId(inv.id);
          try {
            await cancelGroceryInvoice(inv.id, {
              reason: "Returned — goods came back unpaid",
            });
            setOpenId(null);
            onSettled?.();
            await load();
          } catch (e) {
            toastCaughtGroceryError(e, "Could not mark this bill returned");
          } finally {
            setBusyId(null);
          }
        })();
      },
    });
  };

  const promptPhone = async (inv: GroceryInvoiceSummaryResponse) => {
    if (!online || busyId) return;
    setBusyId(inv.id);
    try {
      const result = await resendRemoteInvoiceStk(inv.id);
      setBills((prev) =>
        prev.map((row) =>
          row.id === inv.id
            ? {
                ...row,
                lastStkStatus: result.accepted ? "PENDING" : row.lastStkStatus,
              }
            : row,
        ),
      );
      if (!result.accepted) {
        toastCaughtGroceryError(
          new Error(result.message || "Could not prompt this phone"),
          "Could not prompt this phone",
        );
      }
    } catch (e) {
      toastCaughtGroceryError(e, "Could not prompt this phone");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="Bills"
      description="Unpaid sales that left from this till. Another till's bills are not here, and they do not hold this drawer. Paying one records a normal sale on this till."
      contextLabel="Out for delivery"
      icon={<Receipt className="size-4" aria-hidden />}
      width="half"
      appearance="sharp"
      headerDensity="compact"
      bodyLayout="fill"
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-end justify-between gap-3 border-b border-border/60 px-4 py-3">
          <div>
            <p
              className="text-[1.7rem] font-normal leading-none tracking-[-0.03em] text-[var(--op-ink,#1c1915)]"
              style={{
                fontFamily:
                  'var(--font-cormorant), Georgia, "Times New Roman", serif',
              }}
            >
              {formatMoney(owed, currency)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {openBills.length === 0
                ? "Nothing is out"
                : openBills.length === 1
                  ? "1 bill still out"
                  : `${openBills.length} bills still out`}
            </p>
          </div>
          <div className="flex gap-1">
            <LaneChip
              active={lane === "out"}
              onClick={() => setLane("out")}
              label="Out"
              count={openBills.length}
            />
            <LaneChip
              active={lane === "settled"}
              onClick={() => setLane("settled")}
              label="Settled"
              count={settledBills.length}
            />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {!online ? (
            <p className="py-10 text-center text-[13px] text-muted-foreground">
              Go online to load bills.
            </p>
          ) : loading && bills.length === 0 ? (
            <p className="flex items-center justify-center gap-2 py-10 text-[13px] text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Loading bills…
            </p>
          ) : shown.length === 0 ? (
            <div className="py-12 text-center">
              <p
                className="text-[1.6rem] font-normal tracking-[-0.02em]"
                style={{
                  fontFamily:
                    'var(--font-cormorant), Georgia, "Times New Roman", serif',
                }}
              >
                {lane === "out" ? "The dock is clear." : "Nothing settled yet."}
              </p>
              <p className="mx-auto mt-2 max-w-[18rem] text-[12px] leading-relaxed text-muted-foreground">
                {lane === "out"
                  ? "Send a bill from the cart. It waits here until the goods are paid for, or come back."
                  : "Paid bills show up here as sales. Returned ones close without a sale."}
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {shown.map((inv) => {
                const expanded = openId === inv.id;
                const busy = busyId === inv.id;
                const openBill = isOpenBill(inv);
                return (
                  <li
                    key={inv.id}
                    className="border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_12%,transparent)] bg-background"
                  >
                    <button
                      type="button"
                      className="flex w-full items-stretch text-left"
                      onClick={() => {
                        setOpenId(expanded ? null : inv.id);
                        setMpesaRef("");
                      }}
                    >
                      <span className="min-w-0 flex-1 px-3 py-2.5">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-[14px] font-semibold">
                            {billTitle(inv)}
                          </span>
                          {listening(inv) ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-sky-700 dark:text-sky-300">
                              <span className="size-1.5 animate-pulse rounded-full bg-sky-500" />
                              Listening
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                          <span className="font-mono">{inv.barcodeCode}</span>
                          <span>{formatRelativeTime(inv.createdAt)}</span>
                          {inv.customerPhone ? (
                            <span className="inline-flex items-center gap-1">
                              <Phone className="size-2.5" aria-hidden />
                              {inv.customerPhone}
                            </span>
                          ) : openBill ? (
                            <span>No number</span>
                          ) : null}
                          {!openBill ? (
                            <span>
                              {inv.status === "paid"
                                ? "Recorded as a sale"
                                : inv.cancelledReason?.trim() || "Returned"}
                            </span>
                          ) : null}
                        </span>
                      </span>
                      <span className="flex w-[7.5rem] shrink-0 flex-col items-end justify-center border-l border-dashed border-border/80 px-3">
                        <span
                          className="text-[1.15rem] font-normal leading-none tracking-[-0.02em]"
                          style={{
                            fontFamily:
                              'var(--font-cormorant), Georgia, "Times New Roman", serif',
                          }}
                        >
                          {formatMoney(Number(inv.grandTotal), currency)}
                        </span>
                        <span className="mt-1 text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                          {inv.lineCount} {inv.lineCount === 1 ? "line" : "lines"}
                        </span>
                      </span>
                    </button>

                    {expanded ? (
                      <div className="border-t border-border/60 px-3 py-2.5">
                        {linesBusy ? (
                          <p className="text-[11px] text-muted-foreground">Loading lines…</p>
                        ) : lines.length > 0 ? (
                          <ul className="mb-2 space-y-0.5 text-[12px]">
                            {lines.map((line) => (
                              <li
                                key={line.id}
                                className="flex justify-between gap-3"
                              >
                                <span className="min-w-0 truncate">
                                  {line.quantity} × {line.itemName}
                                </span>
                                <span className="shrink-0 tabular-nums">
                                  {formatMoney(Number(line.lineTotal), currency)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : null}

                        {openBill ? (
                          <div className="space-y-2">
                            <input
                              value={mpesaRef}
                              onChange={(e) => setMpesaRef(e.target.value)}
                              placeholder="M-Pesa code, if you have it"
                              className="h-8 w-full border border-border bg-background px-2 text-[12px] outline-none focus:ring-1 focus:ring-[var(--pos-primary,#0f766e)]"
                            />
                            <div className="grid grid-cols-3 gap-1.5">
                              <SettleButton
                                disabled={!online || !canPay || busy}
                                onClick={() => void markPaid(inv, "cash")}
                                icon={<Banknote className="size-3.5" aria-hidden />}
                                label="Cash"
                              />
                              <SettleButton
                                disabled={!online || !canPay || busy}
                                onClick={() => void markPaid(inv, "mpesa_manual")}
                                icon={<Smartphone className="size-3.5" aria-hidden />}
                                label="M-Pesa"
                              />
                              <SettleButton
                                disabled={!online || !canCancel || busy}
                                onClick={() => markReturned(inv)}
                                icon={<RotateCcw className="size-3.5" aria-hidden />}
                                label="Returned"
                                quiet
                              />
                            </div>
                            <div className="flex gap-1.5">
                              {inv.customerPhone ? (
                                <button
                                  type="button"
                                  disabled={!online || busy}
                                  onClick={() => void promptPhone(inv)}
                                  className="inline-flex h-8 shrink-0 items-center gap-1 border border-border px-2 text-[11px] font-semibold disabled:opacity-40"
                                >
                                  {busy ? (
                                    <Loader2 className="size-3 animate-spin" aria-hidden />
                                  ) : (
                                    <Send className="size-3" aria-hidden />
                                  )}
                                  Listen
                                </button>
                              ) : null}
                            </div>
                            <p className="text-[10px] leading-snug text-muted-foreground">
                              Cash and M-Pesa post a normal sale on this shift.
                              Returned closes the bill with no sale.
                            </p>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </FormDrawer>
  );
}

function LaneChip({
  active,
  onClick,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  count: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "h-8 px-2.5 text-[12px] font-semibold",
        active
          ? "bg-[var(--pos-primary,#0f766e)] text-[var(--pos-primary-ink,#fff)]"
          : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
      <span className="ml-1 tabular-nums">{count}</span>
    </button>
  );
}

function SettleButton({
  disabled,
  onClick,
  icon,
  label,
  quiet,
}: {
  disabled: boolean;
  onClick: () => void;
  icon: ReactNode;
  label: string;
  quiet?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex h-10 items-center justify-center gap-1.5 text-[12px] font-semibold disabled:opacity-40",
        quiet
          ? "border border-border text-foreground"
          : "bg-[var(--pos-primary,#0f766e)] text-[var(--pos-primary-ink,#fff)]",
      )}
    >
      {icon}
      {label}
    </button>
  );
}
