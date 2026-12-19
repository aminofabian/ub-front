"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Check,
  Download,
  ExternalLink,
  History,
  Loader2,
  MessageCircle,
  Package,
  Plus,
  Printer,
  RefreshCw,
  Send,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { useDashboard } from "@/components/dashboard-provider";
import { FormDrawer } from "@/components/form-drawer";
import { CashierPrintPicker } from "@/components/order/cashier-print-picker";
import { Button } from "@/components/ui/button";
import {
  addItemSupplierLink,
  addSupplierReplenishmentLine,
  deleteSupplierReplenishmentLine,
  discardSupplierReplenishmentDraft,
  fetchSupplierContacts,
  fetchSupplierItemLinks,
  fetchSupplierReplenishmentOrder,
  fetchSupplierReplenishmentOrders,
  patchItemSupplierLink,
  patchSupplierReplenishmentLine,
  postPathAPurchaseOrderSend,
  postPathAPurchaseOrderSendToSupplier,
  postSupplierReplenishmentOrder,
  postSupplierReplenishmentPrint,
  recordSupplierReplenishmentActivity,
  type SupplierContactRecord,
  type SupplierItemLinkRecord,
  type SupplierReplenishmentLineRecord,
  type SupplierRecord,
  type SupplierReplenishmentGenerateRecord,
  type SupplierReplenishmentHistoryRowRecord,
  type SupplierReplenishmentOrderRecord,
} from "@/lib/api";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";
import { canLinkSupplierProducts } from "@/lib/supplier-access";
import { displaySupplierName } from "@/lib/supplier-display";
import { buildSupplierOrderPdf, supplierOrderPdfFilename } from "@/lib/supplier-order-pdf";
import { printTillSlip } from "@/lib/desktop-print";
import { describeTillSend } from "@/lib/till-remote-print";
import type { TillSlip } from "@/lib/till-slip";
import { cn, formatMoney } from "@/lib/utils";
import {
  buildMarketplaceOrderText,
  downloadBlob,
  buildWhatsAppOrderUrl,
} from "@/app/marketplace/_lib/marketplace-order-pdf";

type Action = "save" | "download" | "share" | "send" | "discard" | "add" | "pack" | "print" | null;

/** Common supplier pack words offered as suggestions, not a closed list. */
const PACK_UNIT_SUGGESTIONS = [
  "pack",
  "carton",
  "tray",
  "crate",
  "dozen",
  "bale",
  "box",
  "bag",
  "sack",
  "roll",
  "tin",
  "bottle",
];

const ACTIVITY_LABELS: Record<string, string> = {
  generated: "Generated",
  edited: "Edited",
  downloaded: "Downloaded",
  shared: "Shared",
  sent: "Sent",
  discarded: "Discarded",
  printed: "Printed",
  refreshed: "Refreshed",
  filtered: "Filtered for movement",
};

type ActivityWindow = 0 | 7 | 30;

const ACTIVITY_FILTER_NOT_APPLIED =
  "The server did not apply the movement filter. Restart or update the backend, then choose the period again.";

const ACTIVITY_OPTIONS: { value: ActivityWindow; label: string }[] = [
  { value: 0, label: "Any time" },
  { value: 7, label: "Last 7 days" },
  { value: 30, label: "Last 30 days" },
];

function activityWindowKey(businessId: string | null | undefined): string {
  return `palmart:supplier-order-activity-window:v1:${businessId?.trim() || "default"}`;
}

function readActivityWindow(businessId: string | null | undefined): ActivityWindow {
  if (typeof window === "undefined") return 0;
  try {
    const value = Number(window.localStorage.getItem(activityWindowKey(businessId)));
    return value === 7 || value === 30 ? value : 0;
  } catch {
    return 0;
  }
}

function rememberActivityWindow(
  businessId: string | null | undefined,
  windowDays: ActivityWindow,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(activityWindowKey(businessId), String(windowDays));
  } catch {
    /* the filter still applies to this check when storage is unavailable */
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong";
}

function toNumber(value: number | string | null | undefined): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/** Barcode first (it is what the till scans), SKU as fallback. */
function lineCode(line: SupplierReplenishmentLineRecord): string {
  return line.barcode?.trim() || line.sku?.trim() || "";
}

/** One short facts line — the longer reason lives in the hover title. */
function lineMeta(line: SupplierReplenishmentLineRecord): string {
  const parts: string[] = [];
  const code = lineCode(line);
  if (code) parts.push(code);
  const movement = lineMovement(line);
  if (movement) parts.push(movement);
  if (line.purchaseCount > 0) {
    parts.push(`usual ${Math.ceil(toNumber(line.historicalAvgQty))}`);
  }
  const inbound = toNumber(line.inboundQty);
  if (inbound > 0) parts.push(`${inbound} on order`);
  return parts.join(" · ");
}

function relativeActivity(iso: string | null | undefined): string {
  if (!iso) return "";
  const time = new Date(iso).getTime();
  if (!Number.isFinite(time)) return "";
  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Intl.DateTimeFormat("en-KE", { day: "numeric", month: "short" }).format(
    new Date(time),
  );
}

function lineMovement(line: SupplierReplenishmentLineRecord): string {
  const parts: string[] = [];
  if (line.lastSoldAt) parts.push(`sold ${relativeActivity(line.lastSoldAt)}`);
  if (line.lastBoughtAt) parts.push(`bought ${relativeActivity(line.lastBoughtAt)}`);
  return parts.join(" · ");
}

