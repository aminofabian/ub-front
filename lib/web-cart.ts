/**
 * Phase 16 — guest web cart (browser). Uses {@link apiUrl} for `/api/v1` calls.
 */

import { apiUrl } from "./config";
import { getSessionTokens } from "./auth";
import {
  DEFAULT_PROBLEM_TITLE,
  isTransientBackendStatus,
} from "@/lib/problem";
import { USER_API_UNREACHABLE_MESSAGE } from "@/lib/ops-client-log";

export const WEB_CART_STORAGE_KEY = "ub.webCart.v1";
export const WEB_CART_CHANGED_EVENT = "ub-web-cart-changed";

export type PublicWebCartLine = {
  itemId: string;
  sku: string;
  name: string;
  variantName: string | null;
  imageUrl: string | null;
  quantity: number;
  unitPrice: number | null;
  lineTotal: number | null;
  weighed?: boolean | null;
  unitType?: string | null;
  /** The shelf price, present only when this quantity earned a lower one. */
  regularUnitPrice?: number | null;
  /** The least that may be ordered of this product, when the shop set one. */
  minOrderQty?: number | null;
};

export type PublicWebCart = {
  id: string;
  currency: string;
  catalogBranchId: string;
  catalogBranchName: string;
  expiresAt: string;
  subtotal: number | null;
  lines: PublicWebCartLine[];
  /** True on a supplier's shop: the cart can be sent as a trade order. */
  tradeOrders?: boolean | null;
};

/** Lines that cannot be checked out (no branch sell price or shelf price). */
export function cartLinesMissingPrice(cart: PublicWebCart): PublicWebCartLine[] {
  return cart.lines.filter((line) => line.unitPrice == null);
}

export function cartIsCheckoutReady(cart: PublicWebCart | null | undefined): boolean {
  if (!cart || cart.lines.length === 0) {
    return false;
  }
  return cartLinesMissingPrice(cart).length === 0 && cart.subtotal != null;
}

type StoredHandle = { slug: string; cartId: string };

function clientStorage(): Storage | null {
  if (typeof globalThis === "undefined") {
    return null;
  }
  const ls = globalThis.localStorage;
  return ls ?? null;
}

function browserApiV1Base(): string {
  return apiUrl("/api/v1");
}

