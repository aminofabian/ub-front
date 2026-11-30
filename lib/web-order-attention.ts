/**
 * Which web orders on the till still need someone to look at them.
 *
 * An order needs attention when it is open, nobody has confirmed it yet, and it has not
 * been seen on this till (the cashier has not opened the web-orders panel since it
 * arrived). Once confirmed, by this till or any other, it is being handled and stops
 * calling for attention on every till.
 */

const SEEN_KEY = "kiosk.web-orders.seen.v1";
const SEEN_MAX = 300;

type AttentionOrder = {
  id: string;
  status?: string | null;
  fulfillmentStatus?: string | null;
};

function awaitingConfirmation(order: AttentionOrder): boolean {
  const status = (order.status ?? "").trim().toLowerCase();
  if (status === "cancelled" || status === "payment_failed") return false;
  const fulfillment =
    (order.fulfillmentStatus ?? "").trim().toLowerCase() || "awaiting_confirmation";
  return fulfillment === "awaiting_confirmation";
}

/** Ids of the orders that still need attention, newest list order kept. */
export function ordersNeedingAttention(
  orders: readonly AttentionOrder[],
  seen: ReadonlySet<string>,
): string[] {
  return orders
    .filter((o) => awaitingConfirmation(o) && !seen.has(o.id))
    .map((o) => o.id);
}

export function readSeenWebOrders(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(SEEN_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(
      Array.isArray(list) ? list.filter((v): v is string => typeof v === "string") : [],
    );
  } catch {
    return new Set();
  }
}

/** Remember these orders as seen on this till; returns the new set. */
export function markWebOrdersSeen(
  seen: ReadonlySet<string>,
  ids: readonly string[],
): Set<string> {
  const next = new Set(seen);
  for (const id of ids) next.add(id);
  // Oldest entries fall off: an order that old is long closed.
  const kept = [...next].slice(-SEEN_MAX);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SEEN_KEY, JSON.stringify(kept));
    } catch {
      // Private mode or full storage: seen only for this page.
    }
  }
  return new Set(kept);
}
