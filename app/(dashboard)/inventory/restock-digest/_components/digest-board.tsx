"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import {
  Copy,
  FileDown,
  Loader2,
  MessageCircle,
  Moon,
  Package,
  PackageSearch,
  ShoppingCart,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import {
  fetchSupplierContacts,
  fetchSupplierItemLinks,
  type RestockSuggestionRecord,
} from "@/lib/api";
import { kioskPlaceholderWashClass } from "@/components/cashier/kiosk-listing-styles";
import {
  buildMarketplaceOrderText,
  buildWhatsAppOrderUrl,
  normalizeWhatsAppPhone,
} from "@/app/marketplace/_lib/marketplace-order-pdf";
import { posTileThumbUrl } from "@/lib/pos-tile-thumb";
import { cn } from "@/lib/utils";

import {
  formatMoney,
  formatOrderQty,
  formatQty,
  lineValue,
  packSizeOf,
  packUnitName,
  pluralUnitName,
  REASON_LABELS,
  slug,
  toNum,
} from "../_lib/digest-format";
import type { SupplierRailItem } from "../_lib/group-suppliers";
import {
  DigestQuantityField,
  defaultQtyUnitMode,
  type QtyUnitMode,
} from "./digest-quantity";
import {
  RestockProductTitle,
  restockProductCombinedName,
  restockProductSkuHint,
} from "./restock-product-title";

export type PdfOpts = {
  key: string;
  filename: string;
  departmentId?: string;
  supplierId?: string;
  aisleId?: string;
  pad?: boolean;
};

const INK = "border-[color-mix(in_srgb,var(--pos-ink,#121A16)_12%,transparent)]";
const PAPER =
  "bg-[color-mix(in_srgb,var(--pos-paper,#f4f1ea)_72%,transparent)]";
const MUTED = "text-[color-mix(in_srgb,var(--pos-ink,#121A16)_58%,transparent)]";
const FAINT = "text-[color-mix(in_srgb,var(--pos-ink,#121A16)_46%,transparent)]";
const FIELD =
  "bg-[color-mix(in_srgb,var(--card)_96%,white)] text-[var(--pos-ink,#121A16)]";
const SLIP_BG =
  "bg-[color-mix(in_srgb,var(--pos-paper,#f4f1ea)_62%,transparent)]";

const GHOST = cn(
  "inline-flex h-9 items-center justify-center gap-1.5 border text-[11px] font-semibold",
  INK,
  FIELD,
  "hover:bg-[color-mix(in_srgb,var(--pos-ink,#121A16)_5%,transparent)]",
  "disabled:pointer-events-none disabled:opacity-50",
);

function parseQty(raw: string | undefined, fallback: number): number {
  const trimmed = (raw ?? "").trim();
  if (trimmed === "") return fallback;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : fallback;
}

function statusLabel(status: RestockSuggestionRecord["status"]): string {
  if (status === "accepted") return "Accepted";
  if (status === "snoozed") return "Snoozed";
  if (status === "dismissed") return "Dismissed";
  return "Pending";
}

function ProductImage({
  name,
  thumbnailUrl,
  compact,
}: {
  name: string;
  thumbnailUrl?: string | null;
  compact?: boolean;
}) {
  const src = posTileThumbUrl(name, thumbnailUrl);
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(src && !failed);

  return (
    <div
      className={cn(
        "relative overflow-hidden bg-[color-mix(in_srgb,var(--pos-paper,#f4f1ea)_55%,white)]",
        compact ? "size-10 shrink-0" : "aspect-square w-full",
        !showImage && `bg-gradient-to-br ${kioskPlaceholderWashClass(name)}`,
      )}
    >
      {showImage ? (
        <img
          src={src!}
          alt=""
          className="absolute inset-0 size-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center text-[var(--pos-ink,#121A16)]/35">
          <Package className={compact ? "size-4" : "size-7"} />
        </span>
      )}
    </div>
  );
}