export function readWebCartHandle(): StoredHandle | null {
  try {
    const ls = clientStorage();
    if (!ls) {
      return null;
    }
    const raw = ls.getItem(WEB_CART_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const v = JSON.parse(raw) as Partial<StoredHandle>;
    const slug = typeof v.slug === "string" ? v.slug.trim() : "";
    const cartId = typeof v.cartId === "string" ? v.cartId.trim() : "";
    if (!slug || !cartId) {
      return null;
    }
    return { slug, cartId };
  } catch {
    return null;
  }
}

export function writeWebCartHandle(slug: string, cartId: string): void {
  const ls = clientStorage();
  if (!ls) {
    return;
  }
  const s = slug.trim();
  const id = cartId.trim();
  if (!s || !id) {
    return;
  }
  const payload: StoredHandle = { slug: s, cartId: id };
  ls.setItem(WEB_CART_STORAGE_KEY, JSON.stringify(payload));
}

export function clearWebCartHandle(): void {
  const ls = clientStorage();
  if (!ls) {
    return;
  }
  ls.removeItem(WEB_CART_STORAGE_KEY);
}

export function notifyWebCartChanged(): void {
  if (typeof window === "undefined") {
    return;
  }
  window.dispatchEvent(new Event(WEB_CART_CHANGED_EVENT));
}

function cartBase(slug: string): string {
  return `${browserApiV1Base()}/public/businesses/${encodeURIComponent(slug.trim())}/carts`;
}

export type PublicCheckoutResult = {
  orderId: string;
  /** Canonical short order code (scope D11) — what the WhatsApp message quotes. */
  orderCode?: string;
  status: string;
  grandTotal: number;
  currency: string;
  catalogBranchName: string;
  createdAt: string;
  /** Phase 5: one-tap receipt token — append to the tracking link (`?t=`), single-use. */
  receiptToken?: string | null;
};

async function readFetchErrorMessage(res: Response): Promise<string> {
  // `res.statusText` is protocol jargon ("Bad Gateway"), never shopper copy.
  const fallback = isTransientBackendStatus(res.status)
    ? USER_API_UNREACHABLE_MESSAGE
    : DEFAULT_PROBLEM_TITLE;
  try {
    const text = await res.text();
    if (!text) {
      return fallback;
    }
    try {
      const j = JSON.parse(text) as { detail?: string; title?: string; message?: string };
      if (typeof j.detail === "string" && j.detail.trim()) {
        return j.detail.trim();
      }
      if (typeof j.message === "string" && j.message.trim()) {
        return j.message.trim();
      }
      if (typeof j.title === "string" && j.title.trim()) {
        return j.title.trim();
      }
    } catch {
      /* plain text */
    }
    return text.slice(0, 300);
  } catch {
    return fallback;
  }
}

function cartCheckoutStateBase(slug: string, cartId: string): string {
  return `${cartBase(slug)}/${encodeURIComponent(cartId.trim())}/checkout-state`;
}

const GUEST_CHECKOUT_KEY_STORAGE = "ub.checkoutGuestKey.v1";

type GuestKeyStore = Record<string, string>;

function readGuestKeyStore(): GuestKeyStore {
  try {
    const ls = clientStorage();
    if (!ls) return {};
    const raw = ls.getItem(GUEST_CHECKOUT_KEY_STORAGE);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as GuestKeyStore;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function readGuestCheckoutKey(slug: string): string | null {
  const s = slug.trim();
  if (!s) return null;
  const key = readGuestKeyStore()[s];
  return typeof key === "string" && key.trim() ? key.trim() : null;
}

export function writeGuestCheckoutKey(slug: string, guestKey: string): void {
  const ls = clientStorage();
  if (!ls) return;
  const s = slug.trim();
  const key = guestKey.trim();
  if (!s || !key) return;
  const store = readGuestKeyStore();
  store[s] = key;
  ls.setItem(GUEST_CHECKOUT_KEY_STORAGE, JSON.stringify(store));
}

function checkoutRequestHeaders(slug: string): HeadersInit {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  const token = getSessionTokens()?.accessToken;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const guestKey = readGuestCheckoutKey(slug);
  if (guestKey) {
    headers["X-Checkout-Guest-Key"] = guestKey;
  }
  return headers;
}

export type PublicCheckoutProfile = {
  firstName: string;
  lastName: string;
  email: string;
  areaCode: string;
  phone: string;
  whatsApp: string;
  county: string;
  subCounty: string;
  ward: string;
  streetAddress: string;
  deliveryNotes: string;
};

export type PublicCheckoutState = {
  authenticated: boolean;
  currentStep: 1 | 2 | 3;
  detailsSubStep: "contact" | "delivery" | null;
  completed: {
    contact: boolean;
    delivery: boolean;
  };
  profile: PublicCheckoutProfile;
  guestKey?: string | null;
};

export async function fetchCheckoutState(
  slug: string,
  cartId: string,
): Promise<PublicCheckoutState | null> {
  const res = await fetch(cartCheckoutStateBase(slug, cartId), {
    headers: checkoutRequestHeaders(slug),
  });
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    return null;
  }
  return (await res.json()) as PublicCheckoutState;
}

export async function patchCheckoutContact(
  slug: string,
  cartId: string,
  payload: {
    firstName: string;
    lastName: string;
    email: string;
    areaCode: string;
    phone: string;
    whatsApp?: string;
  },
): Promise<PublicCheckoutState> {
  const res = await fetch(`${cartCheckoutStateBase(slug, cartId)}/contact`, {
    method: "PATCH",
    headers: checkoutRequestHeaders(slug),
    body: JSON.stringify({
      firstName: payload.firstName.trim(),
      lastName: payload.lastName.trim(),
      email: payload.email.trim(),
      areaCode: payload.areaCode.trim(),
      phone: payload.phone.trim(),
      whatsApp: payload.whatsApp?.trim() || "",
    }),
  });
  if (!res.ok) {
    throw new Error(await readFetchErrorMessage(res));
  }
  return (await res.json()) as PublicCheckoutState;
}

export async function patchCheckoutDelivery(
  slug: string,
  cartId: string,
  payload: {
    county?: string;
    subCounty: string;
    ward: string;
    streetAddress: string;
    deliveryNotes?: string;
    saveForNextTime: boolean;
  },
): Promise<PublicCheckoutState> {
  const res = await fetch(`${cartCheckoutStateBase(slug, cartId)}/delivery`, {
    method: "PATCH",
    headers: checkoutRequestHeaders(slug),
    body: JSON.stringify({
      county: payload.county?.trim() || "Nairobi",
      subCounty: payload.subCounty.trim(),
      ward: payload.ward.trim(),
      streetAddress: payload.streetAddress.trim(),
      deliveryNotes: payload.deliveryNotes?.trim() || "",
      saveForNextTime: payload.saveForNextTime,
    }),
  });
  if (!res.ok) {
    throw new Error(await readFetchErrorMessage(res));
  }
  return (await res.json()) as PublicCheckoutState;
}

export async function submitWebCheckout(
  slug: string,
  cartId: string,
  payload: {
    customerName: string;
    customerPhone: string;
    customerEmail?: string;
    notes?: string;
    /** "WHATSAPP" | "WEB" — first-class channel marker (Phase 3). */
    channel?: string;
  },
): Promise<PublicCheckoutResult> {
  const res = await fetch(`${cartBase(slug)}/${encodeURIComponent(cartId.trim())}/checkout`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      customerName: payload.customerName.trim(),
      customerPhone: payload.customerPhone.trim(),
      customerEmail: payload.customerEmail?.trim() || undefined,
      notes: payload.notes?.trim() || undefined,
      channel: payload.channel?.trim() || undefined,
    }),
  });
  if (res.status === 404) {
    throw new Error("Cart not found or expired. Start again from the shop.");
  }
  if (!res.ok) {
    throw new Error(await readFetchErrorMessage(res));
  }
  return (await res.json()) as PublicCheckoutResult;
}

