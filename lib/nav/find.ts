import { APP_ROUTES } from "@/lib/config";

/**
 * "Find a page": search over the pages and actions this person can already open. The list comes
 * from the same filtered sections the sidebar draws, so nothing here can reveal a page the menu
 * hides. Pure functions; the dialog lives in components/shell/find-a-page.tsx.
 */

export type FindEntry = {
  href: string;
  label: string;
  /** The section the page lives in, or "Do" for an action. */
  section: string;
  kind: "page" | "action";
  hint?: string;
};

type SectionLike = {
  title: string;
  items: readonly { href: string; label: string }[];
};

type ActionLike = { label: string; href?: string; hint?: string };

/**
 * Other words people use for a page: the names it had before the 2026-12 reorganisation (so
 * "ledger" still finds Takings) and the everyday words a shop uses for it.
 */
export const NAV_ALIASES: Readonly<Record<string, readonly string[]>> = {
  [APP_ROUTES.business]: ["home", "hub", "pulse", "dashboard", "business"],
  [APP_ROUTES.paymentsDayLedger]: ["ledger", "today's takings", "cash up", "money in"],
  [APP_ROUTES.analytics]: ["analytics", "charts"],
  [APP_ROUTES.salesReports]: ["end of day", "report"],
  [APP_ROUTES.analyticsActivity]: ["activity", "sold by period", "sale lines"],
  [APP_ROUTES.businessLogs]: ["activity log", "audit", "what happened", "history", "change log"],
  [APP_ROUTES.paymentsSettings]: ["payments", "mpesa", "m-pesa", "paybill", "till number", "gateway"],
  [APP_ROUTES.businessConfiguration]: ["configuration", "config", "rules"],
  [APP_ROUTES.businessSettings]: ["settings", "profile", "plan", "billing", "package"],
  [APP_ROUTES.users]: ["users", "team", "employees", "roles", "access"],
  [APP_ROUTES.customers]: ["all customers", "directory", "clients"],
  [APP_ROUTES.analyticsCustomers]: ["shoppers"],
  [APP_ROUTES.storefrontWebOrders]: ["web orders", "pickups", "online pickups"],
  [APP_ROUTES.inventoryRestock]: [
    "out of stock",
    "reorder",
    "low stock",
    "running out",
    "restock brief",
    "supplier cost",
  ],
  [APP_ROUTES.inventoryValuation]: ["worth", "valuation", "what stock is worth"],
  [APP_ROUTES.inventoryTransfers]: ["transfer", "move between shops"],
  [APP_ROUTES.inventorySupplyBatches]: ["expiry", "expiring", "stock batches"],
  [APP_ROUTES.salesTransactions]: ["refund", "transactions", "receipt"],
  [APP_ROUTES.taxVat]: ["kra", "tax"],
  [APP_ROUTES.integrationsEasyTax]: ["etims", "kra"],
  [APP_ROUTES.creditsOnTab]: ["credit", "debt", "deni", "owes", "tab"],
  [APP_ROUTES.purchasingApAging]: ["unpaid bills", "bills", "owe", "payables", "supplier bills", "owed"],
  [APP_ROUTES.purchasingRecordPayment]: ["advance", "deposit", "paid ahead"],
  [APP_ROUTES.purchasingSpend]: ["supply spend", "spent", "what you spent"],
  [APP_ROUTES.store]: ["store"],
  [APP_ROUTES.cashier]: ["till", "pos", "checkout", "ring a sale"],
  [APP_ROUTES.shifts]: ["open shift", "close shift", "float", "cash drawer", "open & close"],
  [APP_ROUTES.inbox]: ["whatsapp", "chat"],
  [APP_ROUTES.desktopSettings]: ["lan", "offline"],
  [APP_ROUTES.businessImport]: ["import", "csv", "excel", "xlsx", "spreadsheet", "upload"],
  [APP_ROUTES.pricing]: ["prices", "price"],
  [APP_ROUTES.products]: ["items", "catalogue", "catalog", "add products"],
  [APP_ROUTES.inventoryStockTakeBatches]: ["stock take", "stocktake", "count"],
  [APP_ROUTES.businessBranding]: ["logo", "colours", "colors"],
  [APP_ROUTES.businessDomains]: ["domain", "website", "web address"],
  [APP_ROUTES.order]: ["po", "order"],
  [APP_ROUTES.orderReceive]: ["delivery", "goods arrived"],
};

/** Pages first, in sidebar order, then actions whose page is not already listed under that name. */
export function buildFindEntries(
  sections: readonly SectionLike[],
  actions: readonly ActionLike[] = [],
): FindEntry[] {
  const entries: FindEntry[] = [];
  const seen = new Set<string>();
  for (const section of sections) {
    for (const item of section.items) {
      if (seen.has(item.href)) continue;
      seen.add(item.href);
      entries.push({ href: item.href, label: item.label, section: section.title, kind: "page" });
    }
  }
  for (const action of actions) {
    if (!action.href || seen.has(action.href)) continue;
    seen.add(action.href);
    entries.push({ href: action.href, label: action.label, section: "Do", kind: "action", hint: action.hint });
  }
  return entries;
}

function normalise(text: string): string {
  return text.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
}

/** Path part of a nav href (no query, no hash): the key aliases are filed under. */
function hrefPath(href: string): string {
  return href.split(/[?#]/)[0] ?? href;
}

function scoreToken(entry: FindEntry, token: string): number {
  const label = normalise(entry.label);
  if (label.startsWith(token)) return 6;
  if (label.split(" ").some((word) => word.startsWith(token))) return 4;
  if (label.includes(token)) return 3;
  const aliases = NAV_ALIASES[entry.href] ?? NAV_ALIASES[hrefPath(entry.href)] ?? [];
  if (aliases.some((alias) => normalise(alias).startsWith(token))) return 2;
  if (aliases.some((alias) => normalise(alias).includes(token))) return 1.5;
  if (normalise(entry.section).startsWith(token)) return 1;
  if (entry.hint && normalise(entry.hint).includes(token)) return 0.5;
  return 0;
}

/**
 * Every word typed must match the page's name, one of its other names, its section or its hint.
 * Best matches first; ties keep sidebar order.
 */
export function searchFindEntries(
  entries: readonly FindEntry[],
  query: string,
  limit = 12,
): FindEntry[] {
  const tokens = normalise(query).split(" ").filter(Boolean);
  if (tokens.length === 0) return [];
  const scored: { entry: FindEntry; score: number; index: number }[] = [];
  entries.forEach((entry, index) => {
    let total = 0;
    for (const token of tokens) {
      const score = scoreToken(entry, token);
      if (score === 0) return;
      total += score;
    }
    scored.push({ entry, score: total, index });
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.slice(0, limit).map((row) => row.entry);
}

export const RECENT_PAGES_LIMIT = 5;

/**
 * Recent pages are kept per business, so someone who works for two shops never sees the other
 * shop's history. Kept on this device only.
 */
export function recentPagesKey(businessId: string): string {
  return `kiosk.recentPages.v1:${businessId}`;
}

/** Most recent first, no repeats, at most RECENT_PAGES_LIMIT. */
export function pushRecentPage(list: readonly string[], href: string): string[] {
  return [href, ...list.filter((existing) => existing !== href)].slice(0, RECENT_PAGES_LIMIT);
}

export function parseRecentPages(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string").slice(0, RECENT_PAGES_LIMIT)
      : [];
  } catch {
    return [];
  }
}
