import type {
  CustomerRecord,
  ItemSummaryRecord,
  SalePaymentMethod,
} from "@/lib/api";

/** Server sync state for persisted POS drafts. */
export type CartSyncStatus = "idle" | "syncing" | "error" | "conflict";

/** Per-cart state that was previously flat in QuickSaleWorkspace. */
export type CartSession = {
  id: string;
  /** Stable idempotency key for draft creation (one per tab). */
  clientDraftId: string;
  /** Server pos_drafts.id — null until first successful sync. */
  draftId: string | null;
  /** Branch-scoped ticket number (Sale #N). */
  ticketNumber: number | null;
  /** Optimistic-lock version from server. */
  version: number;
  syncStatus: CartSyncStatus;
  /** Last server error message when syncStatus is "error". */
  lastSyncError?: string | null;
  lastSyncedAt: string | null;
  label: string;
  /**
   * The floor table this bill is for, when the bar till binds a tab to a table. Client-side only:
   * the table itself lives on the restaurant floor, which is where it is named and pictured.
   */
  tableId?: string | null;
  tableName?: string | null;
  createdAt: number;
  /** Server line IDs removed locally that still need DELETE on next sync. */
  removedServerLineIds: string[];
  lines: CartSessionLine[];
  payMethod: SalePaymentMethod | "remote_bill" | "kiosk_pay";
  mpesaRef: string;
  customerPhoneQuery: string;
  customerHits: CustomerRecord[];
  /** True after a phone search returned zero matches (credit tab flow). */
  customerNoPhoneMatch: boolean;
  /** Name for quick-register when no phone match (credit tab). */
  customerRegisterName: string;
  /** Optional phone for quick-register (may be empty — name-only registration). */
  customerRegisterPhone: string;
  selectedCustomer: CustomerRecord | null;
  splitPay: boolean;
  cashSplitStr: string;
  mpesaSplitStr: string;
  splitMpesaRef: string;
  /** Wallet portion when split includes store credit. */
  walletSplitStr: string;
  /** Tab portion when split puts part of the bill on account. */
  tabSplitStr: string;
  /** Amount customer handed over (cash checkout). */
  cashTenderStr: string;
  /** When true, cash overpay is credited to the customer's wallet instead of change. */
  creditChangeToWallet: boolean;
  /** Grocery invoice id when this cart was loaded from a GI-* barcode. */
  groceryInvoiceId?: string;
  /** Grocery invoice barcode when this cart was loaded from a GI-* barcode. */
  groceryBarcode?: string;
  /**
   * Department label forwarded from the department counter (invoice notes).
   * Shown on cashier so staff see where the order originated.
   */
  groceryDepartmentLabel?: string | null;
  /**
   * Server invoice grand total at load time. Grocery pay must cover this
   * (plus any walk-up additionalLines) — not the editable cart UI total.
   */
  groceryInvoiceGrandTotal?: number;
  /** STK Push status: idle | sending | sent | awaiting_till | confirmed | failed */
  stkPushStatus: string;
  /** Gateway checkout request ID from STK push */
  stkPushCheckoutId: string;
  /** Last STK push error message */
  stkPushError: string;
  /**
   * Amount locked when STK/till payment was initiated or gateway-confirmed.
   * Cart edits are blocked while payment is in flight; sale complete must match this.
   */
  stkLockedAmount: number | null;
  /** M-Pesa prompt phone (cashier STK). */
  stkAreaCode: string;
  stkPhone: string;
  /** Delivery bill: who the goods are for. Not a saved customer. */
  billLabel: string;
  /** Delivery bill: phone to prompt, if the cashier has one. */
  billPhone: string;
};

/** Mirror of CartLine from quick-sale-workspace — keep in sync. */
export type CartSessionLine = {
  key: string;
  /** Server pos_draft_lines.id after sync. */
  serverLineId?: string;
  itemId: string;
  label: string;
  quantity: string;
  unitPrice: string;
  item: ItemSummaryRecord;
  /** True when this line came from a locked grocery invoice (not walk-up). */
  fromGroceryInvoice?: boolean;
  /** Wallet-funded airtime riding on this sale. */
  kind?: "airtime";
  airtimePhone?: string;
  airtimeNetwork?: string;
  airtimeNetworkLabel?: string;
};

export const MAX_CARTS = 8;

let cartCounter = 0;

/** New session with the same tab id/label (for resetting after a completed sale). */
export function resetCartSessionKeepingTab(cart: CartSession): CartSession {
  return {
    ...createEmptyCartSession(),
    id: cart.id,
    label: cart.label,
    // Table 4 stays Table 4 when its bill is cleared; only the lines go.
    tableId: cart.tableId ?? null,
    tableName: cart.tableName ?? null,
    createdAt: cart.createdAt,
  };
}

