"use client";

import { useEffect, useRef, type ReactNode } from "react";
import {
  ShoppingBasket,
  Trash2,
  Receipt,
  X,
  WifiOff,
  Banknote,
  Smartphone,
} from "lucide-react";
import {
  CashierQtyControl,
  formatCartQtyLabel,
  formatCartQtyValue,
} from "@/components/cashier/cashier-qty-control";
import { CashierWeighedToggle } from "@/components/cashier/cashier-weighed-toggle";
import { CashierPrintPicker } from "@/components/order/cashier-print-picker";
import { Switch } from "@/components/ui/switch";
import type { ClerkCounterPolicy } from "@/lib/branch-receipt";
import { cn } from "@/lib/utils";
import { formatShelfPriceLabel } from "@/lib/cashier-shelf-price";
import { isPackSellSku } from "@/lib/pack-sell-sku";

export type GroceryCartLine = {
  key: string;
  /** Server grocery_draft_lines.id after sync. */
  serverLineId?: string;
  itemId: string;
  label: string;
  quantity: number;
  unitPrice: number;
  unitName: string;
  /** When true, fractional qty (½ watermelon, etc.) is allowed — matches sale API. */
  isWeighed?: boolean;
  /** Pack / shared-stock SKU — cannot be marked weighed. */
  packageVariant?: boolean;
  variantOfItemId?: string | null;
  packageUnitsPerSale?: number | string | null;
  /** Reference cost for spoils write-off (from catalog buyingPrice). */
  unitCost?: number;
};

type GroceryInvoiceCartProps = {
  lines: GroceryCartLine[];
  /** Shown above the cart header (a supplier's account bar at the counter). */
  topSlot?: ReactNode;
  onUpdateLine: (
    key: string,
    field: "quantity" | "unitPrice",
    value: number,
  ) => void;
  onRemoveLine: (key: string) => void;
  /** Optional: mark / clear sell-by-weight (same as cashier). */
  onToggleWeighed?: (key: string) => void;
  allowWeighedToggle?: boolean;
  weighedToggleBusyItemId?: string | null;
  onGenerate: () => void;
  onClearCart?: () => void;
  loading: boolean;
  subtotal: number;
  grandTotal: number;
  currency: string;
  branchName?: string;
  cashierName?: string;
  /** Counter # from persisted draft (shown when ui flag on). */
  counterNumber?: number | null;
  syncStatus?: "idle" | "syncing" | "error" | "conflict";
  online?: boolean;
  /** Bump this number to trigger the cart "added" pulse animation. */
  pulseSignal?: number;
  /** Most recently added line key — used for entry animation. */
  recentlyAddedKey?: string | null;
  /** Bumps when the same line is added again so the land can replay. */
  landTick?: number;
  /** Renders without the side panel chrome (used inside bottom sheet). */
  compact?: boolean;
  /** Optional close handler shown in compact (bottom sheet) variant. */
  onClose?: () => void;
  /** Counter mode — changes title / CTA copy. Default sell. */
  mode?: "sell" | "spoils";
  /**
   * When both are allowed, this cart offers Sell or Forward.
   * Sell records the sale here (cash or an M-Pesa code). Forward is the cashier bill.
   * An owner or admin turns each one on for every account.
   */
  sellAllowed?: boolean;
  forwardAllowed?: boolean;
  settlement?: "sell" | "forward";
  onSettlementChange?: (next: "sell" | "forward") => void;
  /** Owner or admin. They set the switches. Other accounts only follow them. */
  canConfigureCounter?: boolean;
  counterPolicy?: ClerkCounterPolicy;
  onCounterPolicyChange?: (next: ClerkCounterPolicy) => void;
  policyBusy?: boolean;
  payMethod?: "cash" | "mpesa_manual";
  onPayMethodChange?: (next: "cash" | "mpesa_manual") => void;
  /** Empty means the customer handed over the exact total. */
  cashTender?: string;
  onCashTenderChange?: (next: string) => void;
  mpesaRef?: string;
  onMpesaRefChange?: (next: string) => void;
  /** Active department label (Butchery, Fresh Produce, …). */
  departmentLabel?: string | null;
  /**
   * When true (branch receipt setting), show optional customer name so it
   * can print on the receipt after the cashier takes payment.
   */
  customerNameOnReceipt?: boolean;
  customerName?: string;
  onCustomerNameChange?: (value: string) => void;
  customerPhone?: string;
  onCustomerPhoneChange?: (value: string) => void;
  /** Branch the forwarded receipt is printed for. */
  branchId?: string;
};

