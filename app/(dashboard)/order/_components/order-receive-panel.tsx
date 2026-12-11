"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  FileDown,
  Loader2,
  MessageCircle,
  Minus,
  Package,
  PackageCheck,
  Plus,
  Printer,
  Search,
  Trash2,
  ArrowLeft,
  PackagePlus,
} from "lucide-react";
import { toast } from "sonner";

import { showConfirmModal } from "@/components/confirm-modal";
import { ReceiveSummaryDialog } from "./receive-summary-dialog";

import {
  buildMarketplaceOrderPdf,
  buildMarketplaceOrderText,
  buildWhatsAppOrderUrl,
  downloadBlob,
  shareOrDownloadOrderPdf,
  type MarketplaceOrderLine,
} from "@/app/marketplace/_lib/marketplace-order-pdf";
import { useDashboard } from "@/components/dashboard-provider";
import { CashierPrintPicker } from "@/components/order/cashier-print-picker";
import { APP_ROUTES } from "@/lib/config";
import {
  addItemSupplierLink,
  ApiRequestError,
  fetchItemById,
  fetchPathAPurchaseOrder,
  fetchPathAPurchaseOrders,
  fetchSupplierContacts,
  fetchSupplierItemLinks,
  fetchSuppliers,
  deletePathAPurchaseOrderLine,
  patchPathAPurchaseOrderLine,
  postPathAPurchaseOrderCancel,
  postPathAPurchaseOrderSend,
  postPathAPurchaseOrderSendToSupplier,
  postPathAPurchaseOrderMarkArrived,
  postPathAGoodsReceipt,
  postPathAGrnSupplierInvoice,
  postStoreRoomInheritOrder,
  postPathAPurchaseOrderLine,
  dispatchTillPrint,
  type PathAPurchaseOrderDetailRecord,
  type PathAPurchaseOrderListRowRecord,
  type SupplierContactRecord,
  type SupplierItemLinkRecord,
  type SupplierRecord,
} from "@/lib/api";
import { describeTillSend } from "@/lib/till-remote-print";
import { displaySupplierName } from "@/lib/supplier-display";
import { posTileThumbUrl } from "@/lib/pos-tile-thumb";
import { cn, formatMoney } from "@/lib/utils";
import { supplyPackSnapshotLabel } from "@/lib/supply-pack-math";
import { useOrderTemplate } from "@/hooks/use-order-template";

import { orderNameTitleParts } from "@/app/(dashboard)/order/_lib/order-link-display";
import { fetchShopCatalogLinks } from "@/app/(dashboard)/order/_lib/shop-catalog-link";
import {
  MedicineLotDialog,
  type MedicineLotLine,
  type MedicineLotValues,
} from "@/components/pharmacy/medicine-lot-dialog";
import { isPharmacyBusiness } from "@/lib/business-store-type";
import { fetchMedicinesAmong } from "@/lib/pharmacy-api";
import {
  ARRIVAL_AS_ORDERED,
  ARRIVAL_DAMAGED,
  ARRIVAL_MISSING,
  ARRIVAL_SHORT,
  arrivalPassComplete,
  arrivalStatusLabel,
  filterSupplierCatalog,
  nextArrival,
  planPutAway,
  retargetArrival,
  type ArrivalDecision,
  type ArrivalMap,
  type PutAwayDestination,
} from "@/app/(dashboard)/order/_lib/receive-arrival";
import { OrderProductLedger } from "./order-product-ledger";
import { OrderProductShelf } from "./order-product-shelf";
import { OrderTemplatePicker } from "./order-template-picker";
import { ReceiveArrivalControls } from "./receive-arrival-controls";
import { ReceiveUnpackSheet, type UnpackSheetLine } from "./receive-unpack-sheet";

const ORDER_CURRENCY = "KES";
const LINE_SAVE_DEBOUNCE_MS = 400;
const HTTP_CONFLICT = 409;

async function sendIfDraft(
  po: PathAPurchaseOrderDetailRecord,
  suppliers: SupplierRecord[],
): Promise<PathAPurchaseOrderDetailRecord> {
  if (po.status !== "draft") return po;
  const linked = suppliers
    .find((supplier) => supplier.id === po.supplierId)
    ?.marketplaceSupplierId?.trim();
  if (linked) return postPathAPurchaseOrderSendToSupplier(po.id, { toast: false });
  return postPathAPurchaseOrderSend(po.id);
}

async function postStorePortion(
  purchaseOrderId: string,
  lines: { id: string; qty: number }[],
): Promise<"ok" | "already" | "failed"> {
  try {
    await postStoreRoomInheritOrder({
      purchaseOrderId,
      lines: lines.map((line) => ({
        purchaseOrderLineId: line.id,
        quantity: line.qty,
      })),
    });
    return "ok";
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === HTTP_CONFLICT) return "already";
    toast.error(
      error instanceof Error ? error.message : "Could not count this into the store room",
    );
    return "failed";
  }
}

type LinePersistOpts = {
  qtyOrdered?: number;
  unitEstimatedCost?: number;
};

function toNum(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = Number.parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

/** Match backend UNIT_SCALE (4) so confirm qty cannot drift above remaining. */
function roundQty(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 10000) / 10000;
}

function qtyInputText(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return String(roundQty(value));
}

