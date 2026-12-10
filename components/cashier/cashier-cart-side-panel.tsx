"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Image from "next/image";
import { ArrowRight, Banknote, MoreHorizontal, Pill, Smartphone, Trash2, UserRound } from "lucide-react";

import { CountUpMoney, formatMoneyAmount } from "@/components/cashier/count-up-money";
import { KioskWaveLine } from "@/components/ui/kiosk-wave";
import { Button } from "@/components/ui/button";
import { itemListThumbnailUrl, type ItemSummaryRecord } from "@/lib/api";
import { isAirtimeCartLine } from "@/lib/airtime-cart-line";
import {
  cashierItemPrimaryLabel,
  cashierItemTitleParts,
  posPackQtyNoun,
  posPluralPackNoun,
} from "@/lib/cashier-item-display";
import { isSellBelowCost } from "@/lib/margin-guard";
import { isPackSellSku } from "@/lib/pack-sell-sku";
import {
  PharmacyTillCartStrip,
  TillMedicineLine,
  usePharmacyCartSummary,
  usePharmacyTill,
} from "@/components/pharmacy/pharmacy-till";
import { cn } from "@/lib/utils";

import { CashierDottedLeader } from "./cashier-currency-inline";
import {
  CashierQtyControl,
  formatCartQtyLabel,
} from "./cashier-qty-control";
import { CashierWeighedToggle } from "./cashier-weighed-toggle";
import { useFlipList } from "./use-flip-list";

type CartLineLike = {
  key: string;
  itemId: string;
  label: string;
  quantity: string;
  unitPrice: string;
  item: ItemSummaryRecord;
  kind?: "airtime";
};

type CashierCartSidePanelProps = {
  currency: string;
  lines: CartLineLike[];
  grandTotal: number;
  /** Heading for the receipt; the tables till names the table here. */
  heading?: string;
  pulse?: boolean;
  loading: boolean;
  branchSelected: boolean;
  className?: string;
  allowPriceEdit?: boolean;
  allowWeighedToggle?: boolean;
  weighedToggleBusyItemId?: string | null;
  /** Buy Goods till-await is active for this cart. */
  tillListening?: boolean;
  removeLine: (key: string) => void;
  updateLine: (
    key: string,
    field: "quantity" | "unitPrice",
    value: string,
  ) => void;
  onCheckout: () => void;
  /** Show Clear sale beside Checkout / Pay (tenant setting). */
  allowClearSale?: boolean;
  /** Clear voids every open till tab (admin override). */
  allowClearAllSales?: boolean;
  clearableSaleCount?: number;
  onClearSale?: () => void;
  onEditPrice?: (key: string) => void;
  onToggleWeighed?: (lineKey: string) => void;
  /** Tender picked on the rail; the checkout drawer opens on the same choice. */
  tender?: CashierRailTender;
};

/** The cart's shared tender state; the checkout drawer reads and writes the same fields. */
export type CashierRailTender = {
  payMethod: string;
  setPayMethod: (method: "cash" | "mpesa_manual" | "customer_credit") => void;
  splitPay: boolean;
  setSplitPay: (split: boolean) => void;
  setCreditChangeToWallet: (on: boolean) => void;
  /** Tab needs the customer lookup permission, as in the drawer. */
  canUseTab: boolean;
};

const OTHER_TENDER_LABELS: Record<string, string> = {
  card: "Card",
  customer_wallet: "Wallet",
  loyalty_redeem: "Loyalty",
  kiosk_pay: "Kiosk Pay",
  remote_bill: "Send bill",
};

function tenderLabel(payMethod: string, splitPay: boolean): string {
  if (splitPay) return "Split";
  if (payMethod === "cash") return "Cash";
  if (payMethod === "mpesa_manual") return "M-Pesa";
  if (payMethod === "customer_credit") return "Tab";
  return OTHER_TENDER_LABELS[payMethod] ?? "Other";
}

/**
 * Cash, M-Pesa and Tab sit on the rail so the cashier settles the tender while still looking at
 * the shelf and the slip. Anything rarer (wallet, loyalty, split, send bill) lives in the drawer;
 * "More" opens it.
 */
