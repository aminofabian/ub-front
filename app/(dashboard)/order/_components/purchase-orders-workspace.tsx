"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  ClipboardCheck,
  Copy,
  FileText,
  History,
  Loader2,
  PackageCheck,
  PackagePlus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShoppingCart,
  Truck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { useDashboard } from "@/components/dashboard-provider";
import { QuickAddSupplierDialog } from "@/components/procurement/quick-add-supplier-dialog";
import {
  fetchItemById,
  fetchPathAPurchaseOrder,
  fetchPathAPurchaseOrders,
  fetchSupplierById,
  fetchSupplierItemLinks,
  fetchSuppliers,
  postPathAPurchaseOrderCancel,
  postPathAPurchaseOrderSend,
  postPathAPurchaseOrderSendToSupplier,
  type PathAPurchaseOrderDetailRecord,
  type PathAPurchaseOrderListRowRecord,
  type SupplierRecord,
} from "@/lib/api";
import { APP_ROUTES } from "@/lib/config";
import { Permission, hasPermission } from "@/lib/permissions";
import { canWriteSuppliers } from "@/lib/supplier-access";
import { displaySupplierName } from "@/lib/supplier-display";
import { cn, formatMoney } from "@/lib/utils";
import { toOrderStatNum } from "@/app/(dashboard)/order/_hooks/use-order-pipeline-stats";
import {
  poReceivePhase,
  type PoReceivePhase,
} from "@/app/(dashboard)/order/_lib/order-lifetime-stats";
import {
  PO_LIST_FILTERS,
  PO_PHASE_COPY,
  formatPoQty,
  matchesPoFilter,
  poOutstandingUnits,
  type PoListFilter,
} from "@/app/(dashboard)/order/_lib/purchase-order-status";

const ALL_STATUSES = ["draft", "sent", "received", "cancelled"];

function formatDay(iso: string | null | undefined): string {
  if (!iso?.trim()) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-KE", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Nairobi",
  });
}

function sortRows(rows: PathAPurchaseOrderListRowRecord[]) {
  return [...rows].sort((a, b) => {
    const at = a.createdAt ? Date.parse(a.createdAt) : 0;
    const bt = b.createdAt ? Date.parse(b.createdAt) : 0;
    if (at !== bt) return bt - at;
    return b.poNumber.localeCompare(a.poNumber);
  });
}

function PhaseBadge({ phase, className }: { phase: PoReceivePhase; className?: string }) {
  const copy = PO_PHASE_COPY[phase];
  return (
    <span
      title={copy.explain}
      className={cn(
        "inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-full border px-2 text-[11px] font-semibold",
        copy.tone,
        className,
      )}
    >
      {copy.label}
    </span>
  );
}

function ReceivedBar({ row }: { row: PathAPurchaseOrderListRowRecord }) {
  const ordered = toOrderStatNum(row.totalOrdered);
  const received = Math.min(ordered, toOrderStatNum(row.totalReceived));
  const pct = ordered > 0 ? Math.round((received / ordered) * 100) : 0;
  return (
    <div className="min-w-[7rem]">
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--order-ink,#15231f)_8%,white)]"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label="Share of this order received"
      >
        <div
          className="h-full rounded-full bg-[var(--pos-primary,#1D4B3B)] transition-[width] duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="mt-1 text-[11px] tabular-nums text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]">
        {formatPoQty(received)} of {formatPoQty(ordered)} received
      </p>
    </div>
  );
}

/** Deliveries & bills, searched to this order's bills (their numbers start with the PO number). */
export function orderBillsHref(poNumber: string): string {
  return `${APP_ROUTES.purchasingAddSupplies}?filter=all&q=${encodeURIComponent(poNumber)}`;
}

/** Opens the receive screen straight into the delivery-with-no-order drawer. */
const NO_ORDER_DELIVERY_HREF = `${APP_ROUTES.orderReceive}?path=no-order`;

/* ------------------------------------------------------------------------ */
/* Getting started                                                          */
/* ------------------------------------------------------------------------ */