function formatActivityAt(iso: string): string {
  return new Intl.DateTimeFormat("en-KE", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

function lineTitle(line: SupplierReplenishmentLineRecord): string {
  const past =
    line.purchaseCount > 0
      ? ` · ${line.purchaseCount} past purchase${line.purchaseCount === 1 ? "" : "s"}`
      : "";
  const movement = [
    line.lastSoldAt ? `Last sold ${formatActivityAt(line.lastSoldAt)}` : null,
    line.lastBoughtAt ? `Last bought ${formatActivityAt(line.lastBoughtAt)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return `${line.evidence}${past}${movement ? ` · ${movement}` : ""}`;
}

function statusLabel(status: string): string {
  switch (status.toLowerCase()) {
    case "draft":
      return "Draft";
    case "sent":
      return "Sent";
    case "cancelled":
      return "Cancelled";
    case "received":
      return "Received";
    default:
      return status;
  }
}

function statusTone(status: string): string {
  switch (status.toLowerCase()) {
    case "draft":
      return "border-amber-500/40 bg-amber-50 text-amber-800";
    case "sent":
      return "border-sky-500/40 bg-sky-50 text-sky-800";
    case "received":
      return "border-emerald-500/40 bg-emerald-50 text-emerald-800";
    default:
      return "border-border bg-muted text-muted-foreground";
  }
}

function ActivityFilterBar({
  value,
  onSelect,
  busy,
  dirty,
  summaryCount,
  skipped,
}: {
  value: ActivityWindow;
  onSelect: (next: ActivityWindow) => void;
  busy: boolean;
  dirty: boolean;
  /** Null while no generation summary is available for the chosen window. */
  summaryCount: number | null;
  skipped: { itemId: string; itemName: string }[];
}) {
  return (
    <div className="mb-3 border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-[color-mix(in_srgb,var(--order-ink,#15231f)_2.5%,white)] px-3 py-2.5">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 max-w-[36rem]">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
            <Activity
              className="size-3.5 text-[var(--pos-primary,#1D4B3B)]"
              aria-hidden
            />
            Only products that moved
          </p>
          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
            Sold to a customer or bought from a supplier in the chosen period. Quiet
            products come off the auto-generated draft.
          </p>
        </div>
        <div
          role="group"
          aria-label="Only include products sold or bought in the last"
          className="inline-flex shrink-0 overflow-hidden rounded-[2px] border border-[color-mix(in_srgb,var(--order-ink,#15231f)_16%,transparent)] bg-white"
        >
          {ACTIVITY_OPTIONS.map((option) => {
            const selected = value === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={selected}
                disabled={busy || dirty}
                title={
                  dirty
                    ? "Save your line changes before switching the filter."
                    : undefined
                }
                className={cn(
                  "h-8 border-r border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] px-2.5 text-[11px] font-semibold transition-colors last:border-r-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--pos-primary,#1D4B3B)] disabled:cursor-not-allowed disabled:opacity-50",
                  selected
                    ? "bg-[var(--pos-primary,#1D4B3B)] text-white"
                    : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                )}
                onClick={() => onSelect(option.value)}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {dirty ? (
        <p className="mt-1.5 text-[11px] text-amber-700">
          Save your line changes before switching the filter.
        </p>
      ) : null}

      {summaryCount !== null ? (
        <div className="mt-2 border-t border-[color-mix(in_srgb,var(--order-ink,#15231f)_10%,transparent)] pt-2">
          <p className="text-[11px] font-semibold text-foreground">
            {summaryCount > 0
              ? `${summaryCount} quiet low-stock product${
                  summaryCount === 1 ? "" : "s"
                } left out of this check.`
              : "No quiet low-stock products were left out of this check."}
          </p>
          {skipped.length > 0 ? (
            <details className="mt-1">
              <summary className="cursor-pointer text-[11px] font-semibold text-muted-foreground hover:text-foreground">
                See what the filter left out ({skipped.length})
              </summary>
              <ul className="mt-1.5 grid gap-1 text-[11px] text-muted-foreground sm:grid-cols-2">
                {skipped.slice(0, 30).map((row) => (
                  <li key={row.itemId} className="flex min-w-0 justify-between gap-3">
                    <span className="min-w-0 truncate">{row.itemName}</span>
                    <span className="shrink-0">
                      no sale or purchase in {value} days
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function SupplierOrderDrawer({
  open,
  supplier,
  branchId,
  canSend,
  onClose,
  onOrderChanged,
}: {
  open: boolean;
  supplier: SupplierRecord | null;
  branchId: string;
  /** purchasing.path_a.write — final send and the full order desk stay there. */
  canSend: boolean;
  onClose: () => void;
  onOrderChanged?: () => void;
}) {
  const { me, business, branches } = useDashboard();
  const currency = business?.currency?.trim() || "KES";
  const businessId = business?.id;
  const branch = branches.find((b) => b.id === branchId) ?? null;

  const [generateResult, setGenerateResult] =
    useState<SupplierReplenishmentGenerateRecord | null>(null);
  const [order, setOrder] = useState<SupplierReplenishmentOrderRecord | null>(null);
  const [activityWindow, setActivityWindow] = useState<ActivityWindow>(0);
  const [history, setHistory] = useState<SupplierReplenishmentHistoryRowRecord[]>([]);
  const [contacts, setContacts] = useState<SupplierContactRecord[]>([]);
  const [links, setLinks] = useState<SupplierItemLinkRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState<Action>(null);
  const [qtyDraft, setQtyDraft] = useState<Record<string, string>>({});
  const [costDraft, setCostDraft] = useState<Record<string, string>>({});
  const [totalDraft, setTotalDraft] = useState<Record<string, string>>({});
  const [packCountDraft, setPackCountDraft] = useState<Record<string, string>>({});
  const [addItemId, setAddItemId] = useState("");
  const [addQty, setAddQty] = useState("1");
  const [addCost, setAddCost] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [printCashierIds, setPrintCashierIds] = useState<string[]>([]);
  const [packEditItemId, setPackEditItemId] = useState<string | null>(null);
  const [packSizeDraft, setPackSizeDraft] = useState("");
  const [packUnitDraft, setPackUnitDraft] = useState("");
  const [packError, setPackError] = useState<string | null>(null);
  const requestSeq = useRef(0);

  const supplierId = supplier?.id ?? "";

  const rememberOrder = useCallback((next: SupplierReplenishmentOrderRecord | null) => {
    setOrder(next);
    if (!next) {
      setQtyDraft({});
      setCostDraft({});
      setTotalDraft({});
      setPackCountDraft({});
      return;
    }
    setQtyDraft(
      Object.fromEntries(
        next.lines.map((line) => [line.id, String(toNumber(line.qtyOrdered))]),
      ),
    );
    setCostDraft(
      Object.fromEntries(
        next.lines.map((line) => [line.id, String(toNumber(line.unitEstimatedCost))]),
      ),
    );
    setTotalDraft(
      Object.fromEntries(
        next.lines.map((line) => [line.id, String(toNumber(line.lineTotal))]),
      ),
    );
    setPackCountDraft({});
  }, []);

  const refreshHistory = useCallback(async (id: string) => {
    try {
      setHistory(await fetchSupplierReplenishmentOrders(id, { toast: false }));
    } catch {
      /* history is secondary; keep what we have */
    }
  }, []);

  const loadOrder = useCallback(
    async (id: string, poId: string) => {
      setAction("save");
      setError(null);
      try {
        const next = await fetchSupplierReplenishmentOrder(id, poId);
        rememberOrder(next);
        setGenerateResult(null);
        setConfirmDiscard(false);
      } catch (e) {
        toast.error(errorText(e));
      } finally {
        setAction(null);
      }
    },
    [rememberOrder],
  );

  const generate = useCallback(async () => {
    if (!supplier) return;
    if (!branchId.trim()) {
      setError("Choose a branch before generating a supplier order.");
      return;
    }
    setLoading(true);
    setError(null);
    setConfirmDiscard(false);
    try {
      const result = await postSupplierReplenishmentOrder(supplier.id, {
        branchId,
        activityWindowDays: activityWindow,
      });
      if (activityWindow > 0 && result.activityWindowDays !== activityWindow) {
        setError(ACTIVITY_FILTER_NOT_APPLIED);
        setActivityWindow(0);
      }
      setGenerateResult(result);
      rememberOrder(result.order);
      setAction(null);
      void refreshHistory(supplier.id);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [activityWindow, branchId, rememberOrder, refreshHistory, supplier]);

  useEffect(() => {
    if (!open || !supplier) return;
    const seq = ++requestSeq.current;
    setGenerateResult(null);
    setOrder(null);
    setError(null);
    setHistory([]);
    setContacts([]);
    setLinks([]);
    setConfirmDiscard(false);
    setPrintOpen(false);
    setPrintCashierIds([]);
    setPackEditItemId(null);
    setPackSizeDraft("");
    setPackUnitDraft("");
    setPackError(null);
    setAddItemId("");
    setAddQty("1");
    setAddCost("");
    setLoading(true);
    setAction(null);
    const storedWindow = readActivityWindow(businessId);
    setActivityWindow(storedWindow);

    void (async () => {
      if (!branchId.trim()) {
        if (seq === requestSeq.current) {
          setError("Choose a branch before generating a supplier order.");
          setLoading(false);
        }
        return;
      }
      try {
        const result = await postSupplierReplenishmentOrder(supplier.id, {
          branchId,
          activityWindowDays: storedWindow,
        });
        if (seq !== requestSeq.current) return;
        if (storedWindow > 0 && result.activityWindowDays !== storedWindow) {
          setError(ACTIVITY_FILTER_NOT_APPLIED);
          setActivityWindow(0);
        }
        setGenerateResult(result);
        rememberOrder(result.order);
        void refreshHistory(supplier.id);
      } catch (e) {
        if (seq === requestSeq.current) setError(errorText(e));
      } finally {
        if (seq === requestSeq.current) setLoading(false);
      }
    })();
    void fetchSupplierReplenishmentOrders(supplier.id, { toast: false })
      .then((rows) => {
        if (seq === requestSeq.current) setHistory(rows);
      })
      .catch(() => {});
    void fetchSupplierContacts(supplier.id)
      .then((rows) => {
        if (seq === requestSeq.current) setContacts(rows);
      })
      .catch(() => {});
    void fetchSupplierItemLinks(supplier.id, { branchId: branchId || undefined })
      .then((rows) => {
        if (seq === requestSeq.current) setLinks(rows.filter((row) => row.active));
      })
      .catch(() => {});
    // `supplier` is the row the page opened the drawer with; its id is the identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, supplierId, branchId, businessId, rememberOrder, refreshHistory]);

  const supplierPhone = useMemo(() => {
    const primary =
      contacts.find((c) => c.primaryContact && c.phone?.trim())?.phone?.trim() ||
      contacts.find((c) => c.phone?.trim())?.phone?.trim() ||
      supplier?.payoutPhone?.trim() ||
      "";
    return primary;
  }, [contacts, supplier?.payoutPhone]);

  const supplierContactName = useMemo(() => {
    return (
      contacts.find((c) => c.primaryContact && c.name?.trim())?.name?.trim() ||
      contacts.find((c) => c.name?.trim())?.name?.trim() ||
      ""
    );
  }, [contacts]);

  const dirtyLines = useMemo(() => {
    if (!order) return [];
    return order.lines.filter((line) => {
      const nextQty = Number(qtyDraft[line.id] ?? toNumber(line.qtyOrdered));
      const nextCost = Number(costDraft[line.id] ?? toNumber(line.unitEstimatedCost));
      return (
        !Number.isFinite(nextQty) ||
        nextQty <= 0 ||
        !Number.isFinite(nextCost) ||
        nextCost < 0 ||
        Math.abs(nextQty - toNumber(line.qtyOrdered)) > 1e-9 ||
        Math.abs(nextCost - toNumber(line.unitEstimatedCost)) > 1e-9
      );
    });
  }, [order, qtyDraft, costDraft]);

  const hasDirty = dirtyLines.length > 0;
  const editable = Boolean(order?.editable);

  const applyActivityWindow = useCallback(
    async (next: ActivityWindow) => {
      if (!supplier || next === activityWindow || loading || action !== null) return;
      if (hasDirty) {
        toast.message("Save your line changes before changing the movement filter.");
        return;
      }
      setLoading(true);
      setError(null);
      setConfirmDiscard(false);
      try {
        const result = await postSupplierReplenishmentOrder(supplier.id, {
          branchId,
          activityWindowDays: next,
        });
        if (next > 0 && result.activityWindowDays !== next) {
          setError(ACTIVITY_FILTER_NOT_APPLIED);
          return;
        }
        setActivityWindow(next);
        rememberActivityWindow(businessId, next);
        setGenerateResult(result);
        rememberOrder(result.order);
        void refreshHistory(supplier.id);
      } catch (e) {
        setError(errorText(e));
      } finally {
        setLoading(false);
      }
    },
    [
      action,
      activityWindow,
      branchId,
      businessId,
      hasDirty,
      loading,
      rememberOrder,
      refreshHistory,
      supplier,
    ],
  );

  const linkByItem = useMemo(() => {
    const map = new Map<string, SupplierItemLinkRecord>();
    for (const link of links) map.set(link.itemId, link);
    return map;
  }, [links]);
  const canSetPack =
    canLinkSupplierProducts(me, business) ||
    hasPermission(me?.permissions, Permission.CatalogItemsWrite);

  const openPackEditor = (line: SupplierReplenishmentLineRecord) => {
    const link = linkByItem.get(line.itemId);
    const size = link?.packSize != null ? toNumber(link.packSize) : 0;
    setPackEditItemId(line.itemId);
    setPackSizeDraft(size > 1 ? String(size) : "");
    setPackUnitDraft(link?.packUnit?.trim() || "");
    setPackError(null);
    setError(null);
  };

  const handleSavePack = async (line: SupplierReplenishmentLineRecord) => {
    if (!supplier) return;
    const unit = packUnitDraft.trim();
    if (!unit) {
      setPackError("Type the unit this supplier uses — e.g. carton, tray or pack.");
      return;
    }
    const size = Number(packSizeDraft);
    if (!Number.isFinite(size) || size < 2) {
      setPackError("How many singles are in one " + unit + "? Enter 2 or more.");
      return;
    }
    setPackError(null);
    setAction("pack");
    setError(null);
    try {
      const link = linkByItem.get(line.itemId);
      if (link) {
        await patchItemSupplierLink(line.itemId, link.id, {
          packSize: size,
          packUnit: unit,
        });
      } else {
        await addItemSupplierLink(line.itemId, {
          supplierId: supplier.id,
          packSize: size,
          packUnit: unit,
        });
      }
      const freshLinks = await fetchSupplierItemLinks(supplier.id, {
        branchId: branchId || undefined,
      });
      setLinks(freshLinks.filter((row) => row.active));
      setPackCountDraft({});
      if (editable) {
        setQtyDraft((prev) => {
          const current = Number(prev[line.id] ?? toNumber(line.qtyOrdered));
          const base = Number.isFinite(current) && current > 0 ? current : 1;
          return { ...prev, [line.id]: String(Math.ceil(base / size) * size) };
        });
      }
      setPackEditItemId(null);
      setPackError(null);
      toast.success(
        editable
          ? `Saved: 1 ${unit} = ${size} singles for ${line.itemName}. Quantity rounded up — save the draft to keep it.`
          : `Saved: 1 ${unit} = ${size} singles for ${line.itemName}.`,
      );
    } catch (e) {
      setError(errorText(e));
      toast.error(errorText(e));
    } finally {
      setAction(null);
    }
  };

  const handleClearPack = async (line: SupplierReplenishmentLineRecord) => {
    if (!supplier) return;
    const link = linkByItem.get(line.itemId);
    if (!link) {
      setPackEditItemId(null);
      return;
    }
    setPackError(null);
    setAction("pack");
    setError(null);
    try {
      await patchItemSupplierLink(line.itemId, link.id, { packUnit: "" });
      const freshLinks = await fetchSupplierItemLinks(supplier.id, {
        branchId: branchId || undefined,
      });
      setLinks(freshLinks.filter((row) => row.active));
      setPackCountDraft({});
      setPackEditItemId(null);
      toast.success(`${line.itemName} will be ordered as singles.`);
    } catch (e) {
      setError(errorText(e));
      toast.error(errorText(e));
    } finally {
      setAction(null);
    }
  };

  const liveLineTotal = useCallback(
    (lineId: string): number => {
      const typed = totalDraft[lineId];
      if (typed !== undefined && typed.trim() !== "" && Number.isFinite(Number(typed))) {
        return Number(typed);
      }
      const qty = Number(qtyDraft[lineId]);
      const cost = Number(costDraft[lineId] ?? 0);
      return Number.isFinite(qty) && Number.isFinite(cost) ? qty * cost : 0;
    },
    [totalDraft, qtyDraft, costDraft],
  );
  const liveTotal = useMemo(() => {
    if (!order) return 0;
    return order.lines.reduce((sum, line) => sum + liveLineTotal(line.id), 0);
  }, [order, liveLineTotal]);

  const setLineTotalDraft = useCallback((lineId: string, amount: number | null) => {
    setTotalDraft((prev) => ({
      ...prev,
      [lineId]:
        amount != null && Number.isFinite(amount)
          ? String(Math.round(amount * 100) / 100)
          : "",
    }));
  }, []);

  /**
   * Quantity is typed in packs when this supplier link has a pack size, and in
   * singles otherwise; the stored draft remains base units.
   */
  const handleQtyInput = (
    line: SupplierReplenishmentLineRecord,
    raw: string,
    packSize: number,
  ) => {
    if (packSize > 1) {
      setPackCountDraft((prev) => ({ ...prev, [line.id]: raw }));
    }
    let nextQty = raw;
    if (packSize > 1) {
      const packs = Number(raw);
      nextQty = raw.trim() === "" ? "" : Number.isFinite(packs) ? String(packs * packSize) : "";
    }
    setQtyDraft((prev) => ({ ...prev, [line.id]: nextQty }));
    const qty = Number(nextQty);
    const cost = Number(costDraft[line.id] ?? line.unitEstimatedCost);
    setLineTotalDraft(
      line.id,
      nextQty.trim() !== "" && Number.isFinite(qty) && Number.isFinite(cost)
        ? qty * cost
        : null,
    );
  };

  const handleCostInput = (line: SupplierReplenishmentLineRecord, raw: string) => {
    setCostDraft((prev) => ({ ...prev, [line.id]: raw }));
    const qtyRaw = (qtyDraft[line.id] ?? "").trim();
    const qty = Number(qtyRaw);
    const cost = Number(raw);
    setLineTotalDraft(
      line.id,
      qtyRaw !== "" && raw.trim() !== "" && Number.isFinite(qty) && Number.isFinite(cost)
        ? qty * cost
        : null,
    );
  };

  const handleTotalInput = (line: SupplierReplenishmentLineRecord, raw: string) => {
    setTotalDraft((prev) => ({ ...prev, [line.id]: raw }));
    const qty = Number(qtyDraft[line.id]);
    const total = Number(raw);
    if (raw.trim() !== "" && Number.isFinite(total) && Number.isFinite(qty) && qty > 0) {
      const nextCost = Math.round((total / qty) * 10000) / 10000;
      setCostDraft((prev) => ({ ...prev, [line.id]: String(nextCost) }));
    }
  };

  const saveChanges = useCallback(async (): Promise<SupplierReplenishmentOrderRecord | null> => {
    if (!supplier || !order || !hasDirty) return order;
    let latest: SupplierReplenishmentOrderRecord | null = order;
    for (const line of dirtyLines) {
      const qtyRaw = (qtyDraft[line.id] ?? "").trim();
      const qty = Number(qtyRaw);
      const costRaw = (costDraft[line.id] ?? "").trim();
      const cost = Number(costRaw);
      if (qtyRaw === "" || !Number.isFinite(qty) || qty <= 0) {
        setError(`${line.itemName}: quantity must be more than zero.`);
        return null;
      }
      if (costRaw === "" || !Number.isFinite(cost) || cost < 0) {
        setError(`${line.itemName}: unit price cannot be negative.`);
        return null;
      }
      latest = await patchSupplierReplenishmentLine(supplier.id, order.id, line.id, {
        qtyOrdered: qty,
        unitEstimatedCost: cost,
      });
    }
    setError(null);
    rememberOrder(latest);
    return latest;
  }, [dirtyLines, costDraft, hasDirty, order, qtyDraft, rememberOrder, supplier]);

  const handleSave = async () => {
    if (!hasDirty) {
      toast.message("No changes to save.");
      return;
    }
    setAction("save");
    try {
      await saveChanges();
      toast.success("Changes saved to the draft.");
      if (supplier) void refreshHistory(supplier.id);
      onOrderChanged?.();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setAction(null);
    }
  };

  const pdfInput = (current: SupplierReplenishmentOrderRecord) => ({
    businessName:
      business?.branding?.displayName?.trim() || business?.name?.trim() || "Kiosk",
    businessPhone: branch?.receipt?.phone ?? null,
    businessEmail: branch?.receipt?.email ?? null,
    businessAddress: branch?.address ?? null,
    branchName: branch?.name ?? current.branchName,
    supplierName: displaySupplierName({ name: supplier?.name ?? current.supplierName, code: supplier?.code }),
    supplierPhone: supplierPhone || null,
    supplierContactName: supplierContactName || null,
    poNumber: current.poNumber,
    orderDate: current.createdAt,
    status: current.status,
    placedByName: me?.name ?? null,
    currency,
    notes: current.notes,
    lines: current.lines.map((line) => ({
      name: line.itemName,
      sku: lineCode(line) || null,
      qty: toNumber(line.qtyOrdered),
      unitPrice: toNumber(line.unitEstimatedCost),
      lineTotal: toNumber(line.lineTotal),
    })),
    total: toNumber(current.total),
  });

  const recordActivity = async (
    current: SupplierReplenishmentOrderRecord,
    event: "downloaded" | "shared" | "sent" | "printed",
    detail?: string,
  ) => {
    if (!supplier) return;
    try {
      await recordSupplierReplenishmentActivity(supplier.id, current.id, { event, detail });
      void refreshHistory(supplier.id);
    } catch {
      /* the trail is best effort; the download/share already happened */
    }
  };

  const handleDownload = async () => {
    if (!supplier || !order) return;
    setAction("download");
    setError(null);
    try {
      const current = hasDirty ? await saveChanges() : order;
      if (!current) return;
      const blob = await buildSupplierOrderPdf(pdfInput(current));
      downloadBlob(blob, supplierOrderPdfFilename(current.poNumber, supplier?.name ?? current.supplierName));
      toast.success("Purchase order PDF downloaded.");
      await recordActivity(current, "downloaded", "PO PDF");
    } catch (e) {
      setError(errorText(e));
      toast.error(errorText(e));
    } finally {
      setAction(null);
    }
  };

  const handlePrint = async () => {
    if (!supplier || !order) return;
    const target = printCashierIds[0]?.trim();
    if (!target) {
      toast.error("Pick a cashier till to print to.");
      return;
    }
    setAction("print");
    setError(null);
    try {
      const current = hasDirty ? await saveChanges() : order;
      if (!current) return;
      const sent = await postSupplierReplenishmentPrint(supplier.id, current.id, {
        targetUserIds: [target],
      });
      toast.success(describeTillSend("order", sent.tills ?? []));
      setPrintOpen(false);
      void refreshHistory(supplier.id);
    } catch (e) {
      setError(errorText(e));
      toast.error(errorText(e));
    } finally {
      setAction(null);
    }
  };

  const localOrderSlip = (current: SupplierReplenishmentOrderRecord): TillSlip => ({
    reference:
      current.status === "draft" ? `${current.poNumber} · DRAFT` : current.poNumber,
    supplierName: supplier?.name ?? current.supplierName,
    businessName:
      business?.branding?.displayName?.trim() || business?.name?.trim() || "Kiosk",
    branchName: current.branchName ?? branch?.name ?? null,
    placedByName: me?.name ?? null,
    currency,
    lines: current.lines.map((line) => ({
      name: line.itemName,
      qty: toNumber(line.qtyOrdered),
      unitCost: toNumber(line.unitEstimatedCost),
      lineTotal: toNumber(line.lineTotal),
    })),
  });

  /**
   * Print on this till's own receipt printer — the same local-printer path a
   * normal sale uses (branch printer / this device's override / the bridge).
   */
  const handlePrintOnThisTill = async () => {
    if (!supplier || !order) return;
    if (order.lineCount === 0) {
      toast.error("Add a product to the order before printing.");
      return;
    }
    setAction("print");
    setError(null);
    try {
      const current = hasDirty ? await saveChanges() : order;
      if (!current) return;
      const result = await printTillSlip(
        localOrderSlip(current),
        "order",
        undefined,
        {
          cupsName: branch?.receipt?.printerCupsName ?? null,
          branchId: branchId.trim() || current.branchId || null,
        },
      );
      if (result === "failed") return;
      if (result === "maybe") {
        toast.message("Print request sent — check the receipt printer.");
      }
      await recordActivity(current, "printed", "Receipt printed on this till");
      setPrintOpen(false);
    } catch (e) {
      setError(errorText(e));
      toast.error(errorText(e));
    } finally {
      setAction(null);
    }
  };

  const handleShare = async () => {
    if (!supplier || !order) return;
    setAction("share");
    setError(null);
    try {
      const current = hasDirty ? await saveChanges() : order;
      if (!current) return;
      const filename = supplierOrderPdfFilename(current.poNumber, supplier.name);
      const waLines = current.lines.map((line) => {
        const price = toNumber(line.unitEstimatedCost);
        return {
          name: line.itemName,
          sku: lineCode(line) || null,
          qty: toNumber(line.qtyOrdered),
          unitPrice: price > 0 ? price : null,
          currency,
        };
      });
      const url = buildWhatsAppOrderUrl({
        phone: supplierPhone,
        supplierName: supplier.name,
        lines: waLines,
        filename,
        orderRef: current.poNumber,
        fromName: business?.name,
      });
      if (url) {
        window.open(url, "_blank", "noopener,noreferrer");
        toast.success("WhatsApp opened with the purchase order.");
      } else {
        const text = buildMarketplaceOrderText(waLines, {
          supplierName: supplier.name,
          filename,
          orderRef: current.poNumber,
          fromName: business?.name,
        });
        try {
          await navigator.clipboard.writeText(text);
          toast.message(
            "No supplier WhatsApp number — the order message was copied. Paste it to the supplier.",
          );
        } catch {
          toast.error("No supplier WhatsApp number and the clipboard is unavailable.");
          return;
        }
      }
      await recordActivity(current, "shared", "WhatsApp");
    } catch (e) {
      setError(errorText(e));
      toast.error(errorText(e));
    } finally {
      setAction(null);
    }
  };

  const handleSend = async () => {
    if (!supplier || !order || !canSend) return;
    setAction("send");
    setError(null);
    try {
      const current = hasDirty ? await saveChanges() : order;
      if (!current) return;
      if (supplier.marketplaceSupplierId?.trim()) {
        await postPathAPurchaseOrderSendToSupplier(current.id, { toast: false });
      } else {
        await postPathAPurchaseOrderSend(current.id);
      }
      const fresh = await fetchSupplierReplenishmentOrder(supplier.id, current.id);
      rememberOrder(fresh);
      await recordActivity(fresh, "sent", "Sent to supplier");
      toast.success(`${current.poNumber} sent to ${supplier.name}.`);
      onOrderChanged?.();
    } catch (e) {
      setError(errorText(e));
      toast.error(errorText(e));
    } finally {
      setAction(null);
    }
  };

  const handleDiscard = async () => {
    if (!supplier || !order) return;
    if (!confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    setAction("discard");
    try {
      await discardSupplierReplenishmentDraft(supplier.id, order.id);
      toast.success(`${order.poNumber} was discarded.`);
      if (supplier) void refreshHistory(supplier.id);
      onOrderChanged?.();
      onClose();
    } catch (e) {
      setError(errorText(e));
      toast.error(errorText(e));
    } finally {
      setAction(null);
      setConfirmDiscard(false);
    }
  };

  const addableLinks = useMemo(() => {
    const present = new Set(order?.lines.map((line) => line.itemId) ?? []);
    return links.filter((link) => !present.has(link.itemId));
  }, [links, order?.lines]);

  const pickAddItem = (itemId: string) => {
    setAddItemId(itemId);
    const link = links.find((row) => row.itemId === itemId);
    if (link) {
      const cost = toNumber(
        link.lastCostPrice ?? link.defaultCostPrice ?? link.catalogBuyingPrice ?? 0,
      );
      setAddCost(cost > 0 ? String(cost) : "");
      setAddQty("1");
    }
  };

  const handleAdd = async () => {
    if (!supplier || !order || !addItemId) return;
    const qty = Number(addQty);
    const cost = Number(addCost || 0);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError("Quantity must be more than zero.");
      return;
    }
    if (!Number.isFinite(cost) || cost < 0) {
      setError("Unit price cannot be negative.");
      return;
    }
    setAction("add");
    setError(null);
    try {
      const next = await addSupplierReplenishmentLine(supplier.id, order.id, {
        itemId: addItemId,
        qtyOrdered: qty,
        unitEstimatedCost: cost,
      });
      rememberOrder(next);
      setAddItemId("");
      setAddQty("1");
      setAddCost("");
      if (supplier) void refreshHistory(supplier.id);
      toast.success("Product added to the draft.");
    } catch (e) {
      setError(errorText(e));
      toast.error(errorText(e));
    } finally {
      setAction(null);
    }
  };

  const handleRemove = async (lineId: string, itemName: string) => {
    if (!supplier || !order) return;
    setAction("save");
    setError(null);
    try {
      const next = await deleteSupplierReplenishmentLine(supplier.id, order.id, lineId);
      rememberOrder(next);
      if (supplier) void refreshHistory(supplier.id);
      toast.success(`${itemName} removed from the draft.`);
    } catch (e) {
      setError(errorText(e));
      toast.error(errorText(e));
    } finally {
      setAction(null);
    }
  };

  const activitySkipped = useMemo(
    () =>
      (generateResult?.skipped ?? []).filter((row) =>
        row.reason.startsWith("No sale or purchase in the last"),
      ),
    [generateResult],
  );
  const activityFilteredCount =
    generateResult?.activityFilteredCount ?? activitySkipped.length;

  const busy = action !== null || loading;
  const title = supplier
    ? `Generate order · ${displaySupplierName({ name: supplier.name, code: supplier.code })}`
    : "Generate order";

  return (
    <FormDrawer
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={title}
      contextLabel="Supplier replenishment"
      description={
        supplier
          ? `From ${displaySupplierName({ name: supplier.name, code: supplier.code })}'s purchase history and stock at ${
              branch?.name ?? "this branch"
            }. Draft only — nothing is sent until you send it.`
          : undefined
      }
      width="large"
      appearance="sharp"
      footer={
        order ? (
          <div className="flex w-full flex-wrap items-center gap-2">
            {editable ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-9 gap-1.5"
                disabled={busy || !hasDirty}
                onClick={() => void handleSave()}
              >
                {action === "save" ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Check className="size-4" aria-hidden />
                )}
                Save changes
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-9 gap-1.5"
              disabled={busy}
              onClick={() => void handleDownload()}
            >
              {action === "download" ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Download className="size-4" aria-hidden />
              )}
              Download PDF
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-9 gap-1.5"
              disabled={busy}
              onClick={() => void handleShare()}
            >
              {action === "share" ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <MessageCircle className="size-4" aria-hidden />
              )}
              Send via WhatsApp
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-9 gap-1.5"
              disabled={busy || order.lineCount === 0}
              onClick={() => setPrintOpen((open) => !open)}
            >
              {action === "print" ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Printer className="size-4" aria-hidden />
              )}
              Print receipt
            </Button>
            {canSend && editable ? (
              <Button
                type="button"
                size="sm"
                className="h-9 gap-1.5"
                disabled={busy || order.lineCount === 0}
                onClick={() => void handleSend()}
              >
                {action === "send" ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Send className="size-4" aria-hidden />
                )}
                Send order
              </Button>
            ) : null}
            {canSend && editable ? (
              <Link
                href={`${APP_ROUTES.orderNew}?edit=${encodeURIComponent(order.id)}`}
                className="inline-flex h-9 items-center gap-1.5 px-2 text-[12px] font-semibold text-[var(--pos-primary,#1D4B3B)] underline-offset-2 hover:underline"
              >
                <ExternalLink className="size-3.5" aria-hidden />
                Open in order desk
              </Link>
            ) : null}
          </div>
        ) : undefined
      }
    >
      {error ? (
        <div
          role="alert"
          className="mb-3 border border-destructive/35 bg-destructive/[0.06] px-3 py-2.5 text-[13px] text-destructive"
        >
          {error}
        </div>
      ) : null}

      {!order || order.editable ? (
        <ActivityFilterBar
          value={activityWindow}
          onSelect={(next) => void applyActivityWindow(next)}
          busy={busy}
          dirty={hasDirty}
          summaryCount={
            activityWindow > 0 && generateResult && !loading ? activityFilteredCount : null
          }
          skipped={activityWindow > 0 && generateResult ? activitySkipped : []}
        />
      ) : null}

      {loading ? (
        <div className="flex items-center gap-2 px-1 py-10 text-[13px] text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Checking supplier history and current stock…
        </div>
      ) : null}

      {!loading && !order && generateResult ? (
        <div className="border border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] bg-[color-mix(in_srgb,var(--order-ink,#15231f)_3%,white)] px-4 py-5">
          <p className="text-[13px] font-semibold text-foreground">{generateResult.message}</p>
          <p className="mt-1 text-[12px] text-muted-foreground">
            Checked {generateResult.consideredCount} supplier product
            {generateResult.consideredCount === 1 ? "" : "s"}
            {generateResult.lowStockCount > 0
              ? ` · ${generateResult.lowStockCount} at or below the reorder level`
              : ""}
            . No purchase order was created.
          </p>
          {generateResult.skipped.length > 0 ? (
            <details className="mt-3">
              <summary className="cursor-pointer text-[12px] font-semibold text-muted-foreground">
                What was checked ({generateResult.skipped.length})
              </summary>
              <ul className="mt-2 space-y-1 text-[12px] text-muted-foreground">
                {generateResult.skipped.slice(0, 40).map((row) => (
                  <li key={row.itemId} className="flex justify-between gap-3">
                    <span className="min-w-0 truncate">{row.itemName}</span>
                    <span className="shrink-0 text-right">{row.reason}</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="mt-4 h-9 gap-1.5"
            disabled={loading}
            onClick={() => void generate()}
          >
            <RefreshCw className="size-3.5" aria-hidden />
            Check again
          </Button>
        </div>
      ) : null}

      {order ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border pb-2.5">
            <span
              className={cn(
                "inline-flex items-center border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em]",
                statusTone(order.status),
              )}
            >
              {statusLabel(order.status)}
            </span>
            <span className="text-[12px] font-semibold tabular-nums">{order.poNumber}</span>
            {order.branchName ? (
              <span className="text-[12px] text-muted-foreground">{order.branchName}</span>
            ) : null}
            <span className="ml-auto text-[12px] font-semibold tabular-nums">
              {formatMoney(hasDirty ? liveTotal : toNumber(order.total), currency)}
            </span>
          </div>

          {generateResult?.message && !generateResult.reusedExistingDraft ? (
            <p className="text-[12px] text-muted-foreground">{generateResult.message}</p>
          ) : null}
          {generateResult?.reusedExistingDraft ? (
            <p className="text-[12px] text-muted-foreground">{generateResult.message}</p>
          ) : null}
          {!generateResult ? (
            <p className="text-[12px] text-muted-foreground">
              Showing a generated order from this supplier&apos;s history.
            </p>
          ) : null}

          {order.notes ? (
            <p className="text-[12px] italic text-muted-foreground">{order.notes}</p>
          ) : null}

          {!editable ? (
            <p className="border border-border bg-muted/30 px-3 py-2 text-[12px] text-muted-foreground">
              {order.status === "draft"
                ? "This order is read-only."
                : `This order is ${statusLabel(order.status).toLowerCase()} and can no longer be edited. You can still download or share it.`}
            </p>
          ) : null}

          {printOpen ? (
            <div className="border border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] bg-[color-mix(in_srgb,var(--order-ink,#15231f)_3%,white)] p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[12px] font-semibold">Print a receipt-style order slip</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                    Supplier, PO number, every product with quantity × unit price and the total
                    — printed on the till&apos;s receipt printer. Drafts are marked DRAFT.
                  </p>
                </div>
                <button
                  type="button"
                  className="shrink-0 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                  onClick={() => setPrintOpen(false)}
                >
                  Close
                </button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  className="h-9 gap-1.5"
                  disabled={busy || order.lineCount === 0}
                  onClick={() => void handlePrintOnThisTill()}
                >
                  {action === "print" ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <Printer className="size-4" aria-hidden />
                  )}
                  Print receipt
                </Button>
                <span className="text-[11px] text-muted-foreground">
                  Prints on this till&apos;s receipt printer, just like a sale.
                </span>
                {order.lineCount === 0 ? (
                  <span className="text-[11px] text-muted-foreground">Add a product first.</span>
                ) : null}
              </div>
              <details className="mt-2">
                <summary className="cursor-pointer text-[11px] font-semibold text-muted-foreground hover:text-foreground">
                  Or send it to another cashier till
                </summary>
                <CashierPrintPicker
                  mode="single"
                  branchId={order.branchId}
                  storageKey={`palmart:supplier-order-print:${order.branchId || "none"}`}
                  onChange={setPrintCashierIds}
                  value={printCashierIds}
                  allowSkip={false}
                  plain
                  title="Print order to"
                  hint="One till only. The slip prints through the same receipt printer the till uses for Sell."
                />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-9 gap-1.5"
                    disabled={busy || printCashierIds.length === 0 || order.lineCount === 0}
                    onClick={() => void handlePrint()}
                  >
                    {action === "print" ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <Printer className="size-4" aria-hidden />
                    )}
                    Send to that till
                  </Button>
                </div>
              </details>
            </div>
          ) : null}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[46rem] border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-border text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
                  <th className="py-1.5 pr-2 font-semibold">Product</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Stock</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Reorder</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Qty</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Unit price</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Line total</th>
                  <th className="py-1.5 pl-2" />
                </tr>
              </thead>
              <tbody>
                {order.lines.map((line) => {
                  const link = linkByItem.get(line.itemId);
                  const packSize = link ? toNumber(link.packSize) : 0;
                  const packUnit = link?.packUnit?.trim() || "";
                  const hasPack = packSize > 1;
                  return (
                  <tr key={line.id} className="border-b border-border/70 align-top">
                    <td className="py-2 pr-2">
                      <p className="font-semibold text-foreground">{line.itemName}</p>
                      <p
                        className="mt-0.5 text-[11px] text-muted-foreground"
                        title={lineTitle(line)}
                      >
                        {lineMeta(line)}
                      </p>
                      {packEditItemId === line.itemId ? (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="text-muted-foreground">1</span>
                          <input
                            aria-label={`Pack unit for ${line.itemName}`}
                            list={`pack-unit-options-${line.id}`}
                            className="h-7 w-24 rounded-[2px] border border-border bg-white px-1 text-[11px] outline-none focus-visible:border-[var(--pos-primary,#1D4B3B)]"
                            placeholder="carton, tray…"
                            autoFocus
                            value={packUnitDraft}
                            onChange={(event) => {
                              setPackUnitDraft(event.target.value);
                              setPackError(null);
                            }}
                          />
                          <span className="text-muted-foreground">=</span>
                          <input
                            aria-label={`Singles per ${packUnitDraft.trim() || "pack"} for ${line.itemName}`}
                            className="h-7 w-14 rounded-[2px] border border-border bg-white px-1 text-right text-[11px] tabular-nums outline-none focus-visible:border-[var(--pos-primary,#1D4B3B)]"
                            inputMode="decimal"
                            placeholder="6"
                            value={packSizeDraft}
                            onChange={(event) => {
                              setPackSizeDraft(event.target.value);
                              setPackError(null);
                            }}
                          />
                          <span className="text-muted-foreground">singles</span>
                          <datalist id={`pack-unit-options-${line.id}`}>
                            {PACK_UNIT_SUGGESTIONS.map((option) => (
                              <option key={option} value={option} />
                            ))}
                          </datalist>
                          <button
                            type="button"
                            disabled={busy}
                            className="h-7 border border-[var(--pos-primary,#1D4B3B)] bg-[var(--pos-primary,#1D4B3B)] px-2 text-[11px] font-semibold text-white disabled:opacity-40"
                            onClick={() => void handleSavePack(line)}
                          >
                            Save
                          </button>
                          {hasPack ? (
                            <button
                              type="button"
                              disabled={busy}
                              className="h-7 px-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground disabled:opacity-40"
                              onClick={() => void handleClearPack(line)}
                            >
                              Singles
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="h-7 px-1 text-[11px] text-muted-foreground hover:text-foreground"
                            onClick={() => {
                              setPackEditItemId(null);
                              setPackError(null);
                            }}
                          >
                            Cancel
                          </button>
                          <span className="flex w-full flex-wrap items-center gap-1 text-[10px] text-muted-foreground">
                            <span>Common units:</span>
                            {PACK_UNIT_SUGGESTIONS.slice(0, 6).map((option) => (
                              <button
                                key={option}
                                type="button"
                                className={cn(
                                  "border px-1.5 py-0.5",
                                  packUnitDraft.trim().toLowerCase() === option
                                    ? "border-[var(--pos-primary,#1D4B3B)] bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_10%,white)] font-semibold text-[var(--pos-primary,#1D4B3B)]"
                                    : "border-border hover:bg-muted",
                                )}
                                onClick={() => {
                                  setPackUnitDraft(option);
                                  setPackError(null);
                                }}
                              >
                                {option}
                              </button>
                            ))}
                          </span>
                          {packError ? (
                            <p role="alert" className="w-full text-[11px] text-destructive">
                              {packError}
                            </p>
                          ) : null}
                        </div>
                      ) : canSetPack ? (
                        <button
                          type="button"
                          disabled={busy}
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--pos-primary,#1D4B3B)] underline-offset-2 hover:underline disabled:opacity-40"
                          onClick={() => openPackEditor(line)}
                        >
                          <Package className="size-3" aria-hidden />
                          {hasPack
                            ? `1 ${packUnit || "pack"} = ${packSize} · change`
                            : "Order as pack…"}
                        </button>
                      ) : hasPack ? (
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          1 {packUnit || "pack"} = {packSize}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {toNumber(line.stockOnHand)}
                    </td>
                    <td
                      className="px-2 py-2 text-right tabular-nums"
                      title={
                        line.estimatedReorderLevel
                          ? "Estimated at half the average of this supplier's recent purchases (rounded up)"
                          : undefined
                      }
                    >
                      {line.reorderLevel == null
                        ? "—"
                        : line.estimatedReorderLevel
                          ? `≈ ${toNumber(line.reorderLevel)}`
                          : toNumber(line.reorderLevel)}
                    </td>
                    <td className="px-2 py-2 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <input
                          aria-label={
                            hasPack
                              ? `Number of ${packUnit || "packs"} for ${line.itemName}`
                              : `Quantity for ${line.itemName}`
                          }
                          title={
                            hasPack
                              ? `1 ${packUnit || "pack"} = ${packSize} singles`
                              : undefined
                          }
                          className="h-8 w-20 rounded-[2px] border border-border bg-white px-1.5 text-right text-[12px] tabular-nums outline-none focus-visible:border-[var(--pos-primary,#1D4B3B)] disabled:opacity-60"
                          inputMode="decimal"
                          disabled={!editable || busy}
                          value={
                            packCountDraft[line.id] ??
                            (hasPack &&
                            qtyDraft[line.id] !== "" &&
                            Number.isFinite(Number(qtyDraft[line.id]))
                              ? String(
                                  Math.round(
                                    (Number(qtyDraft[line.id]) / packSize) * 10000,
                                  ) / 10000,
                                )
                              : (qtyDraft[line.id] ?? ""))
                          }
                          onChange={(event) =>
                            handleQtyInput(
                              line,
                              event.target.value,
                              hasPack ? packSize : 1,
                            )
                          }
                        />
                        {hasPack ? (
                          <span className="max-w-16 truncate text-left text-[10px] text-muted-foreground">
                            {packUnit || "packs"}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right">
                      <input
                        aria-label={`Unit price for ${line.itemName}`}
                        title={
                          hasPack
                            ? `Price per single — 1 ${packUnit || "pack"} = ${packSize} singles`
                            : "Price per single unit"
                        }
                        className="h-8 w-24 rounded-[2px] border border-border bg-white px-1.5 text-right text-[12px] tabular-nums outline-none focus-visible:border-[var(--pos-primary,#1D4B3B)] disabled:opacity-60"
                        inputMode="decimal"
                        disabled={!editable || busy}
                        value={costDraft[line.id] ?? ""}
                        onChange={(event) => handleCostInput(line, event.target.value)}
                      />
                    </td>
                    <td className="px-2 py-2 text-right font-semibold tabular-nums">
                      {editable ? (
                        <input
                          aria-label={`Line total for ${line.itemName}`}
                          className="h-8 w-24 rounded-[2px] border border-border bg-white px-1.5 text-right text-[12px] tabular-nums outline-none focus-visible:border-[var(--pos-primary,#1D4B3B)] disabled:opacity-60"
                          inputMode="decimal"
                          disabled={busy}
                          value={totalDraft[line.id] ?? ""}
                          onChange={(event) => handleTotalInput(line, event.target.value)}
                        />
                      ) : (
                        formatMoney(toNumber(line.lineTotal), currency)
                      )}
                    </td>
                    <td className="py-2 pl-2 text-right">
                      {editable ? (
                        <button
                          type="button"
                          aria-label={`Remove ${line.itemName}`}
                          title="Remove this product"
                          disabled={busy}
                          className="inline-flex size-8 items-center justify-center border border-border text-muted-foreground transition-colors hover:border-destructive/50 hover:text-destructive disabled:opacity-40"
                          onClick={() => void handleRemove(line.id, line.itemName)}
                        >
                          <Trash2 className="size-3.5" aria-hidden />
                        </button>
                      ) : null}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
            {order.lines.length === 0 ? (
              <p className="py-5 text-center text-[12px] text-muted-foreground">
                {activityWindow > 0
                  ? `No low-stock products were sold or bought in the last ${activityWindow} days. Try Any time or a longer window.`
                  : "This draft has no products. Add one below or discard it."}
              </p>
            ) : null}
          </div>

          {editable ? (
            <div className="border border-border bg-muted/20 p-3">
              <p className="mb-2 text-[12px] font-semibold">Add a product this supplier supplies</p>
              <div className="flex flex-wrap items-end gap-2">
                <label className="min-w-[12rem] flex-1 text-[11px] text-muted-foreground">
                  Product
                  <select
                    className="mt-1 block h-9 w-full rounded-[2px] border border-border bg-white px-2 text-[12px] text-foreground"
                    value={addItemId}
                    disabled={busy}
                    onChange={(event) => pickAddItem(event.target.value)}
                  >
                    <option value="">Choose a product…</option>
                    {addableLinks.map((link) => (
                      <option key={link.id} value={link.itemId}>
                        {link.itemName}
                        {link.sku ? ` · ${link.sku}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="w-20 text-[11px] text-muted-foreground">
                  Qty
                  <input
                    className="mt-1 block h-9 w-full rounded-[2px] border border-border bg-white px-2 text-right text-[12px] tabular-nums"
                    inputMode="decimal"
                    disabled={busy}
                    value={addQty}
                    onChange={(event) => setAddQty(event.target.value)}
                  />
                </label>
                <label className="w-28 text-[11px] text-muted-foreground">
                  Unit price
                  <input
                    className="mt-1 block h-9 w-full rounded-[2px] border border-border bg-white px-2 text-right text-[12px] tabular-nums"
                    inputMode="decimal"
                    placeholder="0"
                    disabled={busy}
                    value={addCost}
                    onChange={(event) => setAddCost(event.target.value)}
                  />
                </label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-9 gap-1.5"
                  disabled={busy || !addItemId}
                  onClick={() => void handleAdd()}
                >
                  {action === "add" ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <Plus className="size-4" aria-hidden />
                  )}
                  Add to order
                </Button>
              </div>
              {addableLinks.length === 0 && links.length > 0 ? (
                <p className="mt-2 text-[11px] text-muted-foreground">
                  Every product linked to this supplier is already on the order.
                </p>
              ) : null}
              {links.length === 0 ? (
                <p className="mt-2 text-[11px] text-muted-foreground">
                  This supplier has no linked products to add. Link products from the Products tab first.
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            {order.editable ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void generate()}
                className="inline-flex h-8 items-center gap-1.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground disabled:opacity-40"
              >
                <RefreshCw className="size-3.5" aria-hidden />
                Check again
              </button>
            ) : null}
            {order.editable ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDiscard()}
                className={cn(
                  "ml-auto inline-flex h-8 items-center gap-1.5 px-2 text-[11px] font-semibold disabled:opacity-40",
                  confirmDiscard
                    ? "border border-destructive/50 bg-destructive/5 text-destructive"
                    : "text-muted-foreground hover:text-destructive",
                )}
              >
                <Trash2 className="size-3.5" aria-hidden />
                {confirmDiscard ? "Tap again to discard draft" : "Discard draft"}
              </button>
            ) : null}
          </div>

          {hasDirty ? (
            <p className="text-[11px] text-amber-700">
              You have unsaved changes. Save changes before downloading or sharing — the buttons
              save them for you.
            </p>
          ) : null}
        </div>
      ) : null}

      {history.length > 0 ? (
        <div className="mt-5 border-t border-border pt-3">
          <p className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold">
            <History className="size-3.5" aria-hidden />
            Generated order history
          </p>
          <ul className="space-y-1.5">
            {history.slice(0, 12).map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  disabled={busy || row.id === order?.id}
                  className={cn(
                    "flex w-full flex-wrap items-center gap-x-2 gap-y-0.5 border px-2.5 py-2 text-left text-[12px] transition-colors",
                    row.id === order?.id
                      ? "border-[var(--pos-primary,#1D4B3B)] bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_5%,white)]"
                      : "border-border hover:bg-muted/40",
                  )}
                  onClick={() => {
                    if (row.id !== order?.id) void loadOrder(supplierId, row.id);
                  }}
                >
                  <span className="font-semibold tabular-nums">{row.poNumber}</span>
                  <span
                    className={cn(
                      "border px-1.5 py-0.5 text-[10px] font-semibold uppercase",
                      statusTone(row.status),
                    )}
                  >
                    {statusLabel(row.status)}
                  </span>
                  <span className="ml-auto tabular-nums">
                    {formatMoney(toNumber(row.total), currency)}
                  </span>
                  <span className="w-full text-[11px] text-muted-foreground">
                    {row.lineCount} product{row.lineCount === 1 ? "" : "s"} ·{" "}
                    {row.activities.length > 0
                      ? row.activities
                          .map((activity) => ACTIVITY_LABELS[activity.event] ?? activity.event)
                          .join(" · ")
                      : "Generated"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </FormDrawer>
  );
}
