/**
 * Persist create-business step 1 so closing the landing modal does not orphan
 * the tenant and force a second onboard (duplicate slug / empty shop).
 */

const STORAGE_KEY = "palmart.pendingOnboard.v1";
/** Drop drafts older than this so abandoned shops don't linger forever in UI. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type PendingOnboardDraft = {
  tenantId: string;
  slug: string;
  name: string;
  countryCode: string;
  createdAt: string;
  /**
   * One-time owner claim from onboard (ADR 0069). The shop's first registration
   * must send it. Lives only as long as the draft.
   */
  ownerClaimToken?: string;
};

/** Fragment key that carries the owner claim to the shop's own host (never sent to servers). */
const CLAIM_FRAGMENT_KEY = "claim";

function isDraft(value: unknown): value is PendingOnboardDraft {
  if (!value || typeof value !== "object") {
    return false;
  }
  const row = value as Record<string, unknown>;
  return (
    typeof row.tenantId === "string" &&
    row.tenantId.trim().length > 0 &&
    typeof row.slug === "string" &&
    row.slug.trim().length > 0 &&
    typeof row.name === "string" &&
    typeof row.countryCode === "string" &&
    typeof row.createdAt === "string" &&
    (row.ownerClaimToken === undefined || typeof row.ownerClaimToken === "string")
  );
}

export function savePendingOnboardDraft(
  draft: Omit<PendingOnboardDraft, "createdAt"> & { createdAt?: string },
): void {
  if (typeof window === "undefined") {
    return;
  }
  const next: PendingOnboardDraft = {
    tenantId: draft.tenantId.trim(),
    slug: draft.slug.trim().toLowerCase(),
    name: draft.name.trim(),
    countryCode: draft.countryCode.trim().toUpperCase() || "KE",
    createdAt: draft.createdAt ?? new Date().toISOString(),
  };
  const claim = draft.ownerClaimToken?.trim();
  if (claim) {
    next.ownerClaimToken = claim;
  }
  if (!next.tenantId || !next.slug) {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* private mode / quota */
  }
}

export function readPendingOnboardDraft(): PendingOnboardDraft | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!isDraft(parsed)) {
      clearPendingOnboardDraft();
      return null;
    }
    const created = Date.parse(parsed.createdAt);
    if (
      Number.isFinite(created) &&
      Date.now() - created > MAX_AGE_MS
    ) {
      clearPendingOnboardDraft();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingOnboardDraft(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/** The saved owner claim, only when the draft is for this shop. */
export function ownerClaimTokenFor(
  tenantId: string | null | undefined,
): string | undefined {
  const id = tenantId?.trim();
  if (!id) {
    return undefined;
  }
  const draft = readPendingOnboardDraft();
  return draft && draft.tenantId === id ? draft.ownerClaimToken : undefined;
}

/**
 * Adds the owner claim to a URL's fragment so it reaches the shop's own host
 * (different origin, so localStorage does not carry it). Fragments are not sent
 * in requests or Referer headers.
 */
export function withOwnerClaimFragment(
  url: string,
  token: string | null | undefined,
): string {
  const claim = token?.trim();
  if (!claim) {
    return url;
  }
  const base = url.split("#")[0];
  return `${base}#${CLAIM_FRAGMENT_KEY}=${encodeURIComponent(claim)}`;
}

/**
 * Reads an owner claim from `#claim=…` and removes it from the address bar and
 * history. Returns null when there is none.
 */
export function takeOwnerClaimFromLocation(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  const hash = window.location.hash.replace(/^#/, "");
  if (!hash) {
    return null;
  }
  let claim: string | null = null;
  try {
    claim = new URLSearchParams(hash).get(CLAIM_FRAGMENT_KEY)?.trim() || null;
  } catch {
    claim = null;
  }
  if (!claim) {
    return null;
  }
  try {
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname + window.location.search,
    );
  } catch {
    /* ignore */
  }
  return claim;
}