export function DigestBoard({
  rail,
  selectedKey,
  onSelect,
  departmentId,
  departmentName,
  aisleId,
  branchId,
  currency,
  pdfDate,
  branchName,
  qty,
  setQty,
  busyAction,
  pdfBusy,
  runActive,
  canWritePo,
  canWritePad,
  onAccept,
  onDismiss,
  onSnooze,
  onPdf,
  packUnitHints,
}: {
  rail: SupplierRailItem[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
  departmentId?: string;
  departmentName?: string;
  aisleId?: string;
  branchId?: string;
  currency: string;
  pdfDate: string;
  branchName: string;
  qty: Record<string, string>;
  setQty: Dispatch<SetStateAction<Record<string, string>>>;
  busyAction: string | null;
  pdfBusy: string | null;
  runActive: boolean;
  canWritePo: boolean;
  canWritePad: boolean;
  onAccept: (ids: string[], mode: "po" | "pad" | "all") => void;
  onDismiss: (id: string) => void;
  onSnooze: (id: string) => void;
  onPdf: (opts: PdfOpts) => void;
  /** Optional pack names for preview data; live data reads them from supplier links. */
  packUnitHints?: Record<string, string>;
}) {
  const selected =
    rail.find((item) => item.key === selectedKey) ?? rail[0] ?? null;

  return (
    <div className="flex min-w-0 flex-1 flex-col xl:grid xl:min-h-0 xl:grid-cols-[12.5rem_minmax(0,1fr)_17rem] xl:items-stretch xl:overflow-hidden">
      <SupplierIndex
        rail={rail}
        selectedKey={selected?.key ?? null}
        onSelect={onSelect}
        currency={currency}
        qty={qty}
      />
      {selected ? (
        <SupplierDesk
          key={selected.key}
          item={selected}
          departmentId={departmentId}
          departmentName={departmentName}
          aisleId={aisleId}
          branchId={branchId}
          currency={currency}
          pdfDate={pdfDate}
          branchName={branchName}
          qty={qty}
          setQty={setQty}
          busyAction={busyAction}
          pdfBusy={pdfBusy}
          runActive={runActive}
          canWritePo={canWritePo}
          canWritePad={canWritePad}
          onAccept={onAccept}
          onDismiss={onDismiss}
          onSnooze={onSnooze}
          onPdf={onPdf}
          packUnitHints={packUnitHints}
        />
      ) : (
        <div
          className={cn(
            "flex min-h-[40vh] items-center justify-center px-6 text-center xl:col-span-2",
            PAPER,
          )}
        >
          <p className="text-[12.5px] text-muted-foreground">
            Pick a supplier to review their list.
          </p>
        </div>
      )}
    </div>
  );
}

function SupplierIndex({
  rail,
  selectedKey,
  onSelect,
  currency,
  qty,
}: {
  rail: SupplierRailItem[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
  currency: string;
  qty: Record<string, string>;
}) {
  const openCount = rail.filter((item) => item.kind !== "handled").length;

  return (
    <aside
      className={cn(
        "flex min-w-0 shrink-0 flex-col border-b xl:min-h-0 xl:border-b-0 xl:border-r",
        INK,
        PAPER,
      )}
    >
      <div
        className={cn(
          "flex h-10 shrink-0 items-center justify-between gap-2 border-b px-3",
          INK,
        )}
      >
        <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--pos-ink,#121A16)]">
          Suppliers
        </span>
        {openCount > 0 ? (
          <span className={cn("text-[10px] tabular-nums", MUTED)}>
            {openCount}
          </span>
        ) : null}
      </div>
      <nav
        aria-label="Suppliers"
        className="flex gap-1 overflow-x-auto p-1.5 xl:min-h-0 xl:flex-1 xl:flex-col xl:overflow-x-hidden xl:overflow-y-auto"
      >
        {rail.map((item) => {
          const pending = item.lines.filter(
            (l) => l.status === "pending",
          ).length;
          const est = item.lines.reduce((sum, s) => sum + lineValue(s, qty), 0);
          const selected = item.key === selectedKey;
          return (
            <button
              key={item.key}
              type="button"
              aria-current={selected ? "true" : undefined}
              onClick={() => onSelect(item.key)}
              title={item.name}
              className={cn(
                "flex w-[11.5rem] shrink-0 flex-col gap-0.5 px-2.5 py-2 text-left touch-manipulation xl:w-full",
                selected
                  ? "bg-[var(--pos-primary,#1D4B3B)] text-[var(--pos-primary-ink,#fff)]"
                  : "text-[var(--pos-ink,#121A16)] hover:bg-[color-mix(in_srgb,var(--pos-ink,#121A16)_5%,transparent)]",
              )}
            >
              <span className="block truncate text-[12.5px] font-semibold leading-snug">
                {item.name}
              </span>
              <span
                className={cn(
                  "flex items-baseline justify-between gap-2 text-[10px] tabular-nums",
                  selected ? "opacity-80" : FAINT,
                )}
              >
                <span>
                  {pending > 0
                    ? `${pending} pending`
                    : `${item.lines.length} ${item.lines.length === 1 ? "line" : "lines"}`}
                </span>
                {est > 0 ? <span>{formatMoney(est, currency)}</span> : null}
              </span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}

type DeskProps = {
  item: SupplierRailItem;
  departmentId?: string;
  departmentName?: string;
  aisleId?: string;
  branchId?: string;
  currency: string;
  pdfDate: string;
  branchName: string;
  qty: Record<string, string>;
  setQty: Dispatch<SetStateAction<Record<string, string>>>;
  busyAction: string | null;
  pdfBusy: string | null;
  runActive: boolean;
  canWritePo: boolean;
  canWritePad: boolean;
  onAccept: (ids: string[], mode: "po" | "pad" | "all") => void;
  onDismiss: (id: string) => void;
  onSnooze: (id: string) => void;
  onPdf: (opts: PdfOpts) => void;
  packUnitHints?: Record<string, string>;
};

function SupplierDesk({
  item,
  departmentId,
  departmentName,
  aisleId,
  branchId,
  currency,
  pdfDate,
  branchName,
  qty,
  setQty,
  busyAction,
  pdfBusy,
  runActive,
  canWritePo,
  canWritePad,
  onAccept,
  onDismiss,
  onSnooze,
  onPdf,
  packUnitHints,
}: DeskProps) {
  const [phone, setPhone] = useState<string | null>(null);
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [waBusy, setWaBusy] = useState(false);
  const [linkPackUnits, setLinkPackUnits] = useState<Record<string, string>>({});
  const [unitModes, setUnitModes] = useState<Record<string, QtyUnitMode>>({});

  useEffect(() => {
    const id =
      item.kind === "po" && item.supplierId && item.supplierId !== "unassigned"
        ? item.supplierId
        : null;
    if (!id) {
      setPhone(null);
      return;
    }
    let cancelled = false;
    setPhoneBusy(true);
    void fetchSupplierContacts(id, { toast: false })
      .then((contacts) => {
        if (cancelled) return;
        const primary =
          contacts.find((c) => c.primaryContact && c.phone)?.phone ??
          contacts.find((c) => c.phone)?.phone ??
          null;
        setPhone(primary);
      })
      .catch(() => {
        if (!cancelled) setPhone(null);
      })
      .finally(() => {
        if (!cancelled) setPhoneBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item.kind, item.supplierId]);

  // The suggestion carries the pack size it rounded to; the shop's word for
  // that pack ("crate", "bale") still lives on the supplier link.
  useEffect(() => {
    const id =
      item.kind === "po" && item.supplierId && item.supplierId !== "unassigned"
        ? item.supplierId
        : null;
    if (!id) {
      setLinkPackUnits({});
      return;
    }
    let cancelled = false;
    void fetchSupplierItemLinks(id, {
      branchId: branchId || undefined,
      toast: false,
    })
      .then((rows) => {
        if (cancelled) return;
        const next: Record<string, string> = {};
        for (const row of rows) {
          const unit = row.packUnit?.trim();
          if (unit) next[row.itemId] = unit;
        }
        setLinkPackUnits(next);
      })
      .catch(() => {
        if (!cancelled) setLinkPackUnits({});
      });
    return () => {
      cancelled = true;
    };
  }, [item.kind, item.supplierId, branchId]);

  const pending = item.lines.filter((s) => s.status === "pending");
  const orderLines = pending.filter(
    (s) => parseQty(qty[s.id], toNum(s.suggestedQty)) > 0,
  );
  const est = orderLines.reduce((sum, s) => sum + lineValue(s, qty), 0);
  const nameSlug = slug(item.name);
  const pdfKey = item.key;
  const showDeptHint =
    !departmentName && item.deptNames.length > 0
      ? item.deptNames.join(" · ")
      : departmentName;
  const canOrder =
    item.kind === "po" && canWritePo && runActive && orderLines.length > 0;
  const canPad =
    item.kind === "pad" && canWritePad && runActive && orderLines.length > 0;
  const waDigits = normalizeWhatsAppPhone(phone);
  const editable = runActive && item.kind !== "handled";

  function packUnitFor(s: RestockSuggestionRecord): string {
    return linkPackUnits[s.itemId] ?? packUnitHints?.[s.itemId] ?? "";
  }

  function unitModeFor(s: RestockSuggestionRecord): QtyUnitMode {
    return unitModes[s.id] ?? defaultQtyUnitMode(packSizeOf(s));
  }

  function setLineQty(id: string, next: number) {
    setQty((prev) => ({ ...prev, [id]: next <= 0 ? "0" : String(next) }));
  }

  function lineNameForMessage(s: RestockSuggestionRecord): string {
    const name = restockProductCombinedName(s);
    const size = packSizeOf(s);
    if (size <= 1) return name;
    const q = parseQty(qty[s.id], toNum(s.suggestedQty));
    return `${name} (${formatOrderQty(q, size, packUnitFor(s))})`;
  }

  function quantitySummary(): string {
    const byUnit = new Map<string, number>();
    let singles = 0;
    for (const s of orderLines) {
      const q = parseQty(qty[s.id], toNum(s.suggestedQty));
      const size = packSizeOf(s);
      if (size > 1) {
        const label = pluralUnitName(packUnitName(packUnitFor(s)));
        byUnit.set(label, (byUnit.get(label) ?? 0) + q / size);
      } else {
        singles += q;
      }
    }
    const parts = [...byUnit.entries()].map(
      ([label, packs]) => `${formatQty(packs)} ${label}`,
    );
    if (singles > 0) parts.push(`${formatQty(singles)} singles`);
    return parts.join(" · ");
  }

  async function copyList() {
    const text = buildMarketplaceOrderText(
      orderLines.map((s) => ({
        name: lineNameForMessage(s),
        sku: s.itemSku,
        qty: parseQty(qty[s.id], toNum(s.suggestedQty)),
        unitPrice: s.unitCost != null ? toNum(s.unitCost) : null,
        currency,
      })),
      { supplierName: item.name, fromName: branchName },
    );
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Order list copied");
    } catch {
      toast.error("Could not copy the list");
    }
  }

  function sendWhatsApp() {
    if (orderLines.length === 0) return;
    setWaBusy(true);
    const lines = orderLines.map((s) => ({
      name: lineNameForMessage(s),
      sku: s.itemSku,
      qty: parseQty(qty[s.id], toNum(s.suggestedQty)),
      unitPrice: s.unitCost != null ? toNum(s.unitCost) : null,
      currency,
    }));
    const text = buildMarketplaceOrderText(lines, {
      supplierName: item.name,
      fromName: branchName,
    });
    const url = buildWhatsAppOrderUrl({
      phone,
      supplierName: item.name,
      lines,
      fromName: branchName,
    });
    try {
      if (url) {
        window.open(url, "_blank", "noopener,noreferrer");
        toast.success("WhatsApp opened with your order list.");
      } else {
        window.open(
          `https://wa.me/?text=${encodeURIComponent(text)}`,
          "_blank",
          "noopener,noreferrer",
        );
        toast.message(
          "No phone on this supplier — pick a WhatsApp chat to send.",
        );
      }
    } finally {
      setWaBusy(false);
    }
  }

  function downloadPdf() {
    onPdf({
      key: pdfKey,
      filename: `restock-${pdfDate}-${nameSlug}.pdf`,
      departmentId,
      aisleId,
      supplierId:
        item.kind === "po" && item.supplierId !== "unassigned"
          ? (item.supplierId ?? undefined)
          : undefined,
      pad: item.kind === "pad",
    });
  }

  const showPdf =
    item.kind !== "handled" &&
    !(
      item.kind === "po" &&
      (!item.supplierId || item.supplierId === "unassigned")
    );

  return (
    <>
      <section className="flex min-w-0 flex-col bg-[color-mix(in_srgb,var(--card)_94%,#f4efe6)] xl:min-h-0 xl:overflow-hidden">
        <header
          className={cn(
            "flex shrink-0 flex-wrap items-start justify-between gap-x-3 gap-y-1 border-b px-4 py-3",
            INK,
            PAPER,
          )}
        >
          <div className="min-w-0">
            <h2 className="truncate font-[family-name:var(--font-cormorant)] text-[1.8rem] font-medium leading-[0.95] tracking-[-0.02em] text-[var(--pos-ink,#121A16)]">
              {item.name}
            </h2>
            <p
              className={cn(
                "mt-1.5 text-[11.5px] leading-snug tabular-nums",
                MUTED,
              )}
            >
              {item.lines.length} line{item.lines.length === 1 ? "" : "s"}
              {showDeptHint ? ` · ${showDeptHint}` : ""}
              {waDigits
                ? " · WhatsApp on file"
                : phoneBusy
                  ? " · looking up phone"
                  : ""}
            </p>
          </div>
          <span
            className={cn(
              "shrink-0 border px-1.5 py-0.5 text-[10px] font-semibold leading-none",
              pending.length > 0
                ? "border-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_30%,transparent)] bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_7%,transparent)] text-[var(--pos-ink,#121A16)]"
                : INK,
              pending.length === 0 && MUTED,
            )}
          >
            {pending.length > 0
              ? `${pending.length} pending`
              : "Nothing pending"}
          </span>
        </header>

        <div className="xl:min-h-0 xl:flex-1 xl:overflow-y-auto">
          {item.lines.length === 0 ? (
            <p
              className={cn(
                "px-4 py-10 text-center text-[12px]",
                MUTED,
              )}
            >
              No lines for this supplier.
            </p>
          ) : (
            <ul aria-label={`${item.name} lines`}>
              {item.lines.map((s) => (
                <DigestLine
                  key={s.id}
                  line={s}
                  qty={qty}
                  currency={currency}
                  editable={editable}
                  packSize={packSizeOf(s)}
                  packUnit={packUnitFor(s)}
                  unitMode={unitModeFor(s)}
                  onUnitModeChange={(mode) =>
                    setUnitModes((prev) => ({ ...prev, [s.id]: mode }))
                  }
                  onChangeQty={(next) => setLineQty(s.id, next)}
                  onDismiss={() => onDismiss(s.id)}
                  onSnooze={() => onSnooze(s.id)}
                  busyAction={busyAction}
                />
              ))}
            </ul>
          )}
        </div>
      </section>

      <OrderSlip
        item={item}
        orderLines={orderLines}
        qty={qty}
        currency={currency}
        editable={editable}
        est={est}
        quantitySummary={quantitySummary()}
        busyAction={busyAction}
        pdfBusy={pdfBusy}
        pdfKey={pdfKey}
        showPdf={showPdf}
        canOrder={canOrder}
        canPad={canPad}
        waBusy={waBusy}
        onWhatsApp={sendWhatsApp}
        onCopy={() => void copyList()}
        onPdf={downloadPdf}
        onAccept={() =>
          onAccept(
            orderLines.map((l) => l.id),
            item.kind === "pad" ? "pad" : "po",
          )
        }
        onRemove={(id) => setLineQty(id, 0)}
        packUnitFor={packUnitFor}
      />
    </>
  );
}

function DigestLine({
  line: s,
  qty,
  currency,
  editable,
  packSize,
  packUnit,
  unitMode,
  onUnitModeChange,
  onChangeQty,
  onDismiss,
  onSnooze,
  busyAction,
}: {
  line: RestockSuggestionRecord;
  qty: Record<string, string>;
  currency: string;
  editable: boolean;
  packSize: number;
  packUnit: string;
  unitMode: QtyUnitMode;
  onUnitModeChange: (mode: QtyUnitMode) => void;
  onChangeQty: (nextBaseQty: number) => void;
  onDismiss: () => void;
  onSnooze: () => void;
  busyAction: string | null;
}) {
  const pendingLine = s.status === "pending";
  const q = pendingLine
    ? parseQty(qty[s.id], toNum(s.suggestedQty))
    : toNum(s.acceptedQty ?? s.suggestedQty);
  const label = restockProductCombinedName(s);
  const total = s.unitCost != null && q > 0 ? q * toNum(s.unitCost) : null;
  const reasonLabels = s.reasonCode
    .split("+")
    .filter(Boolean)
    .map((r) => REASON_LABELS[r] ?? r);
  const skuHint = restockProductSkuHint(s);
  const unit = packUnitName(packUnit);
  const snoozeBusy = busyAction === `snooze:${s.id}`;
  const dismissBusy = busyAction === `dismiss:${s.id}`;

  return (
    <li
      className={cn(
        "grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 border-b px-4 py-3 last:border-b-0 sm:grid-cols-[2.5rem_minmax(0,1fr)_12.5rem]",
        INK,
        !pendingLine && "opacity-55",
      )}
    >
      <div className="row-start-1">
        <ProductImage name={label} thumbnailUrl={s.thumbnailUrl} compact />
      </div>

      <div className="row-start-1 min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <RestockProductTitle
            itemName={s.itemName}
            variantName={s.variantName}
            itemSku={s.itemSku}
            size="md"
            className="text-[13px] leading-snug"
          />
          {pendingLine ? (
            reasonLabels.map((r) => (
              <span
                key={r}
                className={cn(
                  "whitespace-nowrap border px-1.5 py-0.5 text-[9.5px] font-semibold leading-none",
                  INK,
                  MUTED,
                )}
              >
                {r}
              </span>
            ))
          ) : (
            <span
              className={cn(
                "whitespace-nowrap border px-1.5 py-0.5 text-[9.5px] font-semibold leading-none",
                INK,
                MUTED,
              )}
            >
              {statusLabel(s.status)}
            </span>
          )}
        </div>

        <p className={cn("mt-1 text-[11.5px] leading-snug", MUTED)}>
          {s.evidence}
        </p>

        <p
          className={cn(
            "mt-1 text-[10.5px] leading-snug tabular-nums",
            FAINT,
          )}
        >
          On hand{" "}
          <span className="font-semibold text-[var(--pos-ink,#121A16)]">
            {formatQty(s.onHand)}
          </span>{" "}
          · Par{" "}
          <span className="font-semibold text-[var(--pos-ink,#121A16)]">
            {formatQty(s.par)}
          </span>
          {packSize > 1 ? (
            <>
              {" · "}1 {unit} = {formatQty(packSize)} singles
            </>
          ) : null}
          {s.aisleName || s.aisleCode ? (
            <>
              {" · "}
              {s.aisleCode ? `${s.aisleCode} ` : ""}
              {s.aisleName ?? ""}
            </>
          ) : null}
          {skuHint ? <>{" · "}{skuHint}</> : null}
        </p>

        {s.identifiedExplain ? (
          <p className={cn("mt-1 text-[11px] leading-snug", MUTED)}>
            {s.identifiedExplain}
          </p>
        ) : null}
      </div>

      <div className="col-start-2 row-start-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 sm:col-start-3 sm:row-start-1 sm:flex-col sm:items-end sm:justify-start sm:gap-1.5">
        <p
          className={cn(
            "whitespace-nowrap text-[11px] tabular-nums",
            MUTED,
          )}
        >
          {s.unitCost != null ? (
            <>
              {formatMoney(s.unitCost, currency)}{" "}
              <span className="text-[10px]">/ single</span>
            </>
          ) : (
            "Ask for price"
          )}
        </p>

        {pendingLine && editable ? (
          <DigestQuantityField
            value={q}
            packSize={packSize}
            packUnit={packUnit}
            mode={unitMode}
            onModeChange={onUnitModeChange}
            onChange={onChangeQty}
            disabled={busyAction !== null}
            itemLabel={label}
            className="w-full sm:w-auto"
          />
        ) : (
          <p className="text-[12px] font-semibold tabular-nums">
            ×{formatQty(q)}
          </p>
        )}

        <div className="flex w-full items-center justify-between gap-2">
          <p className="text-[13px] font-semibold tabular-nums">
            {total != null ? formatMoney(total, currency) : "—"}
          </p>
          {pendingLine && editable ? (
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                disabled={busyAction !== null}
                className={cn(
                  "flex size-7 items-center justify-center hover:text-[var(--pos-ink,#121A16)] disabled:pointer-events-none",
                  FAINT,
                )}
                onClick={onSnooze}
                title="Snooze for a day"
                aria-label={`Snooze ${label} for a day`}
              >
                {snoozeBusy ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <Moon className="size-3.5" aria-hidden />
                )}
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                className={cn(
                  "flex size-7 items-center justify-center hover:text-destructive disabled:pointer-events-none",
                  FAINT,
                )}
                onClick={onDismiss}
                title="Dismiss from this list"
                aria-label={`Dismiss ${label}`}
              >
                {dismissBusy ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <X className="size-3.5" aria-hidden />
                )}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </li>
  );
}

function OrderSlip({
  item,
  orderLines,
  qty,
  currency,
  editable,
  est,
  quantitySummary,
  busyAction,
  pdfBusy,
  pdfKey,
  showPdf,
  canOrder,
  canPad,
  waBusy,
  onWhatsApp,
  onCopy,
  onPdf,
  onAccept,
  onRemove,
  packUnitFor,
}: {
  item: SupplierRailItem;
  orderLines: RestockSuggestionRecord[];
  qty: Record<string, string>;
  currency: string;
  editable: boolean;
  est: number;
  quantitySummary: string;
  busyAction: string | null;
  pdfBusy: string | null;
  pdfKey: string;
  showPdf: boolean;
  canOrder: boolean;
  canPad: boolean;
  waBusy: boolean;
  onWhatsApp: () => void;
  onCopy: () => void;
  onPdf: () => void;
  onAccept: () => void;
  onRemove: (id: string) => void;
  packUnitFor: (s: RestockSuggestionRecord) => string;
}) {
  const handled = item.kind === "handled";

  return (
    <aside
      className={cn(
        "flex min-w-0 flex-col border-t xl:min-h-0 xl:border-l xl:border-t-0",
        INK,
        SLIP_BG,
      )}
    >
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 bg-[var(--pos-primary,#1D4B3B)] px-3 text-[var(--pos-primary-ink,#fff)]">
        <span className="text-[10px] font-bold uppercase tracking-[0.16em]">
          Order slip
        </span>
        <span className="min-w-0 truncate text-[10.5px] font-medium opacity-90">
          {item.name}
        </span>
      </div>

      <div className="min-h-0 flex-1 xl:overflow-y-auto">
        {orderLines.length === 0 ? (
          <p
            className={cn(
              "m-3 border border-dashed px-3 py-10 text-center text-[11.5px] leading-relaxed",
              INK,
              MUTED,
            )}
          >
            {handled
              ? "These lines are already handled. Nothing more to order here."
              : "Nothing on this slip yet. Set a quantity on a line to add it — this is what you send or order."}
          </p>
        ) : (
          <ul>
            {orderLines.map((s) => {
              const q = parseQty(qty[s.id], toNum(s.suggestedQty));
              const size = packSizeOf(s);
              const total =
                s.unitCost != null ? q * toNum(s.unitCost) : null;
              const label = restockProductCombinedName(s);
              return (
                <li
                  key={s.id}
                  className={cn(
                    "flex items-start gap-2 border-b px-3 py-2.5 last:border-b-0",
                    INK,
                  )}
                >
                  <div className="mt-0.5">
                    <ProductImage
                      name={label}
                      thumbnailUrl={s.thumbnailUrl}
                      compact
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-[11.5px] font-medium leading-snug text-[var(--pos-ink,#121A16)]">
                      {label}
                    </p>
                    <p
                      className={cn(
                        "mt-0.5 text-[10.5px] tabular-nums",
                        MUTED,
                      )}
                    >
                      {formatOrderQty(q, size, packUnitFor(s))}
                      {size > 1
                        ? ` · ${formatQty(q)} singles`
                        : s.unitCost != null
                          ? ` · ${formatMoney(s.unitCost, currency)} each`
                          : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <p className="text-[12.5px] font-semibold tabular-nums">
                      {total != null ? formatMoney(total, currency) : "Ask"}
                    </p>
                    {editable ? (
                      <button
                        type="button"
                        className={cn(
                          "p-1 hover:text-destructive",
                          FAINT,
                        )}
                        disabled={busyAction !== null}
                        onClick={() => onRemove(s.id)}
                        aria-label={`Remove ${label} from the order slip`}
                        title="Remove from slip"
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                      </button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="shrink-0 space-y-2.5 border-t-2 border-[var(--pos-ink,#121A16)] px-3 py-3 xl:pb-16">
        <div className="flex items-end justify-between gap-2">
          <p
            className={cn(
              "text-[11px] leading-snug tabular-nums",
              MUTED,
            )}
          >
            {orderLines.length === 0
              ? "Empty slip"
              : `${orderLines.length} ${orderLines.length === 1 ? "line" : "lines"}${
                  quantitySummary ? ` · ${quantitySummary}` : ""
                }`}
          </p>
          <p className="shrink-0 text-[1.25rem] font-semibold tabular-nums leading-none tracking-tight text-[var(--pos-ink,#121A16)]">
            {formatMoney(est, currency)}
          </p>
        </div>

        {!handled ? (
          <>
            {canOrder || canPad ? (
              <button
                type="button"
                className="inline-flex h-11 w-full items-center justify-center gap-2 bg-[var(--pos-primary,#1D4B3B)] px-3 text-[13px] font-semibold text-[var(--pos-primary-ink,#fff)] transition-colors hover:bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_88%,black)] disabled:pointer-events-none disabled:opacity-50"
                disabled={busyAction !== null}
                onClick={onAccept}
              >
                {busyAction?.startsWith("accept:") ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : canOrder ? (
                  <ShoppingCart className="size-4" aria-hidden />
                ) : (
                  <PackageSearch className="size-4" aria-hidden />
                )}
                {canOrder ? "Create draft PO" : "Add to order pad"}
              </button>
            ) : null}

            <button
              type="button"
              className={cn(
                "inline-flex h-10 w-full items-center justify-center gap-2 border text-[12.5px] font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50",
                canOrder || canPad
                  ? "border-[color-mix(in_srgb,#128c4a_38%,transparent)] bg-[color-mix(in_srgb,#128c4a_7%,transparent)] text-[#0b6b39] hover:bg-[color-mix(in_srgb,#128c4a_12%,transparent)] dark:text-[#7ed9a6]"
                  : "border-[#128c4a] bg-[#128c4a] text-white hover:bg-[#0f7a3f]",
              )}
              disabled={waBusy || orderLines.length === 0}
              onClick={onWhatsApp}
            >
              {waBusy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <MessageCircle className="size-4" aria-hidden />
              )}
              Send on WhatsApp
            </button>

            <div className="flex gap-1.5">
              {showPdf ? (
                <button
                  type="button"
                  className={cn(GHOST, "flex-1")}
                  disabled={busyAction !== null || pdfBusy === pdfKey}
                  onClick={onPdf}
                >
                  {pdfBusy === pdfKey ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  ) : (
                    <FileDown className="size-3.5" aria-hidden />
                  )}
                  PDF
                </button>
              ) : null}
              <button
                type="button"
                className={cn(GHOST, "flex-1")}
                disabled={orderLines.length === 0}
                onClick={onCopy}
              >
                <Copy className="size-3.5" aria-hidden />
                Copy list
              </button>
            </div>
          </>
        ) : null}
      </div>
    </aside>
  );
}
