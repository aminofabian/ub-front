/**
 * Cashier chrome templates. Shelf is the tile POS, ledger is the spreadsheet
 * till, counter is the three-column till for size- and flavour-heavy catalogs,
 * tables is the bar till that keeps an open bill per table in a side rail.
 * Preference is per device: registered till_devices row wins, else localStorage.
 */

export const CASHIER_TEMPLATE_IDS = [
  "shelf",
  "ledger",
  "counter",
  "tables",
  "floor",
] as const;

export type CashierTemplateId = (typeof CASHIER_TEMPLATE_IDS)[number];

export const DEFAULT_CASHIER_TEMPLATE_ID: CashierTemplateId = "shelf";

/**
 * Formats that pour and seat: their day is a bill per table, so the till opens on
 * the table rail. A bottle store is the same shape without the chairs — the rail
 * lists sale tabs, each drawn as a table. Everything else opens on the shelf.
 */
export const TABLES_TEMPLATE_STORE_TYPES: readonly string[] = [
  "bar",
  "wines-spirits",
  "restaurant",
];

/** The template a shop gets before anyone picks one for this device or till. */
export function defaultCashierTemplateFor(
  storeTypes: readonly string[] | null | undefined,
): CashierTemplateId {
  const types = (storeTypes ?? []).map((t) => t.trim().toLowerCase());
  return types.some((t) => TABLES_TEMPLATE_STORE_TYPES.includes(t))
    ? "tables"
    : DEFAULT_CASHIER_TEMPLATE_ID;
}

export const CASHIER_TEMPLATE_STORAGE_KEY = "ub.cashierTemplateId";

export const CASHIER_TEMPLATE_CHANGED_EVENT = "ub:cashier-template-changed";

export type CashierTemplateMeta = {
  id: CashierTemplateId;
  name: string;
  blurb: string;
  /** Only offered to shops that sell services. */
  serviceOnly?: boolean;
};

export const CASHIER_TEMPLATES: readonly CashierTemplateMeta[] = [
  {
    id: "shelf",
    name: "Shelf",
    blurb: "Picture tiles and a cart rail",
  },
  {
    id: "ledger",
    name: "Ledger",
    blurb: "Spreadsheet till with keypad",
  },
  {
    id: "counter",
    name: "Counter",
    blurb: "Menu, sizes, and the sale",
  },
  {
    id: "tables",
    name: "Tables",
    blurb: "Bar tables down the side",
  },
  {
    id: "floor",
    name: "Floor",
    blurb: "Queue, chairs, and who is paying",
    serviceOnly: true,
  },
] as const;

/** Templates this shop can pick: the floor till is only for shops that sell services. */
export function cashierTemplatesFor(sellsServices: boolean): readonly CashierTemplateMeta[] {
  return CASHIER_TEMPLATES.filter((t) => sellsServices || !t.serviceOnly);
}

/**
 * What the till shows. A shop that only sells services opens on the floor unless this device was
 * deliberately set to something else; a till row's default of "shelf" is not a deliberate choice.
 */
export function cashierScreenFor(opts: {
  effective: CashierTemplateId;
  localPick: CashierTemplateId | null;
  sellsServices: boolean;
  serviceOnly: boolean;
}): CashierTemplateId {
  if (!opts.sellsServices) {
    return opts.effective === "floor" ? DEFAULT_CASHIER_TEMPLATE_ID : opts.effective;
  }
  if (opts.serviceOnly && opts.localPick == null && opts.effective === "shelf") {
    return "floor";
  }
  return opts.effective;
}

export function isCashierTemplateId(value: unknown): value is CashierTemplateId {
  return (
    typeof value === "string" &&
    (CASHIER_TEMPLATE_IDS as readonly string[]).includes(value)
  );
}

export function parseCashierTemplateId(raw: unknown): CashierTemplateId {
  if (typeof raw !== "string") {
    return DEFAULT_CASHIER_TEMPLATE_ID;
  }
  const trimmed = raw.trim().toLowerCase();
  return isCashierTemplateId(trimmed) ? trimmed : DEFAULT_CASHIER_TEMPLATE_ID;
}

/**
 * Precedence: an explicit pick on this device wins, then the registered till
 * row, then shelf.
 *
 * The local value is only ever written by a person tapping a template (or by
 * the admin panel on the device where they change it), so it means "this
 * browser was deliberately set to X". The registered row is that named till's
 * default, and applies on any device that has not been given an explicit pick.
 */
export function resolveCashierTemplate(opts: {
  registered?: string | null;
  local?: string | null;
  /** The shop's own default, when nobody has picked one yet. */
  fallback?: CashierTemplateId;
}): CashierTemplateId {
  if (opts.local != null && opts.local.trim() !== "") {
    return parseCashierTemplateId(opts.local);
  }
  if (opts.registered != null && opts.registered.trim() !== "") {
    return parseCashierTemplateId(opts.registered);
  }
  return opts.fallback ?? DEFAULT_CASHIER_TEMPLATE_ID;
}

export function readLocalCashierTemplate(): CashierTemplateId {
  return readLocalCashierTemplateOrNull() ?? DEFAULT_CASHIER_TEMPLATE_ID;
}

/** The device's explicit pick, or null when it has never been set. */
export function readLocalCashierTemplateOrNull(): CashierTemplateId | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(CASHIER_TEMPLATE_STORAGE_KEY);
    const t = typeof raw === "string" ? raw.trim().toLowerCase() : "";
    return isCashierTemplateId(t) ? t : null;
  } catch {
    return null;
  }
}

export function writeLocalCashierTemplate(id: CashierTemplateId): void {
  if (typeof window === "undefined") {
    return;
  }
  const next = parseCashierTemplateId(id);
  try {
    window.localStorage.setItem(CASHIER_TEMPLATE_STORAGE_KEY, next);
  } catch {
    /* private mode */
  }
  window.dispatchEvent(
    new CustomEvent(CASHIER_TEMPLATE_CHANGED_EVENT, { detail: next }),
  );
}

/**
 * Drop this device's explicit pick so the registered till's template applies
 * again. Also removes any stale value that is not a known id.
 */
export function clearLocalCashierTemplate(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.removeItem(CASHIER_TEMPLATE_STORAGE_KEY);
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new Event(CASHIER_TEMPLATE_CHANGED_EVENT));
}