function RailTenderPicker({
  tender,
  disabled,
  onMore,
}: {
  tender: CashierRailTender;
  disabled: boolean;
  onMore: () => void;
}) {
  const { payMethod, splitPay } = tender;
  const options = [
    { id: "cash" as const, label: "Cash", icon: Banknote },
    { id: "mpesa_manual" as const, label: "M-Pesa", icon: Smartphone },
    ...(tender.canUseTab ? [{ id: "customer_credit" as const, label: "Tab", icon: UserRound }] : []),
  ];
  const inRail = !splitPay && options.some((o) => o.id === payMethod);
  const slots = options.length + 1;
  const activeSlot = inRail ? options.findIndex((o) => o.id === payMethod) : options.length;
  return (
    <div
      role="group"
      aria-label="How the customer pays"
      className="pos-tender-group relative grid gap-1"
      style={{ gridTemplateColumns: `repeat(${slots}, minmax(0, 1fr))` }}
    >
      {/* One highlight that slides to the chosen tender instead of each button repainting. */}
      <span
        aria-hidden
        className="pos-tender-indicator"
        data-off={disabled ? "true" : "false"}
        style={{
          width: `calc((100% - ${(slots - 1) * 0.25}rem) / ${slots})`,
          transform: `translateX(calc(${activeSlot} * (100% + 0.25rem)))`,
        }}
      />
      {options.map((o) => {
        const active = !splitPay && payMethod === o.id;
        const Icon = o.icon;
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            data-active={active ? "true" : "false"}
            className="pos-tender pos-press"
            onClick={() => {
              if (o.id !== "cash" && o.id !== "mpesa_manual") {
                tender.setCreditChangeToWallet(false);
              }
              tender.setSplitPay(false);
              tender.setPayMethod(o.id);
            }}
          >
            {/* The rail is 22rem below xl: the tender words need the room more than the icons do. */}
            <Icon className="hidden size-3.5 shrink-0 xl:block" aria-hidden />
            <span className="truncate">{o.label}</span>
          </button>
        );
      })}
      <button
        type="button"
        disabled={disabled}
        data-active={inRail ? "false" : "true"}
        className="pos-tender pos-press"
        aria-label={inRail ? "More ways to pay" : `Paying by ${tenderLabel(payMethod, splitPay)}. More ways to pay`}
        onClick={onMore}
      >
        <MoreHorizontal className="hidden size-3.5 shrink-0 xl:block" aria-hidden />
        <span className="truncate">{inRail ? "More" : tenderLabel(payMethod, splitPay)}</span>
      </button>
    </div>
  );
}

/** A small product stamp on a cart line; the receipt stays readable even when the image is missing. */
function CartLineThumb({ item, label }: { item: ItemSummaryRecord; label: string }) {
  const thumb = itemListThumbnailUrl(item);
  return (
    <span className="relative flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-l-[2px] rounded-r-full border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_12%,transparent)] bg-[var(--pos-paper,#fffefa)]">
      {thumb ? (
        <Image
          src={thumb}
          alt=""
          fill
          sizes="32px"
          unoptimized
          className="object-contain p-0.5"
        />
      ) : (
        <span className="text-[13px] font-semibold text-[var(--pos-primary)]" aria-hidden>
          {label.slice(0, 1).toUpperCase()}
        </span>
      )}
    </span>
  );
}

function lineSubtotal(line: CartLineLike): number {
  const q = Number(line.quantity);
  const p = Number(line.unitPrice);
  if (!Number.isFinite(q) || !Number.isFinite(p) || q <= 0 || p < 0) return 0;
  return Math.round(q * p * 100) / 100;
}

/** " trays" after a pack line's qty so "× 2" can't be read as two eggs. */
function packQtySuffix(item: ItemSummaryRecord, qty: number): string {
  const noun = posPackQtyNoun(item);
  if (!noun || !Number.isFinite(qty)) return "";
  return ` ${posPluralPackNoun(noun, qty)}`;
}