function CounterPolicySwitch({
  label,
  hint,
  checked,
  disabled,
  onCheckedChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="text-[12px] font-semibold text-[var(--order-ink,#15231f)]">
          {label}
        </p>
        <p className="text-[10px] leading-snug text-muted-foreground">{hint}</p>
      </div>
      <Switch
        size="sm"
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
        aria-label={label}
      />
    </div>
  );
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function SyncChip({
  online,
  syncStatus,
}: {
  online?: boolean;
  syncStatus?: GroceryInvoiceCartProps["syncStatus"];
}) {
  if (online === false) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-muted-foreground">
        <WifiOff className="size-2.5" aria-hidden />
        Offline
      </span>
    );
  }
  if (syncStatus === "syncing") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--pos-primary,#0f766e)]">
        <span
          className="size-1.5 animate-spin rounded-full border border-[var(--pos-primary,#0f766e)]/30 border-t-[var(--pos-primary,#0f766e)]"
          aria-hidden
        />
        Syncing
      </span>
    );
  }
  if (syncStatus === "error") {
    return (
      <span className="text-[10px] font-medium text-destructive">Sync error</span>
    );
  }
  if (syncStatus === "conflict") {
    return (
      <span className="text-[10px] font-medium text-amber-700 dark:text-amber-400">
        Conflict
      </span>
    );
  }
  return null;
}

// ── Cart Line Item ─────────────────────────────────────────────────

function CartLineItem({
  line,
  currency,
  onUpdateLine,
  onRemoveLine,
  onToggleWeighed,
  allowWeighedToggle,
  weighedToggleBusy,
  isRecentlyAdded,
  landTick = 0,
}: {
  line: GroceryCartLine;
  currency: string;
  onUpdateLine: (
    key: string,
    field: "quantity" | "unitPrice",
    value: number,
  ) => void;
  onRemoveLine: (key: string) => void;
  onToggleWeighed?: (key: string) => void;
  allowWeighedToggle?: boolean;
  weighedToggleBusy?: boolean;
  isRecentlyAdded?: boolean;
  landTick?: number;
}) {
  const rowRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!isRecentlyAdded) return;
    const row = rowRef.current;
    if (!row) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    row.animate(
      [{ transform: "translateY(-6px)" }, { transform: "translateY(0)" }],
      { duration: 160, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
    );
  }, [isRecentlyAdded, landTick]);
  const weighed = line.isWeighed === true;
  const lineTotal = round2(line.quantity * line.unitPrice);
  const priceLabel = formatShelfPriceLabel(line.unitPrice, currency);
  const totalLabel = formatShelfPriceLabel(lineTotal, currency);
  const qtyLabel = formatCartQtyLabel(line.quantity);

  return (
    <li
      ref={rowRef}
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 border-b border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_8%,transparent)] px-2.5 py-1.5 touch-manipulation select-none dark:border-border/40",
        isRecentlyAdded &&
          "bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_6%,transparent)]",
      )}
    >
      {/* Name + meta */}
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-1">
          <p
            className="min-w-0 flex-1 truncate text-[12px] font-semibold leading-tight text-foreground"
            title={line.label}
          >
            {line.label}
          </p>
          {allowWeighedToggle &&
          onToggleWeighed &&
          (!isPackSellSku(line) || weighed) ? (
            <CashierWeighedToggle
              weighed={weighed}
              busy={weighedToggleBusy}
              itemLabel={line.label}
              onToggle={() => onToggleWeighed(line.key)}
              className="size-5"
            />
          ) : null}
        </div>
        <p className="mt-0.5 truncate text-[10px] tabular-nums leading-none text-muted-foreground">
          {priceLabel ?? `${currency} ${line.unitPrice.toFixed(2)}`}
          <span className="mx-0.5 opacity-50">×</span>
          {qtyLabel}
          {weighed ? " kg" : null}
          {line.unitName && !weighed ? (
            <span className="opacity-70"> · {line.unitName}</span>
          ) : null}
        </p>
      </div>

      {/* Line total */}
      <span className="justify-self-end text-[12px] font-bold tabular-nums leading-none text-foreground">
        {totalLabel ?? `${currency} ${lineTotal.toFixed(2)}`}
      </span>

      {/* Qty + remove — second row, full width under name/total */}
      <div className="col-span-2 flex items-center justify-between gap-2">
        <CashierQtyControl
          quantity={
            weighed
              ? formatCartQtyValue(line.quantity)
              : String(Math.max(1, Math.round(line.quantity)))
          }
          itemLabel={line.label}
          size="sm"
          allowFractions={weighed}
          unitPrice={line.unitPrice}
          currency={currency}
          onChange={(next) => {
            const n = Number(next);
            if (!Number.isFinite(n) || n <= 0) return;
            onUpdateLine(
              line.key,
              "quantity",
              weighed
                ? Number(formatCartQtyValue(n))
                : Math.max(1, Math.round(n)),
            );
          }}
          onUnitPriceChange={(next) => {
            const n = Number(next);
            if (!Number.isFinite(n) || n <= 0) return;
            onUpdateLine(line.key, "unitPrice", n);
          }}
          onRemove={() => onRemoveLine(line.key)}
        />
        <button
          type="button"
          onClick={() => onRemoveLine(line.key)}
          className="flex size-7 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:text-destructive"
          aria-label={`Remove ${line.label}`}
        >
          <Trash2 className="size-3.5" strokeWidth={2.25} />
        </button>
      </div>
    </li>
  );
}