/** Keep the highlighted tab when it still exists; otherwise pick an empty cart. */
export function pickActiveCartId(
  carts: CartSession[],
  currentId: string | null | undefined,
): string {
  const current = currentId?.trim();
  if (current && carts.some((c) => c.id === current)) {
    return current;
  }
  const empty = carts.find((c) => c.lines.length === 0);
  if (empty) {
    return empty.id;
  }
  if (carts[0]) {
    return carts[0].id;
  }
  return createEmptyCartSession().id;
}

/**
 * Drop a completed till tab and land on a blank sale for the next customer.
 * Always prefers an empty spare over the oldest held cart so drawer-close /
 * "New sale" cannot wipe parked lines.
 */
export function cartsAfterCompletedSale(
  carts: CartSession[],
  cartIdToClear: string,
): { carts: CartSession[]; activeCartId: string } {
  const rest = carts.filter((c) => c.id !== cartIdToClear);
  let next = rest.length === 0 ? [createEmptyCartSession()] : [...rest];
  if (!next.some((c) => c.lines.length === 0) && next.length < MAX_CARTS) {
    next = [...next, createEmptyCartSession()];
  }
  return {
    carts: next,
    activeCartId: pickActiveCartId(next, cartIdToClear),
  };
}

/**
 * Ensure a cart tab exists for add-to-cart when none is selected (stale id)
 * or when every open tab already has lines.
 */
export function resolveCartTargetForAdd(
  carts: CartSession[],
  activeCartId: string,
): { carts: CartSession[]; targetId: string } {
  const trimmed = activeCartId.trim();
  if (trimmed && carts.some((c) => c.id === trimmed)) {
    return { carts, targetId: trimmed };
  }
  const empty = carts.find((c) => c.lines.length === 0);
  if (empty) {
    return { carts, targetId: empty.id };
  }
  if (carts.length >= MAX_CARTS) {
    return { carts, targetId: carts[0]!.id };
  }
  const fresh = createEmptyCartSession();
  return { carts: [...carts, fresh], targetId: fresh.id };
}

export function createEmptyCartSession(): CartSession {
  cartCounter += 1;
  return {
    id: crypto.randomUUID(),
    clientDraftId: crypto.randomUUID(),
    draftId: null,
    ticketNumber: null,
    version: 0,
    syncStatus: "idle",
    lastSyncedAt: null,
    label: `Cart ${cartCounter}`,
    createdAt: Date.now(),
    removedServerLineIds: [],
    lines: [],
    payMethod: "cash",
    mpesaRef: "",
    customerPhoneQuery: "",
    customerHits: [],
    customerNoPhoneMatch: false,
    customerRegisterName: "",
    customerRegisterPhone: "",
    selectedCustomer: null,
    splitPay: false,
    cashSplitStr: "",
    mpesaSplitStr: "",
    splitMpesaRef: "",
    walletSplitStr: "",
    tabSplitStr: "",
    cashTenderStr: "",
    creditChangeToWallet: false,
    stkPushStatus: "idle",
    stkPushCheckoutId: "",
    stkPushError: "",
    stkLockedAmount: null,
    stkAreaCode: "+254",
    stkPhone: "",
    billLabel: "",
    billPhone: "",
  };
}

/**
 * Clear in-flight STK fields when the cashier abandons a prompt (tender switch / cancel).
 * Does not touch payMethod / phone. Callers should not use this after `confirmed`.
 */
export function clearInFlightMpesaCartFields(reason = ""): Pick<
  CartSession,
  | "stkPushStatus"
  | "stkPushCheckoutId"
  | "stkPushError"
  | "stkLockedAmount"
  | "mpesaRef"
> {
  return {
    stkPushStatus: reason.trim() ? "failed" : "idle",
    stkPushCheckoutId: "",
    stkPushError: reason.trim(),
    stkLockedAmount: null,
    mpesaRef: "",
  };
}

/** Prefix of a POS Buy Goods await checkout id (see GatewayStkPushService). */
export const TILL_AWAIT_CHECKOUT_PREFIX = "till-await-";

/** Server reason when a newer await on this till superseded an older one. */
const TILL_AWAIT_REPLACED_REASON = "Replaced by a new till payment wait";

/**
 * A superseded till-await is not a payment failure — the till re-registers and keeps
 * listening, so the cashier should never see an M-Pesa error for it.
 */
export function isTillAwaitReplaced(
  checkoutId: string | null | undefined,
  failureReason: string | null | undefined,
): boolean {
  return (
    Boolean(checkoutId?.startsWith(TILL_AWAIT_CHECKOUT_PREFIX)) &&
    (failureReason ?? "").trim() === TILL_AWAIT_REPLACED_REASON
  );
}

/** Server reason when an await outlived the 10-minute Buy Goods match window. */
const TILL_AWAIT_WINDOW_CLOSED_REASON = "Till listen window closed";

/**
 * The await ended without a payment and without anything going wrong: it was superseded,
 * or its listen window ran out. The till listens again instead of showing an M-Pesa error.
 */