function GettingStarted({
  hasSupplier,
  hasOrder,
  hasReceipt,
  canAddSupplier,
  onAddSupplier,
}: {
  hasSupplier: boolean;
  hasOrder: boolean;
  hasReceipt: boolean;
  canAddSupplier: boolean;
  onAddSupplier: () => void;
}) {
  const steps = [
    {
      done: hasSupplier,
      title: "Add a supplier",
      body: "The person or company you buy stock from.",
      action: canAddSupplier ? (
        <button
          type="button"
          onClick={onAddSupplier}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-3 text-[12px] font-semibold text-white"
        >
          <Plus className="size-3.5" aria-hidden />
          Add supplier
        </button>
      ) : null,
    },
    {
      done: hasOrder,
      title: "Create a purchase order",
      body: "List what you want from them and send it. Stock does not change yet.",
      action: hasSupplier ? (
        <Link
          href={APP_ROUTES.orderNew}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-3 text-[12px] font-semibold text-white"
        >
          <ShoppingCart className="size-3.5" aria-hidden />
          New purchase order
        </Link>
      ) : null,
    },
    {
      done: hasReceipt,
      title: "Receive the delivery",
      body: "When goods arrive, count them against the order. Stock goes up now.",
      action: hasOrder ? (
        <Link
          href={APP_ROUTES.orderReceive}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-3 text-[12px] font-semibold text-white"
        >
          <ClipboardCheck className="size-3.5" aria-hidden />
          Receive delivery
        </Link>
      ) : null,
    },
  ];
  const nextIndex = steps.findIndex((step) => !step.done);

  return (
    <section
      aria-labelledby="po-getting-started"
      className="border border-[var(--op-rule,rgba(18,26,22,0.10))] bg-[var(--op-surface,#FCFAF5)] p-4 sm:p-5"
    >
      <h2
        id="po-getting-started"
        className="text-[15px] font-semibold tracking-[-0.02em] text-[var(--order-ink,#121A16)]"
      >
        How buying works
      </h2>
      <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
        A purchase order is what you <strong>ask for</strong>. A delivery is
        what you <strong>actually get</strong>. Your stock only changes when
        you receive a delivery, so a supplier sending less than you ordered is
        never a problem.
      </p>
      <ol className="mt-4 grid gap-2 md:grid-cols-3">
        {steps.map((step, index) => {
          const current = index === nextIndex;
          return (
            <li
              key={step.title}
              className={cn(
                "flex flex-col gap-2 border bg-white p-3",
                current
                  ? "border-[var(--pos-primary,#1D4B3B)]"
                  : "border-[var(--op-rule,rgba(18,26,22,0.10))]",
              )}
            >
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "inline-flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
                    step.done
                      ? "bg-[var(--pos-primary,#1D4B3B)] text-white"
                      : current
                        ? "border-2 border-[var(--pos-primary,#1D4B3B)] text-[var(--pos-primary,#1D4B3B)]"
                        : "border border-[color-mix(in_srgb,var(--order-ink,#121A16)_18%,transparent)] text-[color-mix(in_srgb,var(--order-ink,#121A16)_50%,transparent)]",
                  )}
                  aria-hidden
                >
                  {step.done ? <Check className="size-3.5" /> : index + 1}
                </span>
                <p className="text-[13px] font-semibold text-[var(--order-ink,#121A16)]">
                  {step.title}
                  {step.done ? <span className="sr-only"> (done)</span> : null}
                </p>
              </div>
              <p className="text-[12px] leading-relaxed text-[color-mix(in_srgb,var(--order-ink,#121A16)_60%,transparent)]">
                {step.body}
              </p>
              {current && step.action ? <div className="mt-auto pt-1">{step.action}</div> : null}
            </li>
          );
        })}
      </ol>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
        <span>
          Goods arrived without an order?{" "}
          <Link
            href={NO_ORDER_DELIVERY_HREF}
            className="font-semibold text-[var(--pos-primary,#1D4B3B)] underline underline-offset-2"
          >
            Record a delivery with no order
          </Link>
          . It goes straight into stock.
        </span>
        <span>
          <Link
            href={APP_ROUTES.suppliers}
            className="font-semibold text-[var(--pos-primary,#1D4B3B)] underline underline-offset-2"
          >
            See all your suppliers
          </Link>
        </span>
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------------ */
/* Detail                                                                   */
/* ------------------------------------------------------------------------ */

type LineName = { name: string; sku?: string | null };