/** Cash handed over. A blank field is the exact total. */
export function clerkCashSettlement(
  tenderRaw: string,
  grandTotal: number,
): { received: number; change: number; short: boolean } {
  const raw = tenderRaw.trim();
  const received = raw === "" ? grandTotal : Number(raw);
  if (!Number.isFinite(received) || received < 0) {
    return { received: 0, change: 0, short: true };
  }
  const change = Math.round((received - grandTotal) * 100) / 100;
  return {
    received,
    change: Math.max(0, change),
    short: received + 0.001 < grandTotal,
  };
}

// ── Main Cart Component ────────────────────────────────────────────

export function GroceryInvoiceCart({
  lines,
  topSlot,
  onUpdateLine,
  onRemoveLine,
  onToggleWeighed,
  allowWeighedToggle = false,
  weighedToggleBusyItemId = null,
  onGenerate,
  onClearCart,
  loading,
  subtotal,
  grandTotal,
  currency,
  branchName,
  cashierName,
  counterNumber,
  online,
  syncStatus,
  recentlyAddedKey,
  landTick = 0,
  compact,
  onClose,
  mode = "sell",
  sellAllowed = false,
  forwardAllowed = false,
  settlement = "sell",
  onSettlementChange,
  canConfigureCounter = false,
  counterPolicy,
  onCounterPolicyChange,
  policyBusy = false,
  payMethod = "cash",
  onPayMethodChange,
  cashTender = "",
  onCashTenderChange,
  mpesaRef = "",
  onMpesaRefChange,
  departmentLabel,
  customerNameOnReceipt = false,
  customerName = "",
  onCustomerNameChange,
  customerPhone = "",
  onCustomerPhoneChange,
  branchId = "",
}: GroceryInvoiceCartProps) {
  const isEmpty = lines.length === 0;
  const cartItemCount = lines.reduce((sum, l) => sum + l.quantity, 0);
  const lineCount = lines.length;
  const hasDiscount = Math.abs(subtotal - grandTotal) > 0.009;
  const isSpoils = mode === "spoils";
  const takingPayment = !isSpoils && sellAllowed && settlement === "sell";
  const noFinish = !isSpoils && !sellAllowed && !forwardAllowed;
  const policy = counterPolicy ?? {
    sellEnabled: true,
    forwardEnabled: true,
    printReceipt: false,
    printUserId: null,
  };
  const cash = clerkCashSettlement(cashTender, grandTotal);
  const title = isSpoils
    ? "Spoils"
    : counterNumber != null && counterNumber > 0
      ? `Counter #${counterNumber}`
      : "Current Sale";
  const ctaLabel = isSpoils
    ? "Record spoils"
    : takingPayment
      ? payMethod === "mpesa_manual"
        ? "Sell · M-Pesa"
        : "Sell · Cash"
      : "Forward to cashier";
  const footerHint = isSpoils
    ? "Writes off stock as spoilage"
    : noFinish
      ? "Ask an owner to allow selling or forwarding."
    : takingPayment
      ? payMethod === "mpesa_manual"
        ? "Records the sale as M-Pesa"
        : cash.short
          ? "Cash received is short of the total"
          : cash.change > 0.001
            ? `Change ${formatShelfPriceLabel(cash.change, currency) ?? `${currency} ${cash.change.toFixed(2)}`}`
            : "Records the sale"
      : "Pays at cashier";
  const payBlocked = takingPayment && payMethod === "cash" && cash.short;

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      {topSlot}
      {/* ── Header ── */}
      <header
        className={cn(
          "flex shrink-0 items-center gap-2 border-b border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] px-2.5 dark:border-border/40",
          compact ? "py-1.5" : "py-2",
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-baseline justify-between gap-2">
            <div className="flex min-w-0 items-baseline gap-1.5">
              <h2 className="truncate font-heading text-[15px] font-semibold leading-tight tracking-[-0.02em] text-[var(--order-ink,#15231f)]">
                {title}
              </h2>
              {!isEmpty ? (
                <span className="shrink-0 text-[10px] font-semibold tabular-nums text-muted-foreground">
                  {lineCount} line{lineCount === 1 ? "" : "s"}
                  {Math.abs(cartItemCount - lineCount) > 0.001
                    ? ` · ${formatCartQtyLabel(cartItemCount)} qty`
                    : null}
                </span>
              ) : null}
            </div>
            <span className="shrink-0 font-heading text-[15px] font-semibold tabular-nums tracking-[-0.03em] text-[var(--pos-primary,#0f766e)]">
              {isSpoils
                ? formatCartQtyLabel(cartItemCount)
                : (formatShelfPriceLabel(grandTotal, currency) ??
                  `${currency} ${grandTotal.toFixed(2)}`)}
            </span>
          </div>
          <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
            <p className="min-w-0 truncate text-[10px] leading-none text-muted-foreground">
              {departmentLabel?.trim()
                ? departmentLabel.trim()
                : branchName || "No branch"}
              {departmentLabel?.trim() && branchName
                ? ` · ${branchName}`
                : null}
              {cashierName ? ` · ${cashierName}` : null}
            </p>
            <SyncChip online={online} syncStatus={syncStatus} />
          </div>
        </div>

        {!isEmpty && onClearCart ? (
          <button
            type="button"
            onClick={onClearCart}
            className="shrink-0 px-1.5 py-1 text-[11px] font-semibold text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)] transition-colors hover:text-destructive"
            aria-label="Clear cart"
          >
            Clear
          </button>
        ) : null}

        {compact && onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="flex size-7 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
            aria-label="Close cart"
          >
            <X className="size-3.5" strokeWidth={2.25} />
          </button>
        ) : null}
      </header>

      {/* ── Lines ── */}
      <div className="grocery-scroll-thick min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {isEmpty ? (
          <div className="flex flex-col items-center justify-center gap-1.5 px-5 py-10 text-center">
            <ShoppingBasket
              className="size-7 text-muted-foreground/35"
              strokeWidth={1.5}
              aria-hidden
            />
            <p className="mt-2 font-heading text-[15px] font-semibold leading-tight tracking-[-0.02em] text-[var(--order-ink,#15231f)]">
              {isSpoils ? "Nothing to write off." : "Nothing in this sale."}
            </p>
            <p className="max-w-[18rem] text-[12px] leading-[1.7] text-[var(--op-muted)]">
              {isSpoils
                ? "Tap a product to write it off."
                : "Tap a product or scan a barcode."}
            </p>
          </div>
        ) : (
          <ul className="list-none p-0">
            {lines.map((line) => (
              <CartLineItem
                key={line.key}
                line={line}
                currency={currency}
                onUpdateLine={onUpdateLine}
                onRemoveLine={onRemoveLine}
                onToggleWeighed={onToggleWeighed}
                allowWeighedToggle={allowWeighedToggle}
                weighedToggleBusy={weighedToggleBusyItemId === line.itemId}
                isRecentlyAdded={recentlyAddedKey === line.key}
                landTick={recentlyAddedKey === line.key ? landTick : 0}
              />
            ))}
          </ul>
        )}
      </div>

      {/* ── Footer ── */}
      {!isEmpty ? (
        <footer className="shrink-0 border-t border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-white px-2.5 pt-2 pb-[max(0.65rem,env(safe-area-inset-bottom,0px))] dark:border-border/40 dark:bg-background">
          {hasDiscount ? (
            <div className="mb-1.5 space-y-0.5 text-[10px] tabular-nums">
              <div className="flex items-center justify-between text-muted-foreground">
                <span>Subtotal</span>
                <span>
                  {formatShelfPriceLabel(subtotal, currency) ??
                    `${currency} ${subtotal.toFixed(2)}`}
                </span>
              </div>
              <div className="flex items-center justify-between text-destructive">
                <span>Discount</span>
                <span>
                  −
                  {formatShelfPriceLabel(subtotal - grandTotal, currency) ??
                    `${currency} ${(subtotal - grandTotal).toFixed(2)}`}
                </span>
              </div>
            </div>
          ) : null}

          <div className="mb-2 flex items-baseline justify-between gap-2">
            <span className="text-[11px] font-semibold text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]">
              {isSpoils ? "Write-off qty" : "Total"}
            </span>
            <span className="font-heading text-lg font-semibold tabular-nums tracking-[-0.03em] text-[var(--order-ink,#15231f)]">
              {isSpoils
                ? formatCartQtyLabel(cartItemCount)
                : (formatShelfPriceLabel(grandTotal, currency) ??
                  `${currency} ${grandTotal.toFixed(2)}`)}
            </span>
          </div>

          {!isSpoils && customerNameOnReceipt ? (
            <div className="mb-2 space-y-1.5 rounded-none border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-[color-mix(in_srgb,var(--order-ink,#15231f)_2%,white)] px-2 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                Customer on receipt
              </p>
              <input
                className="h-8 w-full border border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] bg-white px-2 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#0f766e)]/35"
                placeholder="Customer name (optional)"
                value={customerName}
                onChange={(e) => onCustomerNameChange?.(e.target.value)}
                autoComplete="name"
                aria-label="Customer name for receipt"
              />
              <input
                className="h-8 w-full border border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] bg-white px-2 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#0f766e)]/35"
                placeholder="Phone (optional)"
                value={customerPhone}
                onChange={(e) => onCustomerPhoneChange?.(e.target.value)}
                inputMode="tel"
                autoComplete="tel"
                aria-label="Customer phone"
              />
            </div>
          ) : null}

          {!isSpoils && canConfigureCounter ? (
            <div className="mb-2 space-y-2 border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] bg-[color-mix(in_srgb,var(--order-ink,#15231f)_2%,white)] px-2 py-2">
              <CounterPolicySwitch
                label="Selling"
                hint="Every account can take cash or an M-Pesa code."
                checked={policy.sellEnabled}
                disabled={loading || policyBusy}
                onCheckedChange={(checked) =>
                  onCounterPolicyChange?.({ ...policy, sellEnabled: checked })
                }
              />
              <CounterPolicySwitch
                label="Forwarding"
                hint="Every account can send the bill to the cashier."
                checked={policy.forwardEnabled}
                disabled={loading || policyBusy}
                onCheckedChange={(checked) =>
                  onCounterPolicyChange?.({ ...policy, forwardEnabled: checked })
                }
              />
              <CounterPolicySwitch
                label="Print receipt"
                hint="A forward prints on the till below. Every account."
                checked={policy.printReceipt}
                disabled={loading || policyBusy || !policy.forwardEnabled}
                onCheckedChange={(checked) =>
                  onCounterPolicyChange?.({ ...policy, printReceipt: checked })
                }
              />
              {policy.forwardEnabled && policy.printReceipt ? (
                <CashierPrintPicker
                  mode="single"
                  allowSkip={false}
                  plain
                  className="mt-1"
                  title="Print receipt to"
                  hint="One till. Every account prints there."
                  branchId={branchId}
                  storageKey={`palmart:clerk-forward-print-cashier:${branchId.trim() || "none"}`}
                  value={policy.printUserId ? [policy.printUserId] : []}
                  onChange={(ids) => {
                    const nextId = ids[0]?.trim() || null;
                    if (nextId === policy.printUserId) return;
                    onCounterPolicyChange?.({ ...policy, printUserId: nextId });
                  }}
                />
              ) : null}
            </div>
          ) : null}

          {!isSpoils && sellAllowed && forwardAllowed ? (
            <div className="mb-2 space-y-2">
              <div
                role="group"
                aria-label="Finish this sale"
                className="grid grid-cols-2 border border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)]"
              >
                {(
                  [
                    { id: "sell" as const, label: "Sell" },
                    { id: "forward" as const, label: "Forward" },
                  ]
                ).map((option) => {
                  const active = settlement === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={active}
                      disabled={loading}
                      onClick={() => onSettlementChange?.(option.id)}
                      className={cn(
                        "h-8 text-[12px] font-semibold",
                        active
                          ? "text-[var(--pos-primary,#0f766e)] shadow-[inset_0_-2px_0_0_var(--pos-primary,#0f766e)]"
                          : "text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]",
                      )}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {takingPayment ? (
            <div className="mb-2 space-y-2">
              <div
                role="group"
                aria-label="How the customer pays"
                className="grid grid-cols-2 gap-1"
              >
                    {(
                      [
                        { id: "cash" as const, label: "Cash", icon: Banknote },
                        { id: "mpesa_manual" as const, label: "M-Pesa", icon: Smartphone },
                      ]
                    ).map((option) => {
                      const active = payMethod === option.id;
                      const Icon = option.icon;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          aria-pressed={active}
                          disabled={loading}
                          onClick={() => onPayMethodChange?.(option.id)}
                          className={cn(
                            "inline-flex h-8 items-center justify-center gap-1.5 border text-[12px] font-semibold",
                            active
                              ? "border-[var(--pos-primary,#0f766e)] text-[var(--pos-primary,#0f766e)]"
                              : "border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)] text-[color-mix(in_srgb,var(--order-ink,#15231f)_58%,transparent)]",
                          )}
                        >
                          <Icon className="size-3.5 shrink-0" aria-hidden />
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                  {payMethod === "cash" ? (
                    <label className="block">
                      <span className="sr-only">Cash received</span>
                      <input
                        className="h-8 w-full border border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] bg-white px-2 text-[13px] tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#0f766e)]/35"
                        inputMode="decimal"
                        placeholder={`Cash received · exact ${grandTotal.toFixed(2)}`}
                        value={cashTender}
                        onChange={(e) => onCashTenderChange?.(e.target.value)}
                        aria-label="Cash received"
                      />
                    </label>
                  ) : (
                    <label className="block">
                      <span className="sr-only">M-Pesa code</span>
                      <input
                        className="h-8 w-full border border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] bg-white px-2 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#0f766e)]/35"
                        placeholder="M-Pesa code (optional)"
                        value={mpesaRef}
                        onChange={(e) => onMpesaRefChange?.(e.target.value)}
                        autoCapitalize="characters"
                        aria-label="M-Pesa code"
                      />
                    </label>
                  )}
            </div>
          ) : null}

          <button
            type="button"
            onClick={onGenerate}
            disabled={loading || isEmpty || payBlocked || noFinish}
            className={cn(
              "flex w-full items-center justify-center gap-1.5 rounded-none px-3 py-2.5 text-[12px] font-semibold",
              isSpoils
                ? "bg-amber-800 text-amber-50 hover:bg-amber-900"
                : "bg-[var(--pos-primary,#0f766e)] text-[var(--pos-primary-ink,#fff)] hover:bg-[color-mix(in_srgb,var(--pos-primary,#0f766e)_88%,#000)]",
              "transition-colors active:scale-[0.98]",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#0f766e)]/40 focus-visible:ring-offset-1",
              "disabled:pointer-events-none disabled:opacity-50",
            )}
          >
            {loading ? (
              <>
                <span
                  className="size-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white"
                  aria-hidden
                />
                Processing…
              </>
            ) : (
              <>
                {isSpoils ? (
                  <Trash2 className="size-3.5" strokeWidth={2.25} aria-hidden />
                ) : (
                  <Receipt className="size-3.5" strokeWidth={2.25} aria-hidden />
                )}
                {ctaLabel}
                <span className="rounded-none bg-white/20 px-1.5 py-0.5 text-[10px] font-bold tabular-nums leading-none">
                  {formatCartQtyLabel(cartItemCount)}
                </span>
              </>
            )}
          </button>

          <p className="mt-1.5 text-center text-[9px] leading-none text-muted-foreground">
            {footerHint}
          </p>
        </footer>
      ) : null}
    </div>
  );
}