export type TradeOrderPlaced = {
  orderId: string;
  orderCode: string;
  status: string;
  total: number;
  currency: string;
  createdAt: string;
};

export type TradeOrderTracking = {
  orderId: string;
  orderCode: string;
  status: string;
  currency: string;
  total: number;
  createdAt: string;
  lines: {
    itemName: string;
    quantity: number;
    acceptedQty?: number | null;
    unitPrice: number;
    lineTotal: number;
    status: string;
  }[];
};

export function tradeOrderStatusLabel(status: string): string {
  switch (status) {
    case "placed":
      return "Waiting for an answer";
    case "accepted":
      return "Accepted";
    case "part_accepted":
      return "Part accepted";
    case "rejected":
      return "Not supplied";
    case "dispatched":
      return "Dispatched";
    case "cancelled":
      return "Cancelled";
    default:
      return status.replace(/_/g, " ");
  }
}

/** Sends the cart to a supplier's shop as a trade order. Nothing is paid and no stock is held. */
export async function placeTradeOrder(
  slug: string,
  cartId: string,
  payload: { buyerName: string; buyerPhone: string; buyerBusinessName?: string; buyerEmail?: string; notes?: string },
): Promise<TradeOrderPlaced> {
  const res = await fetch(`${cartBase(slug)}/${encodeURIComponent(cartId.trim())}/trade-order`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      buyerName: payload.buyerName.trim(),
      buyerPhone: payload.buyerPhone.trim(),
      buyerBusinessName: payload.buyerBusinessName?.trim() || undefined,
      buyerEmail: payload.buyerEmail?.trim() || undefined,
      notes: payload.notes?.trim() || undefined,
    }),
  });
  if (res.status === 404) {
    throw new Error("Cart not found or expired. Start again from the shop.");
  }
  if (!res.ok) {
    throw new Error(await readFetchErrorMessage(res));
  }
  return (await res.json()) as TradeOrderPlaced;
}

/** Asks a supplier's shop for an account. The reply is the same whatever the shop has decided. */
export async function applyForTradeAccount(
  slug: string,
  payload: { buyerName: string; buyerPhone: string; businessName?: string; note?: string },
): Promise<void> {
  const res = await fetch(
    `${browserApiV1Base()}/public/businesses/${encodeURIComponent(slug.trim())}/trade-accounts`,
    {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        buyerName: payload.buyerName.trim(),
        buyerPhone: payload.buyerPhone.trim(),
        businessName: payload.businessName?.trim() || undefined,
        note: payload.note?.trim() || undefined,
      }),
    },
  );
  if (!res.ok) {
    throw new Error(await readFetchErrorMessage(res));
  }
}

/** The buyer's view of a trade order. Null when there is no such order at this shop. */
export async function fetchTradeOrder(slug: string, orderId: string): Promise<TradeOrderTracking | null> {
  const res = await fetch(
    `${browserApiV1Base()}/public/businesses/${encodeURIComponent(slug.trim())}/trade-orders/${encodeURIComponent(orderId.trim())}`,
    { headers: { Accept: "application/json" }, cache: "no-store" },
  );
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new Error(await readFetchErrorMessage(res));
  }
  return (await res.json()) as TradeOrderTracking;
}