function PurchaseOrderDetail({
  poId,
  supplierName: supplierNameHint,
  supplier: supplierHint,
  branchName,
  canWrite,
  currency,
  onBack,
  onChanged,
}: {
  poId: string;
  supplierName: string;
  supplier: SupplierRecord | null;
  branchName: string | null;
  canWrite: boolean;
  currency: string;
  onBack: () => void;
  onChanged: () => void;
}) {
  const { branchId } = useDashboard();
  const [detail, setDetail] = useState<PathAPurchaseOrderDetailRecord | null>(null);
  const [names, setNames] = useState<Record<string, LineName>>({});
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const supplierHintId = supplierHint?.id ?? null;
  const [busy, setBusy] = useState<"send" | "cancel" | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  /**
   * The order's own supplier, looked up from the order when the list has not got it.
   * Sending must know it: portal-linked suppliers need send-to-supplier, not plain send.
   */
  const [fetchedSupplier, setFetchedSupplier] = useState<SupplierRecord | null>(null);
  const supplier =
    detail && supplierHint?.id === detail.supplierId
      ? supplierHint
      : detail && fetchedSupplier?.id === detail.supplierId
        ? fetchedSupplier
        : null;
  const supplierName = supplier
    ? displaySupplierName({ name: supplier.name, code: supplier.code })
    : supplierNameHint;

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    setConfirmCancel(false);
    try {
      const po = await fetchPathAPurchaseOrder(poId);
      setDetail(po);
      if (supplierHintId !== po.supplierId) {
        void fetchSupplierById(po.supplierId, { includeDeleted: true })
          .then(setFetchedSupplier)
          .catch(() => setFetchedSupplier(null));
      }
      const map: Record<string, LineName> = {};
      try {
        const links = await fetchSupplierItemLinks(po.supplierId, {
          branchId: po.branchId || branchId || undefined,
        });
        for (const link of links) {
          map[link.itemId] = { name: link.itemName, sku: link.sku };
        }
      } catch {
        /* fall back to item lookups below */
      }
      const missing = Array.from(
        new Set(po.lines.map((line) => line.itemId).filter((id) => !map[id])),
      ).slice(0, 40);
      if (missing.length > 0) {
        const items = await Promise.all(
          missing.map((id) =>
            fetchItemById(id, { branchId: po.branchId || undefined, toast: false }).catch(
              () => null,
            ),
          ),
        );
        for (const item of items) {
          if (item) map[item.id] = { name: item.name, sku: item.sku };
        }
      }
      setNames(map);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [poId, branchId, supplierHintId]);

  useEffect(() => {
    void load();
  }, [load]);

  const totals = useMemo(() => {
    let ordered = 0;
    let received = 0;
    let value = 0;
    for (const line of detail?.lines ?? []) {
      const qty = toOrderStatNum(line.qtyOrdered);
      ordered += qty;
      received += toOrderStatNum(line.qtyReceived);
      value += qty * toOrderStatNum(line.unitEstimatedCost);
    }
    return { ordered, received, outstanding: Math.max(0, ordered - received), value };
  }, [detail]);

  const phase: PoReceivePhase | null = detail
    ? poReceivePhase({
        id: detail.id,
        supplierId: detail.supplierId,
        branchId: detail.branchId,
        poNumber: detail.poNumber,
        expectedDate: detail.expectedDate,
        status: detail.status,
        lineCount: detail.lines.length,
        totalOrdered: totals.ordered,
        totalReceived: totals.received,
      })
    : null;

  const send = async () => {
    if (!detail || !supplier) return;
    setBusy("send");
    try {
      if (supplier?.marketplaceSupplierId?.trim()) {
        await postPathAPurchaseOrderSendToSupplier(detail.id, { toast: false });
      } else {
        await postPathAPurchaseOrderSend(detail.id);
      }
      toast.success(`${detail.poNumber} sent to ${supplierName}.`, {
        description: "When the goods arrive, receive them here. Stock goes up then.",
      });
      await load();
      onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not send the order");
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    if (!detail) return;
    setBusy("cancel");
    try {
      await postPathAPurchaseOrderCancel(detail.id);
      toast.success(`${detail.poNumber} cancelled. Nothing more will be received on it.`);
      await load();
      onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not cancel the order");
    } finally {
      setBusy(null);
      setConfirmCancel(false);
    }
  };

  // "Partly received" only appears while an order is actually part-way; an
  // order that arrived in one go shows three steps, not a greyed-out skip.
  const steps: { key: string; label: string }[] = [
    { key: "draft", label: "Created" },
    { key: "sent", label: "Sent" },
    ...(phase === "partial" ? [{ key: "partial", label: "Partly received" }] : []),
    { key: "received", label: "Received" },
  ];
  const reachedKey =
    phase === "received"
      ? "received"
      : phase === "partial"
        ? "partial"
        : phase === "in_flight"
          ? "sent"
          : "draft";
  const reached = Math.max(0, steps.findIndex((step) => step.key === reachedKey));

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="flex shrink-0 items-center gap-2 border-b border-[var(--op-rule,rgba(18,26,22,0.10))] px-4 py-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-9 items-center gap-1 text-[12px] font-semibold text-[var(--pos-primary,#1D4B3B)] lg:hidden"
        >
          <ArrowLeft className="size-4" aria-hidden />
          All orders
        </button>
        <button
          type="button"
          onClick={onBack}
          aria-label="Close order"
          className="ml-auto hidden size-8 items-center justify-center text-[color-mix(in_srgb,var(--order-ink,#15231f)_55%,transparent)] hover:text-[var(--order-ink,#15231f)] lg:inline-flex"
        >
          <XCircle className="size-4" aria-hidden />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 [scrollbar-width:thin]">
        {loading && !detail ? (
          <p className="flex items-center gap-2 py-10 text-[13px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_55%,transparent)]">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Loading order…
          </p>
        ) : failed || !detail || !phase ? (
          <div className="py-10 text-center">
            <p className="text-[13px] font-semibold">Could not open this order.</p>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-3 inline-flex min-h-9 items-center gap-1.5 text-[12px] font-semibold text-[var(--pos-primary,#1D4B3B)]"
            >
              <RefreshCw className="size-3.5" aria-hidden />
              Try again
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[color-mix(in_srgb,var(--order-ink,#15231f)_50%,transparent)]">
                  Purchase order
                </p>
                <h2 className="font-mono text-[20px] font-semibold tracking-[-0.02em] text-[var(--order-ink,#15231f)]">
                  {detail.poNumber}
                </h2>
                <p className="mt-0.5 text-[13px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_70%,transparent)]">
                  {supplierName}
                  {branchName ? ` · for ${branchName}` : ""}
                </p>
              </div>
              <PhaseBadge phase={phase} />
            </div>

            {phase !== "cancelled" ? (
              <ol
                className={cn(
                  "mt-4 grid gap-1",
                  steps.length === 4 ? "grid-cols-4" : "grid-cols-3",
                )}
                aria-label="Order progress"
              >
                {steps.map((step, index) => {
                  const done = index <= reached;
                  return (
                    <li key={step.key} className="min-w-0">
                      <div
                        className={cn(
                          "h-1 rounded-full",
                          done
                            ? "bg-[var(--pos-primary,#1D4B3B)]"
                            : "bg-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,white)]",
                        )}
                      />
                      <p
                        className={cn(
                          "mt-1 truncate text-[10px] font-medium",
                          done
                            ? "text-[var(--order-ink,#15231f)]"
                            : "text-[color-mix(in_srgb,var(--order-ink,#15231f)_45%,transparent)]",
                        )}
                      >
                        {step.label}
                        {index === reached ? <span className="sr-only"> (current)</span> : null}
                      </p>
                    </li>
                  );
                })}
              </ol>
            ) : null}

            {/* What to do next */}
            <div className="mt-4 border border-[var(--op-rule,rgba(18,26,22,0.10))] bg-[var(--op-surface,#FCFAF5)] p-3.5">
              <p className="text-[13px] leading-relaxed text-[var(--order-ink,#15231f)]">
                {phase === "draft"
                  ? `This order has not been sent. ${supplierName} cannot see it yet.`
                  : phase === "in_flight"
                    ? `Waiting for ${supplierName} to deliver. When the goods arrive, receive them against this order. Stock goes up then.`
                    : phase === "partial"
                      ? `Part of this order has arrived. ${formatPoQty(totals.outstanding)} still to come. Receive the rest when it arrives.`
                      : phase === "received"
                        ? "Everything on this order arrived and is in your stock. The supplier’s bill is ready to view and pay."
                        : "This order was cancelled. Nothing more will be received on it."}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {phase === "draft" && canWrite ? (
                  <>
                    <button
                      type="button"
                      disabled={busy != null || detail.lines.length === 0 || !supplier}
                      title={!supplier ? "Checking the supplier…" : undefined}
                      onClick={() => void send()}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-3.5 text-[13px] font-semibold text-white disabled:opacity-50"
                    >
                      {busy === "send" ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                      ) : (
                        <Send className="size-4" aria-hidden />
                      )}
                      Send to supplier
                    </button>
                    <Link
                      href={`${APP_ROUTES.orderNew}?edit=${encodeURIComponent(detail.id)}`}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-[2px] border border-[var(--op-rule,rgba(18,26,22,0.14))] bg-white px-3.5 text-[13px] font-semibold text-[var(--order-ink,#15231f)]"
                    >
                      <Pencil className="size-4" aria-hidden />
                      Edit
                    </Link>
                  </>
                ) : null}
                {(phase === "in_flight" || phase === "partial") ? (
                  <Link
                    href={`${APP_ROUTES.orderReceive}?po=${encodeURIComponent(detail.id)}`}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-3.5 text-[13px] font-semibold text-white"
                  >
                    <PackageCheck className="size-4" aria-hidden />
                    {phase === "partial" ? "Receive the rest" : "Receive delivery"}
                  </Link>
                ) : null}
                {phase === "received" ? (
                  <Link
                    href={orderBillsHref(detail.poNumber)}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-[2px] border border-[var(--op-rule,rgba(18,26,22,0.14))] bg-white px-3.5 text-[13px] font-semibold text-[var(--order-ink,#15231f)]"
                  >
                    <FileText className="size-4" aria-hidden />
                    View the bill
                  </Link>
                ) : null}
                {(phase === "received" || phase === "cancelled") && canWrite ? (
                  <Link
                    href={`${APP_ROUTES.orderNew}?reorder=${encodeURIComponent(detail.id)}`}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-[2px] border border-[var(--op-rule,rgba(18,26,22,0.14))] bg-white px-3.5 text-[13px] font-semibold text-[var(--order-ink,#15231f)]"
                  >
                    <Copy className="size-4" aria-hidden />
                    Order again
                  </Link>
                ) : null}
              </div>
              {canWrite && (phase === "draft" || (phase === "in_flight" && totals.received === 0)) ? (
                <div className="mt-3 border-t border-[var(--op-rule,rgba(18,26,22,0.10))] pt-2.5">
                  {confirmCancel ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[12px] text-[var(--order-ink,#15231f)]">
                        Cancel {detail.poNumber}? You cannot receive goods on it afterwards.
                      </p>
                      <button
                        type="button"
                        disabled={busy != null}
                        onClick={() => void cancel()}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-[2px] bg-red-700 px-3 text-[12px] font-semibold text-white disabled:opacity-50"
                      >
                        {busy === "cancel" ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
                        Yes, cancel order
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmCancel(false)}
                        className="inline-flex min-h-9 items-center px-2 text-[12px] font-semibold text-[color-mix(in_srgb,var(--order-ink,#15231f)_62%,transparent)]"
                      >
                        Keep it
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmCancel(true)}
                      className="inline-flex min-h-9 items-center gap-1.5 text-[12px] font-semibold text-red-700"
                    >
                      <XCircle className="size-3.5" aria-hidden />
                      {phase === "draft" ? "Cancel draft" : "Cancel order"}
                    </button>
                  )}
                </div>
              ) : null}
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-[12px] sm:grid-cols-3">
              <div>
                <dt className="text-[color-mix(in_srgb,var(--order-ink,#15231f)_52%,transparent)]">Created</dt>
                <dd className="font-medium">{formatDay(detail.createdAt)}</dd>
              </div>
              <div>
                <dt className="text-[color-mix(in_srgb,var(--order-ink,#15231f)_52%,transparent)]">Expected</dt>
                <dd className="font-medium">{formatDay(detail.expectedDate)}</dd>
              </div>
              <div>
                <dt className="text-[color-mix(in_srgb,var(--order-ink,#15231f)_52%,transparent)]">Estimated value</dt>
                <dd className="font-medium tabular-nums">{formatMoney(totals.value, currency)}</dd>
              </div>
            </dl>

            <h3 className="mt-5 text-[13px] font-semibold text-[var(--order-ink,#15231f)]">
              Items ({detail.lines.length})
            </h3>
            {detail.lines.length === 0 ? (
              <p className="mt-2 text-[12px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]">
                No items on this order.
              </p>
            ) : (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[30rem] text-left text-[12px]">
                  <thead>
                    <tr className="border-b border-[var(--op-rule,rgba(18,26,22,0.10))] text-[11px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_55%,transparent)]">
                      <th scope="col" className="py-2 pr-2 font-medium">Item</th>
                      <th scope="col" className="px-2 py-2 text-right font-medium">Ordered</th>
                      <th scope="col" className="px-2 py-2 text-right font-medium">Received</th>
                      <th scope="col" className="px-2 py-2 text-right font-medium">Still to come</th>
                      <th scope="col" className="py-2 pl-2 text-right font-medium">Est. cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.lines.map((line) => {
                      const ordered = toOrderStatNum(line.qtyOrdered);
                      const received = toOrderStatNum(line.qtyReceived);
                      const toCome = phase === "cancelled" ? 0 : Math.max(0, ordered - received);
                      const meta = names[line.itemId];
                      return (
                        <tr
                          key={line.id}
                          className="border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_6%,transparent)]"
                        >
                          <td className="py-2 pr-2">
                            <p className="font-medium text-[var(--order-ink,#15231f)]">
                              {meta?.name ?? "Item"}
                            </p>
                            {line.purchaseUnit && line.purchaseQty ? (
                              <p className="text-[11px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_52%,transparent)]">
                                {formatPoQty(toOrderStatNum(line.purchaseQty))} {line.purchaseUnit}
                                {line.unitsPerPurchaseUnit
                                  ? ` × ${formatPoQty(toOrderStatNum(line.unitsPerPurchaseUnit))}`
                                  : ""}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums">{formatPoQty(ordered)}</td>
                          <td className="px-2 py-2 text-right tabular-nums">{formatPoQty(received)}</td>
                          <td
                            className={cn(
                              "px-2 py-2 text-right tabular-nums",
                              toCome > 0 && "font-semibold text-[var(--order-ink,#15231f)]",
                            )}
                          >
                            {toCome > 0 ? formatPoQty(toCome) : "—"}
                          </td>
                          <td className="py-2 pl-2 text-right tabular-nums">
                            {formatMoney(ordered * toOrderStatNum(line.unitEstimatedCost), currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-3 text-[11px] leading-relaxed text-[color-mix(in_srgb,var(--order-ink,#15231f)_52%,transparent)]">
              Costs here are estimates from when you ordered. What you actually
              pay is set when you receive the delivery.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* List                                                                     */
/* ------------------------------------------------------------------------ */

export function PurchaseOrdersWorkspace() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { me, business, branches } = useDashboard();
  const canWrite = hasPermission(me?.permissions, Permission.PurchasingPathAWrite);
  const canAddSupplier = canWriteSuppliers(me, business);
  const currency = business?.currency?.trim().toUpperCase() || "KES";

  const [rows, setRows] = useState<PathAPurchaseOrderListRowRecord[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [extraSuppliers, setExtraSuppliers] = useState<Record<string, SupplierRecord>>({});
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  /** null = not chosen yet: show Outstanding when anything is, otherwise All. */
  const [chosenFilter, setFilter] = useState<PoListFilter | null>(null);
  const [query, setQuery] = useState("");
  const [quickSupplierOpen, setQuickSupplierOpen] = useState(false);

  const selectedId = searchParams.get("po");

  const setSelected = useCallback(
    (id: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (id) params.set("po", id);
      else params.delete("po");
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const refresh = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const [orderRows, supplierRows] = await Promise.all([
        fetchPathAPurchaseOrders({ statuses: ALL_STATUSES, toast: false }),
        fetchSuppliers().catch(() => [] as SupplierRecord[]),
      ]);
      setRows(sortRows(orderRows));
      setSuppliers(supplierRows);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // The supplier list is paged at 100; look up any supplier an order names that is not in it.
  // Each id is tried once, so a deleted supplier cannot cause a fetch loop.
  const triedSupplierIds = useRef<Set<string>>(new Set());
  useEffect(() => {
    const known = new Set(suppliers.map((s) => s.id));
    const missing = Array.from(
      new Set(
        rows
          .map((row) => row.supplierId)
          .filter((id) => id && !known.has(id) && !triedSupplierIds.current.has(id)),
      ),
    );
    if (missing.length === 0) return;
    for (const id of missing) triedSupplierIds.current.add(id);
    void Promise.all(
      missing.map((id) => fetchSupplierById(id, { includeDeleted: true }).catch(() => null)),
    ).then((found) => {
      const hits = found.filter((supplier): supplier is SupplierRecord => supplier != null);
      if (hits.length === 0) return;
      setExtraSuppliers((prev) => {
        const next = { ...prev };
        for (const supplier of hits) next[supplier.id] = supplier;
        return next;
      });
    });
  }, [rows, suppliers]);

  const supplierById = useMemo(() => {
    const map: Record<string, SupplierRecord> = { ...extraSuppliers };
    for (const supplier of suppliers) map[supplier.id] = supplier;
    return map;
  }, [suppliers, extraSuppliers]);

  const supplierLabel = useCallback(
    (id: string) => {
      const supplier = supplierById[id];
      return supplier
        ? displaySupplierName({ name: supplier.name, code: supplier.code })
        : "Supplier";
    },
    [supplierById],
  );

  const counts = useMemo(() => {
    const out: Record<PoListFilter, number> = {
      outstanding: 0,
      draft: 0,
      in_flight: 0,
      partial: 0,
      received: 0,
      cancelled: 0,
      all: rows.length,
    };
    for (const row of rows) {
      const phase = poReceivePhase(row);
      out[phase] += 1;
      if (phase === "draft" || phase === "in_flight" || phase === "partial") {
        out.outstanding += 1;
      }
    }
    return out;
  }, [rows]);

  // A shop that receives every order straight away has nothing outstanding;
  // opening on an empty tab hides its past orders, so fall back to All.
  // Decided once, from the first load, so a background refresh never flips tabs.
  const [initialFilter, setInitialFilter] = useState<PoListFilter | null>(null);
  if (initialFilter === null && !loading) {
    setInitialFilter(counts.outstanding > 0 ? "outstanding" : "all");
  }
  const filter: PoListFilter = chosenFilter ?? initialFilter ?? "outstanding";

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (!matchesPoFilter(row, filter)) return false;
      if (!q) return true;
      return (
        row.poNumber.toLowerCase().includes(q) ||
        supplierLabel(row.supplierId).toLowerCase().includes(q)
      );
    });
  }, [rows, filter, query, supplierLabel]);

  const hasSupplier = suppliers.length > 0 || Object.keys(extraSuppliers).length > 0;
  const hasOrder = rows.length > 0;
  const hasReceipt = rows.some((row) => toOrderStatNum(row.totalReceived) > 0);
  const showGettingStarted = !loading && !loadFailed && (!hasSupplier || !hasOrder || !hasReceipt) && rows.length < 3;

  const selectedRow = selectedId ? rows.find((row) => row.id === selectedId) ?? null : null;
  const branchName = (id: string | null | undefined) =>
    branches.find((branch) => branch.id === id)?.name ?? null;

  const emptyCopy: Record<PoListFilter, string> = {
    outstanding: "Nothing outstanding. Every order has been received or cancelled.",
    draft: "No drafts. Use Save as draft on a new order to finish it later.",
    in_flight: "No orders waiting for delivery.",
    partial: "No orders partly received.",
    received: "No orders fully received yet.",
    cancelled: "No cancelled orders.",
    all: "No purchase orders yet.",
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-3 pb-6 pt-2 sm:px-1 lg:h-full lg:pb-2">
      {/* Page heading */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1
            className="text-[1.7rem] font-normal tracking-[-0.03em] text-[var(--op-ink,#121A16)] sm:text-[2rem]"
            style={{ fontFamily: 'var(--font-cormorant), Georgia, "Times New Roman", serif' }}
          >
            Purchase orders
          </h1>
          <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
            What you have asked suppliers to send. An order does not change
            your stock. Stock goes up when you receive the delivery.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={APP_ROUTES.orderHistory}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-[2px] border border-[var(--op-rule,rgba(18,26,22,0.14))] bg-white px-3.5 text-[13px] font-semibold text-[var(--order-ink,#15231f)]"
          >
            <History className="size-4" aria-hidden />
            History
          </Link>
          <Link
            href={APP_ROUTES.suppliers}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-[2px] border border-[var(--op-rule,rgba(18,26,22,0.14))] bg-white px-3.5 text-[13px] font-semibold text-[var(--order-ink,#15231f)]"
          >
            <Truck className="size-4" aria-hidden />
            Suppliers
          </Link>
          <Link
            href={NO_ORDER_DELIVERY_HREF}
            title="Goods arrived without a purchase order: record them straight into stock."
            className="inline-flex min-h-10 items-center gap-1.5 rounded-[2px] border border-[var(--op-rule,rgba(18,26,22,0.14))] bg-white px-3.5 text-[13px] font-semibold text-[var(--order-ink,#15231f)]"
          >
            <PackagePlus className="size-4" aria-hidden />
            Delivery with no order
          </Link>
          <Link
            href={APP_ROUTES.orderReceive}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-[2px] border border-[var(--op-rule,rgba(18,26,22,0.14))] bg-white px-3.5 text-[13px] font-semibold text-[var(--order-ink,#15231f)]"
          >
            <ClipboardCheck className="size-4" aria-hidden />
            Receive delivery
          </Link>
          {canWrite ? (
            hasSupplier || loading ? (
              <Link
                href={APP_ROUTES.orderNew}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-3.5 text-[13px] font-semibold text-white"
              >
                <Plus className="size-4" aria-hidden />
                New purchase order
              </Link>
            ) : canAddSupplier ? (
              <button
                type="button"
                onClick={() => setQuickSupplierOpen(true)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-3.5 text-[13px] font-semibold text-white"
              >
                <Truck className="size-4" aria-hidden />
                Add a supplier first
              </button>
            ) : null
          ) : null}
        </div>
      </header>

      {showGettingStarted ? (
        <GettingStarted
          hasSupplier={hasSupplier}
          hasOrder={hasOrder}
          hasReceipt={hasReceipt}
          canAddSupplier={canAddSupplier}
          onAddSupplier={() => setQuickSupplierOpen(true)}
        />
      ) : null}

      <div
        className={cn(
          "grid min-h-0 flex-1 gap-3",
          selectedId ? "lg:grid-cols-[minmax(0,1fr)_minmax(24rem,30rem)]" : "grid-cols-1",
        )}
      >
        {/* List */}
        <section
          aria-label="Purchase order list"
          className={cn(
            "flex min-h-0 flex-col border border-[var(--op-rule,rgba(18,26,22,0.10))] bg-white",
            selectedId && "max-lg:hidden",
          )}
        >
          <div className="flex flex-col gap-2 border-b border-[var(--op-rule,rgba(18,26,22,0.10))] p-2.5 xl:flex-row xl:items-center">
            <div
              role="tablist"
              aria-label="Filter orders by status"
              className="flex min-w-0 flex-1 flex-wrap gap-1"
            >
              {PO_LIST_FILTERS.map((option) => {
                const active = filter === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(option.id)}
                    className={cn(
                      "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-colors",
                      active
                        ? "bg-[var(--pos-primary,#1D4B3B)] text-white"
                        : "text-[color-mix(in_srgb,var(--order-ink,#15231f)_65%,transparent)] hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_5%,white)]",
                    )}
                  >
                    {option.label}
                    <span
                      className={cn(
                        "tabular-nums text-[11px]",
                        active ? "text-white/80" : "text-[color-mix(in_srgb,var(--order-ink,#15231f)_45%,transparent)]",
                      )}
                    >
                      {counts[option.id]}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="relative xl:w-56">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[color-mix(in_srgb,var(--order-ink,#15231f)_40%,transparent)]" aria-hidden />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Order number or supplier"
                aria-label="Search purchase orders"
                className="h-9 w-full rounded-[2px] border border-[var(--op-rule,rgba(18,26,22,0.12))] bg-white pl-8 pr-2 text-[13px] outline-none focus:border-[var(--pos-primary,#1D4B3B)]"
              />
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
            {loading && rows.length === 0 ? (
              <p className="flex items-center justify-center gap-2 py-14 text-[13px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_55%,transparent)]">
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Loading purchase orders…
              </p>
            ) : loadFailed ? (
              <div className="py-14 text-center">
                <p className="text-[13px] font-semibold">Could not load purchase orders.</p>
                <button
                  type="button"
                  onClick={() => void refresh()}
                  className="mt-3 inline-flex min-h-9 items-center gap-1.5 text-[12px] font-semibold text-[var(--pos-primary,#1D4B3B)]"
                >
                  <RefreshCw className="size-3.5" aria-hidden />
                  Try again
                </button>
              </div>
            ) : visible.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <ShoppingCart className="mx-auto size-6 text-[color-mix(in_srgb,var(--order-ink,#15231f)_35%,transparent)]" aria-hidden />
                <p className="mt-2 text-[13px] font-semibold text-[var(--order-ink,#15231f)]">
                  {query.trim() ? `No orders match “${query.trim()}”.` : emptyCopy[filter]}
                </p>
                {!query.trim() && rows.length === 0 && canWrite && hasSupplier ? (
                  <>
                    <p className="mx-auto mt-1 max-w-sm text-[12px] leading-relaxed text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]">
                      Create one when you want to ask a supplier for stock.
                      Goods that turn up without an order can be recorded
                      under Receive delivery.
                    </p>
                    <Link
                      href={APP_ROUTES.orderNew}
                      className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-3.5 text-[13px] font-semibold text-white"
                    >
                      <Plus className="size-4" aria-hidden />
                      New purchase order
                    </Link>
                  </>
                ) : null}
                {!query.trim() && filter !== "all" && rows.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setFilter("all")}
                    className="mt-3 inline-flex min-h-9 items-center text-[12px] font-semibold text-[var(--pos-primary,#1D4B3B)]"
                  >
                    Show all orders
                  </button>
                ) : null}
              </div>
            ) : (
              <>
                {/* Wide: table */}
                <table className="hidden w-full text-left text-[13px] md:table">
                  <thead className="sticky top-0 z-[1] bg-white">
                    <tr className="border-b border-[var(--op-rule,rgba(18,26,22,0.10))] text-[11px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_55%,transparent)]">
                      <th scope="col" className="px-3 py-2 font-medium">Order</th>
                      <th scope="col" className="px-3 py-2 font-medium">Supplier</th>
                      <th scope="col" className="px-3 py-2 font-medium">Created</th>
                      <th scope="col" className="px-3 py-2 font-medium">Received</th>
                      <th scope="col" className="px-3 py-2 font-medium">Status</th>
                      <th scope="col" className="w-8 px-2 py-2"><span className="sr-only">Open</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((row) => {
                      const phase = poReceivePhase(row);
                      const active = row.id === selectedId;
                      return (
                        <tr
                          key={row.id}
                          onClick={() => setSelected(row.id)}
                          className={cn(
                            "cursor-pointer border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_6%,transparent)] transition-colors",
                            active
                              ? "bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_7%,white)]"
                              : "hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_3%,white)]",
                          )}
                        >
                          <td className="px-3 py-2.5">
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                setSelected(row.id);
                              }}
                              className="font-mono text-[13px] font-semibold text-[var(--order-ink,#15231f)] hover:underline"
                            >
                              {row.poNumber}
                            </button>
                            <p className="text-[11px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_52%,transparent)]">
                              {row.lineCount} item{row.lineCount === 1 ? "" : "s"}
                            </p>
                          </td>
                          <td className="max-w-[14rem] truncate px-3 py-2.5">{supplierLabel(row.supplierId)}</td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-[12px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_70%,transparent)]">
                            {formatDay(row.createdAt)}
                          </td>
                          <td className="px-3 py-2.5">
                            {phase === "draft" ? (
                              <span className="text-[12px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_50%,transparent)]">Not sent</span>
                            ) : (
                              <ReceivedBar row={row} />
                            )}
                          </td>
                          <td className="px-3 py-2.5"><PhaseBadge phase={phase} /></td>
                          <td className="px-2 py-2.5 text-[color-mix(in_srgb,var(--order-ink,#15231f)_35%,transparent)]">
                            <ChevronRight className="size-4" aria-hidden />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                {/* Narrow: cards */}
                <ul className="divide-y divide-[color-mix(in_srgb,var(--order-ink,#15231f)_7%,transparent)] md:hidden">
                  {visible.map((row) => {
                    const phase = poReceivePhase(row);
                    const outstanding = poOutstandingUnits(row);
                    return (
                      <li key={row.id}>
                        <button
                          type="button"
                          onClick={() => setSelected(row.id)}
                          className="flex w-full items-start gap-3 px-3 py-3 text-left active:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_4%,white)]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate text-[14px] font-semibold text-[var(--order-ink,#15231f)]">
                                {supplierLabel(row.supplierId)}
                              </p>
                              <PhaseBadge phase={phase} />
                            </div>
                            <p className="mt-0.5 text-[12px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]">
                              <span className="font-mono">{row.poNumber}</span> · {formatDay(row.createdAt)} ·{" "}
                              {row.lineCount} item{row.lineCount === 1 ? "" : "s"}
                            </p>
                            {phase === "in_flight" || phase === "partial" ? (
                              <p className="mt-1 text-[12px] font-medium text-[var(--order-ink,#15231f)]">
                                {formatPoQty(outstanding)} still to come
                              </p>
                            ) : null}
                          </div>
                          <ChevronRight className="mt-1 size-4 shrink-0 text-[color-mix(in_srgb,var(--order-ink,#15231f)_35%,transparent)]" aria-hidden />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        </section>

        {/* Detail */}
        {selectedId ? (
          <section
            aria-label="Purchase order details"
            className="flex min-h-[60vh] flex-col border border-[var(--op-rule,rgba(18,26,22,0.10))] lg:min-h-0"
          >
            <PurchaseOrderDetail
              key={selectedId}
              poId={selectedId}
              supplierName={selectedRow ? supplierLabel(selectedRow.supplierId) : "the supplier"}
              supplier={selectedRow ? supplierById[selectedRow.supplierId] ?? null : null}
              branchName={branches.length > 1 && selectedRow ? branchName(selectedRow.branchId) : null}
              canWrite={canWrite}
              currency={currency}
              onBack={() => setSelected(null)}
              onChanged={() => void refresh()}
            />
          </section>
        ) : null}
      </div>

      <QuickAddSupplierDialog
        open={quickSupplierOpen}
        onOpenChange={setQuickSupplierOpen}
        onCreated={(created) => {
          setSuppliers((prev) => (prev.some((s) => s.id === created.id) ? prev : [created, ...prev]));
          router.push(`${APP_ROUTES.orderNew}?sid=${encodeURIComponent(created.id)}`);
        }}
      />
    </div>
  );
}