export function CashierCartSidePanel({
  currency,
  lines,
  grandTotal,
  heading,
  pulse = false,
  loading,
  branchSelected,
  className,
  allowPriceEdit = false,
  allowWeighedToggle = false,
  weighedToggleBusyItemId = null,
  tillListening = false,
  removeLine,
  updateLine,
  onCheckout,
  allowClearSale = true,
  allowClearAllSales = false,
  clearableSaleCount = 0,
  onClearSale,
  onEditPrice,
  onToggleWeighed,
  tender,
}: CashierCartSidePanelProps) {
  const pharmacy = usePharmacyTill().enabled;
  const pharmacySummary = usePharmacyCartSummary(lines.map((line) => line.itemId));
  const itemCount = lines.reduce((sum, line) => {
    const q = Number(line.quantity);
    return sum + (Number.isFinite(q) && q > 0 ? q : 0);
  }, 0);
  const belowCostCount = lines.filter(
    (line) =>
      !isAirtimeCartLine(line) &&
      isSellBelowCost(line.unitPrice, line.item.buyingPrice, {
        clearance: line.item.isClearance === true,
      }),
  ).length;

  const [removingKeys, setRemovingKeys] = useState<Set<string>>(() => new Set());
  const removeTimers = useRef(new Map<string, number>());
  useEffect(
    () => () => {
      for (const timer of removeTimers.current.values()) window.clearTimeout(timer);
      removeTimers.current.clear();
    },
    [],
  );
  /** Let the receipt line slide off before its row is actually pulled from the cart. */
  const requestRemove = (key: string) => {
    if (removeTimers.current.has(key)) return;
    setRemovingKeys((prev) => new Set(prev).add(key));
    const timer = window.setTimeout(() => {
      removeTimers.current.delete(key);
      removeLine(key);
      setRemovingKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }, 190);
    removeTimers.current.set(key, timer);
  };

  const listRef = useRef<HTMLUListElement | null>(null);
  useFlipList(listRef, lines.map((l) => l.key).join("|"));

  // The line that just changed (new, or its quantity moved) flashes once and is scrolled into view,
  // so after a scan the cashier's eye lands on the right row. A cart switch changes every key at once;
  // that is not "a line changed", so nothing flashes then.
  const lastQtyRef = useRef<Map<string, string> | null>(null);
  const lineSignature = lines.map((l) => `${l.key}:${l.quantity}`).join("|");
  useLayoutEffect(() => {
    const prev = lastQtyRef.current;
    const next = new Map(lines.map((l) => [l.key, l.quantity] as const));
    lastQtyRef.current = next;
    const list = listRef.current;
    if (!prev || !list) return;
    const kept = lines.some((l) => prev.has(l.key));
    if (!kept && !(prev.size === 0 && lines.length === 1)) return;
    const changed = lines.filter((l) => {
      const before = prev.get(l.key);
      return before === undefined || Number(before) < Number(l.quantity);
    });
    const last = changed[changed.length - 1];
    if (!last) return;
    const row = Array.from(list.children).find(
      (el): el is HTMLElement => el instanceof HTMLElement && el.dataset.flipKey === last.key,
    );
    if (!row) return;
    row.classList.remove("pos-line-flash");
    void row.offsetWidth;
    row.classList.add("pos-line-flash");
    row.scrollIntoView({ block: "nearest" });
    // lines is read through lineSignature.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineSignature]);

  // "+65.00" rises off the total when it changes inside the same sale.
  const [delta, setDelta] = useState<{ id: number; amount: number } | null>(null);
  const lastTotalRef = useRef<{ total: number; keys: string } | null>(null);
  const totalRef = useRef<HTMLSpanElement | null>(null);
  const keySignature = lines.map((l) => l.key).join("|");
  useEffect(() => {
    const prev = lastTotalRef.current;
    lastTotalRef.current = { total: grandTotal, keys: keySignature };
    if (!prev) return;
    const diff = Math.round((grandTotal - prev.total) * 100) / 100;
    if (Math.abs(diff) < 0.01) return;
    const prevKeys = new Set(prev.keys ? prev.keys.split("|") : []);
    const sameSale =
      prevKeys.size === 0 || lines.length === 0 || lines.some((l) => prevKeys.has(l.key));
    if (!sameSale) return;
    setDelta({ id: Date.now(), amount: diff });
    const el = totalRef.current;
    if (el) {
      el.classList.remove("pos-total-tick");
      void el.offsetWidth;
      el.classList.add("pos-total-tick");
    }
    // lines is read through keySignature.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grandTotal, keySignature]);
  const canCheckout = !loading && lines.length > 0 && branchSelected && grandTotal > 0;
  const clearLabel =
    allowClearAllSales && clearableSaleCount > 1
      ? `Clear all sales (${clearableSaleCount})`
      : "Clear sale";

  return (
    <aside
      className={cn(
        "hidden h-full max-h-full min-h-0 w-[min(100%,22rem)] shrink-0 flex-col self-stretch overflow-hidden lg:flex xl:w-[24rem] 2xl:w-[26rem]",
        className,
      )}
    >
      <div
        className={cn(
          "pos-market-receipt flex h-full min-h-0 flex-1 flex-col overflow-hidden border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_8%,transparent)]",
          "dark:border-border/40",
          pulse && "outline outline-1 outline-[color-mix(in_srgb,var(--pos-primary)_45%,transparent)]",
        )}
      >
        <div className="relative shrink-0 px-3 pb-2 pt-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <h2
              className="min-w-0 truncate text-[1.25rem] font-normal leading-none tracking-[-0.02em] text-[var(--op-ink)]"
              style={{
                fontFamily:
                  'var(--font-cormorant), Georgia, "Times New Roman", serif',
              }}
            >
              {heading ?? (pharmacy ? "Dispensary sale" : "Current cart")}
            </h2>
            <p
              key={`${lines.length}-${itemCount}`}
              className="animate-pos-scale-tick shrink-0 text-[11px] tabular-nums text-muted-foreground"
            >
              {lines.length === 0
                ? "No items yet"
                : `${lines.length} line${lines.length === 1 ? "" : "s"} · ${formatCartQtyLabel(itemCount)} qty`}
            </p>
          </div>
          {pharmacy && lines.length > 0 ? (
            <p className="mt-1 text-[11px] leading-snug text-[var(--op-muted)]">
              {pharmacySummary.rx > 0
                ? `${pharmacySummary.rx} prescription line${pharmacySummary.rx === 1 ? "" : "s"}`
                : pharmacySummary.otc > 0
                  ? "Front shop sale"
                  : "No medicine yet"}
              {pharmacySummary.rx > 0 && pharmacySummary.otc > 0
                ? ` · ${pharmacySummary.otc} over the counter`
                : ""}
            </p>
          ) : null}
          <KioskWaveLine className="absolute inset-x-3 -bottom-[3px] h-[5px] text-[var(--pos-primary)] opacity-35" />
        </div>

        <PharmacyTillCartStrip itemIds={lines.map((l) => l.itemId)} className="shrink-0 px-3" />
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-2 py-1">
          {lines.length === 0 ? (
            <div className="flex h-full min-h-0 flex-col items-center justify-center px-4 py-6 text-center">
              {pharmacy ? (
                <span
                  className="mb-2 inline-flex size-9 items-center justify-center border border-[#1D4B3B]/20 bg-[#F2F7F4] text-[#1D4B3B] dark:border-emerald-300/30 dark:bg-emerald-950/30 dark:text-emerald-300"
                  aria-hidden
                >
                  <Pill className="size-4" strokeWidth={1.75} />
                </span>
              ) : null}
              <p
                className="text-[1.8rem] font-normal leading-[1.05] tracking-[-0.02em] text-[var(--op-ink)]"
                style={{
                  fontFamily:
                    'var(--font-cormorant), Georgia, "Times New Roman", serif',
                }}
              >
                {pharmacy ? "No medicine or front-shop item yet." : "Nothing in this sale."}
              </p>
              <p className="mt-2 max-w-[18rem] text-[12px] leading-[1.7] text-[var(--op-muted)]">
                {pharmacy
                  ? "Search a medicine, a generic name, or scan a pack to start a line."
                  : "Search, scan, or tap a shelf item to start a line."}
              </p>
            </div>
          ) : (
            <ul ref={listRef}>
              {lines.map((line, index) => {
                const qty = Number(line.quantity);
                const full = cashierItemPrimaryLabel(line.item);
                const { primary, option } = cashierItemTitleParts(line.item);
                const sub = lineSubtotal(line);
                const airtime = isAirtimeCartLine(line);
                const belowCost =
                  !airtime &&
                  isSellBelowCost(line.unitPrice, line.item.buyingPrice, {
                    clearance: line.item.isClearance === true,
                  });
                return (
                  <li
                    key={line.key}
                    data-flip-key={line.key}
                    data-pos-cart-line={line.itemId}
                    className={cn(
                      "animate-pos-line-in group relative flex items-center gap-1.5 px-1.5 py-2 transition-colors",
                      "hover:bg-[color-mix(in_srgb,var(--pos-primary)_5%,transparent)]",
                      removingKeys.has(line.key) && "pos-line-out pointer-events-none",
                    )}
                  >
                    {index > 0 ? (
                      <KioskWaveLine className="absolute inset-x-2 top-0 h-[4px] text-[var(--pos-primary)] opacity-25" />
                    ) : null}
                    <CartLineThumb item={line.item} label={full} />
                    <div className="min-w-0 flex-1" title={full}>
                      <div className="flex min-w-0 items-start gap-1.5">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[12px] font-semibold leading-tight text-foreground">
                            {primary}
                          </p>
                          {option ? (
                            <p className="truncate text-[11px] font-bold leading-tight text-foreground">
                              {option}
                            </p>
                          ) : null}
                          {belowCost ? (
                            <p className="mt-0.5 text-[10px] font-semibold text-rose-700">
                              Below cost
                            </p>
                          ) : null}
                          {airtime ? null : <TillMedicineLine itemId={line.itemId} where="cart" />}
                        </div>
                        {!airtime &&
                        allowWeighedToggle &&
                        onToggleWeighed &&
                        // Pack SKUs sell whole packs — hide mark-as-weighted.
                        // Still show if already wrongly weighed so cashiers can clear it.
                        (!isPackSellSku(line.item) ||
                          line.item.isWeighed === true) ? (
                          <CashierWeighedToggle
                            weighed={line.item.isWeighed === true}
                            busy={weighedToggleBusyItemId === line.itemId}
                            itemLabel={full}
                            onToggle={() => onToggleWeighed(line.key)}
                          />
                        ) : null}
                      </div>
                      <div className="mt-0.5 flex items-end gap-1.5 text-[10px] tabular-nums text-muted-foreground">
                        {!airtime && allowPriceEdit && onEditPrice ? (
                          <button
                            type="button"
                            className={cn(
                              "shrink-0 font-medium underline-offset-2 hover:underline",
                              belowCost
                                ? "text-rose-700"
                                : "text-foreground",
                            )}
                            onClick={() => onEditPrice(line.key)}
                            title={
                              belowCost
                                ? "Edit unit price — currently below cost"
                                : "Edit unit price"
                            }
                          >
                            {Number(line.unitPrice).toFixed(2)}
                          </button>
                        ) : (
                          <span
                            className={cn(belowCost && "font-semibold text-rose-700")}
                          >
                            {Number(line.unitPrice).toFixed(2)}
                          </span>
                        )}
                        <span
                          key={`${line.key}-${line.quantity}`}
                          className="inline-block animate-pos-scale-tick"
                        >
                          ×{" "}
                          {airtime
                            ? "1"
                            : Number.isFinite(qty)
                              ? formatCartQtyLabel(qty)
                              : line.quantity}
                          {!airtime && line.item.isWeighed === true ? " kg" : ""}
                          {!airtime && line.item.isWeighed !== true
                            ? packQtySuffix(line.item, qty)
                            : ""}
                        </span>
                        <CashierDottedLeader />
                        <span className="shrink-0 font-mono text-[11px] font-medium text-foreground">
                          <CountUpMoney value={sub} />
                        </span>
                      </div>
                    </div>
                    {airtime ? (
                      <button
                        type="button"
                        className="flex size-9 shrink-0 items-center justify-center text-muted-foreground hover:text-destructive"
                        aria-label={`Remove ${full}`}
                        onClick={() => requestRemove(line.key)}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    ) : (
                      <CashierQtyControl
                        quantity={line.quantity}
                        itemLabel={full}
                        size="md"
                        className="pos-rail-qty"
                        allowFractions={line.item.isWeighed === true}
                        unitPrice={line.unitPrice}
                        currency={currency}
                        onChange={(next) =>
                          updateLine(line.key, "quantity", next)
                        }
                        onUnitPriceChange={(next) =>
                          updateLine(line.key, "unitPrice", next)
                        }
                        onRemove={() => requestRemove(line.key)}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="pos-receipt-foot relative shrink-0 px-3 pb-2.5 pt-3.5">
          {tillListening ? (
            <p className="mb-2 rounded-none border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] font-medium leading-snug text-sky-900 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-100">
              Listening for M-Pesa till payment…
            </p>
          ) : null}
          {belowCostCount > 0 ? (
            <p className="mb-2 rounded-none border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium leading-snug text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-100">
              {belowCostCount === 1
                ? "1 line is below cost"
                : `${belowCostCount} lines are below cost`}{" "}
              — sale still allowed
            </p>
          ) : null}
          <div data-pos-cart-target className="pos-total relative mb-2.5 flex items-end justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1 pb-1">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Total
              </span>
              <span className="text-[11px] tabular-nums text-muted-foreground">
                {lines.length === 0
                  ? "Nothing to pay yet"
                  : `${formatCartQtyLabel(itemCount)} item${itemCount === 1 ? "" : "s"}`}
              </span>
            </div>
            <span className="relative inline-flex min-w-0 items-baseline gap-1.5">
              <span className="text-[12px] font-semibold tracking-[0.06em] text-muted-foreground">
                {currency}
              </span>
              <span
                ref={totalRef}
                className="pos-total-amount font-mono text-[2rem] font-semibold leading-none tracking-[-0.03em] text-foreground"
              >
                <CountUpMoney value={grandTotal} />
              </span>
              {delta ? (
                <span
                  key={delta.id}
                  className="pos-total-delta"
                  data-sign={delta.amount < 0 ? "minus" : "plus"}
                  aria-hidden
                  onAnimationEnd={() => setDelta((d) => (d && d.id === delta.id ? null : d))}
                >
                  {delta.amount < 0 ? "−" : "+"}
                  {formatMoneyAmount(Math.abs(delta.amount))}
                </span>
              ) : null}
            </span>
          </div>
          {tender ? (
            <div className="mb-2">
              <RailTenderPicker
                tender={tender}
                disabled={loading || lines.length === 0}
                onMore={onCheckout}
              />
            </div>
          ) : null}
          <div className="flex gap-1.5">
            <Button
              type="button"
              className={cn(
                "action-tap pos-checkout group/checkout h-12 min-w-0 flex-1 justify-between rounded-[2px] px-4 text-[13px] font-semibold tracking-[0.01em]",
                "disabled:opacity-40",
              )}
              style={{
                backgroundColor: "var(--pos-primary)",
                color: "var(--pos-primary-ink)",
              }}
              disabled={!canCheckout}
              onClick={onCheckout}
            >
              <span className="truncate">
                {loading
                  ? "Recording…"
                  : tender
                    ? `${pharmacy && pharmacySummary.rx > 0 ? "Dispense" : "Checkout"} · ${tenderLabel(tender.payMethod, tender.splitPay)}`
                    : pharmacy && pharmacySummary.rx > 0
                      ? "Dispense & pay"
                      : "Checkout / Pay"}
              </span>
              <ArrowRight className="pos-checkout__arrow size-4 shrink-0" aria-hidden />
            </Button>
            {allowClearSale &&
            onClearSale &&
            (lines.length > 0 ||
              (allowClearAllSales && clearableSaleCount > 0)) ? (
              <Button
                type="button"
                variant="outline"
                className="pos-press h-12 w-12 shrink-0 rounded-[2px] border-destructive/35 p-0 text-destructive hover:bg-destructive/5 hover:text-destructive"
                disabled={loading}
                onClick={onClearSale}
                aria-label={clearLabel}
                title={clearLabel}
              >
                <Trash2 className="size-4" aria-hidden />
              </Button>
            ) : null}
          </div>
          {!branchSelected ? (
            <p className="mt-1.5 text-center text-[10px] leading-snug text-amber-800 dark:text-amber-200">
              Pick a branch in the top nav to check out
            </p>
          ) : null}
        </div>
      </div>
    </aside>
  );
}
