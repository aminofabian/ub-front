/**
 * Clerk counter layout. Shelf is the picture grid; ledger is a spreadsheet list.
 * Preference is per browser, separate from the order workspace.
 */

export const CLERK_LAYOUT_IDS = ["shelf", "ledger"] as const;

export type ClerkLayoutId = (typeof CLERK_LAYOUT_IDS)[number];

export const DEFAULT_CLERK_LAYOUT_ID: ClerkLayoutId = "shelf";

export const CLERK_LAYOUT_STORAGE_KEY = "ub.clerkLayoutId";

export const CLERK_LAYOUT_CHANGED_EVENT = "ub:clerk-layout-changed";

export function isClerkLayoutId(value: unknown): value is ClerkLayoutId {
  return value === "shelf" || value === "ledger";
}

export function parseClerkLayoutId(raw: unknown): ClerkLayoutId {
  if (typeof raw !== "string") return DEFAULT_CLERK_LAYOUT_ID;
  const trimmed = raw.trim().toLowerCase();
  return isClerkLayoutId(trimmed) ? trimmed : DEFAULT_CLERK_LAYOUT_ID;
}

export function readLocalClerkLayout(): ClerkLayoutId {
  if (typeof window === "undefined") return DEFAULT_CLERK_LAYOUT_ID;
  try {
    return parseClerkLayoutId(
      window.localStorage.getItem(CLERK_LAYOUT_STORAGE_KEY),
    );
  } catch {
    return DEFAULT_CLERK_LAYOUT_ID;
  }
}

export function writeLocalClerkLayout(id: ClerkLayoutId): void {
  if (typeof window === "undefined") return;
  const next = parseClerkLayoutId(id);
  try {
    window.localStorage.setItem(CLERK_LAYOUT_STORAGE_KEY, next);
  } catch {
    /* private mode */
  }
  window.dispatchEvent(
    new CustomEvent(CLERK_LAYOUT_CHANGED_EVENT, { detail: next }),
  );
}