export function isTillAwaitLapsed(
  checkoutId: string | null | undefined,
  failureReason: string | null | undefined,
): boolean {
  if (!checkoutId?.startsWith(TILL_AWAIT_CHECKOUT_PREFIX)) {
    return false;
  }
  const reason = (failureReason ?? "").trim();
  return (
    reason === TILL_AWAIT_REPLACED_REASON ||
    reason === TILL_AWAIT_WINDOW_CLOSED_REASON
  );
}

/** True while this cart holds an open Buy Goods await (listening for a till payment). */
export function isCartAwaitingTill(cart: CartSession): boolean {
  return (
    cart.stkPushStatus === "awaiting_till" &&
    Boolean(cart.stkPushCheckoutId?.startsWith(TILL_AWAIT_CHECKOUT_PREFIX))
  );
}

/**
 * A cart whose M-Pesa payment the gateway has verified. Till/STK verify wins even if Cash
 * (or another method) was still selected: switch to an STK tender so the sale is recorded
 * against the receipt.
 */
export function cartWithMpesaConfirmed(
  prev: CartSession,
  receipt: string,
  verifiedAmount?: number | null,
): CartSession {
  const locked =
    verifiedAmount != null && Number.isFinite(verifiedAmount) && verifiedAmount > 0
      ? roundMoney2(verifiedAmount)
      : prev.stkLockedAmount != null && prev.stkLockedAmount > 0
        ? prev.stkLockedAmount
        : cartSessionGrandTotal(prev);
  return {
    ...prev,
    payMethod: prev.payMethod === "kiosk_pay" ? "kiosk_pay" : "mpesa_manual",
    splitPay: false,
    stkPushStatus: "confirmed",
    stkPushError: "",
    mpesaRef: receipt,
    stkLockedAmount: locked,
  };
}

/** Derive a display label: ticket #N, customer name, or New sale for blank carts. */
export function cartSessionLabel(cart: CartSession): string {
  if (cart.selectedCustomer?.name?.trim()) {
    return cart.selectedCustomer.name.trim();
  }
  if (cart.ticketNumber != null && cart.ticketNumber > 0) {
    return `#${cart.ticketNumber}`;
  }
  if (cart.lines.length === 0) {
    return "New sale";
  }
  const raw = cart.label?.trim() || "Cart";
  if (/^cart\s*\d+$/i.test(raw)) {
    return "Sale";
  }
  if (/^#\d+/.test(raw)) {
    return raw.replace(/^#(\d+)/, "#$1");
  }
  return raw;
}

/**
 * The bar table this cart belongs to, carried in its label since the tab opened
 * ("Cart 4" → table 4). A table that is cleared and re-opened keeps its number,
 * so money does not move to a different row mid-shift. Null when the label was
 * replaced by something else (a renamed tab, a restored draft without a number).
 */
export function cartSessionTableNumber(
  cart: Pick<CartSession, "label">,
): number | null {
  const match = /^cart\s*(\d+)$/i.exec(cart.label?.trim() ?? "");
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Tab role for cashiers: which sale is live vs parked. */
export function cartSessionTabKind(
  cart: CartSession,
): "held" | "empty" | "open" {
  if (cart.ticketNumber != null && cart.ticketNumber > 0) {
    return "held";
  }
  if (cart.lines.length === 0) {
    return "empty";
  }
  return "open";
}

/** Age of a held/open tab in ms (prefers last sync, else createdAt). */
export function cartSessionAgeMs(
  cart: Pick<CartSession, "createdAt" | "lastSyncedAt">,
  now = Date.now(),
): number {
  const synced = cart.lastSyncedAt ? Date.parse(cart.lastSyncedAt) : NaN;
  const base = Number.isFinite(synced) ? synced : cart.createdAt;
  return Math.max(0, now - base);
}

/** Held sales older than this should prompt cleanup. */
export const CART_STALE_MS = 60 * 60 * 1000; // 1h
export const CART_VERY_STALE_MS = 3 * 60 * 60 * 1000; // 3h

/** Total item count across all lines in the cart. */
export function cartSessionItemCount(cart: CartSession): number {
  let total = 0;
  for (const line of cart.lines) {
    const q = Number(line.quantity);
    if (Number.isFinite(q) && q > 0) total += q;
  }
  return total;
}

function roundMoney2(n: number): number {
  return Math.round(n * 100) / 100;
}

function parseMoney(raw: string): number | null {
  const n = Number(raw.trim());
  if (!Number.isFinite(n) || n < 0) return null;
  return roundMoney2(n);
}

/** Grand total for a cart session (sum of qty × unitPrice across all lines). */
export function cartSessionGrandTotal(cart: CartSession): number {
  let t = 0;
  for (const line of cart.lines) {
    const q = Number(line.quantity);
    const p = parseMoney(line.unitPrice);
    if (Number.isFinite(q) && q > 0 && p != null) {
      t += roundMoney2(q * p);
    }
  }
  return roundMoney2(t);
}