function parseQtyInput(raw: string): number | null {
  const text = raw.trim().replace(",", ".");
  if (text === "" || text === ".") return null;
  const n = Number.parseFloat(text);
  if (!Number.isFinite(n) || n < 0) return null;
  return roundQty(n);
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function deliveryPhaseLabel(status: string | null | undefined): {
  label: string;
  className: string;
} {
  const s = (status ?? "not_shipped").toLowerCase();
  if (s === "delivered") {
    return {
      label: "Arrived",
      className:
        "border-emerald-700/35 bg-emerald-50 text-emerald-800",
    };
  }
  if (s === "partially_delivered") {
    return {
      label: "Partially arrived",
      className:
        "border-amber-700/35 bg-amber-50 text-amber-800",
    };
  }
  if (s === "in_transit") {
    return {
      label: "In transit",
      className: "border-sky-700/35 bg-sky-50 text-sky-800",
    };
  }
  return {
    label: "Awaiting",
    className:
      "border-[color-mix(in_srgb,var(--order-ink,#15231f)_18%,transparent)] text-[color-mix(in_srgb,var(--order-ink,#15231f)_62%,transparent)]",
  };
}

type ReceiveQty = Record<string, number>;
type ReceivePrice = Record<string, number>;
type OrderQty = Record<string, number>;
type ItemMeta = {
  name: string;
  thumbnailUrl: string | null;
  sku?: string | null;
  barcode?: string | null;
  /** Catalog pack row (Tray ×30): received qty converts to base units. */
  packageVariant?: boolean;
  /** Base units per pack when known (from item detail). */
  unitsPerSale?: number | null;
  /** Pack label ("Tray") when known. */
  packUnitName?: string | null;
};

function slugForFilename(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function formatOrderCreatedAt(iso: string | null | undefined): string {
  if (!iso?.trim()) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-KE", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function orderCreatedDate(iso: string | null | undefined): Date | undefined {
  if (!iso?.trim()) return undefined;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

function linkUnitCost(link: SupplierItemLinkRecord): number {
  return (
    toNum(link.lastCostPrice) ||
    toNum(link.defaultCostPrice) ||
    toNum(link.catalogBuyingPrice) ||
    0
  );
}

async function copyText(value: string, label: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(`${label} copied`);
  } catch {
    toast.error(`Could not copy ${label.toLowerCase()}`);
  }
}

function lineDraftsFromPo(po: PathAPurchaseOrderDetailRecord) {
  const nextQty: ReceiveQty = {};
  const nextOrderQty: OrderQty = {};
  const nextPrice: ReceivePrice = {};
  const nextSel: Record<string, boolean> = {};
  for (const line of po.lines) {
    const ordered = roundQty(toNum(line.qtyOrdered));
    const received = roundQty(toNum(line.qtyReceived));
    nextOrderQty[line.id] = ordered;
    nextPrice[line.id] = toNum(line.unitEstimatedCost);
    const remaining = roundQty(ordered - received);
    if (remaining > 0) {
      nextQty[line.id] = remaining;
      nextSel[line.id] = true;
    }
  }
  return { nextQty, nextOrderQty, nextPrice, nextSel };
}

export function OrderReceivePanel({
  embedded = false,
  onConfirmed,
  floorMode = false,
  initialPurchaseOrderId = null,
  onNoOrderDelivery,
}: {
  /** Fill parent height without the page chrome (cashier full-screen drawer). */
  embedded?: boolean;
  /** Called after a successful confirm instead of navigating away. */
  onConfirmed?: () => void;
  /** Stock floor — phone uses full-screen PO list → unpack. */
  floorMode?: boolean;
  /** Open this purchase order straight away (`/order/receive?po=`). */
  initialPurchaseOrderId?: string | null;
  /** Opens the delivery-with-no-order drawer (shown when the queue is empty). */
  onNoOrderDelivery?: () => void;
} = {}) {
  const { branchId, business, me, branches } = useDashboard();
  const isStockFloor =
    floorMode || me?.role?.key?.trim().toLowerCase() === "stock_manager";
  const twoStepDelivery = Boolean(
    business?.inventory?.receiveStock?.twoStepDelivery,
  );
  const { effective: orderTemplate, setTemplate: setOrderTemplate } =
    useOrderTemplate();
  const [orders, setOrders] = useState<PathAPurchaseOrderListRowRecord[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialPurchaseOrderId?.trim() || null,
  );
  /** What the last confirm did, shown instead of jumping to another page. */
  const [receiptSummary, setReceiptSummary] = useState<{
    poId: string;
    poNumber: string;
    supplierName: string;
    unitsNow: number;
    lineCount: number;
    outstanding: number;
    billTotal: number;
    billNumber: string;
  } | null>(null);
  const [detail, setDetail] = useState<PathAPurchaseOrderDetailRecord | null>(
    null,
  );
  const [itemMeta, setItemMeta] = useState<Record<string, ItemMeta>>({});
  const [contacts, setContacts] = useState<SupplierContactRecord[]>([]);
  const [qtyByLine, setQtyByLine] = useState<ReceiveQty>({});
  const [orderQtyByLine, setOrderQtyByLine] = useState<OrderQty>({});
  const [orderQtyDraft, setOrderQtyDraft] = useState<Record<string, string>>(
    {},
  );
  const [receiveQtyDraft, setReceiveQtyDraft] = useState<
    Record<string, string>
  >({});
  const [priceByLine, setPriceByLine] = useState<ReceivePrice>({});
  const [priceDraftByLine, setPriceDraftByLine] = useState<
    Record<string, string>
  >({});
  const [totalDraftByLine, setTotalDraftByLine] = useState<
    Record<string, string>
  >({});
  const [selectedLines, setSelectedLines] = useState<Record<string, boolean>>(
    {},
  );
  const [arrivalByLine, setArrivalByLine] = useState<ArrivalMap>({});
  const [unpackOpen, setUnpackOpen] = useState(false);
  const [unpackOverride, setUnpackOverride] = useState(false);
  const [supplierLinks, setSupplierLinks] = useState<SupplierItemLinkRecord[]>(
    [],
  );
  const [addItemOpen, setAddItemOpen] = useState(false);
  const [addItemQuery, setAddItemQuery] = useState("");
  const [shopHits, setShopHits] = useState<SupplierItemLinkRecord[]>([]);
  const [shopSearchBusy, setShopSearchBusy] = useState(false);
  const [addingItemId, setAddingItemId] = useState<string | null>(null);
  const [savingLines, setSavingLines] = useState<Record<string, boolean>>({});
  const [deletingLineId, setDeletingLineId] = useState<string | null>(null);
  const [deletingOrder, setDeletingOrder] = useState(false);
  const [confirming, setConfirming] = useState(false);
  /** Medicines in the delivery being received, waiting for their lot and expiry. */
  const [lotPrompt, setLotPrompt] = useState<{
    lines: MedicineLotLine[];
    overrideArrival?: boolean;
    onlyLineIds?: string[];
    skipArrivalGate?: boolean;
  } | null>(null);
  const [printCashierIds, setPrintCashierIds] = useState<string[]>([]);
  const [printingReceipt, setPrintingReceipt] = useState(false);
  const [markingArrived, setMarkingArrived] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [sharing, setSharing] = useState<"whatsapp" | "pdf" | "copy" | null>(
    null,
  );
  const [savedLineIds, setSavedLineIds] = useState<Record<string, boolean>>({});
  const [showLinePrices, setShowLinePrices] = useState(false);
  const persistTimers = useRef<Record<string, number>>({});
  const persistInflight = useRef<Record<string, Promise<boolean>>>({});
  const persistQueued = useRef<Record<string, LinePersistOpts | undefined>>({});
  const savedClearTimers = useRef<Record<string, number>>({});
  const detailRef = useRef(detail);
  const orderQtyRef = useRef(orderQtyByLine);
  const priceRef = useRef(priceByLine);
  detailRef.current = detail;
  orderQtyRef.current = orderQtyByLine;
  priceRef.current = priceByLine;

  const refreshOrders = useCallback(async () => {
    setLoading(true);
    try {
      const [openOrders, supplierRows] = await Promise.all([
        fetchPathAPurchaseOrders({ statuses: ["sent", "draft"] }),
        fetchSuppliers(),
      ]);
      const merged = openOrders.filter((o) => {
        const ordered = toNum(o.totalOrdered);
        const received = toNum(o.totalReceived);
        return ordered > received;
      });
      merged.sort((a, b) => {
        const aTime = a.createdAt ? Date.parse(a.createdAt) : 0;
        const bTime = b.createdAt ? Date.parse(b.createdAt) : 0;
        if (aTime !== bTime) return bTime - aTime;
        return b.poNumber.localeCompare(a.poNumber);
      });
      setOrders(merged);
      setSuppliers(supplierRows);
      if (selectedId && !merged.some((o) => o.id === selectedId)) {
        setSelectedId(merged[0]?.id ?? null);
      } else if (!selectedId && merged[0] && !isStockFloor) {
        // Stock floor starts on the PO list (phone full-screen); desktop managers auto-open.
        setSelectedId(merged[0].id);
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to load orders",
      );
    } finally {
      setLoading(false);
    }
  }, [selectedId, isStockFloor]);

  useEffect(() => {
    void refreshOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    void fetchPathAPurchaseOrder(selectedId)
      .then(async (po) => {
        if (cancelled) return;
        setDetail(po);
        const drafts = lineDraftsFromPo(po);
        setQtyByLine(drafts.nextQty);
        setOrderQtyByLine(drafts.nextOrderQty);
        setOrderQtyDraft({});
        setReceiveQtyDraft({});
        setPriceByLine(drafts.nextPrice);
        setSelectedLines(drafts.nextSel);
        setArrivalByLine({});
        setUnpackOpen(false);
        setAddItemOpen(false);
        setAddItemQuery("");

        try {
          const links = await fetchSupplierItemLinks(po.supplierId, {
            branchId: po.branchId || branchId || undefined,
          });
          if (cancelled) return;
          setSupplierLinks(links.filter((l) => l.active));
          const map: Record<string, ItemMeta> = {};
          for (const link of links) {
            map[link.itemId] = {
              name: link.itemName,
              thumbnailUrl: link.thumbnailUrl?.trim() || null,
              sku: link.sku,
              barcode: link.barcode,
              packageVariant: link.packageVariant === true,
            };
          }
          // Fetch full detail for lines we know nothing about, and for pack
          // rows so the receive panel can show the ×N base-unit conversion.
          const missing = po.lines
            .map((line) => line.itemId)
            .filter(
              (id) => !map[id] || map[id].packageVariant === true,
            );
          if (missing.length > 0) {
            const extras = await Promise.all(
              missing.map((id) =>
                fetchItemById(id, {
                  branchId: po.branchId || branchId || undefined,
                }).catch(() => null),
              ),
            );
            if (cancelled) return;
            for (const item of extras) {
              if (!item) continue;
              const qty = Number(item.packagingUnitQty);
              map[item.id] = {
                name: map[item.id]?.name || item.name,
                thumbnailUrl:
                  map[item.id]?.thumbnailUrl ??
                  (item.thumbnailUrl?.trim() || null),
                sku: map[item.id]?.sku ?? item.sku,
                barcode: map[item.id]?.barcode ?? item.barcode ?? null,
                packageVariant:
                  item.packageVariant === true ||
                  map[item.id]?.packageVariant === true,
                unitsPerSale: Number.isFinite(qty) && qty > 0 ? qty : null,
                packUnitName: item.packagingUnitName?.trim() || null,
              };
            }
          }
          setItemMeta(map);
        } catch {
          if (!cancelled) {
            setItemMeta({});
            setSupplierLinks([]);
          }
        }
      })
      .catch((error) => {
        if (!cancelled) {
          toast.error(
            error instanceof Error ? error.message : "Failed to load order",
          );
          setDetail(null);
        }
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, branchId]);

  useEffect(() => {
    if (!detail?.supplierId) {
      setContacts([]);
      return;
    }
    let cancelled = false;
    void fetchSupplierContacts(detail.supplierId)
      .then((rows) => {
        if (!cancelled) setContacts(rows);
      })
      .catch(() => {
        if (!cancelled) setContacts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [detail?.supplierId]);

  const supplierName = useMemo(() => {
    if (!detail) return "—";
    const match = suppliers.find((s) => s.id === detail.supplierId);
    if (!match) return "Supplier";
    return displaySupplierName({ name: match.name, code: match.code });
  }, [detail, suppliers]);

  const openLines = useMemo(
    () =>
      (detail?.lines ?? []).filter(
        (l) => toNum(l.qtyOrdered) > toNum(l.qtyReceived),
      ),
    [detail],
  );

  const displayLines = useMemo(
    () =>
      [...(detail?.lines ?? [])].sort(
        (a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id),
      ),
    [detail],
  );

  const orderDirty = useMemo(() => {
    if (!detail) return false;
    return detail.lines.some((line) => {
      const orderQty = orderQtyByLine[line.id] ?? toNum(line.qtyOrdered);
      const price = priceByLine[line.id] ?? toNum(line.unitEstimatedCost);
      return (
        orderQty !== toNum(line.qtyOrdered) ||
        price !== toNum(line.unitEstimatedCost)
      );
    });
  }, [detail, orderQtyByLine, priceByLine]);

  const selectedTotal = useMemo(() => {
    let sum = 0;
    for (const line of openLines) {
      if (!selectedLines[line.id]) continue;
      const qty = Math.max(0, qtyByLine[line.id] ?? 0);
      const unit = priceByLine[line.id] ?? toNum(line.unitEstimatedCost);
      sum += qty * unit;
    }
    return sum;
  }, [openLines, selectedLines, qtyByLine, priceByLine]);

  const selectedUnits = useMemo(() => {
    let sum = 0;
    for (const line of openLines) {
      if (!selectedLines[line.id]) continue;
      sum += Math.max(0, qtyByLine[line.id] ?? 0);
    }
    return sum;
  }, [openLines, selectedLines, qtyByLine]);

  const buildReceiptSlipLines = useCallback(() => {
    if (!detail) return [];
    return openLines
      .filter((l) => selectedLines[l.id])
      .map((l) => {
        const already = roundQty(toNum(l.qtyReceived));
        const ordered = roundQty(toNum(l.qtyOrdered));
        const remaining = roundQty(Math.max(0, ordered - already));
        const qty = roundQty(Math.max(0, qtyByLine[l.id] ?? remaining));
        const unitCost = priceByLine[l.id] ?? toNum(l.unitEstimatedCost);
        return {
          name: itemMeta[l.itemId]?.name || "Item",
          qty,
          unitCost,
          lineTotal: Number((qty * unitCost).toFixed(2)),
        };
      })
      .filter((l) => l.qty > 0);
  }, [detail, openLines, selectedLines, qtyByLine, priceByLine, itemMeta]);

  const printReceiptNow = async () => {
    if (!detail) {
      toast.error("Open an order first");
      return;
    }
    const targets = printCashierIds.slice(0, 8);
    if (targets.length === 0) {
      toast.error("Tick at least one cashier to print to");
      return;
    }
    const slipLines = buildReceiptSlipLines();
    if (slipLines.length === 0) {
      toast.error("Select at least one line with quantity");
      return;
    }
    const receiveBranch = detail.branchId || branchId;
    const branchName =
      branches.find((branch) => branch.id === receiveBranch)?.name ?? "";
    setPrintingReceipt(true);
    try {
      const sent = await dispatchTillPrint({
        kind: "receipt",
        branchId: receiveBranch,
        targetUserIds: targets,
        slip: {
          reference: `${detail.poNumber}-R`,
          supplierName: supplierName === "—" ? "Supplier" : supplierName,
          businessName: business?.name || "",
          branchName,
          placedByName: me?.name || "",
          currency: ORDER_CURRENCY,
          lines: slipLines,
        },
      });
      toast.success(describeTillSend("receipt", sent.tills ?? []));
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not send receipt to till",
      );
    } finally {
      setPrintingReceipt(false);
    }
  };

  const shopName = business?.name?.trim() || "Shop";

  const supplierPhone = useMemo(() => {
    return (
      contacts.find((c) => c.primaryContact)?.phone?.trim() ||
      contacts.find((c) => c.phone?.trim())?.phone?.trim() ||
      suppliers.find((s) => s.id === detail?.supplierId)?.payoutPhone?.trim() ||
      null
    );
  }, [contacts, suppliers, detail?.supplierId]);

  const shareLines = useMemo((): MarketplaceOrderLine[] => {
    if (!detail) return [];
    return detail.lines.map((line) => {
      const meta = itemMeta[line.itemId];
      const unit = priceByLine[line.id] ?? toNum(line.unitEstimatedCost);
      const qty = orderQtyByLine[line.id] ?? toNum(line.qtyOrdered);
      return {
        name: meta?.name ?? line.itemId.slice(0, 8),
        sku: meta?.sku,
        barcode: meta?.barcode,
        qty,
        unitPrice: unit || null,
        currency: ORDER_CURRENCY,
      };
    });
  }, [detail, itemMeta, priceByLine, orderQtyByLine]);

  const selectedOrderCreatedAt = useMemo(() => {
    if (detail?.createdAt) return detail.createdAt;
    const row = orders.find((o) => o.id === selectedId);
    return row?.createdAt ?? null;
  }, [detail, orders, selectedId]);

  const catalogLinks = useMemo(() => {
    const supplierMatches = filterSupplierCatalog(supplierLinks, addItemQuery);
    const seen = new Set(supplierMatches.map((link) => link.itemId));
    const shop = shopHits.filter((link) => !seen.has(link.itemId));
    return [...supplierMatches, ...shop];
  }, [supplierLinks, addItemQuery, shopHits]);

  useEffect(() => {
    const q = addItemQuery.trim();
    if (q.length < 2) {
      setShopHits([]);
      setShopSearchBusy(false);
      return;
    }
    let cancelled = false;
    setShopSearchBusy(true);
    const timer = window.setTimeout(() => {
      void fetchShopCatalogLinks(q)
        .then((rows) => {
          if (!cancelled) setShopHits(rows);
        })
        .catch(() => {
          if (!cancelled) setShopHits([]);
        })
        .finally(() => {
          if (!cancelled) setShopSearchBusy(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [addItemQuery]);

  const onOrderItemIds = useMemo(
    () => new Set((detail?.lines ?? []).map((line) => line.itemId)),
    [detail],
  );

  const orderFilename = useMemo(() => {
    if (!detail) return "order.pdf";
    const supplier = slugForFilename(supplierName) || "supplier";
    return `order-${detail.poNumber}-${supplier}.pdf`;
  }, [detail, supplierName]);

  const shareBusy = sharing !== null;

  const orderPdfInput = () => {
    if (!detail) return null;
    const receivedUnits = detail.lines.reduce(
      (sum, line) => sum + toNum(line.qtyReceived),
      0,
    );
    const receiveNote =
      receivedUnits > 0 ? `Already received: ${receivedUnits} units.` : null;
    const note = [detail.notes?.trim(), receiveNote].filter(Boolean).join("\n");
    return {
      supplierName,
      supplierPhone,
      location: shopName,
      listedBy: `Purchase order ${detail.poNumber}`,
      lines: shareLines,
      note: note || undefined,
      orderDate: orderCreatedDate(selectedOrderCreatedAt),
    };
  };

  const markLineSaved = useCallback((lineId: string) => {
    setSavedLineIds((prev) => ({ ...prev, [lineId]: true }));
    window.clearTimeout(savedClearTimers.current[lineId]);
    savedClearTimers.current[lineId] = window.setTimeout(() => {
      setSavedLineIds((prev) => {
        if (!prev[lineId]) return prev;
        const next = { ...prev };
        delete next[lineId];
        return next;
      });
    }, 1600);
  }, []);

  const persistLineRef = useRef<
    (lineId: string, opts?: LinePersistOpts) => Promise<boolean>
  >(async () => true);

  const persistLine = useCallback(
    async (lineId: string, opts?: LinePersistOpts) => {
      persistQueued.current[lineId] = {
        ...persistQueued.current[lineId],
        ...opts,
      };

      const existing = persistInflight.current[lineId];
      if (existing) return existing;

      const drain = async (): Promise<boolean> => {
        let ok = true;
        while (lineId in persistQueued.current) {
          const queued = persistQueued.current[lineId];
          delete persistQueued.current[lineId];

          const po = detailRef.current;
          if (!po) return false;
          const line = po.lines.find((l) => l.id === lineId);
          if (!line) return false;

          const qtyOrdered = roundQty(
            queued?.qtyOrdered ??
              orderQtyRef.current[lineId] ??
              toNum(line.qtyOrdered),
          );
          const unitEstimatedCost =
            queued?.unitEstimatedCost ??
            priceRef.current[lineId] ??
            toNum(line.unitEstimatedCost);
          const received = roundQty(toNum(line.qtyReceived));

          if (qtyOrdered <= 0) {
            continue;
          }
          if (qtyOrdered < received) {
            toast.error("Order quantity cannot be less than already received");
            setOrderQtyByLine((prev) => ({
              ...prev,
              [lineId]: toNum(line.qtyOrdered),
            }));
            ok = false;
            continue;
          }
          const costChanged =
            unitEstimatedCost > 0 &&
            unitEstimatedCost !== toNum(line.unitEstimatedCost);
          const qtyChanged = qtyOrdered !== roundQty(toNum(line.qtyOrdered));
          if (!qtyChanged && !costChanged) {
            continue;
          }

          setSavingLines((prev) => ({ ...prev, [lineId]: true }));
          try {
            const updated = await patchPathAPurchaseOrderLine(po.id, lineId, {
              qtyOrdered,
              ...(unitEstimatedCost > 0 ? { unitEstimatedCost } : {}),
            });
            const nextQty = roundQty(toNum(updated.qtyOrdered));
            const nextPrice = toNum(updated.unitEstimatedCost);
            setDetail((prev) =>
              prev && prev.id === po.id
                ? {
                    ...prev,
                    lines: prev.lines.map((l) =>
                      l.id === lineId
                        ? {
                            ...l,
                            qtyOrdered: updated.qtyOrdered,
                            unitEstimatedCost: updated.unitEstimatedCost,
                          }
                        : l,
                    ),
                  }
                : prev,
            );
            setOrderQtyByLine((prev) => ({ ...prev, [lineId]: nextQty }));
            setPriceByLine((prev) => ({ ...prev, [lineId]: nextPrice }));
            const remaining = roundQty(nextQty - received);
            if (remaining > 0) {
              setQtyByLine((prev) => ({
                ...prev,
                [lineId]: roundQty(
                  Math.min(prev[lineId] ?? remaining, remaining),
                ),
              }));
            }
            setOrders((prev) =>
              prev.map((row) => {
                if (row.id !== po.id) return row;
                const lines = (
                  detailRef.current?.id === po.id
                    ? detailRef.current.lines
                    : po.lines
                ).map((l) =>
                  l.id === lineId
                    ? { ...l, qtyOrdered: updated.qtyOrdered }
                    : l,
                );
                const totalOrdered = lines.reduce(
                  (sum, l) => sum + toNum(l.qtyOrdered),
                  0,
                );
                return { ...row, totalOrdered };
              }),
            );
            markLineSaved(lineId);
          } catch (error) {
            toast.error(
              error instanceof Error ? error.message : "Could not save line",
            );
            setOrderQtyByLine((prev) => ({
              ...prev,
              [lineId]: toNum(line.qtyOrdered),
            }));
            setPriceByLine((prev) => ({
              ...prev,
              [lineId]: toNum(line.unitEstimatedCost),
            }));
            ok = false;
          } finally {
            setSavingLines((prev) => {
              if (!prev[lineId]) return prev;
              const next = { ...prev };
              delete next[lineId];
              return next;
            });
          }
        }
        return ok;
      };

      const run = drain().then((result) => {
        delete persistInflight.current[lineId];
        if (lineId in persistQueued.current) {
          return persistLineRef.current(lineId);
        }
        return result;
      });

      persistInflight.current[lineId] = run;
      return run;
    },
    [markLineSaved],
  );
  persistLineRef.current = persistLine;

  const schedulePersist = useCallback(
    (lineId: string, opts?: LinePersistOpts) => {
      persistQueued.current[lineId] = {
        ...persistQueued.current[lineId],
        ...opts,
      };
      window.clearTimeout(persistTimers.current[lineId]);
      persistTimers.current[lineId] = window.setTimeout(() => {
        delete persistTimers.current[lineId];
        void persistLine(lineId);
      }, LINE_SAVE_DEBOUNCE_MS);
    },
    [persistLine],
  );

  const flushPersist = useCallback(
    (lineId: string, opts?: LinePersistOpts) => {
      window.clearTimeout(persistTimers.current[lineId]);
      delete persistTimers.current[lineId];
      return persistLine(lineId, opts);
    },
    [persistLine],
  );

  const flushAllPending = useCallback(async () => {
    const po = detailRef.current;
    if (!po) return true;
    const ids = new Set<string>([
      ...po.lines.map((l) => l.id),
      ...Object.keys(persistTimers.current),
      ...Object.keys(persistQueued.current),
    ]);
    let ok = true;
    for (const lineId of ids) {
      const flushed = await flushPersist(lineId);
      if (!flushed) ok = false;
    }
    return ok;
  }, [flushPersist]);

  useEffect(() => {
    const onHide = () => {
      void flushAllPending();
    };
    const onVis = () => {
      if (document.visibilityState === "hidden") onHide();
    };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [flushAllPending]);

  useEffect(() => {
    const persist = persistLineRef;
    const timers = persistTimers;
    const queued = persistQueued;
    const savedTimers = savedClearTimers;
    return () => {
      for (const t of Object.values(timers.current)) {
        window.clearTimeout(t);
      }
      timers.current = {};
      for (const lineId of Object.keys(queued.current)) {
        void persist.current(lineId);
      }
      for (const t of Object.values(savedTimers.current)) {
        window.clearTimeout(t);
      }
    };
  }, []);

  const applyReceiveQty = useCallback(
    (lineId: string, nextReceive: number, immediate: boolean) => {
      const qty = roundQty(Math.max(0, nextReceive));
      setReceiveQtyDraft((prev) => {
        if (prev[lineId] == null) return prev;
        const next = { ...prev };
        delete next[lineId];
        return next;
      });
      setQtyByLine((prev) => ({ ...prev, [lineId]: qty }));
      const po = detailRef.current;
      const lineForArrival = po?.lines.find((l) => l.id === lineId);
      if (lineForArrival) {
        const received = roundQty(toNum(lineForArrival.qtyReceived));
        const ordered =
          orderQtyRef.current[lineId] ?? roundQty(toNum(lineForArrival.qtyOrdered));
        const left = roundQty(Math.max(0, ordered - received));
        setArrivalByLine((prev) => retargetArrival(prev, lineId, qty, left));
        setSelectedLines((prev) => ({ ...prev, [lineId]: qty > 0 }));
      }
      const line = po?.lines.find((l) => l.id === lineId);
      if (!line || qty <= 0) return;
      const already = roundQty(toNum(line.qtyReceived));
      const localOrdered =
        orderQtyRef.current[lineId] ?? roundQty(toNum(line.qtyOrdered));
      const remaining = roundQty(Math.max(0, localOrdered - already));
      if (qty <= remaining) return;
      const qtyOrdered = roundQty(already + qty);
      setOrderQtyByLine((prev) => ({ ...prev, [lineId]: qtyOrdered }));
      const opts = { qtyOrdered };
      if (immediate) void flushPersist(lineId, opts);
      else schedulePersist(lineId, opts);
    },
    [flushPersist, schedulePersist],
  );

  const selectOrder = useCallback(
    (id: string) => {
      if (id === selectedId) return;
      void flushAllPending().then(() => setSelectedId(id));
    },
    [flushAllPending, selectedId],
  );

  const removeLine = async (lineId: string) => {
    if (!detail) return;
    const line = detail.lines.find((l) => l.id === lineId);
    if (!line) return;
    if (toNum(line.qtyReceived) > 0) {
      toast.error("Cannot remove a line that has already been received");
      return;
    }
    const meta = itemMeta[line.itemId];
    const name = meta?.name ?? "this item";
    const poNumber = detail.poNumber;
    const orderId = detail.id;
    showConfirmModal({
      id: `remove-po-line-${lineId}`,
      title: `Remove ${name}?`,
      description: `This takes it off ${poNumber}. This cannot be undone.`,
      confirmLabel: "Remove",
      onConfirm: async () => {
        setDeletingLineId(lineId);
        try {
          await deletePathAPurchaseOrderLine(orderId, lineId);
          toast.success("Line removed");
          const po = await fetchPathAPurchaseOrder(orderId);
          setDetail(po);
          const drafts = lineDraftsFromPo(po);
          setQtyByLine(drafts.nextQty);
          setOrderQtyByLine(drafts.nextOrderQty);
          setPriceByLine(drafts.nextPrice);
          setSelectedLines(drafts.nextSel);
          await refreshOrders();
        } catch (error) {
          toast.error(
            error instanceof Error ? error.message : "Could not remove line",
          );
        } finally {
          setDeletingLineId(null);
        }
      },
    });
  };

  const removeOrder = () => {
    if (!detail) return;
    const poNumber = detail.poNumber;
    const orderId = detail.id;
    showConfirmModal({
      id: `delete-po-${orderId}`,
      title: `Cancel order ${poNumber}?`,
      description:
        "You will not be able to receive goods on this order any more. Stock already received stays in stock.",
      confirmLabel: "Cancel order",
      onConfirm: async () => {
        setDeletingOrder(true);
        try {
          await postPathAPurchaseOrderCancel(orderId);
          toast.success(`${poNumber} cancelled`);
          setDetail(null);
          setSelectedId(null);
          await refreshOrders();
        } catch (error) {
          toast.error(
            error instanceof Error ? error.message : "Could not cancel the order",
          );
        } finally {
          setDeletingOrder(false);
        }
      },
    });
  };

  const addItemToOrder = async (link: SupplierItemLinkRecord) => {
    if (!detail) return;
    setAddingItemId(link.itemId);
    try {
      const unitCost = linkUnitCost(link) || 1;
      await postPathAPurchaseOrderLine(detail.id, {
        itemId: link.itemId,
        qtyOrdered: 1,
        unitEstimatedCost: unitCost,
      });
      toast.success(`Added ${link.itemName}`);
      if (!supplierLinks.some((row) => row.itemId === link.itemId)) {
        const cost = linkUnitCost(link);
        void addItemSupplierLink(link.itemId, {
          supplierId: detail.supplierId,
          ...(cost > 0 ? { defaultCostPrice: cost } : {}),
          setPrimary: true,
        }).catch(() => {});
      }
      setAddItemQuery("");
      const po = await fetchPathAPurchaseOrder(detail.id);
      setDetail(po);
      const drafts = lineDraftsFromPo(po);
      setQtyByLine((prev) => ({ ...drafts.nextQty, ...prev }));
      setOrderQtyByLine((prev) => ({ ...prev, ...drafts.nextOrderQty }));
      setPriceByLine((prev) => ({ ...prev, ...drafts.nextPrice }));
      setSelectedLines((prev) => {
        const next = { ...prev };
        for (const [lineId, selected] of Object.entries(drafts.nextSel)) {
          if (next[lineId] == null) next[lineId] = selected;
        }
        return next;
      });
      setItemMeta((prev) => ({
        ...prev,
        [link.itemId]: {
          name: link.itemName,
          thumbnailUrl: link.thumbnailUrl?.trim() || null,
          sku: link.sku,
          barcode: link.barcode,
        },
      }));
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not add item",
      );
    } finally {
      setAddingItemId(null);
    }
  };

  const sendOrderWhatsApp = async () => {
    if (!detail || shareLines.length === 0) {
      toast.error("Pick an order first");
      return;
    }
    setSharing("whatsapp");
    try {
      const wa = buildWhatsAppOrderUrl({
        phone: supplierPhone,
        supplierName,
        lines: shareLines,
        filename: orderFilename,
        orderRef: detail.poNumber,
        fromName: shopName,
      });
      if (wa) {
        window.open(wa, "_blank", "noopener,noreferrer");
        toast.success("WhatsApp opened with this order.");
        return;
      }
      const pdf = orderPdfInput();
      if (!pdf) return;
      const blob = buildMarketplaceOrderPdf(pdf);
      const mode = await shareOrDownloadOrderPdf(blob, orderFilename, null);
      toast.message(
        mode === "shared"
          ? "Order shared — pick WhatsApp to send it."
          : "No WhatsApp number on this supplier — PDF downloaded. Attach it in WhatsApp.",
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not share order",
      );
    } finally {
      setSharing(null);
    }
  };

  const downloadOrderPdf = async () => {
    if (!detail || shareLines.length === 0) {
      toast.error("Pick an order first");
      return;
    }
    setSharing("pdf");
    try {
      const pdf = orderPdfInput();
      if (!pdf) return;
      downloadBlob(buildMarketplaceOrderPdf(pdf), orderFilename);
      toast.success("Order PDF downloaded.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not build order PDF",
      );
    } finally {
      setSharing(null);
    }
  };

  const copyOrderList = async () => {
    if (!detail || shareLines.length === 0) {
      toast.error("Pick an order first");
      return;
    }
    setSharing("copy");
    try {
      await copyText(
        buildMarketplaceOrderText(shareLines, {
          supplierName,
          filename: orderFilename,
          orderRef: detail.poNumber,
          fromName: shopName,
        }),
        "Order list",
      );
    } finally {
      setSharing(null);
    }
  };

  const markArrived = async (): Promise<boolean> => {
    if (!detail) return false;
    setMarkingArrived(true);
    try {
      const flushed = await flushAllPending();
      if (!flushed) {
        toast.error("Could not save order changes");
        return false;
      }
      const po = await postPathAPurchaseOrderMarkArrived(detail.id);
      setDetail(po);
      await refreshOrders();
      toast.success(
        "Marked arrived — stock stays unchanged until you unpack quantities.",
      );
      return true;
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not mark arrived",
      );
      return false;
    } finally {
      setMarkingArrived(false);
    }
  };

  const confirmSelected = async (opts?: {
    overrideArrival?: boolean;
    skipArrivalGate?: boolean;
    onlyLineIds?: string[];
    /** Lot and expiry per order line, collected by the medicines dialog. */
    lots?: MedicineLotValues;
  }): Promise<boolean> => {
    if (!detail) return false;
    const receiveBranch = detail.branchId || branchId;
    if (!receiveBranch.trim()) {
      toast.error("Branch is required to confirm");
      return false;
    }

    const arrived = ["delivered", "partially_delivered"].includes(
      (detail.deliveryStatus ?? "not_shipped").toLowerCase(),
    );
    if (
      twoStepDelivery &&
      !arrived &&
      !opts?.overrideArrival &&
      !opts?.skipArrivalGate
    ) {
      toast.error("Mark arrived first, or use Override to unpack now");
      return false;
    }

    setConfirming(true);
    try {
      const flushed = await flushAllPending();
      if (!flushed) {
        toast.error("Could not save order changes");
        return false;
      }

      let po = await fetchPathAPurchaseOrder(detail.id);
      if (po.status === "draft") {
        const linked = suppliers
          .find((s) => s.id === po.supplierId)
          ?.marketplaceSupplierId?.trim();
        po = linked
          ? await postPathAPurchaseOrderSendToSupplier(po.id, { toast: false })
          : await postPathAPurchaseOrderSend(po.id);
      }
      setDetail(po);

      const chosen = new Set(opts?.onlyLineIds);
      const lines = po.lines
        .filter((l) =>
          opts?.onlyLineIds ? chosen.has(l.id) : Boolean(selectedLines[l.id]),
        )
        .map((l) => {
          const already = roundQty(toNum(l.qtyReceived));
          const ordered = roundQty(toNum(l.qtyOrdered));
          const remaining = roundQty(Math.max(0, ordered - already));
          const qtyReceived = roundQty(
            Math.max(0, qtyByLine[l.id] ?? remaining),
          );
          return {
            purchaseOrderLineId: l.id,
            qtyReceived,
            itemId: l.itemId,
            unitCost: priceByLine[l.id] ?? toNum(l.unitEstimatedCost),
          };
        })
        .filter((l) => l.qtyReceived > 0);

      if (lines.length === 0) {
        toast.error("Select at least one line with quantity");
        return false;
      }

      // Medicines need the lot number and expiry from the pack before they enter stock. Ask
      // once, then come back here with the answers. Nothing has been received at this point.
      if (isPharmacyBusiness(business) && !opts?.lots) {
        let medicines: Array<{ itemId: string; name: string }> = [];
        try {
          medicines = await fetchMedicinesAmong(lines.map((l) => l.itemId));
        } catch {
          // The server still refuses a medicine with no lot, with its own message.
        }
        const names = new Map(medicines.map((m) => [m.itemId, m.name]));
        const ask = lines
          .filter((l) => names.has(l.itemId))
          .map((l) => ({
            lineId: l.purchaseOrderLineId,
            name: names.get(l.itemId) ?? "Medicine",
            quantity: l.qtyReceived,
          }));
        if (ask.length > 0) {
          setUnpackOpen(false);
          setLotPrompt({
            lines: ask,
            overrideArrival: opts?.overrideArrival,
            onlyLineIds: opts?.onlyLineIds,
            skipArrivalGate: opts?.skipArrivalGate,
          });
          return false;
        }
      }

      const poArrived =
        (po.deliveryStatus ?? "not_shipped").toLowerCase() === "delivered";
      const grn = await postPathAGoodsReceipt(
        {
          purchaseOrderId: po.id,
          branchId: receiveBranch.trim(),
          receivedAt: new Date().toISOString(),
          notes: `Confirmed from Order · ${po.poNumber}`,
          lines: lines.map((l) => ({
            purchaseOrderLineId: l.purchaseOrderLineId,
            qtyReceived: l.qtyReceived,
            ...(opts?.lots?.[l.purchaseOrderLineId]
              ? {
                  lotNumber: opts.lots[l.purchaseOrderLineId]!.lotNumber,
                  expiryDate: opts.lots[l.purchaseOrderLineId]!.expiryDate,
                }
              : {}),
          })),
          ...(twoStepDelivery && !poArrived && opts?.overrideArrival
            ? { overrideArrival: true }
            : {}),
        },
        crypto.randomUUID(),
      );

      const invoiceLines = lines.map((l) => ({
        itemId: l.itemId,
        qty: l.qtyReceived,
        unitCost: l.unitCost,
        lineTotal: Number((l.qtyReceived * l.unitCost).toFixed(2)),
      }));

      const invoiceNumber = `${po.poNumber}-R${Date.now().toString().slice(-4)}`;
      await postPathAGrnSupplierInvoice(
        grn.goodsReceiptId,
        {
          invoiceNumber,
          invoiceDate: todayIsoDate(),
          lines: invoiceLines,
        },
        crypto.randomUUID(),
      );

      if (printCashierIds.length > 0) {
        const poSupplier = suppliers.find(
          (supplier) => supplier.id === po.supplierId,
        );
        const supplierName = poSupplier
          ? displaySupplierName({ name: poSupplier.name, code: poSupplier.code })
          : "Supplier";
        const branchName =
          branches.find((branch) => branch.id === receiveBranch)?.name ?? "";
        try {
          const sent = await dispatchTillPrint({
            kind: "receipt",
            branchId: receiveBranch,
            targetUserIds: printCashierIds.slice(0, 8),
            slip: {
              reference: invoiceNumber,
              supplierName,
              businessName: business?.name || "",
              branchName,
              placedByName: me?.name || "",
              currency: ORDER_CURRENCY,
              lines: lines.map((line) => ({
                name: itemMeta[line.itemId]?.name || "Item",
                qty: line.qtyReceived,
                unitCost: line.unitCost,
                lineTotal: Number((line.qtyReceived * line.unitCost).toFixed(2)),
              })),
            },
          });
          toast.message(describeTillSend("receipt", sent.tills ?? []));
        } catch {
          toast.message("Stock updated. The selected tills did not get the receipt.");
        }
      }

      // Still to come, line by line: extra units on one line never cover a shortfall on another.
      const nowByLine = new Map<string, number>();
      for (const line of lines) {
        nowByLine.set(
          line.purchaseOrderLineId,
          (nowByLine.get(line.purchaseOrderLineId) ?? 0) + line.qtyReceived,
        );
      }
      const outstanding = roundQty(
        po.lines.reduce(
          (sum, line) =>
            sum +
            Math.max(
              0,
              toNum(line.qtyOrdered) -
                toNum(line.qtyReceived) -
                (nowByLine.get(line.id) ?? 0),
            ),
          0,
        ),
      );
      const unitsNow = lines.reduce((sum, line) => sum + line.qtyReceived, 0);
      const summarySupplier = suppliers.find(
        (supplier) => supplier.id === po.supplierId,
      );

      toast.success(
        outstanding > 0
          ? `Stock updated. ${qtyInputText(outstanding)} still to come on ${po.poNumber}.`
          : `Stock updated. ${po.poNumber} is fully received.`,
      );
      await refreshOrders();
      if (embedded) {
        onConfirmed?.();
      } else {
        setSelectedId(null);
        setDetail(null);
        setReceiptSummary({
          poId: po.id,
          poNumber: po.poNumber,
          supplierName: summarySupplier
            ? displaySupplierName({
                name: summarySupplier.name,
                code: summarySupplier.code,
              })
            : "the supplier",
          unitsNow: roundQty(unitsNow),
          lineCount: lines.length,
          outstanding,
          billTotal: invoiceLines.reduce((sum, line) => sum + line.lineTotal, 0),
          billNumber: invoiceNumber,
        });
      }
      return true;
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not confirm order",
      );
      return false;
    } finally {
      setConfirming(false);
    }
  };

  const decideLine = (lineId: string, kind: ArrivalDecision) => {
    const line = detail?.lines.find((row) => row.id === lineId);
    if (!line) return;
    const ordered = orderQtyByLine[lineId] ?? toNum(line.qtyOrdered);
    const remaining = roundQty(Math.max(0, ordered - toNum(line.qtyReceived)));
    const next = nextArrival(arrivalByLine, lineId, kind);
    setArrivalByLine(next);
    if (next[lineId] == null) {
      setQtyByLine((prev) => ({ ...prev, [lineId]: remaining }));
      setSelectedLines((prev) => ({ ...prev, [lineId]: false }));
      return;
    }
    if (kind === ARRIVAL_AS_ORDERED) {
      setQtyByLine((prev) => ({ ...prev, [lineId]: remaining }));
      setSelectedLines((prev) => ({ ...prev, [lineId]: remaining > 0 }));
    } else if (kind === ARRIVAL_MISSING) {
      setQtyByLine((prev) => ({ ...prev, [lineId]: 0 }));
      setSelectedLines((prev) => ({ ...prev, [lineId]: false }));
    } else if (kind === ARRIVAL_DAMAGED) {
      setSelectedLines((prev) => ({ ...prev, [lineId]: false }));
    } else {
      setSelectedLines((prev) => ({
        ...prev,
        [lineId]: (qtyByLine[lineId] ?? remaining) > 0,
      }));
      requestAnimationFrame(() => {
        document
          .querySelector<HTMLInputElement>(`[data-receive-qty="${CSS.escape(lineId)}"]`)
          ?.focus();
      });
    }
    const openIds = openLines.map((row) => row.id);
    if (kind !== ARRIVAL_SHORT && arrivalPassComplete(openIds, next)) {
      setUnpackOverride(false);
      setUnpackOpen(true);
    }
  };

  const markAllAsOrdered = async () => {
    if (!detail || openLines.length === 0) return;
    const next: ArrivalMap = { ...arrivalByLine };
    const qty = { ...qtyByLine };
    const sel = { ...selectedLines };
    for (const line of openLines) {
      const kept = next[line.id];
      if (kept === ARRIVAL_MISSING || kept === ARRIVAL_SHORT || kept === ARRIVAL_DAMAGED) continue;
      const remaining = roundQty(
        Math.max(
          0,
          (orderQtyByLine[line.id] ?? toNum(line.qtyOrdered)) - toNum(line.qtyReceived),
        ),
      );
      next[line.id] = ARRIVAL_AS_ORDERED;
      qty[line.id] = remaining;
      sel[line.id] = remaining > 0;
    }
    setArrivalByLine(next);
    setQtyByLine(qty);
    setSelectedLines(sel);
    const status = (detail.deliveryStatus ?? "not_shipped").toLowerCase();
    const waiting = status !== "delivered" && status !== "partially_delivered";
    if (twoStepDelivery && waiting) {
      const marked = await markArrived();
      if (!marked) return;
    }
    setUnpackOverride(false);
    setUnpackOpen(true);
  };

  const putAway = async (destByLine: Record<string, PutAwayDestination>) => {
    if (!detail) return;
    const openIds = openLines.map((line) => line.id);
    const plan = planPutAway(openIds, arrivalByLine, qtyByLine, destByLine);
    if (plan.stockLineIds.length === 0 && plan.storeLines.length === 0) {
      toast.error("Nothing to put away");
      return;
    }
    setConfirming(true);
    try {
      const sent = await sendIfDraft(detail, suppliers);
      if (sent.status !== detail.status) setDetail(sent);
      let stored: "ok" | "already" | "failed" | "none" = "none";
      if (plan.storeLines.length > 0) {
        stored = await postStorePortion(sent.id, plan.storeLines);
        if (stored === "failed") return;
        if (stored === "already") {
          toast.message(
            "This order is already in the store room. Those lines were left as they are.",
          );
        }
      }
      if (plan.stockLineIds.length === 0) {
        if (stored === "ok") {
          toast.success("Counted into the store room. The till did not rise.");
        }
        setUnpackOpen(false);
        await refreshOrders();
        return;
      }
      const posted = await confirmStockLines(plan.stockLineIds);
      if (posted) setUnpackOpen(false);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not put this delivery away",
      );
    } finally {
      setConfirming(false);
    }
  };

  const confirmStockLines = async (lineIds: string[]) => {
    let skipArrivalGate = !twoStepDelivery || unpackOverride;
    if (twoStepDelivery && !unpackOverride && detail) {
      const status = (detail.deliveryStatus ?? "not_shipped").toLowerCase();
      const arrived = status === "delivered" || status === "partially_delivered";
      if (!arrived) {
        const marked = await postPathAPurchaseOrderMarkArrived(detail.id);
        setDetail(marked);
      }
      skipArrivalGate = true;
    }
    return confirmSelected({
      onlyLineIds: lineIds,
      overrideArrival: unpackOverride,
      skipArrivalGate,
    });
  };

  const openUnpack = (override: boolean) => {
    setUnpackOverride(override);
    setUnpackOpen(true);
  };

  const pickCatalogLink = (link: SupplierItemLinkRecord) => {
    const line = detail?.lines.find((row) => row.itemId === link.itemId);
    if (!line) {
      void addItemToOrder(link);
      return;
    }
    document
      .querySelector(`[data-receive-line="${CSS.escape(line.id)}"]`)
      ?.scrollIntoView({ block: "center" });
  };

  const unpackLines: UnpackSheetLine[] = openLines.flatMap((line) => {
    const decision = arrivalByLine[line.id];
    if (!decision) return [];
    const ordered = orderQtyByLine[line.id] ?? toNum(line.qtyOrdered);
    return [
      {
        id: line.id,
        name: itemMeta[line.itemId]?.name ?? "Item",
        decision,
        qty: qtyByLine[line.id] ?? 0,
        ordered,
        packLabel: supplyPackSnapshotLabel(line),
      },
    ];
  });

  const canPutAway = unpackLines.some(
    (line) =>
      (line.decision === ARRIVAL_AS_ORDERED || line.decision === ARRIVAL_SHORT) &&
      line.qty > 0,
  );

  return (
    <div
      data-receive-detail={selectedId && !embedded ? "" : undefined}
      className={cn(
        "relative flex flex-col bg-white font-sans text-[var(--order-ink,#15231f)]",
        embedded
          ? "h-[min(82dvh,52rem)] min-h-[28rem] overflow-hidden rounded-2xl ring-1 ring-black/[0.05] shadow-[0_1px_2px_rgba(16,24,40,0.05)] lg:flex-row"
          : "rounded-2xl ring-1 ring-black/[0.05] shadow-[0_1px_2px_rgba(16,24,40,0.05)] lg:min-h-0 lg:flex-1 lg:flex-row lg:overflow-hidden",
      )}
      style={{
        ["--pos-primary" as string]: "#0f766e",
        ["--order-ink" as string]: "#15231f",
        ["--order-shelf" as string]: "#ffffff",
        ["--order-slip" as string]: "#ffffff",
      }}
    >
      <aside
        className={cn(
          "relative z-[1] flex w-full shrink-0 flex-col overflow-hidden border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white",
          "lg:max-h-none lg:w-[19rem] lg:border-b-0 lg:border-r xl:w-[21rem]",
          // Phone: full-screen queue until a PO is opened
          selectedId
            ? "hidden max-h-[38%] lg:flex"
            : "flex max-h-none min-h-0 flex-1 lg:max-h-none lg:flex-none",
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] px-3 py-2.5 sm:py-1.5">
          <div>
            <p className="text-[16px] font-semibold tracking-[-0.02em] text-[var(--order-ink,#15231f)] sm:text-[12px]">
              Orders waiting for delivery
            </p>
            <p className="hidden text-[11px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)] lg:block">
              {isStockFloor
                ? twoStepDelivery
                  ? "Tap a PO · arrive · unpack"
                  : "Tap a PO · set qty · add to stock"
                : twoStepDelivery
                  ? "Mark it arrived, then count it into stock"
                  : "Pick the order, then count what arrived"}
            </p>
          </div>
          <span className="inline-flex h-8 min-w-8 items-center justify-center rounded-full bg-[#e6f4f0] px-2 font-heading text-[13px] font-semibold tabular-nums text-[#0f766e] sm:h-7 sm:min-w-7 sm:text-[12px]">
            {orders.length}
          </span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2 [scrollbar-width:thin]">
          {loading ? (
            <p className="flex items-center justify-center gap-2 px-2 py-10 text-[12px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_50%,transparent)]">
              <Loader2 className="size-4 animate-spin" />
              Loading orders…
            </p>
          ) : orders.length === 0 ? (
            <div className="mx-1 rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] px-4 py-8 sm:py-10">
              <p
                className="text-center text-[1.55rem] font-normal leading-[1.08] tracking-[-0.02em] text-[var(--op-ink)]"
                style={{
                  fontFamily:
                    'var(--font-cormorant), Georgia, "Times New Roman", serif',
                }}
              >
                What arrived?
              </p>
              <p className="mx-auto mt-2 max-w-[44ch] text-center text-[12px] leading-relaxed text-[var(--op-muted)]">
                {onNoOrderDelivery
                  ? "No purchase orders are waiting to be received here. If goods came without an order, record them and they go straight into stock."
                  : "No purchase orders are waiting. Orders you send to suppliers show up here until they arrive."}
              </p>
              <div className="mx-auto mt-5 grid max-w-xl gap-2 sm:grid-cols-2">
                {onNoOrderDelivery ? (
                  <button
                    type="button"
                    onClick={onNoOrderDelivery}
                    className="flex min-h-24 flex-col items-start gap-1 rounded-[2px] border-2 border-[var(--op-accent)] bg-white p-4 text-left transition hover:bg-[color-mix(in_srgb,var(--op-accent)_6%,white)]"
                  >
                    <PackagePlus className="size-5 text-[var(--op-accent)]" aria-hidden />
                    <span className="text-[14px] font-semibold text-[var(--op-ink)]">
                      Record supplies directly
                    </span>
                    <span className="text-[12px] leading-snug text-[var(--op-muted)]">
                      Goods came without an order. Pick the supplier and count
                      what arrived — stock goes up straight away.
                    </span>
                  </button>
                ) : null}
                <Link
                  href={APP_ROUTES.orderNew}
                  className="flex min-h-24 flex-col items-start gap-1 rounded-[2px] border border-[var(--op-rule)] bg-white p-4 text-left transition hover:bg-[var(--op-surface)]"
                >
                  <Package className="size-5 text-[var(--op-faint)]" aria-hidden />
                  <span className="text-[14px] font-semibold text-[var(--op-ink)]">
                    Order ahead instead
                  </span>
                  <span className="text-[12px] leading-snug text-[var(--op-muted)]">
                    Send a supplier a purchase order. It waits here until the
                    goods arrive.
                  </span>
                </Link>
              </div>
            </div>
          ) : (
            <ul className="space-y-1.5">
              {orders.map((o) => {
                const oSupplier = suppliers.find((s) => s.id === o.supplierId);
                const name = oSupplier
                  ? displaySupplierName({
                      name: oSupplier.name,
                      code: oSupplier.code,
                    })
                  : "Supplier";
                const active = selectedId === o.id;
                // Drafts are listed so they can be received, but they have not gone to the supplier.
                const phase =
                  o.status === "draft"
                    ? {
                        label: "Draft · not sent",
                        className:
                          "border-amber-700/35 bg-amber-50 text-amber-800",
                      }
                    : deliveryPhaseLabel(o.deliveryStatus);
                return (
                  <li key={o.id}>
                    <button
                      type="button"
                      onClick={() => selectOrder(o.id)}
                      className={cn(
                        "group relative flex w-full flex-col gap-1 rounded-xl px-3 py-3 text-left transition-[box-shadow,background-color] duration-150 sm:py-2",
                        "active:scale-[0.995]",
                        active
                          ? "ring-2 ring-[#0f766e] bg-[#f0f9f7]"
                          : "ring-1 ring-black/[0.05] bg-white hover:ring-black/[0.1]",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[11px] font-semibold tabular-nums text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]">
                          {o.poNumber}
                        </span>
                        <span
                          className={cn(
                            "shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold",
                            phase.className,
                          )}
                        >
                          {phase.label}
                        </span>
                      </div>
                      <span className="text-base font-semibold leading-snug text-[var(--order-ink,#15231f)] sm:text-[13px]">
                        {name}
                      </span>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] tabular-nums text-[color-mix(in_srgb,var(--order-ink,#15231f)_52%,transparent)]">
                        <span>
                          {o.lineCount} lines · {toNum(o.totalOrdered)} ordered
                          {toNum(o.totalReceived) > 0
                            ? ` · ${toNum(o.totalReceived)} in stock`
                            : ""}
                        </span>
                      </div>
                      <span className="hidden text-[9px] tabular-nums text-[color-mix(in_srgb,var(--order-ink,#15231f)_40%,transparent)] sm:inline">
                        {formatOrderCreatedAt(o.createdAt)}
                      </span>
                    </button>
                  </li>
                );
              })}
              {onNoOrderDelivery ? (
                <li>
                  <button
                    type="button"
                    onClick={onNoOrderDelivery}
                    className="flex w-full items-center gap-2 rounded-[2px] border border-dashed border-[var(--op-rule)] px-3 py-3 text-left text-[12px] text-[var(--op-muted)] transition hover:border-[var(--op-accent)] hover:text-[var(--op-ink)]"
                  >
                    <PackagePlus className="size-4 shrink-0" aria-hidden />
                    <span>
                      Not on this list?{" "}
                      <strong className="font-semibold text-[var(--op-ink)]">
                        Record supplies directly
                      </strong>
                    </span>
                  </button>
                </li>
              ) : null}
            </ul>
          )}
        </div>
      </aside>

      <div
        className={cn(
          "relative z-[1] flex min-w-0 flex-col",
          embedded
            ? "min-h-0 flex-1 overflow-hidden"
            : "lg:min-h-0 lg:flex-1 lg:overflow-hidden",
          !selectedId && "hidden lg:flex",
        )}
      >
        <div className="sticky top-0 z-[2] flex shrink-0 items-center justify-between gap-3 border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-3 py-2.5 sm:items-center sm:px-4 sm:py-1.5 lg:static">
          <div className="flex min-w-0 items-start gap-2 sm:items-center">
            <button
              type="button"
              onClick={() => {
                setSelectedId(null);
                setDetail(null);
              }}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-[#e9f5f1] text-[#0f766e] transition-transform active:scale-[0.96] lg:hidden"
              aria-label="Back to open orders"
            >
              <ArrowLeft className="size-4" aria-hidden />
            </button>
            <div className="min-w-0">
              <h2 className="truncate font-heading text-[18px] font-semibold tracking-[-0.03em] text-[var(--order-ink,#15231f)] lg:text-[15px]">
                {detail ? supplierName : "Receive a delivery"}
              </h2>
              {detail ? (
                <p className="mt-0.5 truncate text-[13px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_62%,transparent)] lg:text-[11px]">
                  {detail.poNumber}
                  {" · "}
                  {deliveryPhaseLabel(detail.deliveryStatus).label}
                </p>
              ) : (
                <p className="mt-0.5 text-[12px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]">
                  {twoStepDelivery
                    ? "Mark the order arrived when goods land, then count them into stock."
                    : "Pick the order this delivery is for, then count what arrived."}
                </p>
              )}
            </div>
          </div>
          {!embedded ? (
            <div
              className={cn(
                "hidden shrink-0 flex-wrap items-center justify-end gap-2 lg:flex",
              )}
            >
              {detail ? (
                <button
                  type="button"
                  disabled={deletingOrder || confirming}
                  onClick={() => void removeOrder()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 text-[11px] font-semibold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
                >
                  {deletingOrder ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="size-3.5" />
                  )}
                  Cancel order
                </button>
              ) : null}
              <Link
                href={APP_ROUTES.order}
                className="inline-flex h-8 shrink-0 items-center rounded-xl border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-3 text-[11px] font-semibold text-[var(--pos-primary,#0f766e)] transition hover:bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_6%,transparent)]"
              >
                All purchase orders
              </Link>
            </div>
          ) : detail ? (
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingOrder || confirming}
                onClick={() => void removeOrder()}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 text-[11px] font-semibold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
              >
                {deletingOrder ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Trash2 className="size-3.5" />
                )}
                Cancel order
              </button>
            </div>
          ) : null}
        </div>

        <div
          className={cn(
            // Prefer the line list over the action footer: without a floor,
            // a tall footer collapses this pane to a ~1-row strip on short viewports.
            "min-h-0 flex-1 basis-0 [scrollbar-width:thin] lg:min-h-[min(52%,20rem)]",
            embedded
              ? "min-h-[min(52%,20rem)] overflow-y-auto"
              : "lg:overflow-y-auto",
          )}
        >
          {detailLoading ? (
            <p className="flex items-center justify-center gap-2 py-20 text-[13px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_50%,transparent)]">
              <Loader2 className="size-4 animate-spin" />
              Loading lines…
            </p>
          ) : !detail ? (
            <div className="flex h-full min-h-[14rem] flex-col items-center justify-center gap-3 px-6 text-center">
              <p
                className="text-[2rem] font-normal leading-[1.05] tracking-[-0.02em] text-[var(--op-ink)]"
                style={{
                  fontFamily:
                    'var(--font-cormorant), Georgia, "Times New Roman", serif',
                }}
              >
                Which order is this delivery for?
              </p>
              <p className="max-w-[36ch] text-[13px] leading-[1.7] text-[var(--op-muted)]">
                Pick it from the list, then count what actually arrived. Short
                deliveries are fine: the rest stays on the order until it
                comes. Stock goes up when you add it to stock.
              </p>
            </div>
          ) : displayLines.length === 0 ? (
            <div className="flex h-full min-h-[14rem] flex-col items-center justify-center gap-2 px-6 text-center">
              <Package className="size-8 text-[color-mix(in_srgb,var(--order-ink,#15231f)_22%,transparent)]" />
              <p className="text-[13px] font-medium text-[color-mix(in_srgb,var(--order-ink,#15231f)_62%,transparent)]">
                No items on this order
              </p>
              <p className="text-[12px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_48%,transparent)]">
                Add items from the supplier catalog below. Changes save to this
                order immediately.
              </p>
            </div>
          ) : (
            <>
              <div className="sticky top-0 z-[2] hidden grid-cols-[minmax(0,1fr)_5.5rem_6rem_6.5rem_5.5rem_2rem] gap-3 border-b border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-4 py-1.5 text-[11px] font-semibold tracking-[-0.02em] text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)] lg:grid">
                <span>Item</span>
                <span className="text-center" title="What the supplier charged per unit. Change it if it differs from the order.">Price charged</span>
                <span className="text-center">Ordered</span>
                <span className="text-center">Arrived now</span>
                <span className="text-right">Line total</span>
                <span className="sr-only">Remove</span>
              </div>
              <div className="flex items-center justify-between px-3 pt-3 lg:hidden">
                <p className="text-[13px] font-semibold text-[var(--order-ink,#15231f)]">
                  Count what arrived
                </p>
                <button
                  type="button"
                  onClick={() => setShowLinePrices((open) => !open)}
                  className="inline-flex h-10 items-center rounded-full bg-[#e9f5f1] px-3 text-[13px] font-semibold text-[#0f766e] active:scale-[0.98]"
                >
                  {showLinePrices ? "Hide prices" : "Edit prices"}
                </button>
              </div>
              <ul className="flex flex-col gap-2 p-3 lg:block lg:gap-0 lg:divide-y lg:divide-[color-mix(in_srgb,var(--order-ink,#15231f)_6%,transparent)] lg:p-0">
                {displayLines.map((line) => {
                  const remaining = roundQty(
                    (orderQtyByLine[line.id] ?? toNum(line.qtyOrdered)) -
                      toNum(line.qtyReceived),
                  );
                  const canReceive = remaining > 0;
                  const checked = canReceive && Boolean(selectedLines[line.id]);
                  const receiveQty = qtyByLine[line.id] ?? remaining;
                  const orderQty =
                    orderQtyByLine[line.id] ?? toNum(line.qtyOrdered);
                  const unit =
                    priceByLine[line.id] ?? toNum(line.unitEstimatedCost);
                  const amountQty = canReceive ? receiveQty : orderQty;
                  const amount = amountQty * unit;
                  const meta = itemMeta[line.itemId];
                  const name = meta?.name ?? line.itemId.slice(0, 8);
                  const { primary: linePrimary, option: lineOption } =
                    orderNameTitleParts(name);
                  const thumb = posTileThumbUrl(name, meta?.thumbnailUrl);
                  const lineBusy =
                    Boolean(savingLines[line.id]) || deletingLineId === line.id;
                  const lineSaved = Boolean(savedLineIds[line.id]);
                  const canDelete = toNum(line.qtyReceived) === 0;
                  const decision = arrivalByLine[line.id];
                  const packLabel = supplyPackSnapshotLabel(line);
                  return (
                    <li
                      key={line.id}
                      data-receive-line={line.id}
                      className={cn(
                        "grid gap-3 rounded-2xl bg-[#f7faf9] p-3 transition-colors lg:rounded-none lg:bg-transparent lg:px-4 lg:py-2.5 lg:grid-cols-[minmax(0,1fr)_5.5rem_6rem_6.5rem_5.5rem_2rem] lg:items-center lg:gap-3",
                        checked
                          ? "bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_4%,transparent)]"
                          : "bg-transparent",
                        !canReceive ? "opacity-80" : "",
                      )}
                    >
                      <div className="flex min-w-0 items-start gap-3 lg:col-span-1">
                        <div className="relative size-11 shrink-0 overflow-hidden rounded-xl border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white">
                          {thumb ? (
                            <Image
                              src={thumb}
                              alt=""
                              fill
                              sizes="44px"
                              className="object-contain p-0.5"
                              unoptimized
                            />
                          ) : (
                            <span className="flex h-full w-full items-center justify-center">
                              <Package className="size-4 opacity-35" />
                            </span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 break-words text-[13px] font-semibold leading-snug text-[var(--order-ink,#15231f)]">
                            {linePrimary}
                          </p>
                          {lineOption ? (
                            <p className="line-clamp-1 break-words text-[11px] font-semibold leading-snug text-[color-mix(in_srgb,var(--order-ink,#15231f)_62%,transparent)]">
                              {lineOption}
                            </p>
                          ) : null}
                          {packLabel ? (
                            <p className="mt-0.5 text-[11px] font-medium leading-snug text-[var(--pos-primary,#0f766e)] lg:text-[10px]">
                              {packLabel}
                            </p>
                          ) : null}
                          <p className="mt-0.5 text-[13px] tabular-nums text-[color-mix(in_srgb,var(--order-ink,#15231f)_62%,transparent)] lg:text-[10px]">
                            {decision
                              ? arrivalStatusLabel(decision, receiveQty, orderQty)
                              : `Received ${toNum(line.qtyReceived)}`}
                            {!canReceive ? " · In stock" : ""}
                            {lineBusy
                              ? " · saving…"
                              : lineSaved
                                ? " · saved"
                                : ""}
                          </p>
                          {canReceive ? (
                            <div className="mt-2">
                              <ReceiveArrivalControls
                                decision={decision}
                                disabled={lineBusy || confirming}
                                onDecide={(kind) => decideLine(line.id, kind)}
                              />
                            </div>
                          ) : null}
                          {meta?.packageVariant ? (
                            <p className="mt-0.5 text-[11px] font-medium tabular-nums text-[var(--pos-primary,#0f766e)] lg:text-[10px]">
                              {meta.unitsPerSale && meta.unitsPerSale > 0
                                ? `${meta.packUnitName || "Pack"} ×${meta.unitsPerSale} — ${amountQty || 0} = ${Math.round(((amountQty || 0) * meta.unitsPerSale + Number.EPSILON) * 100) / 100} base units${
                                    unit > 0
                                      ? ` @ ${formatMoney(unit / meta.unitsPerSale, ORDER_CURRENCY)} each`
                                      : ""
                                  }`
                                : "Sells as a pack — received quantity lands on the base product's shelf in base units"}
                            </p>
                          ) : null}
                          {!showLinePrices ? (
                            <p className="mt-1 font-heading text-[18px] font-semibold tabular-nums leading-none tracking-[-0.03em] text-[var(--order-ink,#15231f)] lg:hidden">
                              {formatMoney(amount, ORDER_CURRENCY)}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pl-8 lg:contents">
                        <label className={cn(
                          "order-2 inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[-0.02em] text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)] lg:order-none lg:justify-center",
                          !showLinePrices && "max-lg:hidden",
                        )}>
                          <span className="lg:hidden">Unit</span>
                          <input
                            className="h-8 w-[4.5rem] rounded-xl border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-2 text-center text-[12px] font-semibold max-lg:h-11 max-lg:w-[5.5rem] max-lg:text-base tabular-nums text-[var(--order-ink,#15231f)] outline-none focus:border-[var(--pos-primary,#0f766e)] disabled:opacity-40"
                            disabled={lineBusy}
                            inputMode="decimal"
                            value={
                              priceDraftByLine[line.id] ??
                              (unit > 0 ? String(unit) : "")
                            }
                            onFocus={() => {
                              setPriceDraftByLine((prev) => ({
                                ...prev,
                                [line.id]:
                                  prev[line.id] ??
                                  (unit > 0 ? String(unit) : ""),
                              }));
                              setTotalDraftByLine((prev) => {
                                if (prev[line.id] == null) return prev;
                                const next = { ...prev };
                                delete next[line.id];
                                return next;
                              });
                            }}
                            onChange={(e) => {
                              const raw = e.target.value.replace(",", ".");
                              if (raw !== "" && !/^\d*\.?\d{0,4}$/.test(raw)) {
                                return;
                              }
                              setPriceDraftByLine((prev) => ({
                                ...prev,
                                [line.id]: raw,
                              }));
                              if (
                                raw === "" ||
                                raw === "." ||
                                raw.endsWith(".")
                              ) {
                                return;
                              }
                              const n = Number.parseFloat(raw);
                              if (!Number.isFinite(n)) return;
                              const next = Math.max(0, n);
                              setPriceByLine((prev) => ({
                                ...prev,
                                [line.id]: next,
                              }));
                              if (next > 0) {
                                schedulePersist(line.id, {
                                  unitEstimatedCost: next,
                                });
                              }
                            }}
                            onBlur={(e) => {
                              const raw = e.target.value.replace(",", ".");
                              const n = Number.parseFloat(raw);
                              setPriceDraftByLine((prev) => {
                                const next = { ...prev };
                                delete next[line.id];
                                return next;
                              });
                              if (Number.isFinite(n) && n > 0) {
                                setPriceByLine((prev) => ({
                                  ...prev,
                                  [line.id]: n,
                                }));
                                void flushPersist(line.id, {
                                  unitEstimatedCost: n,
                                });
                                return;
                              }
                              setPriceByLine((prev) => ({
                                ...prev,
                                [line.id]: toNum(line.unitEstimatedCost),
                              }));
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                (e.target as HTMLInputElement).blur();
                              }
                            }}
                          />
                        </label>

                        <label className={cn(
                          "order-3 inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[-0.02em] text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)] lg:order-none lg:justify-center",
                          !showLinePrices && "max-lg:hidden",
                        )}>
                          <span className="lg:hidden">Order</span>
                          <input
                            className="h-8 w-[4.5rem] rounded-xl border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-2 text-center text-[12px] font-semibold max-lg:h-11 max-lg:w-[5.5rem] max-lg:text-base tabular-nums text-[var(--order-ink,#15231f)] outline-none focus:border-[var(--pos-primary,#0f766e)]"
                            inputMode="decimal"
                            value={orderQtyDraft[line.id] ?? qtyInputText(orderQty)}
                            onFocus={() => {
                              setOrderQtyDraft((prev) => ({
                                ...prev,
                                [line.id]:
                                  prev[line.id] ?? qtyInputText(orderQty),
                              }));
                            }}
                            onChange={(e) => {
                              const raw = e.target.value.replace(",", ".");
                              if (raw !== "" && !/^\d*\.?\d{0,4}$/.test(raw)) {
                                return;
                              }
                              setOrderQtyDraft((prev) => ({
                                ...prev,
                                [line.id]: raw,
                              }));
                            }}
                            onBlur={(e) => {
                              const parsed = parseQtyInput(e.target.value);
                              setOrderQtyDraft((prev) => {
                                if (prev[line.id] == null) return prev;
                                const next = { ...prev };
                                delete next[line.id];
                                return next;
                              });
                              if (parsed != null && parsed > 0) {
                                const already = roundQty(
                                  toNum(line.qtyReceived),
                                );
                                const left = roundQty(
                                  Math.max(0, parsed - already),
                                );
                                setOrderQtyByLine((prev) => ({
                                  ...prev,
                                  [line.id]: parsed,
                                }));
                                setQtyByLine((prev) => ({
                                  ...prev,
                                  [line.id]: left,
                                }));
                                if (left > 0) {
                                  setSelectedLines((prev) => ({
                                    ...prev,
                                    [line.id]: true,
                                  }));
                                }
                                void flushPersist(line.id, {
                                  qtyOrdered: parsed,
                                });
                                return;
                              }
                              setOrderQtyByLine((prev) => ({
                                ...prev,
                                [line.id]: toNum(line.qtyOrdered),
                              }));
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                (e.target as HTMLInputElement).blur();
                              }
                            }}
                          />
                        </label>

                        {canReceive ? (
                          <div
                            className={cn(
                              "order-1 inline-flex min-w-0 flex-1 items-stretch overflow-hidden rounded-xl border bg-white lg:order-none lg:w-auto lg:flex-none lg:justify-self-center",
                              checked
                                ? "border-[var(--pos-primary,#0f766e)]"
                                : "border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)]",
                            )}
                          >
                            <button
                              type="button"
                              className="flex size-11 items-center justify-center text-[var(--order-ink,#15231f)] transition hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_4%,transparent)] disabled:opacity-40 lg:size-8"
                              disabled={receiveQty <= 0}
                              onClick={() =>
                                applyReceiveQty(line.id, receiveQty - 1, true)
                              }
                              aria-label="Decrease received quantity"
                            >
                              <Minus className="size-4 lg:size-3.5" />
                            </button>
                            <input
                              data-receive-qty={line.id}
                              className="h-11 min-w-[3.5rem] w-[5rem] border-x border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-transparent px-1 text-center font-heading text-[16px] font-semibold tabular-nums outline-none lg:h-8 lg:min-w-[3.25rem] lg:w-[4.5rem] lg:text-[13px]"
                              inputMode="decimal"
                              value={
                                receiveQtyDraft[line.id] ??
                                qtyInputText(receiveQty)
                              }
                              onFocus={() => {
                                setReceiveQtyDraft((prev) => ({
                                  ...prev,
                                  [line.id]:
                                    prev[line.id] ?? qtyInputText(receiveQty),
                                }));
                              }}
                              onChange={(e) => {
                                const raw = e.target.value.replace(",", ".");
                                if (raw !== "" && !/^\d*\.?\d{0,4}$/.test(raw)) {
                                  return;
                                }
                                setReceiveQtyDraft((prev) => ({
                                  ...prev,
                                  [line.id]: raw,
                                }));
                              }}
                              onBlur={(e) => {
                                const parsed = parseQtyInput(e.target.value);
                                applyReceiveQty(
                                  line.id,
                                  parsed ?? 0,
                                  true,
                                );
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  (e.target as HTMLInputElement).blur();
                                }
                              }}
                            />
                            <button
                              type="button"
                              className="flex size-11 items-center justify-center text-[var(--order-ink,#15231f)] transition hover:bg-[color-mix(in_srgb,var(--order-ink,#15231f)_4%,transparent)] lg:size-8"
                              onClick={() =>
                                applyReceiveQty(line.id, receiveQty + 1, true)
                              }
                              aria-label="Increase received quantity"
                            >
                              <Plus className="size-4 lg:size-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="hidden text-center text-[11px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_42%,transparent)] lg:block">
                            —
                          </span>
                        )}

                        <label className={cn(
                          "order-4 inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[-0.02em] text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)] lg:order-none lg:justify-self-end lg:pl-0",
                          !showLinePrices && "max-lg:hidden",
                        )}>
                          <span className="lg:hidden">Total</span>
                          <input
                            className="h-8 w-[5.5rem] rounded-xl border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-2 text-right text-[12px] font-semibold max-lg:h-11 max-lg:w-[6.5rem] max-lg:text-base tabular-nums text-[var(--order-ink,#15231f)] outline-none focus:border-[var(--pos-primary,#0f766e)] disabled:opacity-40"
                            disabled={lineBusy || amountQty <= 0}
                            inputMode="decimal"
                            aria-label="Line total"
                            value={
                              totalDraftByLine[line.id] ??
                              (amount > 0
                                ? String(Math.round(amount * 10000) / 10000)
                                : "")
                            }
                            onFocus={() => {
                              setTotalDraftByLine((prev) => ({
                                ...prev,
                                [line.id]:
                                  prev[line.id] ??
                                  (amount > 0
                                    ? String(Math.round(amount * 10000) / 10000)
                                    : ""),
                              }));
                              setPriceDraftByLine((prev) => {
                                if (prev[line.id] == null) return prev;
                                const next = { ...prev };
                                delete next[line.id];
                                return next;
                              });
                            }}
                            onChange={(e) => {
                              const raw = e.target.value.replace(",", ".");
                              if (raw !== "" && !/^\d*\.?\d{0,4}$/.test(raw)) {
                                return;
                              }
                              setTotalDraftByLine((prev) => ({
                                ...prev,
                                [line.id]: raw,
                              }));
                              if (
                                raw === "" ||
                                raw === "." ||
                                raw.endsWith(".") ||
                                amountQty <= 0
                              ) {
                                return;
                              }
                              const n = Number.parseFloat(raw);
                              if (!Number.isFinite(n)) return;
                              const nextUnit =
                                Math.round(
                                  (Math.max(0, n) / amountQty) * 10000,
                                ) / 10000;
                              setPriceByLine((prev) => ({
                                ...prev,
                                [line.id]: nextUnit,
                              }));
                              if (nextUnit > 0) {
                                schedulePersist(line.id, {
                                  unitEstimatedCost: nextUnit,
                                });
                              }
                            }}
                            onBlur={(e) => {
                              const raw = e.target.value.replace(",", ".");
                              const n = Number.parseFloat(raw);
                              setTotalDraftByLine((prev) => {
                                const next = { ...prev };
                                delete next[line.id];
                                return next;
                              });
                              if (
                                Number.isFinite(n) &&
                                n >= 0 &&
                                amountQty > 0
                              ) {
                                const nextUnit =
                                  Math.round(
                                    (Math.max(0, n) / amountQty) * 10000,
                                  ) / 10000;
                                setPriceByLine((prev) => ({
                                  ...prev,
                                  [line.id]: nextUnit,
                                }));
                                if (nextUnit > 0) {
                                  void flushPersist(line.id, {
                                    unitEstimatedCost: nextUnit,
                                  });
                                }
                                return;
                              }
                              setPriceByLine((prev) => ({
                                ...prev,
                                [line.id]: toNum(line.unitEstimatedCost),
                              }));
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                (e.target as HTMLInputElement).blur();
                              }
                            }}
                          />
                        </label>

                        <div className="order-5 flex justify-end lg:order-none lg:pl-0">
                          <button
                            type="button"
                            disabled={!canDelete || lineBusy}
                            onClick={() => void removeLine(line.id)}
                            className="inline-flex size-11 items-center justify-center rounded-xl border border-transparent text-red-600 transition hover:border-red-100 hover:bg-red-50 disabled:opacity-30 lg:size-8"
                            title={
                              canDelete
                                ? "Remove line"
                                : "Cannot remove received lines"
                            }
                          >
                            {deletingLineId === line.id ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="size-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {detail && !detailLoading ? (
            <div className="mx-3 mb-3 mt-1 rounded-2xl border border-dashed border-[#e6eaec] bg-white p-3 sm:mx-4">
              <button
                type="button"
                onClick={() => setAddItemOpen((v) => !v)}
                className="inline-flex h-8 w-full items-center justify-center gap-2 rounded-xl border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white text-[12px] font-semibold text-[var(--order-ink,#15231f)] transition hover:border-[var(--pos-primary,#0f766e)] hover:text-[var(--pos-primary,#0f766e)] sm:w-auto sm:px-4"
              >
                <Plus className="size-3.5" />
                {addItemOpen ? "Hide catalog" : "Add an item that was not ordered"}
              </button>
              {addItemOpen ? (
                <div className="mt-3 space-y-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[color-mix(in_srgb,var(--order-ink,#15231f)_40%,transparent)]" />
                    <input
                      className="h-11 w-full rounded-xl border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white pl-9 pr-3 text-base outline-none focus:border-[var(--pos-primary,#0f766e)] sm:text-[13px]"
                      placeholder="Search the catalogue"
                      value={addItemQuery}
                      onChange={(e) => setAddItemQuery(e.target.value)}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter") return;
                        const needle = addItemQuery.trim().toLowerCase();
                        if (needle.length < 4) return;
                        const exact = catalogLinks.find((link) => {
                          const barcode = (link.barcode ?? "").trim().toLowerCase();
                          const sku = (link.sku ?? "").trim().toLowerCase();
                          return barcode === needle || sku === needle;
                        });
                        if (!exact) return;
                        event.preventDefault();
                        pickCatalogLink(exact);
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[12px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_52%,transparent)]">
                      {shopSearchBusy
                        ? "Searching the catalogue…"
                        : supplierLinks.length === 0 && catalogLinks.length === 0
                          ? "No catalogue loaded yet."
                          : `${catalogLinks.length} shown`}
                    </p>
                    <OrderTemplatePicker
                      value={orderTemplate}
                      onChange={setOrderTemplate}
                    />
                  </div>
                  {catalogLinks.length === 0 ? (
                    <p className="text-[12px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_52%,transparent)]">
                      {shopSearchBusy
                        ? "Searching the catalogue…"
                        : "Nothing matches that search."}
                    </p>
                  ) : (
                    <div className="flex h-[min(28rem,55vh)] min-h-[16rem] flex-col overflow-hidden">
                      {orderTemplate === "ledger" ? (
                        <OrderProductLedger
                          links={catalogLinks}
                          cart={{}}
                          packByItemId={{}}
                          onSetQty={() => {}}
                          onPickItem={pickCatalogLink}
                          pickingItemId={addingItemId}
                          onOrderItemIds={onOrderItemIds}
                        />
                      ) : (
                        <div className="min-h-0 flex-1 overflow-y-auto">
                          <OrderProductShelf
                            links={catalogLinks}
                            cart={{}}
                            packByItemId={{}}
                            onSetQty={() => {}}
                            onPickItem={pickCatalogLink}
                            pickingItemId={addingItemId}
                            onOrderItemIds={onOrderItemIds}
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="relative min-h-0 shrink-0 border-t border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:max-h-[min(42%,20rem)] lg:shrink lg:overflow-y-auto lg:[scrollbar-width:thin]">
          <div className="flex flex-col gap-3 p-3 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start lg:gap-x-4 lg:gap-y-2.5">
            <div className="order-2 hidden space-y-2 lg:order-none lg:col-start-1 lg:row-start-1 lg:block">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={markingArrived || confirming || openLines.length === 0}
                  className="inline-flex h-8 items-center rounded-xl border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-3 text-[11px] font-semibold transition hover:text-[var(--pos-primary,#0f766e)] disabled:opacity-40"
                  onClick={() => void markAllAsOrdered()}
                >
                  Everything arrived
                </button>
                <button
                  type="button"
                  className="inline-flex h-8 items-center rounded-xl border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-3 text-[11px] font-semibold transition hover:text-[var(--pos-primary,#0f766e)]"
                  onClick={() => {
                    setArrivalByLine({});
                    setSelectedLines({});
                    setUnpackOpen(false);
                  }}
                >
                  Clear
                </button>
              </div>
              <p className="hidden text-[10px] leading-relaxed text-[color-mix(in_srgb,var(--order-ink,#15231f)_48%,transparent)] xl:block">
                Mark each line as it lands, then put it away. Sellable stock raises
                the till. The store room counts the back room and leaves the till
                alone.
              </p>
            </div>

            <div className="order-1 lg:contents">
              <div className="lg:col-span-2 lg:row-start-2 lg:rounded-2xl lg:bg-white lg:p-3 lg:ring-1 lg:ring-black/[0.05]">
                <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-start lg:gap-4">
                  <div className="flex items-end justify-between gap-3 lg:w-[10.5rem] lg:shrink-0 lg:flex-col lg:items-start lg:gap-0.5">
                    <div>
                      <p className="text-[11px] font-semibold tracking-[-0.02em] text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]">
                        {isStockFloor ? "This unpack" : "Selected total"}
                      </p>
                      <p className="mt-0.5 text-[11px] tabular-nums text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]">
                        {selectedUnits} unit{selectedUnits === 1 ? "" : "s"}
                      </p>
                    </div>
                    <p className="font-heading text-[22px] font-semibold tabular-nums leading-none tracking-[-0.03em] text-[var(--order-ink,#15231f)] lg:text-[20px]">
                      {formatMoney(selectedTotal, ORDER_CURRENCY)}
                    </p>
                  </div>
                  <div className="hidden lg:block lg:min-w-[16rem] lg:flex-1">
                    <CashierPrintPicker
                      mode="multiple"
                      branchId={detail?.branchId || branchId}
                      storageKey={`palmart:receive-print-cashiers:${detail?.branchId || branchId || "none"}`}
                      onChange={setPrintCashierIds}
                    />
                    <button
                      type="button"
                      disabled={
                        printingReceipt ||
                        confirming ||
                        !detail ||
                        printCashierIds.length === 0 ||
                        selectedUnits <= 0
                      }
                      onClick={() => void printReceiptNow()}
                      className="mt-2 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-[var(--pos-primary,#0f766e)] bg-white text-[13px] font-semibold text-[var(--pos-primary,#0f766e)] transition hover:bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_8%,transparent)] disabled:opacity-50"
                    >
                      {printingReceipt ? (
                        <>
                          <Loader2 className="size-4 animate-spin" aria-hidden />
                          Sending to till…
                        </>
                      ) : (
                        <>
                          <Printer className="size-4" aria-hidden />
                          Print receipt now
                        </>
                      )}
                    </button>
                  </div>
                  <div className="flex flex-col gap-2 lg:w-[24rem] lg:shrink-0">
                    {twoStepDelivery ? (
                      <>
                        <div className="flex flex-col gap-2 lg:flex-row">
                          <div className="lg:min-w-0 lg:flex-1">
                            <button
                              type="button"
                              disabled={markingArrived || confirming || openLines.length === 0}
                              onClick={() => void markAllAsOrdered()}
                              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-[var(--pos-primary,#0f766e)] bg-white text-[14px] font-semibold text-[var(--pos-primary,#0f766e)] transition hover:bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_8%,transparent)] disabled:opacity-50 lg:h-10 lg:text-[13px]"
                            >
                              {markingArrived ? (
                                <>
                                  <Loader2 className="size-4 animate-spin" />
                                  Marking arrived…
                                </>
                              ) : (
                                <>
                                  <PackageCheck className="size-4" />
                                  Everything arrived
                                </>
                              )}
                            </button>
                          </div>
                          <button
                            type="button"
                            disabled={confirming || markingArrived || !canPutAway}
                            onClick={() => openUnpack(false)}
                            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--pos-primary,#0f766e)] text-[14px] font-semibold text-white transition hover:bg-[#0d6b63] disabled:opacity-50 lg:h-10 lg:w-auto lg:flex-1 lg:text-[13px]"
                          >
                            {confirming ? (
                              <>
                                <Loader2 className="size-4 animate-spin" />
                                Adding to stock…
                              </>
                            ) : (
                              <>
                                <Check className="size-4" />
                                Add to stock
                              </>
                            )}
                          </button>
                        </div>
                        {detail &&
                        (detail.deliveryStatus ?? "not_shipped").toLowerCase() !==
                          "delivered" ? (
                          <button
                            type="button"
                            disabled={
                              confirming ||
                              markingArrived ||
                              !detail ||
                              openLines.length === 0
                            }
                            onClick={() => openUnpack(true)}
                            className="w-full text-center text-[11px] font-semibold text-[color-mix(in_srgb,var(--order-ink,#15231f)_55%,transparent)] underline-offset-2 transition hover:text-[var(--order-ink,#15231f)] hover:underline disabled:opacity-40"
                          >
                            Add to stock now (skip the arrival step)
                          </button>
                        ) : null}
                        <p className="text-center text-[10px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]">
                          {Object.keys(savingLines).length > 0
                            ? "Saving to order…"
                            : orderDirty
                              ? "Saving…"
                              : detail
                                ? "Stock goes up only when you add to stock"
                                : "\u00a0"}
                        </p>
                      </>
                    ) : (
                      <>
                        <div className="flex flex-col gap-2">
                          <button
                            type="button"
                            disabled={confirming || openLines.length === 0}
                            onClick={() => void markAllAsOrdered()}
                            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-[var(--pos-primary,#0f766e)] bg-white text-[14px] font-semibold text-[var(--pos-primary,#0f766e)] disabled:opacity-50 lg:h-10 lg:text-[13px]"
                          >
                            <PackageCheck className="size-4" />
                            Everything arrived
                          </button>
                          <button
                            type="button"
                            disabled={confirming || !canPutAway}
                            onClick={() => openUnpack(false)}
                            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--pos-primary,#0f766e)] text-[14px] font-semibold text-white transition hover:bg-[#0d6b63] disabled:opacity-50 lg:h-10 lg:text-[13px]"
                          >
                            {confirming ? (
                              <>
                                <Loader2 className="size-4 animate-spin" />
                                Adding to stock…
                              </>
                            ) : (
                              <>
                                <Check className="size-4" />
                                Add to stock
                              </>
                            )}
                          </button>
                        </div>
                        <p className="text-center text-[10px] text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]">
                          {Object.keys(savingLines).length > 0
                            ? "Saving to order…"
                            : orderDirty
                              ? "Saving…"
                              : detail
                                ? "Stock goes up only when you add to stock"
                                : "\u00a0"}
                        </p>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-1 flex flex-wrap items-center justify-between gap-2 lg:hidden">
                <div className="flex gap-2 lg:hidden">
                  <button
                    type="button"
                    disabled={markingArrived || confirming || openLines.length === 0}
                    className="inline-flex h-10 items-center rounded-full px-3 text-[13px] font-semibold text-[#0f766e] disabled:opacity-40"
                    onClick={() => void markAllAsOrdered()}
                  >
                    Everything arrived
                  </button>
                  <button
                    type="button"
                    className="inline-flex h-10 items-center rounded-full px-3 text-[13px] font-semibold text-[color-mix(in_srgb,var(--order-ink,#15231f)_62%,transparent)]"
                    onClick={() => {
                      setArrivalByLine({});
                      setSelectedLines({});
                      setUnpackOpen(false);
                    }}
                  >
                    Clear
                  </button>
                </div>
                {detail ? (
                  <button
                    type="button"
                    disabled={deletingOrder || confirming}
                    onClick={() => void removeOrder()}
                    className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-red-700 disabled:opacity-40 lg:hidden"
                  >
                    {deletingOrder ? "Cancelling…" : "Cancel order"}
                  </button>
                ) : null}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[11px] lg:col-start-2 lg:row-start-1 lg:mt-0 lg:justify-end lg:gap-x-3 lg:gap-y-1">
                <button
                  type="button"
                  disabled={shareBusy || shareLines.length === 0}
                  onClick={() => void sendOrderWhatsApp()}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-3 text-[12px] font-semibold text-[color-mix(in_srgb,var(--order-ink,#15231f)_70%,transparent)] transition-colors hover:text-[var(--order-ink,#15231f)] disabled:opacity-40 lg:h-auto lg:border-0 lg:bg-transparent lg:px-0 lg:text-[11px] lg:text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]"
                >
                  <MessageCircle className="size-3.5 lg:hidden" aria-hidden />
                  {sharing === "whatsapp" ? "Opening…" : "WhatsApp"}
                </button>
                <span
                  className="hidden text-[color-mix(in_srgb,var(--order-ink,#15231f)_18%,transparent)] lg:inline"
                  aria-hidden
                >
                  ·
                </span>
                <button
                  type="button"
                  disabled={shareBusy || shareLines.length === 0}
                  onClick={() => void copyOrderList()}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-3 text-[12px] font-semibold text-[color-mix(in_srgb,var(--order-ink,#15231f)_70%,transparent)] transition-colors hover:text-[var(--order-ink,#15231f)] disabled:opacity-40 lg:h-auto lg:border-0 lg:bg-transparent lg:px-0 lg:text-[11px] lg:text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]"
                >
                  <Copy className="size-3.5 lg:hidden" aria-hidden />
                  {sharing === "copy" ? "Copying…" : "Copy"}
                </button>
                <span
                  className="hidden text-[color-mix(in_srgb,var(--order-ink,#15231f)_18%,transparent)] lg:inline"
                  aria-hidden
                >
                  ·
                </span>
                <button
                  type="button"
                  disabled={shareBusy || shareLines.length === 0}
                  onClick={() => void downloadOrderPdf()}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-3 text-[12px] font-semibold text-[color-mix(in_srgb,var(--order-ink,#15231f)_70%,transparent)] transition-colors hover:text-[var(--order-ink,#15231f)] disabled:opacity-40 lg:h-auto lg:border-0 lg:bg-transparent lg:px-0 lg:text-[11px] lg:text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]"
                >
                  <FileDown className="size-3.5 lg:hidden" aria-hidden />
                  {sharing === "pdf" ? "Preparing…" : "PDF"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
      <ReceiveUnpackSheet
        open={unpackOpen}
        busy={confirming || markingArrived}
        lines={unpackLines}
        onClose={() => setUnpackOpen(false)}
        onPutAway={(destByLine) => void putAway(destByLine)}
      />
      {lotPrompt ? (
        <MedicineLotDialog
          lines={lotPrompt.lines}
          onDismiss={() => setLotPrompt(null)}
          onConfirm={(lots) => {
            const held = lotPrompt;
            setLotPrompt(null);
            void confirmSelected({
              overrideArrival: held.overrideArrival,
              onlyLineIds: held.onlyLineIds,
              skipArrivalGate: held.skipArrivalGate,
              lots,
            });
          }}
        />
      ) : null}
      <ReceiveSummaryDialog
        summary={receiptSummary}
        currency={business?.currency?.trim().toUpperCase() || ORDER_CURRENCY}
        showBill={!isStockFloor}
        onClose={() => setReceiptSummary(null)}
      />
    </div>
  );
}