export async function createWebCart(slug: string): Promise<PublicWebCart | null> {
  const res = await fetch(cartBase(slug), {
    method: "POST",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    return null;
  }
  return (await res.json()) as PublicWebCart;
}

export async function fetchWebCart(slug: string, cartId: string): Promise<PublicWebCart | null> {
  const id = cartId.trim();
  if (!id) {
    return null;
  }
  const res = await fetch(`${cartBase(slug)}/${encodeURIComponent(id)}`, {
    headers: { Accept: "application/json" },
  });
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    return null;
  }
  return (await res.json()) as PublicWebCart;
}

export async function upsertWebCartLine(
  slug: string,
  cartId: string,
  itemId: string,
  quantity: number,
): Promise<PublicWebCart | null> {
  const res = await fetch(`${cartBase(slug)}/${encodeURIComponent(cartId.trim())}/lines`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ itemId: itemId.trim(), quantity }),
  });
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new Error(await readFetchErrorMessage(res));
  }
  return (await res.json()) as PublicWebCart;
}

export async function deleteWebCartLine(
  slug: string,
  cartId: string,
  itemId: string,
): Promise<PublicWebCart | null> {
  const res = await fetch(
    `${cartBase(slug)}/${encodeURIComponent(cartId.trim())}/lines/${encodeURIComponent(itemId.trim())}`,
    { method: "DELETE", headers: { Accept: "application/json" } },
  );
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    return null;
  }
  return (await res.json()) as PublicWebCart;
}

export async function ensureWebCartId(slug: string): Promise<string | null> {
  const s = slug.trim();
  const prev = readWebCartHandle();
  if (prev && prev.slug === s && prev.cartId) {
    return prev.cartId;
  }
  const created = await createWebCart(s);
  if (!created) {
    return null;
  }
  writeWebCartHandle(s, created.id);
  return created.id;
}

export type PublicLeadCaptureResult = {
  saved: boolean;
  guestKey?: string | null;
  deliveryArea?: string | null;
  streetAddress?: string | null;
};

export const SHOP_ITEM_ADDED_EVENT = "ub-shop-item-added";

export type ShopItemAddedDetail = {
  itemId: string;
  /** Opens the cart drawer — call after the delivery-area gate finishes (or immediately if not needed). */
  continueToCart: () => void;
};

/**
 * One more of a product already in the basket. Separate from {@link SHOP_ITEM_ADDED_EVENT} so that only the
 * first add asks where to deliver; the till slip listens to both and rings up each tap.
 */
export const SHOP_ITEM_BUMPED_EVENT = "ub-shop-item-bumped";

export function notifyShopItemBumped(itemId: string): void {
  if (typeof window === "undefined") return;
  const id = itemId.trim();
  if (!id) return;
  window.dispatchEvent(new CustomEvent<{ itemId: string }>(SHOP_ITEM_BUMPED_EVENT, { detail: { itemId: id } }));
}

export function notifyShopItemAdded(
  itemId: string,
  continueToCart: () => void,
): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<ShopItemAddedDetail>(SHOP_ITEM_ADDED_EVENT, {
      detail: { itemId: itemId.trim(), continueToCart },
    }),
  );
}

/** Soft-capture phone (and optionally delivery) without requiring a cart or signup. */
export async function submitStorefrontLeadCapture(
  slug: string,
  payload: {
    areaCode: string;
    phone: string;
    whatsApp?: string;
    deliveryArea?: string;
    streetAddress?: string;
  },
): Promise<PublicLeadCaptureResult> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  const token = getSessionTokens()?.accessToken;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const guestKey = readGuestCheckoutKey(slug);
  if (guestKey) {
    headers["X-Checkout-Guest-Key"] = guestKey;
  }
  const body: Record<string, string> = {
    areaCode: payload.areaCode.trim(),
    phone: payload.phone.trim(),
    whatsApp: payload.whatsApp?.trim() || payload.phone.trim(),
  };
  const area = payload.deliveryArea?.trim();
  const street = payload.streetAddress?.trim();
  if (area) body.deliveryArea = area;
  if (street) body.streetAddress = street;

  const res = await fetch(
    `${browserApiV1Base()}/public/businesses/${encodeURIComponent(slug.trim())}/lead-capture`,
    {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    },
  );
  if (!res.ok) {
    throw new Error(await readFetchErrorMessage(res));
  }
  const result = (await res.json()) as PublicLeadCaptureResult;
  if (result.guestKey) {
    writeGuestCheckoutKey(slug, result.guestKey);
  }
  return result;
}
