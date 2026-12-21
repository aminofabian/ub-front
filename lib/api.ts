"use client";

import { IS_DESKTOP } from "@/lib/runtime";
import {
  API_ROUTES,
  APP_ROUTES,
  DEFAULT_PAGE_QUERY,
  ERROR_CODES,
  getApiBaseUrl,
  apiUrl,
  PROBLEM_TITLES,
  PUBLIC_TENANT_ID,
  STORAGE_KEYS,
} from "@/lib/config";
import {
  beginExplicitSignOut,
  clearServerSessionCookies,
  finalizeClientSignOut,
  getSessionClaims,
  isExplicitSignOut,
  getSessionTenantHost,
  getSessionTenantId,
  getSessionTokens,
  applyAuthSessionPayload,
  hasAccessSession,
  signOutClientAndRedirectToLogin,
  subscribeToAuthBroadcasts,
} from "@/lib/auth";
import { withAuthRefreshLock } from "@/lib/cross-tab-lock";
import {
  effectiveSoftAuth,
  isPosSoftAuthActive,
  notifyPosSessionExpired,
} from "@/lib/pos-soft-auth";
import {
  getOrCreateTillDeviceId,
  TILL_DEVICE_HEADER,
} from "@/lib/till-device";
import { shareInflight } from "@/lib/share-inflight";
import { restoreClientSessionFromCookie } from "@/lib/restore-client-session";
import { beginSessionReconnect } from "@/lib/session-reconnect";
import {
  delay,
  isRefreshAlreadyRotatedProblem,
  isSessionIdleExpiredProblem,
  sessionAdvanceFingerprint,
  tryRecoverSessionBeforeSignOut,
  waitForSiblingTokenUpdate,
} from "@/lib/session-recovery";
import { nextIdempotencyKey } from "@/lib/idempotency-key";
import { extractPageContent, extractSpringPageMeta } from "@/lib/page-content";
import type {
  MobilePublishStatus,
  MyMobileConfigResponse,
} from "@/lib/public-mobile-config";
import { notifyBranchRequired } from "@/lib/branch-guidance";
import { notifyPosGuidance } from "@/lib/pos-guidance";
import {
  notifySetupRequired,
  parseSetupRequired,
  type SetupRequiredDetail,
} from "@/lib/setup-requirements";
import {
  cleanDispensingPayload,
  parseDispensingRequired,
  type DispensingRequiredDetail,
  type SaleDispensingPayload,
} from "@/lib/pharmacy-dispensing";
import {
  parseProblem,
  formatApiProblemMessage,
  getBranchGuidanceKind,
  getPosGuidanceKind,
  isBareRequestFailureMessage,
  isSessionRelatedProblem,
  isSubscriptionBlockedProblem,
  isTransientBackendStatus,
  shouldOmitHttpErrorToast,
} from "@/lib/problem";
import { notifySubscriptionBlocked } from "@/lib/subscription-events";
import { markApiSuccess, markApiTrouble } from "@/lib/connection-health";
import {
  isHostReachable,
  isRemoteDesktopClient,
  markHostAnswered,
  reportHostMiss,
} from "@/lib/host-reachability";
import { toast } from "sonner";
import {
  ApiUnreachableError,
  isOpsInfraMessage,
  recordOpsClientError,
  USER_API_UNREACHABLE_MESSAGE,
} from "@/lib/ops-client-log";
import {
  isHtmlLikeApiBody,
  isStaleClientFlagged,
  notifyStaleClient,
  StaleClientError,
} from "@/lib/stale-client";
import {
  DESKTOP_LICENSE_READ_ONLY_TYPE,
  isDesktopLicenseWriteBlocked,
} from "@/lib/desktop-license-gate";
import type { BranchReceiptSettings } from "@/lib/branch-receipt";
import { parseBranchReceipt } from "@/lib/branch-receipt";

type RequestMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

type RequestOptions = {
  method?: RequestMethod;
  body?: unknown;
  requiresAuth?: boolean;
  /** Overrides auto-generated Idempotency-Key for POST/PATCH (e.g. POS sale retries). */
  idempotencyKey?: string;
  /** When false, suppresses the automatic error toast (e.g. expected 409 conflicts). */
  toast?: boolean;
  /** Override client fetch abort timeout (default 25s). STK retries may need longer. */
  timeoutMs?: number;
  /**
   * High-frequency / best-effort calls (e.g. POS catalog search). Still attempts
   * token refresh on 401, but never hard-redirects to login on session failure —
   * the caller surfaces a soft error instead.
   */
  softAuth?: boolean;
  /** Abort in-flight request (e.g. superseded POS search). */
  signal?: AbortSignal;
};

/** Thrown for non-OK API responses; message includes validation field errors when present. */
export class ApiRequestError extends Error {
  readonly status: number;
  readonly payload: unknown;
  /** Session recovery owns the UX — callers must not toast this. */
  readonly authRecovery: boolean;

  constructor(
    message: string,
    status: number,
    payload: unknown,
    options?: { authRecovery?: boolean },
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.payload = payload;
    this.authRecovery = options?.authRecovery === true;
  }
}

export function isAuthRecoveryError(error: unknown): boolean {
  if (error instanceof ApiRequestError && error.authRecovery) {
    return true;
  }
  if (error instanceof Error && shouldOmitHttpErrorToast(error.message)) {
    return true;
  }
  return false;
}

/**
 * Depth counter for best-effort / dashboard loads that `.catch()` failures.
 * Without this, `request()` toasts a 500 before the caller's catch runs — the
 * sticky "Internal server error" toast on Business Hub after login.
 */
let suppressedHttpErrorToastDepth = 0;

/** Run `fn` without firing Sonner for HTTP failures (callers own the UX). */
export async function withSuppressedHttpErrorToasts<T>(
  fn: () => Promise<T>,
): Promise<T> {
  suppressedHttpErrorToastDepth += 1;
  try {
    return await fn();
  } finally {
    suppressedHttpErrorToastDepth = Math.max(
      0,
      suppressedHttpErrorToastDepth - 1,
    );
  }
}

function notifyHttpErrorToast(
  message: string,
  status?: number,
  payload?: unknown,
) {
  if (typeof window === "undefined" || !message.trim()) {
    return;
  }
  if (suppressedHttpErrorToastDepth > 0) {
    return;
  }
  if (shouldOmitHttpErrorToast(message, status, payload)) {
    return;
  }
  if (isStaleClientFlagged()) {
    return;
  }
  if (isOpsInfraMessage(message)) {
    recordOpsClientError({ message, kind: "api_config" });
    return;
  }
  /*
   * Transport-level failures — a gateway 502/504, a rate limit, or a body the
   * backend never wrote — tell the user nothing they can act on. This is the
   * "page sat idle overnight" case. Feed the ambient connection strip and log
   * it for ops instead of throwing a bare toast at someone who just walked
   * back to their screen.
   */
  if (
    (status != null && isTransientBackendStatus(status)) ||
    isBareRequestFailureMessage(message)
  ) {
    markApiTrouble();
    recordOpsClientError({
      message: status != null ? `${message} (HTTP ${status})` : message,
      kind: "api_unreachable",
    });
    return;
  }
  /*
   * Tagged "set this up first" problems (no branch, no open shift, unregistered till) open a
   * dialog that explains the thing and lets the person fix it on the spot. When no dialog host
   * is mounted on this screen we fall through to the older banner path below.
   */
  const setup = parseSetupRequired(payload);
  if (setup && notifySetupRequired(setup)) {
    return;
  }
  const branchKind = getBranchGuidanceKind(message);
  if (branchKind) {
    notifyBranchRequired(branchKind);
    return;
  }
  const posKind = getPosGuidanceKind(message);
  if (posKind) {
    notifyPosGuidance(posKind);
    return;
  }
  const lines = message.split("\n");
  const title = lines[0] ?? message;
  const description = lines.length > 1 ? lines.slice(1).join("\n") : undefined;
  toast.error(title, {
    duration: 12_000,
    description,
    classNames: {
      description: "whitespace-pre-wrap text-sm opacity-90",
    },
  });
}

function failRequest(
  status: number,
  payload: unknown,
  options?: { toast?: boolean },
): never {
  const raw = formatApiProblemMessage(payload);
  // No usable problem body on a transient status: say what actually happened
  // rather than leaking our placeholder copy into every caller's catch block.
  const message =
    isBareRequestFailureMessage(raw) && isTransientBackendStatus(status)
      ? USER_API_UNREACHABLE_MESSAGE
      : raw;
  const authRecovery = shouldOmitHttpErrorToast(message, status, payload);
  if (options?.toast !== false && !authRecovery) {
    notifyHttpErrorToast(message, status, payload);
  }
  throw new ApiRequestError(message, status, payload, { authRecovery });
}

function signOutClientForProblem(
  status: number,
  payload: unknown,
  options?: {
    requiresAuth?: boolean;
    softAuth?: boolean;
    /** Bypass POS soft-auth (dead account / locked user). */
    forceHard?: boolean;
  },
): boolean {
  if (!isSessionRelatedProblem(status, payload, options)) {
    return false;
  }
  if (options?.forceHard) {
    signOutClientAndRedirectToLogin("session-related API problem");
    return true;
  }
  if (effectiveSoftAuth(options?.softAuth)) {
    // Soft-auth / POS shell: keep the till open; UI shows a reauth dialog.
    notifyPosSessionExpired(formatApiProblemMessage(payload));
    return false;
  }
  beginSessionReconnect("session-related API problem");
  return true;
}

/** On 401: always attempt a token refresh first; only sign out when the
 * refresh token itself is rejected. Even "Session is no longer active"
 * (which means the DB session row was revoked — e.g. by refresh-token
 * replay detection) may be recoverable via the httpOnly refresh cookie.
 * We only skip the refresh for dead-account signals (user not found,
 * account locked, etc.) where a refresh CANNOT help.
 */
async function resolveUnauthorizedResponse(
  response: Response,
  execute: () => Promise<Response>,
  options?: { requiresAuth?: boolean; toast?: boolean; softAuth?: boolean },
): Promise<Response> {
  const payload = await readApiJson(response.clone());
  const problem = parseProblem(payload);

  // Definitive dead-account signals: the user record itself is gone / locked.
  // No refresh can recover from these — sign out immediately (even on POS).
  if (
    problem?.title === "User not found" ||
    problem?.title === "Account is not active" ||
    problem?.title === "Account is temporarily locked" ||
    problem?.title === "Invalid token claims"
  ) {
    signOutClientForProblem(response.status, payload, {
      requiresAuth: options?.requiresAuth,
      forceHard: true,
    });
    throw new ApiRequestError(
      formatApiProblemMessage(payload),
      response.status,
      payload,
      { authRecovery: true },
    );
  }

  // For everything else — expired tokens, "Session is no longer active",
  // generic auth failures — try a refresh. The httpOnly cookie (when enabled)
  // can mint a brand-new session even when the DB row was revoked.
  const soft = effectiveSoftAuth(options?.softAuth);
  const result = await refreshAccessToken();
  if (result.kind === "ok") {
    return execute();
  }
  if (result.kind === "rejected" && options?.requiresAuth !== false) {
    const recovered = await tryRecoverSessionBeforeSignOut(
      getSessionTokens()?.accessToken,
    );
    if (recovered) {
      return execute();
    }
    if (soft) {
      // Keep the cashier on the till; POS shell shows a reauth dialog.
      notifyPosSessionExpired(
        "Please sign in again to keep selling — your cart is saved on this device.",
      );
      failRequest(response.status, payload, { ...options, toast: false });
    }
    // Refresh was explicitly rejected by the backend (and restore could not
    // recover it) — the session is dead. Show the calm "session ended" screen
    // instead of error toasts; never bounce through login mid-form.
    beginSessionReconnect("401 after refresh rejected", { definitive: true });
    throw new ApiRequestError(
      formatApiProblemMessage(payload),
      response.status,
      payload,
      { authRecovery: true },
    );
  }
  /*
   * Network/server transient failure during refresh: do NOT sign out and do NOT
   * toast a session error — the backend may simply be unreachable. The caller
   * sees the original 401 and the next interaction retries refresh.
   */
  failRequest(response.status, payload, { ...options, toast: false });
}

type LoginResponse = {
  accessToken?: string;
  refreshToken?: string;
  session?: { exp?: number; businessId?: string; sub?: string };
  billing?: import("@/lib/auth").AuthBillingGate | null;
};

/** Send httpOnly refresh cookie on auth/session API calls. */
const AUTH_FETCH_CREDENTIALS: RequestCredentials = "include";

const CLIENT_FETCH_TIMEOUT_MS = 25_000;

/**
 * Max 401 → refresh → restore → retry cycles per logical request.
 * A dead refresh token with a still-present access cookie used to loop
 * forever (restore "succeeded" from the cookie, the retry 401'd again).
 */
const MAX_UNAUTHORIZED_RECOVERY_ATTEMPTS = 2;

/**
 * Transient-failure retries for reads.
 *
 * The first request after a long idle very often dies on a connection the
 * gateway already closed. Retrying once or twice with backoff turns that into
 * a non-event, which is the real fix for "Request failed" — not better copy.
 * Only safe methods retry: replaying a POST could double-charge a customer.
 */
const TRANSIENT_RETRY_ATTEMPTS = 3;
const TRANSIENT_RETRY_BASE_MS = 400;
const TRANSIENT_RETRY_MAX_MS = 4_000;

function transientRetryDelayMs(attempt: number): number {
  const backoff = Math.min(
    TRANSIENT_RETRY_MAX_MS,
    TRANSIENT_RETRY_BASE_MS * 2 ** attempt,
  );
  // Jitter keeps a screenful of widgets from retrying in lockstep.
  return backoff + Math.floor(Math.random() * 250);
}

/** Like {@link delay}, but wakes early when the caller aborts. */
function abortableDelay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

/**
 * Runs `execute`, retrying transient transport failures for safe methods.
 * Non-transient responses (and every unsafe method) return on the first try.
 */
async function executeWithTransientRetry(
  execute: () => Promise<Response>,
  method: RequestMethod,
  signal?: AbortSignal,
): Promise<Response> {
  const retryable = method === "GET";
  let lastUnreachable: unknown = null;

  for (let attempt = 0; attempt < TRANSIENT_RETRY_ATTEMPTS; attempt += 1) {
    if (attempt > 0) {
      await abortableDelay(transientRetryDelayMs(attempt - 1), signal);
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
    }
    try {
      const response = await execute();
      if (
        !retryable ||
        response.ok ||
        !isTransientBackendStatus(response.status) ||
        attempt === TRANSIENT_RETRY_ATTEMPTS - 1
      ) {
        return response;
      }
      markApiTrouble();
    } catch (error) {
      const isUnreachable = error instanceof ApiUnreachableError;
      if (!retryable || !isUnreachable || attempt === TRANSIENT_RETRY_ATTEMPTS - 1) {
        throw error;
      }
      markApiTrouble();
      lastUnreachable = error;
    }
  }

  throw lastUnreachable ?? new ApiUnreachableError(getNetworkErrorMessage());
}

function fetchWithClientTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number = CLIENT_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(
    () => controller.abort(),
    Math.max(1_000, timeoutMs),
  );
  const { signal: existingSignal, ...rest } = init;
  if (existingSignal) {
    if (existingSignal.aborted) {
      window.clearTimeout(timer);
      controller.abort();
    } else {
      existingSignal.addEventListener("abort", () => controller.abort(), {
        once: true,
      });
    }
  }
  return fetch(url, { ...rest, signal: controller.signal })
    .catch((error: unknown) => {
      if (error instanceof Error && error.name === "AbortError") {
        // Caller cancelled (e.g. superseded POS search) — preserve AbortError.
        if (existingSignal?.aborted) {
          throw error;
        }
        // Client timeout. Name it so `request()` can re-throw it as-is —
        // without this it is swallowed into the generic "can't reach the
        // server" network error even though the server is fine and working.
        const timeoutError = new Error(
          "Request timed out. Check your connection and try again.",
        );
        timeoutError.name = "ClientTimeoutError";
        throw timeoutError;
      }
      throw error;
    })
    .finally(() => {
      window.clearTimeout(timer);
    });
}

const PUBLIC_HOST_RESOLVE_PATH = "/api/v1/public/host/resolve";
const PUBLIC_HOST_ONBOARD_PATH = "/api/v1/public/host/onboard";
const PUBLIC_HOST_SELFSERVE_COUNTRIES_PATH =
  "/api/v1/public/host/selfserve-countries";
const PUBLIC_HOST_RESOLVE_BY_EMAIL_PATH =
  "/api/v1/public/host/resolve-by-email";
const PUBLIC_HOST_RESOLVE_BY_SHOP_PATH =
  "/api/v1/public/host/resolve-by-shop";

/**
 * Maps a storefront hostname (or full shop URL) to the tenant UUID via the public host resolve API.
 * No auth or tenant headers required.
 */
export async function fetchTenantIdForHost(
  host: string,
): Promise<string | null> {
  const h = host.trim();
  if (!h) {
    return null;
  }
  const url = `${apiUrl(PUBLIC_HOST_RESOLVE_PATH)}?host=${encodeURIComponent(h)}`;
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      return null;
    }
    const payload = (await response.json()) as { tenantId?: unknown };
    const id =
      typeof payload.tenantId === "string" ? payload.tenantId.trim() : "";
    return id.length > 0 ? id : null;
  } catch {
    return null;
  }
}

/**
 * Self-service business onboarding: creates a business for an unmapped host
 * so the visitor can proceed to login or signup.
 *
 * @param countryCode optional ISO country (defaults to KE on the server when omitted)
 * @returns full host-resolve response with tenantId, tenantName, slug, etc.
 */
export async function onboardBusiness(
  host: string,
  name: string,
  countryCode?: string,
  slug?: string,
): Promise<{
  tenantId: string;
  tenantName: string;
  slug: string;
  countryCode: string | null;
  /**
   * One-time proof that this browser created the shop (ADR 0069). The shop's first
   * registration (password or Google) must send it; keep it until then.
   */
  ownerClaimToken: string | null;
} | null> {
  const h = host.trim();
  const n = name.trim();
  if (!h || !n) {
    return null;
  }
  const code = countryCode?.trim().toUpperCase() ?? "";
  const handle = slug?.trim().toLowerCase() ?? "";
  const url = apiUrl(PUBLIC_HOST_ONBOARD_PATH);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: n,
        host: h,
        ...(code ? { countryCode: code } : {}),
        ...(handle ? { slug: handle } : {}),
      }),
    });
    if (!response.ok) {
      const problem = await response.json().catch(() => null);
      const detail =
        (problem as { detail?: string; title?: string } | null)?.detail ??
        (problem as { title?: string } | null)?.title ??
        `Could not create business (HTTP ${response.status}). The name may already be taken.`;
      throw new Error(detail);
    }
    const payload = (await response.json()) as {
      tenantId?: unknown;
      tenantName?: unknown;
      slug?: unknown;
      countryCode?: unknown;
      ownerClaimToken?: unknown;
    };
    const tenantId =
      typeof payload.tenantId === "string" ? payload.tenantId.trim() : "";
    if (!tenantId) {
      return null;
    }
    return {
      tenantId,
      tenantName:
        typeof payload.tenantName === "string" ? payload.tenantName.trim() : "",
      slug: typeof payload.slug === "string" ? payload.slug.trim() : "",
      countryCode:
        typeof payload.countryCode === "string"
          ? payload.countryCode.trim().toUpperCase()
          : null,
      ownerClaimToken:
        typeof payload.ownerClaimToken === "string" &&
        payload.ownerClaimToken.trim().length > 0
          ? payload.ownerClaimToken.trim()
          : null,
    };
  } catch (error) {
    if (error instanceof Error) {
      throw error;
    }
    return null;
  }
}

/**
 * Countries enabled for cloud self-serve onboarding (picker source of truth).
 */
export async function fetchSelfServeCountries(): Promise<
  import("@/lib/selfserve-countries").SelfServeCountry[]
> {
  const url = apiUrl(PUBLIC_HOST_SELFSERVE_COUNTRIES_PATH);
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      return [];
    }
    const payload = (await response.json()) as unknown;
    if (!Array.isArray(payload)) {
      return [];
    }
    const out: import("@/lib/selfserve-countries").SelfServeCountry[] = [];
    for (const row of payload) {
      if (!row || typeof row !== "object") continue;
      const o = row as Record<string, unknown>;
      const countryCode =
        typeof o.countryCode === "string"
          ? o.countryCode.trim().toUpperCase()
          : "";
      const label = typeof o.label === "string" ? o.label.trim() : "";
      const currency =
        typeof o.currency === "string" ? o.currency.trim().toUpperCase() : "";
      const timezone = typeof o.timezone === "string" ? o.timezone.trim() : "";
      const dialCode = typeof o.dialCode === "string" ? o.dialCode.trim() : "";
      if (!countryCode || !label || !currency || !timezone) continue;
      const localityPlaceholders = Array.isArray(o.localityPlaceholders)
        ? o.localityPlaceholders.filter(
            (v): v is string => typeof v === "string" && v.trim().length > 0,
          )
        : [];
      out.push({
        countryCode,
        label,
        currency,
        timezone,
        dialCode,
        localityPlaceholders,
        cashCreditOnly: o.cashCreditOnly === true,
        paymentHint:
          typeof o.paymentHint === "string" && o.paymentHint.trim().length > 0
            ? o.paymentHint.trim()
            : null,
      });
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Looks up a user's business by email so the frontend can redirect
 * visitors from the landing page to their correct tenant subdomain.
 */
export async function resolveBusinessByEmail(
  email: string,
): Promise<{ tenantId: string; tenantName: string; slug: string } | null> {
  const e = email.trim().toLowerCase();
  if (!e) return null;
  const url = `${apiUrl(PUBLIC_HOST_RESOLVE_BY_EMAIL_PATH)}?email=${encodeURIComponent(e)}`;
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      tenantId?: unknown;
      tenantName?: unknown;
      slug?: unknown;
    };
    const tenantId =
      typeof payload.tenantId === "string" ? payload.tenantId.trim() : "";
    if (!tenantId) return null;
    return {
      tenantId,
      tenantName:
        typeof payload.tenantName === "string" ? payload.tenantName.trim() : "",
      slug: typeof payload.slug === "string" ? payload.slug.trim() : "",
    };
  } catch {
    return null;
  }
}

/**
 * Looks up a shop by business name, slug, or host so the landing page can
 * send owners to their subdomain till login.
 */
export async function resolveBusinessByShopQuery(
  query: string,
): Promise<{ tenantId: string; tenantName: string; slug: string } | null> {
  const q = query.trim();
  if (!q) return null;
  const url = `${apiUrl(PUBLIC_HOST_RESOLVE_BY_SHOP_PATH)}?q=${encodeURIComponent(q)}`;
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      tenantId?: unknown;
      tenantName?: unknown;
      slug?: unknown;
    };
    const tenantId =
      typeof payload.tenantId === "string" ? payload.tenantId.trim() : "";
    const slug = typeof payload.slug === "string" ? payload.slug.trim() : "";
    if (!tenantId || !slug) return null;
    return {
      tenantId,
      tenantName:
        typeof payload.tenantName === "string" ? payload.tenantName.trim() : "",
      slug,
    };
  } catch {
    return null;
  }
}

export type PublicShopSearchResult = {
  slug: string;
  name: string;
  logoUrl?: string | null;
  primaryHost?: string | null;
};

/**
 * Apex sign-in destination with inferred door. `SUPPLIER_CLAIM` is a supplier
 * the platform knows (a shop stocks from them, or an invite minted a passport)
 * who has never opened a portal account — the pass sends them to claim it.
 */
export type SignInDoor =
  | "STAFF"
  | "SHOPPER"
  | "SUPPLIER"
  | "SUPPLIER_CLAIM"
  | "STAFF_UNVERIFIED"
  | "SHOPPER_UNVERIFIED";

export type PublicSignInDestination = {
  /** Present for shop hosts; omitted for platform supplier portal. */
  slug?: string;
  name: string;
  logoUrl?: string | null;
  primaryHost?: string | null;
  door: SignInDoor;
  /** Backend copy for what opening this pass asks for, when it knows. */
  hint?: string | null;
};

const PUBLIC_SIGN_IN_DESTINATIONS_PATH = "/api/v1/public/host/sign-in-destinations";

const SIGN_IN_DOORS: readonly SignInDoor[] = [
  "STAFF",
  "SHOPPER",
  "SUPPLIER",
  "SUPPLIER_CLAIM",
  "STAFF_UNVERIFIED",
  "SHOPPER_UNVERIFIED",
];

/** Shared by the email lookup and the phone lookup in `apex-identify`. */
export function parseSignInDestinations(payload: unknown): PublicSignInDestination[] {
  if (!Array.isArray(payload)) return [];
  const out: PublicSignInDestination[] = [];
  for (const row of payload) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const doorRaw = typeof r.door === "string" ? r.door.trim().toUpperCase() : "";
    const door = SIGN_IN_DOORS.find((value) => value === doorRaw);
    if (!door) continue;
    const name = typeof r.name === "string" ? r.name.trim() : "";
    if (!name) continue;
    const slug = typeof r.slug === "string" ? r.slug.trim() : "";
    const needsShop =
      door === "STAFF" ||
      door === "SHOPPER" ||
      door === "STAFF_UNVERIFIED" ||
      door === "SHOPPER_UNVERIFIED";
    if (needsShop && !slug) continue;
    out.push({
      slug: slug || undefined,
      name,
      logoUrl: typeof r.logoUrl === "string" ? r.logoUrl : null,
      primaryHost: typeof r.primaryHost === "string" ? r.primaryHost : null,
      door,
      hint: typeof r.hint === "string" && r.hint.trim() ? r.hint.trim() : null,
    });
  }
  return out;
}

/**
 * Lists every shop/portal tied to an email for the apex sign-in sheet.
 * Empty when unknown — does not throw.
 */
export async function fetchSignInDestinationsByEmail(
  email: string,
): Promise<PublicSignInDestination[]> {
  const e = email.trim().toLowerCase();
  if (!e || !e.includes("@")) return [];
  const url = `${apiUrl(PUBLIC_SIGN_IN_DESTINATIONS_PATH)}?email=${encodeURIComponent(e)}`;
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) return [];
    return parseSignInDestinations(await response.json());
  } catch {
    return [];
  }
}

/**
 * Phone peek without SMS: supplier portal doors only. Shopper/staff shops
 * still go through {@link fetchSignInDestinationsByPhone} after a code.
 */
export async function fetchSignInDestinationsByPhoneHint(
  phone: string,
): Promise<PublicSignInDestination[]> {
  const p = phone.trim();
  if (p.replace(/\D/g, "").length < 9) return [];
  const url = `${apiUrl(PUBLIC_SIGN_IN_DESTINATIONS_PATH)}?phone=${encodeURIComponent(p)}`;
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) return [];
    return parseSignInDestinations(await response.json());
  } catch {
    return [];
  }
}

const PUBLIC_SHOPS_SEARCH_PATH = "/api/v1/public/shops/search";

/**
 * Phase 4 apex "one door": public shop directory search (name, slug, or host).
 * Returns public directory rows only — never phone numbers or shopper data.
 */
export async function searchPublicShops(
  query: string,
): Promise<PublicShopSearchResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = `${apiUrl(PUBLIC_SHOPS_SEARCH_PATH)}?q=${encodeURIComponent(q)}`;
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return [];
    const payload = (await response.json()) as unknown;
    if (!Array.isArray(payload)) return [];
    return (payload as PublicShopSearchResult[]).filter(
      (row) =>
        row &&
        typeof row === "object" &&
        typeof row.slug === "string" &&
        row.slug.trim() !== "" &&
        typeof row.name === "string",
    );
  } catch {
    return [];
  }
}

export type RoleSummary = {
  id?: string;
  key?: string;
  name?: string;
};

export type MeResponse = {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  status: string;
  branchId?: string;
  role?: RoleSummary;
  permissions?: string[];
  /**
   * Department (item-type) IDs this user is restricted to. Currently only
   * enforced for the `grocery_clerk` role; an empty array means the user
   * has no department assignments yet (and as a grocery clerk would see no
   * items until an admin assigns at least one).
   */
  itemTypeIds?: string[];
  /** True when a till PIN is configured (value is never included in list/me). */
  hasPin?: boolean;
};

export type UserRecord = MeResponse;

export type RoleRecord = {
  id: string;
  key: string;
  name: string;
  /** The server's one-line account of the role. */
  description?: string | null;
  /** What the role may do; used to say which areas of work it touches. */
  permissionKeys?: string[] | null;
};

export type ItemSummaryRecord = {
  id: string;
  name: string;
  sku: string;
  barcode?: string;
  variantName?: string;
  variantOfItemId?: string;
  categoryId?: string | null;
  /** Display name for {@link categoryId} when provided by the list endpoint. */
  categoryName?: string | null;
  imageKey?: string | null;
  /** HTTPS URL for list thumbnails (from API: cover or first gallery image). */
  thumbnailUrl?: string | null;
  active?: boolean;
  /** When true, non-sellable parent that only groups option SKUs. Sellable/stocked bases with children (e.g. Eggs) are false. Omitted when listing with catalogScope SKUS_ONLY. */
  groupLabelOnly?: boolean;
  /** False for family/group parents and any SKU with sellable turned off. */
  isSellable?: boolean;
  /** True when sold by weight (kg/g/lb); fractional cart qty is allowed. */
  isWeighed?: boolean;
  /** True when below-cost sales are allowed (clearance / loss-leader). */
  isClearance?: boolean;
  /** Unit of measure from catalog list (each, kg, …). */
  unitType?: string;
  /** When true, item may appear in the public storefront catalog (Phase 15). */
  webPublished?: boolean;
  /**
   * On-hand at the branch when `branchId` was sent with the list request; otherwise omitted.
   * This is **in-store / branch stock** (sum of active inventory batches). Prefer this over
   * {@link ItemDetailRecord.currentStock} for any branch-scoped UI.
   * For package variants this is available whole packages.
   */
  stockQty?: number | string | null;
  /** When true, sells as a package and stock is held on the parent/base product. */
  packageVariant?: boolean;
  /** Base units per package sold (e.g. 30 eggs per tray). */
  packageUnitsPerSale?: number | string | null;
  /** Shelf word for one pack: carton, crate, tray, bunch. */
  packagingUnitName?: string | null;
  /** Parent on-hand in base units when branch stock was requested. */
  baseStockQty?: number | string | null;
  brand?: string | null;
  size?: string | null;
  /** Shelf / bundle price on the item record. */
  bundlePrice?: number | string | null;
  /** Reference buying / cost price on the item record. */
  buyingPrice?: number | string | null;
  /**
   * Effective shelf sell price for list UIs: open selling-price row when present,
   * otherwise {@link bundlePrice}. Matches price-cleanup “selling set” semantics.
   */
  sellingPrice?: number | string | null;
  /**
   * Live parent item name when this row is a variant. POS uses this so a parent
   * rename shows on till before every child `name` copy is patched.
   */
  parentName?: string | null;
  /** Optional shelf zone (aisle) on the product. */
  aisleId?: string | null;
  aisleCode?: string | null;
  aisleName?: string | null;
  /** Department / item type ID when provided by list/detail. */
  itemTypeId?: string | null;
};

/** Resolved HTTPS URL for catalog lists / quick sale (prefers {@link ItemSummaryRecord.thumbnailUrl}). */
export function itemListThumbnailUrl(row: ItemSummaryRecord): string | null {
  const thumb = row.thumbnailUrl?.trim();
  if (thumb) {
    return thumb;
  }
  const key = row.imageKey?.trim();
  if (key?.startsWith("http")) {
    return key;
  }
  return null;
}

export type ItemImageRecord = {
  id: string;
  s3Key?: string | null;
  secureUrl?: string | null;
  publicId?: string | null;
  provider?: string | null;
  width?: number | null;
  height?: number | null;
  sortOrder: number;
  contentType?: string | null;
  altText?: string | null;
  bytes?: number | null;
  format?: string | null;
  assetSignature?: string | null;
  predominantColorHex?: string | null;
  phash?: string | null;
  createdAt?: string;
};

export type ItemDetailRecord = ItemSummaryRecord & {
  description?: string;
  itemTypeId?: string;
  aisleId?: string | null;
  categoryId?: string;
  unitType?: string;
  isWeighed?: boolean;
  isSellable?: boolean;
  isStocked?: boolean;
  pluCode?: string | null;
  packageVariant?: boolean;
  packagingUnitName?: string | null;
  packagingUnitQty?: number | string | null;
  /**
   * Business-wide overall stock (`items.current_stock`) — all branches combined.
   * Do **not** use this as a stand-in for in-store qty; use {@link ItemSummaryRecord.stockQty}
   * when a `branchId` was requested.
   */
  currentStock?: number | string | null;
  bundleQty?: number | null;
  bundlePrice?: number | string | null;
  buyingPrice?: number | string | null;
  bundleName?: string | null;
  minStockLevel?: number | string | null;
  reorderLevel?: number | string | null;
  reorderQty?: number | string | null;
  imageKey?: string | null;
  images?: ItemImageRecord[];
  variants?: ItemSummaryRecord[];
  /** Purchase packaging shapes on the item (ADR 0036); unit purchase is the absence of a row. */
  packs?: ItemPackOptionRecord[];
};

export type ItemTypeRecord = {
  id: string;
  key: string;
  label: string;
  icon?: string;
  color?: string;
  sortOrder: number;
  active: boolean;
  isDefault: boolean;
  /** Markup on cost. 25 means the selling price is 125% of the buying price. Empty means no default. */
  defaultMarkupPct?: number | string | null;
};

export type CategorySupplierSummaryRecord = {
  supplierId: string;
  supplierName: string;
  sortOrder: number;
  primary?: boolean;
};

export type CategoryTaxSummaryRecord = {
  id: string;
  name: string;
  ratePercent: number | string;
  inclusive: boolean;
  /** KRA eTIMS tax code (A/B/C/D/E); null when unset. */
  etimsTaxCode?: string | null;
};

export type CategoryRecord = {
  id: string;
  name: string;
  slug: string;
  position: number;
  icon: string | null;
  parentId: string | null;
  active: boolean;
  description?: string | null;
  defaultMarkupPct?: number | string | null;
  defaultTaxRateId?: string | null;
  defaultTaxRate?: CategoryTaxSummaryRecord | null;
  imageKey: string | null;
  thumbnailUrl: string | null;
  linkedSuppliers: CategorySupplierSummaryRecord[];
};

export type CategoryTreeNodeRecord = {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  position: number;
  depth: number;
  active: boolean;
  thumbnailUrl: string | null;
  description: string;
  childCount: number;
  children: CategoryTreeNodeRecord[];
};

export type CategoryLinkedPriceRuleRecord = {
  ruleId: string;
  ruleName: string;
  precedence: number;
};

export type CreateCategoryPayload = {
  name: string;
  parentId?: string;
  icon?: string;
  position?: number;
  description?: string;
  defaultMarkupPct?: number | string;
  defaultTaxRateId?: string;
};

export type PatchCategoryPayload = {
  name?: string;
  slug?: string;
  parentId?: string;
  /** Clears parent (top-level category). Takes precedence over {@link parentId}. */
  root?: boolean;
  active?: boolean;
  position?: number;
  icon?: string;
  description?: string;
  clearDescription?: boolean;
  defaultMarkupPct?: number | string;
  clearDefaultMarkup?: boolean;
  defaultTaxRateId?: string;
  clearDefaultTaxRate?: boolean;
};

export type DeliveryAreaRecord = {
  id: string;
  name: string;
  active: boolean;
};

export type LandingHighlightRecord = {
  title?: string | null;
  note?: string | null;
  imageUrl?: string | null;
};

export type LandingContentRecord = {
  headline?: string | null;
  subheadline?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  hours?: string | null;
  address?: string | null;
  ctaLabel?: string | null;
  vitrineImageUrl?: string | null;
  storyImageUrl?: string | null;
  visitImageUrl?: string | null;
  storyTitle?: string | null;
  storyBody?: string | null;
  storyQuote?: string | null;
  carryTitle?: string | null;
  carryLead?: string | null;
  visitTitle?: string | null;
  holdAtCounterNote?: string | null;
  contactTitle?: string | null;
  contactBody?: string | null;
  secondaryCtaLabel?: string | null;
  navStoryLabel?: string | null;
  navCarryLabel?: string | null;
  navVisitLabel?: string | null;
  navContactLabel?: string | null;
  highlights?: LandingHighlightRecord[] | null;
  posterTagline?: string | null;
  posterEditionText?: string | null;
  posterSpineText?: string | null;
  posterBadgeLabel?: string | null;
  posterContactLead?: string | null;
  posterSecondaryImageUrl?: string | null;
  posterTone?: "paper" | "night" | string | null;
};

export type WhatsAppCheckoutSettingsRecord = {
  number?: string | null;
  mode?: "off" | "fallback" | "always" | string | null;
  greeting?: string | null;
  expiryMins?: number | null;
};

export type StorefrontSettingsRecord = {
  enabled: boolean;
  catalogBranchId?: string | null;
  label?: string | null;
  announcement?: string | null;
  featuredItemIds: string[];
  deliveryAreas?: DeliveryAreaRecord[];
  storeThemeId?: string | null;
  landingTemplateId?: string | null;
  landingContent?: LandingContentRecord | null;
  /** "Orders on WhatsApp" settings (all themes). */
  whatsappCheckout?: WhatsAppCheckoutSettingsRecord | null;
  /**
   * Opaque versioned merchant design overrides (see {@code StorefrontDesign}).
   * The theme is the starting point; this survives theme switches.
   */
  designJson?: string | null;
};

export type BrandingRecord = {
  displayName?: string | null;
  logoUrl?: string | null;
  logoDarkUrl?: string | null;
  faviconUrl?: string | null;
  appIconUrl?: string | null;
  primaryColor?: string | null;
  accentColor?: string | null;
  /** Custom SEO title override for the storefront */
  metaTitle?: string | null;
  /** Custom meta description for search-engine snippets */
  metaDescription?: string | null;
  /** Dedicated Open Graph image URL (overrides logo for social previews) */
  ogImage?: string | null;
  /** Comma-separated meta keywords */
  metaKeywords?: string | null;
  /** Hero banner image URLs for the storefront carousel */
  heroBannerUrls?: string[] | null;
  /** Header logo size vs theme default (0.5–2.5). `1` is unchanged. */
  logoScale?: number | null;
};

export type StocktakeSettingsRecord = {
  showSystemStockToStockManager?: boolean;
  /** How many unique yesterday-sold products to pick for daily audit (1–200). Default 25. */
  dailyAuditSampleSize?: number;
  /** Local wall-clock time when morning counting opens (HH:mm). */
  morningStartsAt?: string;
  /** Local wall-clock time when morning counting closes (HH:mm). */
  morningEndsAt?: string;
  /** Local wall-clock time when evening counting opens (HH:mm). */
  eveningStartsAt?: string;
  /** Local wall-clock time when evening counting closes (HH:mm). */
  eveningEndsAt?: string;
  /** @deprecated Legacy 3-time model; prefer eveningEndsAt. */
  countingEndsAt?: string;
};

export type StockLevelsSettingsRecord = {
  allowStockEditForStockManager?: boolean;
  /** Grocery counter Edit stock. Default on when absent. */
  allowStockEditForGroceryClerk?: boolean;
  /** Sell when on-hand is zero. Default on when absent. */
  allowNegativeStock?: boolean;
  /** Activity page for stock managers. Default on when absent. */
  allowActivityForStockManager?: boolean;
  /** Stock / restock pages for stock managers. Default on when absent. */
  allowStockPageForStockManager?: boolean;
  /** Grocery counter Spoils mode. Default on when absent. */
  allowSpoilsForGroceryClerk?: boolean;
  /** Cashier till Spoils slip. Default on when absent. */
  allowSpoilsForCashier?: boolean;
  /** Grocery Edit stock: set minimum / reorder. Default on when absent. */
  allowMinStockForGroceryClerk?: boolean;
  /** Grocery Edit stock: set order-up-to (par). Default on when absent. */
  allowParLevelForGroceryClerk?: boolean;
  /** Grocery supplier Order drawer. Default on when absent. */
  allowOrderPadForGroceryClerk?: boolean;
  /** Grocery Confirm (Path A) drawer. Default on when absent. */
  allowOrderConfirmForGroceryClerk?: boolean;
};

export type SuppliersAccessSettingsRecord = {
  allowSupplierWriteForStockManager?: boolean;
  allowSupplierWriteForCashier?: boolean;
  allowLinkProductsForStockManager?: boolean;
  allowLinkProductsForCashier?: boolean;
  /** Owner switch: cashiers may generate, review, download and share supplier orders. */
  allowSupplierOrderGenerationForCashier?: boolean;
};

export type ReceiveStockSettingsRecord = {
  allowReceiveForCashier?: boolean;
  allowReceiveForStockManager?: boolean;
  /** Grocery counter Stock in (Path B). Default on when absent. */
  allowReceiveForGroceryClerk?: boolean;
  /**
   * Mark arrived → unpack into stock on Confirm order.
   * Default off (one-step). When on, can still override per receipt.
   */
  twoStepDelivery?: boolean;
};

export type CreditTabsSettingsRecord = {
  allowCashierTabClearance?: boolean;
  requirePhoneVerificationForNewTabCustomers?: boolean;
  /** When true, Tab checkout can find customers by name (or phone). Default off. */
  allowCashierSearchCustomersByName?: boolean;
};

export type CheckoutSettingsRecord = {
  /** When true, the POS checkout drawer shows an optional add/select customer step on cash and M-Pesa sales. Default off. */
  captureCustomerForCashAndMpesa?: boolean;
  /** When true (default), cashiers can open the till's "Recent sales" panel. */
  allowCashierRecentSales?: boolean;
};

export type CatalogSettingsRecord = {
  /** When true (default), product names show exactly as entered on Products, Stock, and POS. */
  preserveProductNameCasing?: boolean;
};

export type InventorySettingsRecord = {
  stocktake?: StocktakeSettingsRecord;
  stockLevels?: StockLevelsSettingsRecord;
  suppliers?: SuppliersAccessSettingsRecord;
  receiveStock?: ReceiveStockSettingsRecord;
  creditTabs?: CreditTabsSettingsRecord;
  checkout?: CheckoutSettingsRecord;
  catalog?: CatalogSettingsRecord;
};

export type BusinessRecord = {
  id?: string;
  name: string;
  slug?: string;
  currency?: string;
  countryCode?: string;
  timezone?: string;
  active?: boolean;
  subscriptionTier?: string;
  storefront?: StorefrontSettingsRecord;
  inventory?: InventorySettingsRecord;
  hubAlerts?: {
    volume?: number;
  };
  featureFlags?: Record<string, boolean>;
  /** Who among till cashiers may record drawouts when the flag is on. */
  cashierDrawout?: {
    scope?: string;
    userIds?: string[];
  };
  profile?: {
    storeType?: string | null;
    storeTypes?: string[] | null;
  };
  onboarding?: {
    status?: string;
    step?: number;
    updatedAt?: string | null;
    completedAt?: string | null;
    dismissedAt?: string | null;
    answers?: Record<string, unknown> | null;
  };
  branding?: BrandingRecord;
  /**
   * Hostname of the active primary domain mapping, when one is set. The login
   * page prefers this for cross-origin handoff so a tenant lands on its chosen
   * primary host instead of the slug-derived `{slug}.{platform}` fallback.
   */
  primaryDomain?: string | null;
  /** Optional override of regional global-catalog resolution. */
  globalCatalogCode?: string | null;
  /** Highest receipt number already issued, if any. */
  lastReceiptNo?: number | null;
  /**
   * Configured floor for the next POS receipt number. Allocation uses
   * max((lastReceiptNo ?? 0) + 1, nextReceiptNo).
   */
  nextReceiptNo?: number | null;
};

export type BranchRecord = {
  id: string;
  businessId: string;
  name: string;
  address?: string;
  receipt?: BranchReceiptSettings;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
};

export type CreateBranchPayload = {
  name: string;
  address?: string;
  receipt?: BranchReceiptSettings;
};

export type PatchBranchPayload = {
  name?: string;
  address?: string;
  /** Omitted fields stay as they are. Empty strings clear text lines. */
  receipt?: Partial<BranchReceiptSettings>;
  active?: boolean;
};

function normalizeBranchRecord(raw: Record<string, unknown>): BranchRecord {
  return {
    id: String(raw.id ?? ""),
    businessId: String(raw.businessId ?? ""),
    name: String(raw.name ?? ""),
    address: typeof raw.address === "string" ? raw.address : undefined,
    receipt: parseBranchReceipt(raw.receipt),
    active: Boolean(raw.active),
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : undefined,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : undefined,
  };
}

export type UserListFilters = {
  status?: string;
  roleId?: string;
  branchId?: string;
};

export type StorefrontPatchPayload = {
  enabled?: boolean;
  catalogBranchId?: string | null;
  label?: string | null;
  announcement?: string | null;
  featuredItemIds?: string[] | null;
  deliveryAreas?: DeliveryAreaRecord[] | null;
  storeThemeId?: string | null;
  landingTemplateId?: string | null;
  landingContent?: LandingContentRecord | null;
  /** "Orders on WhatsApp" settings (all themes). */
  whatsappCheckout?: WhatsAppCheckoutSettingsRecord | null;
  designJson?: string | null;
};

/** AI-suggested storefront changes (server-validated; every field optional). */
export type StorefrontAiBrandKitSuggestion = {
  radius?: string | null;
  buttons?: string | null;
  density?: string | null;
  surface?: string | null;
};

export type StorefrontAiCopySuggestion = {
  tagline?: string | null;
  description?: string | null;
  announcement?: string | null;
  promoTitle?: string | null;
  promoSubtitle?: string | null;
  coupon?: string | null;
  ctaLabel?: string | null;
  heroHeadline?: string | null;
  heroSubheadline?: string | null;
  aboutHeading?: string | null;
  socialHeading?: string | null;
  contactHeading?: string | null;
};

export type StorefrontAiSuggestResponse = {
  requestId: string;
  summary: string | null;
  brandKit: StorefrontAiBrandKitSuggestion | null;
  copy: StorefrontAiCopySuggestion | null;
};

export async function suggestStorefrontDesign(
  prompt: string,
  designJson: string | null,
): Promise<StorefrontAiSuggestResponse> {
  return request<StorefrontAiSuggestResponse>("/api/v1/ai/storefront-design/suggest", {
    method: "POST",
    requiresAuth: true,
    body: { prompt, designJson: designJson ?? undefined },
  });
}

export type BrandingLogoVariant = {
  theme: "light" | "dark" | "favicon" | "appIcon" | "og";
  mimeType: string;
  imageBase64: string;
};

export type BrandingLogoGenerateResponse = {
  requestId: string;
  logos: BrandingLogoVariant[];
};

/** Generate one mark, then stamp dark ink, favicon, app icon, and share image. */
export async function generateBrandingLogo(body: {
  prompt?: string;
  shopName?: string;
  shopType?: string;
  primaryColor?: string;
  accentColor?: string;
}): Promise<BrandingLogoGenerateResponse> {
  return request<BrandingLogoGenerateResponse>(API_ROUTES.aiBrandingLogoGenerate, {
    method: "POST",
    requiresAuth: true,
    toast: false,
    timeoutMs: 300_000,
    body: {
      prompt: body.prompt?.trim() || undefined,
      shopName: body.shopName?.trim() || undefined,
      shopType: body.shopType?.trim() || undefined,
      primaryColor: body.primaryColor?.trim() || undefined,
      accentColor: body.accentColor?.trim() || undefined,
    },
  });
}

export type AiLogoQuotaRecord = {
  freeAllowance: number;
  freeUsed: number;
  freeRemaining: number;
  creditCost: number;
  purchasedCredits: number;
  nextGenerationIsFree: boolean;
  canGenerate: boolean;
  unitPriceKes: number | string;
  minPurchaseCredits: number;
  maxPurchaseCredits: number;
};

/** Free AI logo remaining and credit cost for the next kit. */
export async function fetchAiLogoQuota(): Promise<AiLogoQuotaRecord | null> {
  try {
    return await request<AiLogoQuotaRecord>(API_ROUTES.aiBrandingLogoQuota, {
      requiresAuth: true,
      toast: false,
    });
  } catch {
    return null;
  }
}

export type BrandingAppIconGenerateResponse = {
  requestId: string;
  mimeType: string;
  imageBase64: string;
};

/** Rebuild the saved shop logo as a home-screen / PWA icon. */
export async function generateBrandingAppIcon(body: {
  prompt?: string;
  shopName?: string;
  shopType?: string;
  primaryColor?: string;
  accentColor?: string;
}): Promise<BrandingAppIconGenerateResponse> {
  return request<BrandingAppIconGenerateResponse>(
    API_ROUTES.aiBrandingAppIconGenerate,
    {
      method: "POST",
      requiresAuth: true,
      toast: false,
      timeoutMs: 180_000,
      body: {
        prompt: body.prompt?.trim() || undefined,
        shopName: body.shopName?.trim() || undefined,
        shopType: body.shopType?.trim() || undefined,
        primaryColor: body.primaryColor?.trim() || undefined,
        accentColor: body.accentColor?.trim() || undefined,
      },
    },
  );
}

export type AiStatusRecord = {
  enabled: boolean;
  guideEnabled: boolean;
  brainEnabled: boolean;
  eyeEnabled: boolean;
  providerConfigured: boolean;
  primaryProvider: string;
  defaultLocale: string;
  imageGenerationAvailable?: boolean;
};

/** Whether the platform AI provider is switched on and has a key configured. */
export async function fetchAiStatus(): Promise<AiStatusRecord | null> {
  try {
    return await request<AiStatusRecord>(API_ROUTES.aiStatus, { requiresAuth: true });
  } catch {
    return null;
  }
}

/**
 * Transcribe a photographed handwritten purchase list. This only returns
 * written rows; the order page matches them to its supplier catalogue and no
 * purchase order is created here.
 */
export async function readPurchaseOrderSlip(body: {
  imageBase64: string;
  mimeType: string;
}): Promise<{
  lines: {
    rawText: string;
    writtenName: string;
    quantity: number | null;
    unit?: string | null;
    lineTotal?: number | null;
    confidence?: number | null;
    note?: string | null;
  }[];
  handwrittenTotal?: number | null;
  provider?: string | null;
  model?: string | null;
}> {
  return request("/api/v1/ai/purchase-order-slips/read", {
    method: "POST",
    requiresAuth: true,
    toast: false,
    timeoutMs: 180_000,
    body,
  });
}

export type StocktakePatchPayload = {
  showSystemStockToStockManager?: boolean;
  dailyAuditSampleSize?: number;
  morningStartsAt?: string;
  morningEndsAt?: string;
  eveningStartsAt?: string;
  eveningEndsAt?: string;
};

export type StockLevelsPatchPayload = {
  allowStockEditForStockManager?: boolean;
  allowStockEditForGroceryClerk?: boolean;
  allowNegativeStock?: boolean;
  allowActivityForStockManager?: boolean;
  allowStockPageForStockManager?: boolean;
  allowSpoilsForGroceryClerk?: boolean;
  allowSpoilsForCashier?: boolean;
  allowMinStockForGroceryClerk?: boolean;
  allowParLevelForGroceryClerk?: boolean;
  allowOrderPadForGroceryClerk?: boolean;
  allowOrderConfirmForGroceryClerk?: boolean;
};

export type SuppliersAccessPatchPayload = {
  allowSupplierWriteForStockManager?: boolean;
  allowSupplierWriteForCashier?: boolean;
  allowLinkProductsForStockManager?: boolean;
  allowLinkProductsForCashier?: boolean;
  allowSupplierOrderGenerationForCashier?: boolean;
};

export type ReceiveStockPatchPayload = {
  allowReceiveForCashier?: boolean;
  allowReceiveForStockManager?: boolean;
  allowReceiveForGroceryClerk?: boolean;
  twoStepDelivery?: boolean;
};

export type CreditTabsPatchPayload = {
  allowCashierTabClearance?: boolean;
  requirePhoneVerificationForNewTabCustomers?: boolean;
  allowCashierSearchCustomersByName?: boolean;
};

export type CheckoutPatchPayload = {
  captureCustomerForCashAndMpesa?: boolean;
  allowCashierRecentSales?: boolean;
};

export type CatalogPatchPayload = {
  preserveProductNameCasing?: boolean;
};

export type InventoryPatchPayload = {
  stocktake?: StocktakePatchPayload;
  stockLevels?: StockLevelsPatchPayload;
  suppliers?: SuppliersAccessPatchPayload;
  receiveStock?: ReceiveStockPatchPayload;
  creditTabs?: CreditTabsPatchPayload;
  checkout?: CheckoutPatchPayload;
  catalog?: CatalogPatchPayload;
};

export type PosDraftsFeatureFlagsPatch = {
  enabled?: boolean;
  uiVisible?: boolean;
  shadowWrites?: boolean;
  offlineMirror?: boolean;
  scanToCart?: boolean;
};

export type FeatureFlagsPatchPayload = {
  posDrafts?: PosDraftsFeatureFlagsPatch;
  butcherPosEnabled?: boolean;
  posCashierPriceEdit?: boolean;
  posCashierCreateProduct?: boolean;
  posCashierWeighedToggle?: boolean;
  posCashierAddPhoto?: boolean;
  posCashierOrderPad?: boolean;
  posCashierOrderConfirm?: boolean;
  /** Allow cashiers to record cash drawouts from an open till. */
  posCashierDrawout?: boolean;
  /** Show Clear sale on the till (default on when absent). */
  posCashierClearSale?: boolean;
  /** Clear voids every open till tab/draft at once (default off). */
  posCashierClearAllSales?: boolean;
  /** Cashiers may type an M-Pesa transaction code on the till (default off). */
  posCashierMpesaCode?: boolean;
  /** Which cashiers may draw out when the flag is on. */
  posCashierDrawoutAccess?: {
    scope?: "all" | "selected" | string;
    userIds?: string[];
  };
  /** Search-first hybrid POS catalog (list + chips). Absent / false = grid. */
  posCatalogHybrid?: boolean;
  shiftsPrefillOpeningFromLastClose?: boolean;
  /**
   * Turn shifts off: tills sell without anyone opening one (the server keeps a hidden
   * shift per till). Turning it back on closes those hidden shifts.
   */
  shiftsDisabled?: boolean;
  /** Supplier shops only: clerks take counter orders and the cashier is paid for them. */
  supplierCounterOrders?: boolean;
  /**
   * Email stock with buying and selling prices, and today's sales, when a shift
   * closes. Absent means on.
   */
  shiftsEmailCloseReports?: boolean;
  /**
   * Only registered tills may sell / PIN-unlock when the branch already has trusted tills.
   * Absent / false keeps selling open for any signed-in till worker (default).
   */
  tillRequireTrusted?: boolean;
  tillListen?: {
    checkout?: boolean;
    openCart?: boolean;
    mpesaSelected?: boolean;
    storefront?: boolean;
  };
  hubAlerts?: {
    beepOnSale?: boolean;
    beepOnSupply?: boolean;
  };
  /** Show the Kiosk opening screen while pages load (default on when absent). */
  uiOpeningLoader?: boolean;
  /** Paint the shop's name on the opening screen. Paying shops only. */
  uiOpeningLoaderNamed?: boolean;
};

export type PatchBusinessPayload = {
  name?: string;
  subscriptionTier?: string;
  active?: boolean;
  storefront?: StorefrontPatchPayload;
  inventory?: InventoryPatchPayload;
  featureFlags?: FeatureFlagsPatchPayload;
  hubAlerts?: {
    volume?: number;
  };
  globalCatalogCode?: string | null;
  /** Locked after onboarding completed/dismissed. */
  currency?: string;
  countryCode?: string;
  timezone?: string;
  /** Floor for the next POS receipt number (must be > last issued). */
  nextReceiptNo?: number;
};

export type BrandingPatchPayload = {
  displayName?: string | null;
  logoUrl?: string | null;
  logoPublicId?: string | null;
  logoDarkUrl?: string | null;
  logoDarkPublicId?: string | null;
  faviconUrl?: string | null;
  appIconUrl?: string | null;
  appIconPublicId?: string | null;
  primaryColor?: string | null;
  accentColor?: string | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
  ogImage?: string | null;
  ogImagePublicId?: string | null;
  metaKeywords?: string | null;
  heroBannerUrls?: string[] | null;
  logoScale?: number | null;
};

export type CreateUserPayload = {
  name: string;
  email: string;
  roleId: string;
  pin?: string;
  password?: string;
  status?: string;
  branchId?: string;
  phone?: string;
  /** Email the user a set-password link instead of providing a PIN/password. */
  sendInvite?: boolean;
  /** How their first month is paid once salaries unlock on the 25th. */
  joinPayMode?: JoinPayMode;
};

/** Branch id + name for the public PIN-login branch picker. */
export type LoginBranchOption = {
  id: string;
  name: string;
};

export type PatchUserPayload = {
  name?: string;
  phone?: string;
  branchId?: string;
  status?: string;
};

export type CreateItemPayload = {
  name: string;
  /** Omit or leave empty to let the server assign the next numeric SKU. */
  sku?: string;
  itemTypeId: string;
  barcode?: string;
  /** Scale PLU for variable-weight labels (typically 5 digits). */
  pluCode?: string;
  description?: string;
  categoryId?: string;
  /** Optional shelf zone (aisle). */
  aisleId?: string;
  brand?: string;
  size?: string;
  unitType?: string;
  isWeighed?: boolean;
  isSellable?: boolean;
  isStocked?: boolean;
  bundleQty?: number;
  bundlePrice?: number;
  buyingPrice?: number;
  bundleName?: string;
  minStockLevel?: number;
  reorderLevel?: number;
  reorderQty?: number;
  imageKey?: string;
};

export type SuggestedSkuResponse = {
  suggestedSku: string;
};

export type GenerateProductDescriptionPayload = {
  name: string;
  categoryName?: string;
  brand?: string;
  size?: string;
  unitType?: string;
  variantName?: string;
  sku?: string;
  barcode?: string;
};

export type GenerateProductDescriptionResponse = {
  description: string;
};

/** Body returned from POST /api/v1/items (201). */
export type ItemCreateResponse = {
  id: string;
  name: string;
  sku: string;
  active?: boolean;
};

export type CreateItemTypePayload = {
  key: string;
  label: string;
  icon?: string;
  color?: string;
  sortOrder?: number;
  isDefault?: boolean;
  defaultMarkupPct?: number | null;
};

export type AddItemSupplierLinkPayload = {
  supplierId: string;
  supplierSku?: string;
  defaultCostPrice?: number;
  /** Stock units per one packUnit from this supplier (e.g. 6 per pack). */
  packSize?: number;
  packUnit?: string;
  setPrimary?: boolean;
};

export type PatchItemPayload = {
  name?: string;
  sku?: string;
  barcode?: string;
  pluCode?: string;
  description?: string;
  active?: boolean;
  webPublished?: boolean;
  bundlePrice?: number;
  bundleQty?: number;
  buyingPrice?: number;
  bundleName?: string;
  imageKey?: string;
  categoryId?: string;
  minStockLevel?: number;
  reorderLevel?: number;
  reorderQty?: number;
  brand?: string;
  size?: string;
  variantName?: string;
  packageVariant?: boolean;
  packagingUnitName?: string | null;
  packagingUnitQty?: number | string | null;
  /** Move the SKU to a different department (item type). */
  itemTypeId?: string;
  /** Optional shelf zone (aisle); empty string clears. */
  aisleId?: string;
  /** Unit of measure (each, kg, g, lb, …). */
  unitType?: string;
  /** When true, sold by weight with fractional qty at the till. */
  isWeighed?: boolean;
  /** When true, below-cost sales skip Margin Guard approve/hard. */
  isClearance?: boolean;
  /** When true, this SKU keeps an on-hand quantity. */
  isStocked?: boolean;
};

/** Response from GET /api/v1/items/{id}/supplier-links */
export type ItemSupplierLinkRecord = {
  id: string;
  supplierId: string;
  supplierName: string;
  primary: boolean;
  supplierSku?: string | null;
  defaultCostPrice?: number | string | null;
  lastCostPrice?: number | string | null;
  /** Stock units per one {@link packUnit} from this supplier (e.g. 25 kg per crate). */
  packSize?: number | string | null;
  packUnit?: string | null;
  active: boolean;
  lastPurchaseAt?: string | null;
  version?: number;
  createdAt?: string;
  updatedAt?: string;
};

/** One purchasable pack shape offered on a supplier link (merged item defaults + link offers). */
export type ItemLinkPackOfferRecord = {
  id: string;
  label: string | null;
  packUnit: string;
  unitsPerPack: number;
  /** Price for ONE pack; null = ask. */
  unitPrice: number | null;
  /** Derived unitPrice / unitsPerPack for display; null when unitPrice is null. */
  eachPrice: number | null;
};

/** Response from GET /api/v1/suppliers/{id}/item-links */
export type SupplierItemLinkRecord = {
  id: string;
  itemId: string;
  itemName: string;
  sku: string;
  barcode?: string | null;
  /** HTTPS URL for till / list thumbnails when the catalog item has an image. */
  thumbnailUrl?: string | null;
  currentStock?: number | string | null;
  primary: boolean;
  supplierSku?: string | null;
  defaultCostPrice?: number | string | null;
  lastCostPrice?: number | string | null;
  /** Catalog item buying price when link cost fields are unset. */
  catalogBuyingPrice?: number | string | null;
  /** Catalog bundle/shelf price for draft retail prefill. */
  catalogShelfPrice?: number | string | null;
  reorderLevel?: number | string | null;
  packSize?: number | string | null;
  packUnit?: string | null;
  active: boolean;
  /** When set, this catalog row is a variant/pack of another product. */
  variantOfItemId?: string | null;
  /** Display name of the parent product when this row is a variant. */
  parentItemName?: string | null;
  /** Variant option label (e.g. Medium, Pink). */
  variantName?: string | null;
  packageVariant?: boolean;
  /** Base units in one of this SKU (30 for a tray). Optional: not every source sends it. */
  packageUnitsPerSale?: number | string | null;
  /** Catalog department (item type) of the linked item. */
  itemTypeId?: string | null;
  /** Merchandising category of the linked item. */
  categoryId?: string | null;
  /** Offered pack shapes for this link. */
  packs?: ItemLinkPackOfferRecord[];
  version?: number;
  createdAt?: string;
  updatedAt?: string;
};

export type CreateVariantPayload = {
  /** Omit or leave empty to let the server assign the next numeric SKU. */
  sku?: string;
  variantName: string;
  name?: string;
  barcode?: string;
  description?: string;
  categoryId?: string;
  aisleId?: string;
  unitType?: string;
  isWeighed?: boolean;
  isSellable?: boolean;
  isStocked?: boolean;
  packageVariant?: boolean;
  packagingUnitName?: string;
  packagingUnitQty?: number;
  bundleQty?: number;
  bundlePrice?: number;
  buyingPrice?: number;
  bundleName?: string;
  minStockLevel?: number;
  reorderLevel?: number;
  reorderQty?: number;
  imageKey?: string;
  brand?: string;
  size?: string;
};

export type InventoryMutationResponseRecord = {
  journalEntryId?: string | null;
  stockMovementId?: string | null;
  inventoryBatchId?: string | null;
};

const IDEMPOTENCY_METHODS: RequestMethod[] = ["POST", "PATCH"];

function defaultTenantIdReader(): string | null {
  const stored = getSessionTenantId()?.trim();
  if (stored) {
    return stored;
  }
  if (PUBLIC_TENANT_ID.length > 0) {
    return PUBLIC_TENANT_ID;
  }
  return null;
}

export function buildRequestHeaders(
  requiresAuth: boolean,
  accessToken?: string,
  method: RequestMethod = "GET",
  idempotencyKeyFactory: () => string = nextIdempotencyKey,
  tenantHostReader: () => string | null = () => getSessionTenantHost(),
  tenantIdReader: () => string | null = defaultTenantIdReader,
): HeadersInit {
  const headers: HeadersInit = {
    "Content-Type": "application/json",
  };

  if (requiresAuth && accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  if (IDEMPOTENCY_METHODS.includes(method)) {
    headers["Idempotency-Key"] = idempotencyKeyFactory();
  }

  const tenantHost = tenantHostReader();
  if (tenantHost) {
    headers["X-Tenant-Host"] = tenantHost;
  }

  const tenantId = tenantIdReader();
  if (tenantId) {
    headers["X-Tenant-Id"] = tenantId;
  }

  // Always mint/send till device id so shifts and sales bind to this register.
  if (typeof window !== "undefined") {
    const tillId = getOrCreateTillDeviceId();
    if (tillId) {
      headers[TILL_DEVICE_HEADER] = tillId;
    }
  }

  if (
    process.env.NODE_ENV === "development" &&
    typeof window !== "undefined" &&
    (headers as Record<string, unknown>)["X-Tenant-Id"]
  ) {
    console.debug(
      "[buildRequestHeaders] X-Tenant-Host=",
      (headers as Record<string, unknown>)["X-Tenant-Host"],
      "X-Tenant-Id=",
      (headers as Record<string, unknown>)["X-Tenant-Id"],
    );
  }

  return headers;
}

export function shouldAttemptRefresh(
  problem?: { code?: string; title?: string } | null,
): boolean {
  if (problem?.code === ERROR_CODES.tokenExpired) return true;
  if (problem?.title === PROBLEM_TITLES.invalidOrExpiredAccessToken)
    return true;
  return false;
}

function getNetworkErrorMessage(): string {
  const via =
    getApiBaseUrl().length > 0
      ? getApiBaseUrl()
      : "this app’s origin (configure BACKEND_ORIGIN for the Next.js proxy)";
  return `Cannot reach API at ${via}. Start the backend, set BACKEND_ORIGIN on Next.js, or set NEXT_PUBLIC_API_BROWSER_DIRECT=true with NEXT_PUBLIC_API_BASE_URL for direct (CORS) API calls.`;
}

function throwUnreachable(path?: string): never {
  const detail = getNetworkErrorMessage();
  markApiTrouble();
  recordOpsClientError({
    message: detail,
    kind: "api_unreachable",
    path,
  });
  throw new ApiUnreachableError(detail);
}

async function readApiJson(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type");
  const text = await response.text();
  if (isHtmlLikeApiBody(contentType, text)) {
    notifyStaleClient();
    throw new StaleClientError();
  }
  if (!text.trim()) {
    return {};
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    if (isHtmlLikeApiBody(contentType, text) || text.trim().startsWith("<")) {
      notifyStaleClient();
      throw new StaleClientError();
    }
    return {};
  }
}

/**
 * Granular outcome of a refresh attempt.
 *
 * - `ok`: a fresh access+refresh pair is now in storage (either we minted it
 *   ourselves or another tab beat us to it and we adopted its result).
 * - `rejected`: the backend rejected the refresh token with a 4xx that means
 *   the session is unrecoverable (revoked, expired, malformed). Caller should
 *   sign the user out.
 * - `network`: a transient failure (network down, 5xx, backend hiccup). Caller
 *   must NOT sign the user out - the session is still valid and the next
 *   attempt should work.
 */
export type RefreshOutcome =
  | { kind: "ok" }
  | {
      kind: "rejected";
      /** Idle / known-dead session — do not retry before logout. */
      definitive?: boolean;
    }
  | { kind: "network" };

/*
 * Single-flight refresh (per tab) + cross-tab Web Lock.
 *
 * Every callsite that wants to refresh (API 401 handler, scheduled timer,
 * activity-triggered refresh, WS reauth) goes through refreshAccessToken().
 * If a refresh is already in flight in THIS tab, callers share one promise.
 *
 * Across tabs, {@link withAuthRefreshLock} serializes the actual POST so two
 * tills / dashboard+cashier tabs cannot rotate the same refresh cookie at once
 * (which would trip RFC 6819 reuse detection outside the backend grace window).
 *
 * After waiting for the lock, we adopt sibling tokens if storage already moved
 * forward — then skip a redundant refresh.
 */
let inFlightRefresh: Promise<RefreshOutcome> | null = null;

export async function refreshAccessToken(): Promise<RefreshOutcome> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }
  inFlightRefresh = (async (): Promise<RefreshOutcome> => {
    const baseline = sessionAdvanceFingerprint(
      getSessionTokens()?.accessToken,
      getSessionClaims()?.exp,
    );
    return withAuthRefreshLock(async (): Promise<RefreshOutcome> => {
      const current = sessionAdvanceFingerprint(
        getSessionTokens()?.accessToken,
        getSessionClaims()?.exp,
      );
      if (baseline && current && current !== baseline) {
        // Sibling tab refreshed while we waited for the lock (JWT or Gap G3 claims).
        return { kind: "ok" };
      }
      return performRefreshOnce();
    });
  })().finally(() => {
    inFlightRefresh = null;
  });
  return inFlightRefresh;
}

async function postRefreshRequest(): Promise<Response> {
  /*
   * Always prefer the httpOnly refresh cookie (credentials: include). Sending a
   * stale refreshToken from localStorage can trip RFC 6819 reuse detection when
   * the cookie already holds the rotated successor token.
   */
  return fetch(apiUrl(API_ROUTES.refresh), {
    method: "POST",
    credentials: AUTH_FETCH_CREDENTIALS,
    headers: buildRequestHeaders(false, undefined, "POST"),
    body: JSON.stringify({}),
  });
}

async function applyRefreshResponse(response: Response): Promise<RefreshOutcome> {
  if (isExplicitSignOut()) {
    await clearServerSessionCookies();
    return { kind: "rejected", definitive: true };
  }
  let payload: LoginResponse;
  try {
    payload = (await readApiJson(response)) as LoginResponse;
  } catch (error) {
    if (error instanceof StaleClientError) {
      throw error;
    }
    return { kind: "network" };
  }
  if (!applyAuthSessionPayload(payload)) {
    return { kind: "rejected" };
  }

  return { kind: "ok" };
}

async function performRefreshOnce(): Promise<RefreshOutcome> {
  if (isExplicitSignOut()) {
    await clearServerSessionCookies();
    return { kind: "rejected", definitive: true };
  }
  const baselineAccessToken = getSessionTokens()?.accessToken;
  const baselineClaimsExp = getSessionClaims()?.exp;
  const baseline = sessionAdvanceFingerprint(
    baselineAccessToken,
    baselineClaimsExp,
  );

  let response: Response;
  try {
    response = await postRefreshRequest();
  } catch {
    return { kind: "network" };
  }

  if (
    response.status >= 500 ||
    response.status === 408 ||
    response.status === 429
  ) {
    return { kind: "network" };
  }

  if (response.ok) {
    if (isExplicitSignOut()) {
      await clearServerSessionCookies();
      return { kind: "rejected", definitive: true };
    }
    return applyRefreshResponse(response);
  }

  const payload = await response.clone().json().catch(() => ({}));

  const adoptSiblingSession = (): RefreshOutcome | null => {
    const current = sessionAdvanceFingerprint(
      getSessionTokens()?.accessToken,
      getSessionClaims()?.exp,
    );
    if (baseline && current && current !== baseline) {
      return { kind: "ok" };
    }
    // Gap G3: we started with nothing in memory; sibling already restored claims.
    if (!baseline && hasAccessSession()) {
      return { kind: "ok" };
    }
    return null;
  };

  const adopted = adoptSiblingSession();
  if (adopted) {
    return adopted;
  }

  if (response.status === 401) {
    if (isSessionIdleExpiredProblem(payload)) {
      return { kind: "rejected", definitive: true };
    }

    if (isRefreshAlreadyRotatedProblem(payload)) {
      // Sibling (or this tab's restore) likely holds the successor — wait longer
      // than the default so BroadcastChannel / storage can land before we retry.
      if (
        await waitForSiblingTokenUpdate(
          baselineAccessToken,
          1_500,
          baselineClaimsExp,
        )
      ) {
        return { kind: "ok" };
      }
      await delay(150);
      try {
        const retry = await postRefreshRequest();
        if (retry.ok) {
          return applyRefreshResponse(retry);
        }
      } catch {
        return { kind: "network" };
      }
    }

    if (
      await waitForSiblingTokenUpdate(
        baselineAccessToken,
        1_200,
        baselineClaimsExp,
      )
    ) {
      return { kind: "ok" };
    }
    // Force network restore: Gap G3 claims in memory must not short-circuit
    // when ub.access was cleared by a sibling refresh rotation.
    if (await restoreClientSessionFromCookie({ force: true })) {
      if (hasAccessSession()) {
        return { kind: "ok" };
      }
    }

    await delay(200);
    try {
      const retry = await postRefreshRequest();
      if (retry.ok) {
        return applyRefreshResponse(retry);
      }
    } catch {
      return { kind: "network" };
    }

    // Only a definitive 401 after recovery means the refresh token is dead.
    return { kind: "rejected" };
  }

  /*
   * Non-401 failures (tenant context missing, host mismatch, misconfig) are
   * not proof the refresh cookie is revoked. Treat as transient so background
   * refresh / POS search cannot hard-logout the cashier.
   */
  return { kind: "network" };
}

/*
 * Cross-tab broadcast subscription.
 *
 * If another tab refreshes the session, mark any in-flight refresh as a
 * success (we have fresh tokens in storage already) and let our pending
 * 401 retry pick them up. If another tab signs out, we sign out too so the
 * user does not see stale data in this tab.
 */
if (typeof window !== "undefined") {
  subscribeToAuthBroadcasts((msg) => {
    if (msg.type === "logout") {
      if (msg.explicit) {
        beginExplicitSignOut();
      }
      signOutClientAndRedirectToLogin("cross-tab logout broadcast");
    }
  });
}

/**
 * Backwards-compatible boolean wrapper around {@link refreshAccessToken}.
 * Returns true when the session is usable (new tokens were minted or adopted
 * from a sibling tab) and false when the session is unrecoverable.
 *
 * Callers that need to differentiate network failures from refresh rejection
 * should use {@link refreshAccessToken} directly.
 */
export async function tryRefreshToken(): Promise<boolean> {
  const outcome = await refreshAccessToken();
  return outcome.kind === "ok";
}

function parseList<T>(payload: unknown): T[] {
  return extractPageContent<T>(payload);
}

async function request<T>(
  path: string,
  {
    method = "GET",
    body,
    requiresAuth = true,
    idempotencyKey: explicitIdempotencyKey,
    toast: suppressToast,
    timeoutMs,
    softAuth = false,
    signal,
  }: RequestOptions = {},
): Promise<T> {
  if (isDesktopLicenseWriteBlocked(method, path)) {
    const payload = {
      type: DESKTOP_LICENSE_READ_ONLY_TYPE,
      title: "License read-only",
      status: 423,
      detail:
        "Your trial or license has ended. Open Desktop & LAN settings to renew.",
    };
    if (suppressToast !== false) {
      notifyHttpErrorToast(formatApiProblemMessage(payload));
    }
    throw new ApiRequestError(formatApiProblemMessage(payload), 423, payload);
  }

  const execute = async () => {
    if (signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    let session = requiresAuth ? getSessionTokens() : null;
    if (requiresAuth && !session?.accessToken && !hasAccessSession()) {
      await restoreClientSessionFromCookie();
      session = getSessionTokens();
    }
    if (requiresAuth && !session?.accessToken && !hasAccessSession()) {
      const refresh = await refreshAccessToken();
      if (refresh.kind === "ok") {
        session = getSessionTokens();
      }
    }
    const headersInit = buildRequestHeaders(
      requiresAuth,
      session?.accessToken,
      method,
    );
    const headers = new Headers(headersInit);
    if (!requiresAuth) {
      headers.delete("Authorization");
    }
    const idem = explicitIdempotencyKey?.trim();
    if (idem && IDEMPOTENCY_METHODS.includes(method)) {
      headers.set("Idempotency-Key", idem);
    }
    try {
      return await fetchWithClientTimeout(
        apiUrl(path),
        {
          method,
          headers,
          credentials: AUTH_FETCH_CREDENTIALS,
          body: body ? JSON.stringify(body) : undefined,
          signal,
        },
        timeoutMs ?? CLIENT_FETCH_TIMEOUT_MS,
      );
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === "AbortError" || error.name === "ClientTimeoutError")
      ) {
        throw error;
      }
      throwUnreachable(path);
    }
  };

  // Opt-in softAuth OR any mounted POS shell (cashier / butcher / grocery).
  const soft = softAuth || isPosSoftAuthActive();

  let response = await executeWithTransientRetry(execute, method, signal);
  // Bound the 401 recovery cycle. When the refresh token is dead but the
  // access cookie is still present, restore keeps "succeeding" from the cookie
  // while every retry 401s again — an unbounded loop every few seconds.
  // After the cap the request fails normally and the recovery UI takes over.
  for (
    let recoveryAttempt = 0;
    requiresAuth &&
    response.status === 401 &&
    recoveryAttempt < MAX_UNAUTHORIZED_RECOVERY_ATTEMPTS;
    recoveryAttempt += 1
  ) {
    if (signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    response = await resolveUnauthorizedResponse(response, execute, {
      requiresAuth,
      toast: suppressToast,
      softAuth: soft,
    });
  }

  if (!response.ok) {
    const payload = await readApiJson(response);
    if (
      signOutClientForProblem(response.status, payload, {
        requiresAuth,
        softAuth: soft,
      })
    ) {
      throw new ApiRequestError(
        formatApiProblemMessage(payload),
        response.status,
        payload,
        { authRecovery: true },
      );
    }
    // 401s that reach here are auth signals (e.g. refresh-already-rotated);
    // they are recovered silently, never toasted as "request failed".
    if (isSubscriptionBlockedProblem(response.status, payload)) {
      notifySubscriptionBlocked();
    }
    failRequest(response.status, payload, {
      toast: response.status === 401 ? false : suppressToast,
    });
  }

  // A completed round-trip clears any connection strip we were showing.
  markApiSuccess();

  if (response.status === 204) {
    return {} as T;
  }

  return (await readApiJson(response)) as T;
}

/** Authenticated JSON API helper (for focused client modules). */
export const apiRequest = request;

/** POSTs one file as the `file` part of a multipart form and reads the JSON that comes back. */
export async function apiUploadFile<T>(path: string, file: File): Promise<T> {
  const form = new FormData();
  form.append("file", file);
  return requestMultipartJson<T>(path, form);
}

async function requestMultipartJson<T>(
  path: string,
  form: FormData,
): Promise<T> {
  const soft = isPosSoftAuthActive();
  const execute = async () => {
    const session = getSessionTokens();
    const headersInit = buildRequestHeaders(true, session?.accessToken, "POST");
    const headers = new Headers(headersInit);
    headers.delete("Content-Type");
    try {
      return await fetch(apiUrl(path), {
        method: "POST",
        headers,
        credentials: AUTH_FETCH_CREDENTIALS,
        body: form,
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === "AbortError" || error.name === "ClientTimeoutError")
      ) {
        throw error;
      }
      throwUnreachable(path);
    }
  };

  let response = await execute();
  if (response.status === 401) {
    response = await resolveUnauthorizedResponse(response, execute, {
      softAuth: soft,
    });
  }

  if (!response.ok) {
    const payload = await readApiJson(response);
    if (signOutClientForProblem(response.status, payload, { softAuth: soft })) {
      throw new ApiRequestError(
        formatApiProblemMessage(payload),
        response.status,
        payload,
        { authRecovery: true },
      );
    }
    // Auth 401s are recovered silently — never toast them.
    failRequest(response.status, payload, {
      toast: response.status === 401 ? false : undefined,
    });
  }

  return (await readApiJson(response)) as T;
}

export type CsvImportLineErrorRecord = { line: number; message: string };

export type JsonImportResponse = {
  dryRun: boolean;
  rowsParsed: number;
  errors: CsvImportLineErrorRecord[];
  rowsCommitted: number | null;
  /** Non-blocking per-row / file-level notices (e.g. supplier not found). */
  warnings?: CsvImportLineErrorRecord[];
};

/** @deprecated Use JsonImportResponse; kept for callers that still reference the old name. */
export type LegacyProductImportResponse = JsonImportResponse;

function isJsonImportPayload(v: unknown): v is JsonImportResponse {
  if (typeof v !== "object" || v === null) {
    return false;
  }
  const o = v as Record<string, unknown>;
  return typeof o.rowsParsed === "number" && Array.isArray(o.errors);
}

async function postIntegrationsJsonImport(
  relativePath: string,
  file: File,
  dryRun: boolean,
  extraFields?: Record<string, string | undefined>,
): Promise<JsonImportResponse> {
  const form = new FormData();
  form.append("file", file);
  form.append("dryRun", String(dryRun));
  if (extraFields) {
    for (const [k, v] of Object.entries(extraFields)) {
      if (v != null && String(v).trim() !== "") {
        form.append(k, String(v).trim());
      }
    }
  }

  const soft = isPosSoftAuthActive();
  const execute = async () => {
    const session = getSessionTokens();
    const headersInit = buildRequestHeaders(true, session?.accessToken, "POST");
    const headers = new Headers(headersInit);
    headers.delete("Content-Type");
    return fetch(apiUrl(`/api/v1/integrations/imports/${relativePath}`), {
      method: "POST",
      headers,
      credentials: AUTH_FETCH_CREDENTIALS,
      body: form,
    });
  };

  let response = await execute();
  if (response.status === 401) {
    response = await resolveUnauthorizedResponse(response, execute, {
      softAuth: soft,
    });
  }

  const payload: unknown = await response.json().catch(() => null);
  if (isJsonImportPayload(payload)) {
    return payload;
  }
  if (!response.ok) {
    if (signOutClientForProblem(response.status, payload ?? {}, { softAuth: soft })) {
      throw new ApiRequestError(
        formatApiProblemMessage(payload),
        response.status,
        payload,
        { authRecovery: true },
      );
    }
    // Auth 401s are recovered silently — never toast them.
    failRequest(response.status, payload ?? {}, {
      toast: response.status === 401 ? false : undefined,
    });
  }
  throw new ApiRequestError(
    "Unexpected response from import endpoint",
    response.status,
    payload,
  );
}

/**
 * Multipart JSON product import (legacy export schema). Returns validation errors in the body even on HTTP 400.
 */
export async function postLegacyProductJsonImport(
  file: File,
  opts: { dryRun: boolean; branchId?: string },
): Promise<JsonImportResponse> {
  return postIntegrationsJsonImport("legacy-products", file, opts.dryRun, {
    branchId: opts.branchId?.trim() || undefined,
  });
}

/**
 * Multipart JSON supplier import (legacy export). Same response shape as {@link postLegacyProductJsonImport}.
 */
export async function postLegacySupplierJsonImport(
  file: File,
  opts: { dryRun: boolean },
): Promise<JsonImportResponse> {
  return postIntegrationsJsonImport("legacy-suppliers", file, opts.dryRun);
}

/**
 * Legacy buying prices: `item_id`, nullable `supplier_id`, `price`, `effective_from`, optional `notes`.
 * Export fields `id`, `set_by`, `created_at` are ignored (setter = signed-in user).
 */
export async function postLegacyBuyingPriceJsonImport(
  file: File,
  opts: { dryRun: boolean },
): Promise<JsonImportResponse> {
  return postIntegrationsJsonImport("legacy-buying-prices", file, opts.dryRun);
}

/** Legacy selling price rows: `item_id`, `price`, `effective_from`, optional `branch_id`. */
export async function postLegacySellingPriceJsonImport(
  file: File,
  opts: { dryRun: boolean },
): Promise<JsonImportResponse> {
  return postIntegrationsJsonImport("legacy-selling-prices", file, opts.dryRun);
}

/**
 * Download a pre-mapped CSV import template (items, suppliers, or opening
 * stock). Backend: {@code GET /api/v1/integrations/imports/templates/{kind}}.
 */
export async function fetchCsvImportTemplate(
  kind: "items" | "suppliers" | "opening-stock",
): Promise<Blob> {
  return requestBinary(`/api/v1/integrations/imports/templates/${kind}`);
}

/**
 * Download current business data as CSV using the same columns as the import
 * templates. Backend: {@code GET /api/v1/integrations/imports/exports/{kind}}.
 */
export async function fetchCsvExport(
  kind: "items" | "suppliers" | "opening-stock",
): Promise<Blob> {
  return requestBinary(`/api/v1/integrations/imports/exports/${kind}`);
}

export type ReportExportFormat = "xlsx" | "csv" | "pdf";

type ReportExportJob = {
  id: string;
  status: string;
  reportKey: string;
  format: string;
  downloadUrl: string | null;
  expiresAt: string | null;
  errorMessage: string | null;
};

export type ReportKey =
  | "sales_by_category"
  | "supplier_spend"
  | "inventory_valuation";

export type ReportExportInput = {
  from: string;
  to: string;
  format: ReportExportFormat;
  categoryId?: string;
  branchId?: string;
  itemTypeId?: string;
};

/**
 * Create a report export job, then fetch the finished file as a Blob. The backend
 * processes the job synchronously, so the created job comes back `completed` with a
 * tokened, short-lived download URL. Returns the blob plus a human filename.
 *
 * Backend: POST /api/v1/reports/exports -> GET {downloadUrl} (perm reports.export).
 */
export async function downloadReport(
  reportKey: ReportKey,
  input: ReportExportInput,
): Promise<{ blob: Blob; filename: string }> {
  // Idempotency key avoids crypto.randomUUID so downloads work on iPadOS 15 /
  // Safari 15 tills; each explicit click is a fresh export.
  const idempotencyKey = `${reportKey}-${input.format}-${input.from}-${input.to}-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2)}`;
  const job = await request<ReportExportJob>("/api/v1/reports/exports", {
    method: "POST",
    idempotencyKey,
    body: {
      reportKey,
      format: input.format,
      from: input.from,
      to: input.to,
      branchId: input.branchId || undefined,
      categoryId: input.categoryId || undefined,
      itemTypeId: input.itemTypeId || undefined,
    },
  });
  if (job.status !== "completed" || !job.downloadUrl) {
    throw new Error(
      job.errorMessage || "The report could not be generated. Please try again.",
    );
  }
  const blob = await requestBinary(job.downloadUrl);
  const filename = `${reportKey.replaceAll("_", "-")}-${input.from}_${input.to}.${input.format}`;
  return { blob, filename };
}

/** @deprecated use downloadReport("sales_by_category", input) */
export async function downloadSalesByCategoryReport(
  input: ReportExportInput,
): Promise<{ blob: Blob; filename: string }> {
  return downloadReport("sales_by_category", input);
}

export type ReportSummaryHighlight = { label: string; value: string };

export type ReportSummary = {
  title: string;
  businessName: string | null;
  metaLines: string[];
  highlights: ReportSummaryHighlight[];
  topLines: string[];
  text: string;
};

export type ReportSummaryFilters = Omit<ReportExportInput, "format">;

/** Build a short, sendable summary of a report (headline figures + top rows + text). */
export async function fetchReportSummary(
  reportKey: ReportKey,
  input: ReportSummaryFilters,
): Promise<ReportSummary> {
  return request<ReportSummary>("/api/v1/reports/summary", {
    method: "POST",
    body: {
      reportKey,
      from: input.from,
      to: input.to,
      branchId: input.branchId || undefined,
      categoryId: input.categoryId || undefined,
      itemTypeId: input.itemTypeId || undefined,
    },
  });
}

export type ReportSummaryChannel = "sms" | "whatsapp" | "both" | "auto";

export type ReportSummarySendResult = {
  channel: string;
  outcome: string;
  phoneMasked: string | null;
};

/** Send a report summary to the shop owner's verified alert phone via WhatsApp/SMS. */
export async function sendReportSummary(
  reportKey: ReportKey,
  input: ReportSummaryFilters,
  channel: ReportSummaryChannel,
): Promise<ReportSummarySendResult> {
  return request<ReportSummarySendResult>("/api/v1/reports/summary/send", {
    method: "POST",
    idempotencyKey: `summary-${reportKey}-${channel}-${input.from}-${input.to}-${Date.now()}`,
    body: {
      reportKey,
      channel,
      from: input.from,
      to: input.to,
      branchId: input.branchId || undefined,
      categoryId: input.categoryId || undefined,
      itemTypeId: input.itemTypeId || undefined,
    },
  });
}

export type ReportFrequency = "daily" | "weekly" | "monthly";
export type ReportChannel = "whatsapp" | "sms" | "email";

export type ReportSubscription = {
  id: string;
  reportKey: ReportKey;
  format: ReportExportFormat;
  frequency: ReportFrequency;
  sendTime: string;
  dayOfWeek: number | null;
  dayOfMonth: number | null;
  channels: ReportChannel[];
  recipientEmail: string | null;
  branchId: string | null;
  categoryId: string | null;
  active: boolean;
  lastSentPeriod: string | null;
  createdAt: string;
};

export type ReportSubscriptionInput = {
  reportKey: ReportKey;
  format?: ReportExportFormat;
  frequency: ReportFrequency;
  sendTime?: string;
  dayOfWeek?: number | null;
  dayOfMonth?: number | null;
  channels: ReportChannel[];
  recipientEmail?: string | null;
  branchId?: string | null;
  categoryId?: string | null;
  active?: boolean;
};

export async function fetchReportSubscriptions(): Promise<ReportSubscription[]> {
  return request<ReportSubscription[]>("/api/v1/reports/subscriptions");
}

export async function createReportSubscription(
  input: ReportSubscriptionInput,
): Promise<ReportSubscription> {
  return request<ReportSubscription>("/api/v1/reports/subscriptions", {
    method: "POST",
    body: input,
  });
}

export async function updateReportSubscription(
  id: string,
  input: ReportSubscriptionInput,
): Promise<ReportSubscription> {
  return request<ReportSubscription>(
    `/api/v1/reports/subscriptions/${encodeURIComponent(id)}`,
    { method: "PUT", body: input },
  );
}

export async function deleteReportSubscription(id: string): Promise<void> {
  await request<void>(
    `/api/v1/reports/subscriptions/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

export async function sendReportSubscriptionNow(
  id: string,
): Promise<{ sent: string[]; failed: string[] }> {
  return request<{ sent: string[]; failed: string[] }>(
    `/api/v1/reports/subscriptions/${encodeURIComponent(id)}/send-now`,
    { method: "POST" },
  );
}

/** Multipart CSV item import (template: {@code /templates/items}). Same response shape as the JSON imports. */
export async function postCsvItemsImport(
  file: File,
  opts: { dryRun: boolean },
): Promise<JsonImportResponse> {
  return postIntegrationsJsonImport("items", file, opts.dryRun);
}

/** Multipart CSV supplier import (template: {@code /templates/suppliers}). */
export async function postCsvSuppliersImport(
  file: File,
  opts: { dryRun: boolean },
): Promise<JsonImportResponse> {
  return postIntegrationsJsonImport("suppliers", file, opts.dryRun);
}

/** Multipart CSV opening-stock import (template: {@code /templates/opening-stock}). */
export async function postCsvOpeningStockImport(
  file: File,
  opts: { dryRun: boolean },
): Promise<JsonImportResponse> {
  return postIntegrationsJsonImport("opening-stock", file, opts.dryRun);
}

export type CsvImportJobStatus =
  | "pending"
  | "processing"
  | "completed"
  | "failed"
  | string;

export type CsvImportJobRecord = {
  id: string;
  kind: string;
  dryRun: boolean;
  status: CsvImportJobStatus;
  rowsTotal: number | null;
  rowsProcessed: number;
  rowsCommitted: number | null;
  errors: CsvImportLineErrorRecord[];
  warnings: CsvImportLineErrorRecord[];
  statusMessage: string | null;
  createdAt: string;
  completedAt: string | null;
};

/**
 * Enqueue an async CSV import job (processed by the background worker).
 * Returns the job id to poll with {@link fetchCsvImportJob}.
 */
export type CsvExistingItemAction =
  | "fail"
  | "replace"
  | "skip"
  | "new_sku";

export async function enqueueCsvImportJob(
  kind: "items" | "suppliers" | "opening-stock",
  file: File,
  dryRun: boolean,
  options?: { onExisting?: CsvExistingItemAction; groupByName?: boolean },
): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  form.append("dryRun", String(dryRun));
  if (kind === "items") {
    form.append("onExisting", options?.onExisting ?? "fail");
    if (options?.groupByName) form.append("groupByName", "true");
  }
  const created = await requestMultipartJson<{ jobId?: string }>(
    `/api/v1/integrations/imports/jobs/${kind}`,
    form,
  );
  if (!created?.jobId) {
    throw new Error("Import job did not return an id.");
  }
  return created.jobId;
}

/** Poll an async CSV import job until {@code completed} / {@code failed}. */
export async function fetchCsvImportJob(
  jobId: string,
): Promise<CsvImportJobRecord> {
  return request<CsvImportJobRecord>(
    `/api/v1/integrations/imports/jobs/${encodeURIComponent(jobId.trim())}`,
  );
}

async function requestBinary(path: string): Promise<Blob> {
  const soft = isPosSoftAuthActive();
  const execute = async () => {
    const session = getSessionTokens();
    const headersInit = buildRequestHeaders(true, session?.accessToken, "GET");
    return fetch(apiUrl(path), {
      method: "GET",
      headers: headersInit,
      credentials: AUTH_FETCH_CREDENTIALS,
    });
  };

  let response = await execute();
  if (response.status === 401) {
    response = await resolveUnauthorizedResponse(response, execute, {
      softAuth: soft,
    });
  }

  if (!response.ok) {
    const payload = await readApiJson(response);
    if (signOutClientForProblem(response.status, payload, { softAuth: soft })) {
      throw new ApiRequestError(
        formatApiProblemMessage(payload),
        response.status,
        payload,
        { authRecovery: true },
      );
    }
    // Auth 401s are recovered silently — never toast them.
    failRequest(response.status, payload, {
      toast: response.status === 401 ? false : undefined,
    });
  }

  return response.blob();
}

export async function fetchSaleReceiptPdf(saleId: string): Promise<Blob> {
  return requestBinary(
    `/api/v1/sales/${encodeURIComponent(saleId.trim())}/receipt.pdf`,
  );
}

/** Raw ESC/POS bytes for a thermal (network 9100) printer. */
export async function fetchSaleReceiptThermal(
  saleId: string,
  widthMm: number = 80,
  cashReceived?: number | null,
): Promise<Blob> {
  const w = Number.isFinite(widthMm) ? widthMm : 80;
  const params = new URLSearchParams({ widthMm: String(w) });
  if (cashReceived != null && Number.isFinite(cashReceived) && cashReceived > 0) {
    params.set("cashReceived", String(cashReceived));
  }
  return requestBinary(
    `/api/v1/sales/${encodeURIComponent(saleId.trim())}/receipt/thermal?${params}`,
  );
}

/** Raw ESC/POS bytes for a web-order pickup ticket. */
export async function fetchWebOrderReceiptThermal(
  orderId: string,
  widthMm: number = 80,
): Promise<Blob> {
  const w = Number.isFinite(widthMm) ? widthMm : 80;
  const params = new URLSearchParams({ widthMm: String(w) });
  return requestBinary(
    `/api/v1/web-orders/${encodeURIComponent(orderId.trim())}/receipt/thermal?${params}`,
  );
}

export async function loginWithPassword(
  email: string,
  password: string,
  options?: { toast?: boolean },
): Promise<void> {
  const payload = await request<LoginResponse>(API_ROUTES.login, {
    method: "POST",
    body: { email, password },
    requiresAuth: false,
    toast: options?.toast,
  });
  if (!applyAuthSessionPayload(payload, { signIn: true })) {
    throw new ApiRequestError("Login failed: no session returned.", 502, payload);
  }
}

/**
 * A supplier's portal team signing in to their own shop with their portal details: email or phone number, with
 * the portal password or PIN.
 */
export async function loginWithSupplierPortal(identifier: string, secret: string): Promise<void> {
  const payload = await request<LoginResponse>("/api/v1/auth/login-supplier", {
    method: "POST",
    body: { identifier, password: secret },
    requiresAuth: false,
  });
  if (!applyAuthSessionPayload(payload, { signIn: true })) {
    throw new ApiRequestError("Login failed: no session returned.", 502, payload);
  }
}

export async function loginWithPin(
  email: string,
  pin: string,
  branchId?: string | null,
): Promise<void> {
  // Ensure X-Till-Device-Id is present for audit + trusted-till policy.
  getOrCreateTillDeviceId();
  const trimmedBranch = branchId?.trim() || "";
  const body: { email: string; pin: string; branchId?: string } = {
    email,
    pin,
  };
  if (trimmedBranch) {
    body.branchId = trimmedBranch;
  }
  const payload = await request<LoginResponse>(API_ROUTES.loginPin, {
    method: "POST",
    body,
    requiresAuth: false,
    toast: false,
  });
  if (!applyAuthSessionPayload(payload, { signIn: true })) {
    throw new ApiRequestError("Login failed: no session returned.", 502, payload);
  }
}

/**
 * Same-cashier unlock: reissue access on the existing refresh session (no rotation).
 * Returns false when the server has no usable session — caller should use loginWithPin.
 */
export async function unlockWithPinSession(
  email: string,
  pin: string,
  branchId?: string | null,
): Promise<boolean> {
  getOrCreateTillDeviceId();
  const trimmedBranch = branchId?.trim() || "";
  const body: { email: string; pin: string; branchId?: string } = {
    email,
    pin,
  };
  if (trimmedBranch) {
    body.branchId = trimmedBranch;
  }
  try {
    const payload = await request<LoginResponse>(API_ROUTES.unlockPin, {
      method: "POST",
      body,
      requiresAuth: false,
      toast: false,
    });
    if (!applyAuthSessionPayload(payload)) {
      throw new ApiRequestError(
        "Unlock failed: no session returned.",
        502,
        payload,
      );
    }
    return true;
  } catch (error) {
    if (error instanceof ApiRequestError && isUnlockPinFallbackable(error)) {
      return false;
    }
    throw error;
  }
}

/** 401 with no-session / idle / already-rotated → try full login-pin instead. */
function isUnlockPinFallbackable(error: ApiRequestError): boolean {
  if (error.status !== 401) {
    return false;
  }
  const msg = error.message.toLowerCase();
  // Wrong PIN must not fall through (would double-count lockout failures).
  if (msg.includes("incorrect email or password")) {
    return false;
  }
  return (
    msg.includes("no active session to unlock") ||
    msg.includes("session idle timeout") ||
    msg.includes("refresh token already rotated")
  );
}

/**
 * Active branches for the resolved tenant, for the PIN-login branch picker.
 * Public (no auth); returns `[]` when the tenant can't be resolved so the UI
 * can fall back to manual branch-ID entry.
 */
export async function fetchLoginBranches(): Promise<LoginBranchOption[]> {
  try {
    const payload = await request<unknown>(API_ROUTES.loginBranches, {
      requiresAuth: false,
    });
    if (!Array.isArray(payload)) {
      return [];
    }
    return payload
      .map((row) => {
        const record = row as Record<string, unknown>;
        return {
          id: String(record.id ?? ""),
          name: String(record.name ?? ""),
        };
      })
      .filter((branch) => branch.id.length > 0);
  } catch {
    return [];
  }
}

export type RegisterResponse = {
  userId: string;
  email: string;
  status: string;
  /** Present when backend sets APP_AUTH_RETURN_VERIFICATION_LINK=true (invited signups only). */
  verificationUrl?: string | null;
};

export type ResendVerificationResult = {
  verificationUrl?: string;
};

export async function registerAccount(
  name: string,
  email: string,
  password: string,
  opts?: { staffInviteToken?: string; ownerClaimToken?: string | null },
): Promise<RegisterResponse> {
  const body: Record<string, unknown> = { name, email, password };
  const token = opts?.staffInviteToken?.trim();
  if (token) {
    body.staffInviteToken = token;
  }
  // Required by the API for the first account at a new shop (ADR 0069); ignored after.
  const ownerClaim = opts?.ownerClaimToken?.trim();
  if (ownerClaim) {
    body.ownerClaimToken = ownerClaim;
  }
  return request<RegisterResponse>(API_ROUTES.register, {
    method: "POST",
    body,
    requiresAuth: false,
  });
}

export async function lookupAuthEmail(
  email: string,
): Promise<{ registered: boolean; usesGoogle: boolean }> {
  return request<{ registered: boolean; usesGoogle: boolean }>(API_ROUTES.emailLookup, {
    method: "POST",
    body: { email: email.trim() },
    requiresAuth: false,
  });
}

export async function verifyEmailAddress(
  token: string,
  options?: { toast?: boolean; email?: string },
): Promise<boolean> {
  const body: { token: string; email?: string } = { token };
  const email = options?.email?.trim();
  if (email) {
    body.email = email;
  }
  const payload = await request<LoginResponse>(API_ROUTES.verifyEmail, {
    method: "POST",
    body,
    requiresAuth: false,
    toast: options?.toast,
  });
  return applyAuthSessionPayload(payload, { signIn: true });
}

export async function resendVerificationEmail(
  email: string,
): Promise<ResendVerificationResult> {
  const headersInit = buildRequestHeaders(false, undefined, "POST");
  const headers = new Headers(headersInit);
  let response: Response;
  try {
    response = await fetch(apiUrl(API_ROUTES.resendVerification), {
      method: "POST",
      credentials: AUTH_FETCH_CREDENTIALS,
      headers,
      body: JSON.stringify({ email }),
    });
  } catch {
    throwUnreachable(API_ROUTES.resendVerification);
  }
  if (response.status === 204) {
    return {};
  }
  if (response.ok && response.status === 200) {
    const payload = (await response.json()) as { verificationUrl?: unknown };
    const verificationUrl =
      typeof payload.verificationUrl === "string"
        ? payload.verificationUrl
        : undefined;
    return { verificationUrl };
  }
  const payload = await response.json().catch(() => ({}));
  throw new Error(formatApiProblemMessage(payload));
}

export async function requestPasswordReset(email: string): Promise<void> {
  await request(API_ROUTES.passwordForgot, {
    method: "POST",
    body: { email },
    requiresAuth: false,
  });
}

export async function resetPasswordWithToken(
  token: string,
  newPassword: string,
): Promise<void> {
  await request(API_ROUTES.passwordReset, {
    method: "POST",
    body: { token, newPassword },
    requiresAuth: false,
  });
}

export type MyOAuthLinksRecord = {
  googleLinked: boolean;
};

/** Social identities connected to the signed-in account (profile → Connected accounts). */
export async function fetchMyOAuthLinks(): Promise<MyOAuthLinksRecord> {
  return request<MyOAuthLinksRecord>("/api/v1/me/oauth", { toast: false });
}

/** Disconnect Google from the signed-in account. Requires the account password. */
export async function unlinkGoogleAccount(password: string): Promise<void> {
  await request("/api/v1/me/oauth/google/unlink", {
    method: "POST",
    body: { password },
  });
}

/**
 * Revokes the current refresh session server-side when possible, then clears ALL local session data.
 * Also disconnects the realtime WebSocket to prevent stale connections from attempting re-auth.
 */
async function revokeServerSession(): Promise<void> {
  const session = getSessionTokens();
  try {
    await fetch(apiUrl(API_ROUTES.logout), {
      method: "POST",
      credentials: AUTH_FETCH_CREDENTIALS,
      headers: buildRequestHeaders(true, session?.accessToken, "POST"),
    });
  } catch {
    /* network errors — still clear client */
  }
}

export async function logoutRemote(): Promise<void> {
  beginExplicitSignOut();
  await revokeServerSession();
  await clearServerSessionCookies();
  finalizeClientSignOut({ explicit: true });
}

/**
 * Explicit Log out from dashboard / POS shells.
 * Soft client-router navigation can leave React state (and previously sessionStorage
 * tokens) looking signed-in — always hard-navigate after clearing.
 */
export async function logoutRemoteAndRedirectToLogin(): Promise<void> {
  await logoutRemote();
  if (typeof window !== "undefined") {
    window.location.assign(APP_ROUTES.staffLogin);
  }
}

export async function fetchMe(options?: { toast?: boolean }): Promise<MeResponse> {
  return request<MeResponse>(API_ROUTES.me, { toast: options?.toast });
}

export async function updateMe(body: {
  name?: string;
  phone?: string | null;
}): Promise<MeResponse> {
  return request<MeResponse>(API_ROUTES.me, {
    method: "PATCH",
    body,
  });
}

/** Self-service: set the current user's till PIN (first-login onboarding / change). */
export async function setOwnPin(
  pin: string,
  options?: { toast?: boolean },
): Promise<void> {
  return request<void>(`${API_ROUTES.me}/pin`, {
    method: "POST",
    body: { pin: pin.trim() },
    toast: options?.toast,
  });
}

export type ShopperBalancesPayload = {
  walletBalance?: number | string | null;
  balanceOwed?: number | string | null;
  creditLimit?: number | string | null;
  creditAvailable?: number | string | null;
  loyaltyPoints?: number;
};

export type ShopperPickupOrderRow = {
  id: string;
  status?: string;
  grandTotal?: number | string | null;
  currency?: string;
  customerName?: string;
  customerPhone?: string;
  catalogBranchId?: string;
  catalogBranchName?: string;
  createdAt?: string;
};

export type ShopperLedgerRow = {
  occurredAt?: string;
  kind?: string;
  memo?: string;
  debit?: number | string | null;
  credit?: number | string | null;
};

export type ShopperTillPurchaseLine = {
  itemName: string;
  quantity?: number | string;
  unitPrice?: number | string;
  lineTotal?: number | string;
};

export type ShopperTillPurchase = {
  saleId: string;
  receiptNo?: number | null;
  soldAt?: string;
  status?: string;
  creditAmount?: number | string;
  grandTotal?: number | string | null;
  walletCredited?: number | string | null;
  lines?: ShopperTillPurchaseLine[];
};

export type ShopperAccountOverview = {
  email: string;
  linkedStorefrontProfile: boolean;
  customerDirectoryName: string;
  balances: ShopperBalancesPayload;
  pickupOrders: ShopperPickupOrderRow[];
  pickupOrdersTotal?: number;
  pickupOrdersPage?: number;
  pickupOrdersPageSize?: number;
  pickupOrdersTotalPages?: number;
  recentLedgerLines: ShopperLedgerRow[];
  ledgerLinesTotal?: number;
  ledgerTruncated?: boolean;
  loyaltyKesPerPoint?: number | string | null;
  /** Primary phone for the public tab portal (`/07XXXXXXXX`). */
  tabPhone?: string | null;
  /** In-store till sales linked to this shopper's directory profile. */
  tillPurchases?: ShopperTillPurchase[];
};

export type ShopperPickupOrderDetail = {
  id: string;
  cartId?: string;
  status?: string;
  grandTotal?: number | string | null;
  currency?: string;
  catalogBranchId?: string;
  catalogBranchName?: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string | null;
  notes?: string | null;
  createdAt?: string;
  lines?: {
    itemId?: string;
    itemName?: string;
    variantName?: string | null;
    quantity?: number | string;
    unitPrice?: number | string | null;
    lineTotal?: number | string | null;
    lineIndex?: number;
  }[];
};

export async function fetchShopperAccountOverview(
  page = 0,
  size = 24,
): Promise<ShopperAccountOverview> {
  const qs = new URLSearchParams({ page: String(page), size: String(size) });
  return request<ShopperAccountOverview>(
    `${API_ROUTES.shopperHub}?${qs.toString()}`,
    {
      requiresAuth: true,
    },
  );
}

export async function fetchShopperPickupOrderDetail(
  orderId: string,
): Promise<ShopperPickupOrderDetail> {
  const id = encodeURIComponent(orderId.trim());
  return request<ShopperPickupOrderDetail>(
    `${API_ROUTES.shopperHub}/orders/${id}`,
    {
      requiresAuth: true,
    },
  );
}

export async function sendShopperPhoneCode(
  phone: string,
): Promise<{ phone: string; maskedHint?: string; channel?: string }> {
  return request<{ phone: string; maskedHint?: string; channel?: string }>(
    "/api/v1/public/shopper/auth/send-code",
    {
      method: "POST",
      body: { phone },
      requiresAuth: false,
    },
  );
}

export async function verifyShopperPhoneCode(
  phone: string,
  code: string,
): Promise<{
  phoneVerificationToken: string;
  hasPin: boolean;
  customerName?: string | null;
}> {
  return request<{
    phoneVerificationToken: string;
    hasPin: boolean;
    customerName?: string | null;
  }>(
    "/api/v1/public/shopper/auth/verify-code",
    {
      method: "POST",
      body: { phone, code },
      requiresAuth: false,
    },
  );
}

export async function completeShopperPhoneSession(params: {
  phone: string;
  phoneVerificationToken: string;
  pin: string;
  confirmPin?: string;
  name?: string;
}): Promise<{ tabPhone: string; unlockToken?: string | null; pinCreated: boolean }> {
  const payload = await request<{
    accessToken?: string;
    refreshToken?: string;
    session?: { exp?: number; businessId?: string; sub?: string };
    tabPhone: string;
    unlockToken?: string | null;
    pinCreated: boolean;
  }>("/api/v1/public/shopper/auth/session", {
    method: "POST",
    body: {
      phone: params.phone,
      phoneVerificationToken: params.phoneVerificationToken,
      pin: params.pin,
      confirmPin: params.confirmPin,
      name: params.name,
    },
    requiresAuth: false,
  });
  if (!applyAuthSessionPayload(payload, { signIn: true })) {
    throw new ApiRequestError("Sign-in failed: no session returned.", 502, payload);
  }
  return {
    tabPhone: payload.tabPhone,
    unlockToken: payload.unlockToken,
    pinCreated: payload.pinCreated,
  };
}

export async function linkShopperPhone(
  phone: string,
  phoneVerificationToken: string,
): Promise<ShopperAccountOverview> {
  return request<ShopperAccountOverview>(`${API_ROUTES.shopperHub}/phone`, {
    method: "POST",
    body: { phone, phoneVerificationToken },
    requiresAuth: true,
  });
}

export type ShopperNotificationRow = {
  id: string;
  type: string;
  payloadJson: string;
  readAt?: string | null;
  createdAt?: string;
};

export async function fetchShopperNotifications(
  limit = 40,
): Promise<ShopperNotificationRow[]> {
  const qs = new URLSearchParams({ limit: String(limit) });
  return request<ShopperNotificationRow[]>(
    `${API_ROUTES.shopperNotifications}?${qs.toString()}`,
    { requiresAuth: true },
  );
}

export async function fetchShopperUnreadNotificationCount(): Promise<number> {
  const res = await request<{ unreadCount: number }>(
    `${API_ROUTES.shopperNotifications}/unread-count`,
    { requiresAuth: true },
  );
  return typeof res.unreadCount === "number" ? res.unreadCount : 0;
}

export async function markShopperNotificationRead(id: string): Promise<void> {
  await request(
    `${API_ROUTES.shopperNotifications}/${encodeURIComponent(id)}/read`,
    {
      method: "POST",
      requiresAuth: true,
    },
  );
}

export async function markAllShopperNotificationsRead(): Promise<void> {
  await request(`${API_ROUTES.shopperNotifications}/read-all`, {
    method: "POST",
    requiresAuth: true,
  });
}

/** Lean bell row: the copy the list paints, with no payload JSON attached. */
export type StaffNotificationBellRow = {
  id: string;
  type: string;
  /** LOW | MEDIUM | HIGH — the server's per-type default. */
  priority?: string | null;
  title: string;
  body: string;
  actionUrl: string;
  readAt?: string | null;
  createdAt?: string | null;
};

export async function fetchStaffNotificationBell(
  limit = 50,
): Promise<StaffNotificationBellRow[]> {
  // One small read per shell mount. The full list (with payloads) stays
  // available at `notifications`; the bell only ever needs copy.
  return shareInflight(`notifications:bell:${limit}`, () =>
    request<StaffNotificationBellRow[]>(
      `${API_ROUTES.notifications}/bell?limit=${limit}`,
      {
        requiresAuth: true,
        toast: false,
      },
    ),
  );
}

export async function markStaffNotificationRead(id: string): Promise<void> {
  await request(`${API_ROUTES.notifications}/${encodeURIComponent(id)}/read`, {
    method: "POST",
    requiresAuth: true,
    toast: false,
  });
}

/** Clears the whole staff bell with one request instead of one POST per row. */
export async function markAllStaffNotificationsRead(): Promise<void> {
  await request(`${API_ROUTES.notifications}/read-all`, {
    method: "POST",
    requiresAuth: true,
    toast: false,
  });
}
export type NotificationPreferencesProfile = {
  quietHoursEnabled?: boolean;
  quietHoursStart?: string;
  quietHoursEnd?: string;
  timezone?: string;
  allowHighPriorityDuringQuietHours?: boolean;
  promotionalEnabled?: boolean;
  maxPromotionalPerDay?: number;
  categories?: Record<string, Record<string, boolean>>;
};

export async function fetchNotificationPreferences(): Promise<NotificationPreferencesProfile> {
  return request<NotificationPreferencesProfile>(
    API_ROUTES.notificationPreferences,
    {
      requiresAuth: true,
    },
  );
}

export async function updateNotificationPreferences(
  body: NotificationPreferencesProfile,
): Promise<NotificationPreferencesProfile> {
  return request<NotificationPreferencesProfile>(
    API_ROUTES.notificationPreferences,
    {
      method: "PUT",
      body,
      requiresAuth: true,
    },
  );
}

export type ShopperNotificationSubscription = {
  id: string;
  itemId: string;
  kind: string;
  active: boolean;
  createdAt?: string;
};

export async function fetchShopperNotificationSubscriptions(): Promise<
  ShopperNotificationSubscription[]
> {
  return request<ShopperNotificationSubscription[]>(
    API_ROUTES.shopperNotificationSubscriptions,
    { requiresAuth: true },
  );
}

export async function subscribeShopperNotification(
  itemId: string,
  kind: "BACK_IN_STOCK" | "PRICE_DROP",
): Promise<ShopperNotificationSubscription> {
  return request<ShopperNotificationSubscription>(
    API_ROUTES.shopperNotificationSubscriptions,
    {
      method: "POST",
      body: { itemId, kind },
      requiresAuth: true,
    },
  );
}

export async function unsubscribeShopperNotification(
  itemId: string,
  kind: "BACK_IN_STOCK" | "PRICE_DROP",
): Promise<void> {
  await request(
    `${API_ROUTES.shopperNotificationSubscriptions}/${encodeURIComponent(itemId)}/${encodeURIComponent(kind)}`,
    { method: "DELETE", requiresAuth: true },
  );
}

export async function fetchBusiness(options?: {
  toast?: boolean;
}): Promise<BusinessRecord> {
  // Settings, branding, themes and design each load the shop on mount; one
  // shared read serves the whole page.
  return shareInflight("businesses/me", () =>
    request<BusinessRecord>(API_ROUTES.businessMe, {
      toast: options?.toast,
    }),
  );
}

export async function updateBusiness(
  body: PatchBusinessPayload,
): Promise<void> {
  await request(API_ROUTES.businessMe, { method: "PATCH", body });
}

const MY_BRANDING_PATH = "/api/v1/businesses/me/branding";

export async function updateMyBranding(
  body: BrandingPatchPayload,
): Promise<BusinessRecord> {
  return request<BusinessRecord>(MY_BRANDING_PATH, { method: "PATCH", body });
}

export async function uploadMyBrandingLogo(
  file: File,
  businessId: string,
): Promise<BusinessRecord> {
  const folder = `ub/${businessId}/branding/logo`;
  const sig = await getCloudinarySignature(folder);
  const result = await uploadToCloudinary(file, sig);
  return updateMyBranding({
    logoUrl: result.secure_url,
    logoPublicId: result.public_id,
  });
}

export async function uploadMyBrandingLogoDark(
  file: File,
  businessId: string,
): Promise<BusinessRecord> {
  const folder = `ub/${businessId}/branding/logo-dark`;
  const sig = await getCloudinarySignature(folder);
  const result = await uploadToCloudinary(file, sig);
  return updateMyBranding({
    logoDarkUrl: result.secure_url,
    logoDarkPublicId: result.public_id,
  });
}

export async function uploadMyBrandingLogoPair(
  light: File,
  dark: File,
  businessId: string,
): Promise<BusinessRecord> {
  const lightFolder = `ub/${businessId}/branding/logo`;
  const darkFolder = `ub/${businessId}/branding/logo-dark`;
  const [lightSig, darkSig] = await Promise.all([
    getCloudinarySignature(lightFolder),
    getCloudinarySignature(darkFolder),
  ]);
  const [lightResult, darkResult] = await Promise.all([
    uploadToCloudinary(light, lightSig),
    uploadToCloudinary(dark, darkSig),
  ]);
  return updateMyBranding({
    logoUrl: lightResult.secure_url,
    logoPublicId: lightResult.public_id,
    logoDarkUrl: darkResult.secure_url,
    logoDarkPublicId: darkResult.public_id,
  });
}

export async function uploadMyBrandingAssetKit(
  kit: { light: File; dark: File; favicon: File; og: File; appIcon?: File },
  businessId: string,
): Promise<BusinessRecord> {
  const lightFolder = `ub/${businessId}/branding/logo`;
  const darkFolder = `ub/${businessId}/branding/logo-dark`;
  const faviconFolder = `ub/${businessId}/branding/favicon`;
  const ogFolder = `ub/${businessId}/branding/og-image`;
  const appIconFolder = `ub/${businessId}/branding/app-icon`;
  const [lightSig, darkSig, faviconSig, ogSig, appIconSig] = await Promise.all([
    getCloudinarySignature(lightFolder),
    getCloudinarySignature(darkFolder),
    getCloudinarySignature(faviconFolder),
    getCloudinarySignature(ogFolder),
    kit.appIcon ? getCloudinarySignature(appIconFolder) : Promise.resolve(null),
  ]);
  const [lightResult, darkResult, faviconResult, ogResult, appIconResult] =
    await Promise.all([
      uploadToCloudinary(kit.light, lightSig),
      uploadToCloudinary(kit.dark, darkSig),
      uploadToCloudinary(kit.favicon, faviconSig),
      uploadToCloudinary(kit.og, ogSig),
      kit.appIcon && appIconSig
        ? uploadToCloudinary(kit.appIcon, appIconSig)
        : Promise.resolve(null),
    ]);
  return updateMyBranding({
    logoUrl: lightResult.secure_url,
    logoPublicId: lightResult.public_id,
    logoDarkUrl: darkResult.secure_url,
    logoDarkPublicId: darkResult.public_id,
    faviconUrl: faviconResult.secure_url,
    ogImage: ogResult.secure_url,
    ogImagePublicId: ogResult.public_id,
    ...(appIconResult
      ? {
          appIconUrl: appIconResult.secure_url,
          appIconPublicId: appIconResult.public_id,
        }
      : {}),
  });
}

export async function clearMyBrandingLogo(): Promise<BusinessRecord> {
  return request<BusinessRecord>(`${MY_BRANDING_PATH}/logo`, {
    method: "DELETE",
  });
}

export async function uploadMyBrandingFavicon(
  file: File,
  businessId: string,
): Promise<BusinessRecord> {
  const folder = `ub/${businessId}/branding/favicon`;
  const sig = await getCloudinarySignature(folder);
  const result = await uploadToCloudinary(file, sig);
  return updateMyBranding({
    faviconUrl: result.secure_url,
  });
}

export async function clearMyBrandingFavicon(): Promise<BusinessRecord> {
  return request<BusinessRecord>(`${MY_BRANDING_PATH}/favicon`, {
    method: "DELETE",
  });
}

export async function uploadMyBrandingAppIcon(
  file: File,
  businessId: string,
): Promise<BusinessRecord> {
  const folder = `ub/${businessId}/branding/app-icon`;
  const sig = await getCloudinarySignature(folder);
  const result = await uploadToCloudinary(file, sig);
  return updateMyBranding({
    appIconUrl: result.secure_url,
    appIconPublicId: result.public_id,
  });
}

export async function clearMyBrandingAppIcon(): Promise<BusinessRecord> {
  return request<BusinessRecord>(`${MY_BRANDING_PATH}/app-icon`, {
    method: "DELETE",
  });
}

export async function uploadMyBrandingOgImage(
  file: File,
  businessId: string,
): Promise<BusinessRecord> {
  const folder = `ub/${businessId}/branding/og-image`;
  const sig = await getCloudinarySignature(folder);
  const result = await uploadToCloudinary(file, sig);
  return updateMyBranding({
    ogImage: result.secure_url,
    ogImagePublicId: result.public_id,
  });
}

export async function clearMyBrandingOgImage(): Promise<BusinessRecord> {
  return request<BusinessRecord>(`${MY_BRANDING_PATH}/og-image`, {
    method: "DELETE",
  });
}

export async function uploadMyBrandingBanner(
  file: File,
  businessId: string,
): Promise<BusinessRecord> {
  const folder = `ub/${businessId}/branding/banners`;
  const sig = await getCloudinarySignature(folder);
  const result = await uploadToCloudinary(file, sig);
  return request<BusinessRecord>(`${MY_BRANDING_PATH}/banners`, {
    method: "POST",
    body: {
      url: result.secure_url,
      publicId: result.public_id,
    },
  });
}

export async function deleteMyBrandingBanner(
  index: number,
): Promise<BusinessRecord> {
  return request<BusinessRecord>(`${MY_BRANDING_PATH}/banners/${index}`, {
    method: "DELETE",
  });
}

export async function reorderMyBrandingBanners(
  orderedUrls: string[],
): Promise<BusinessRecord> {
  return request<BusinessRecord>(`${MY_BRANDING_PATH}/banners/reorder`, {
    method: "PUT",
    body: orderedUrls,
  });
}

const MY_ONBOARDING_PATH = "/api/v1/businesses/me/onboarding";
const MY_FORMATS_PATH = "/api/v1/businesses/me/formats";

/** One shop format for the formats editor: whether it is on, and whether it can be removed now. */
export type BusinessFormatOption = {
  code: string;
  selected: boolean;
  removable: boolean;
  /** Why it cannot be removed right now (open orders, guests in), or null when it can. */
  lockedReason: string | null;
};

export type BusinessFormatsRecord = {
  storeTypes: string[];
  formats: BusinessFormatOption[];
};

/** The business's current formats, with per-format add/remove state (manage-settings only). */
export async function fetchBusinessFormats(): Promise<BusinessFormatsRecord> {
  return request<BusinessFormatsRecord>(MY_FORMATS_PATH, { toast: false });
}

/**
 * Set the business's formats to the full new list (a replace). The server blocks removing a format
 * that still has live work (open orders, guests checked in) with a 409 the caller should surface.
 */
export async function changeBusinessFormats(storeTypes: string[]): Promise<BusinessFormatsRecord> {
  return request<BusinessFormatsRecord>(MY_FORMATS_PATH, {
    method: "PUT",
    body: { storeTypes },
  });
}

export type OnboardingAnswersRecord = {
  branchCount?: string;
  branchLocalities?: string[];
  /** @deprecated Use storeTypes */
  storeType?: string;
  storeTypes?: string[];
  selectedDepartments?: string[];
  onlineStore?: string;
  storeThemeId?: string;
  landingTemplateId?: string;
  displayName?: string;
  primaryColor?: string;
  accentColor?: string;
  /** new | spreadsheet | other_pos */
  productSource?: string;
  ownerPhone?: string;
  /** Food shops only: where food and drink is made (kitchen station names). */
  foodStations?: string[];
  /** Food shops only: the first dishes, with the price as a number on the wire. */
  foodMenuItems?: { name: string; price: number }[];
  /** Food shops only: the shop also sells packaged products off the shelf. */
  sellsProducts?: boolean;
  /** Restaurants and bars only: how many tables to set up. Zero is "none"; absent is not asked. */
  foodTableCount?: number;
};

export type OnboardingStateRecord = {
  status: string;
  step: number;
  updatedAt?: string | null;
  completedAt?: string | null;
  dismissedAt?: string | null;
  answers?: OnboardingAnswersRecord | null;
};

export type StoreSectionStarterKitRecord = {
  id: string;
  label: string;
  sections: readonly string[];
};

export async function fetchOnboardingState(): Promise<OnboardingStateRecord> {
  return request<OnboardingStateRecord>(MY_ONBOARDING_PATH);
}

export async function patchOnboardingState(body: {
  status?: string;
  step?: number;
  answers?: OnboardingAnswersRecord;
}): Promise<OnboardingStateRecord> {
  return request<OnboardingStateRecord>(MY_ONBOARDING_PATH, {
    method: "PATCH",
    body,
  });
}

export async function fetchStoreSectionStarterKits(): Promise<
  StoreSectionStarterKitRecord[]
> {
  return request<StoreSectionStarterKitRecord[]>(
    `${MY_ONBOARDING_PATH}/store-section-kits`,
  );
}

export type DomainRecord = {
  id: string;
  businessId: string;
  domain: string;
  primary: boolean;
  /** When true, opening this host sends visitors to the main address. */
  redirectToPrimary?: boolean;
  active: boolean;
  status?: "pending" | "verifying" | "active" | "failed" | string;
  source?: "platform_subdomain" | "manual_connect" | "hostafrica_purchase" | string;
  zoneSource?: "vercel" | "external" | string | null;
  verifiedAt?: string | null;
  dnsInstructions?: Record<string, unknown> | null;
  lastError?: string | null;
};

export type DomainQuote = {
  domain: string;
  available: boolean;
  status?: string | null;
  priceCents?: number | null;
  currency?: string | null;
  periodYears?: number | null;
  premium?: boolean;
  requiresAdditionalInfo?: boolean;
};

export type DomainSearchResult = {
  query: string;
  currency?: string | null;
  results: DomainQuote[];
  suggestions: string[];
  warning?: string | null;
};

export type DomainOrder = {
  id: string;
  businessId: string;
  businessName?: string | null;
  businessSlug?: string | null;
  fqdn: string;
  status: string;
  nsStatus?: string | null;
  priceCents?: number | null;
  currency?: string | null;
  registerUrl?: string | null;
  hostafricaDomainId?: string | null;
  vercelZoneReady: boolean;
  domainMappingId?: string | null;
  intendedNameservers?: string[];
  dnsInstructions?: Record<string, unknown> | null;
  lastError?: string | null;
  merchantMessage?: string | null;
  paidAt?: string | null;
  paymentCheckoutId?: string | null;
  paymentTxnId?: string | null;
  payerPhone?: string | null;
  lastStkStatus?: string | null;
  paymentAvailable?: boolean;
  /** True when SA billing stub skipped M-Pesa (not a real payment). */
  paymentSkippedByStub?: boolean;
  createdAt?: string;
  updatedAt?: string;
};

const MY_DOMAINS_PATH = "/api/v1/businesses/me/domains";
const MY_DOMAIN_ORDERS_PATH = "/api/v1/businesses/me/domain-orders";
const MY_MOBILE_PATH = "/api/v1/businesses/me/mobile";

export async function fetchMyMobileConfig(): Promise<MyMobileConfigResponse> {
  return request<MyMobileConfigResponse>(MY_MOBILE_PATH);
}

export async function fetchMyMobilePublishStatus(): Promise<MobilePublishStatus> {
  return request<MobilePublishStatus>(`${MY_MOBILE_PATH}/publish`);
}

export async function requestMyMobilePublish(opts?: {
  app?: string;
  platform?: string;
}): Promise<MobilePublishStatus> {
  return request<MobilePublishStatus>(`${MY_MOBILE_PATH}/publish`, {
    method: "POST",
    body: opts ?? {},
  });
}

const MY_SHOP_ADDRESS_PATH = "/api/v1/businesses/me/address";

/** Where the shop's free platform address (name.kiosk.ke) stands. */
export type ShopAddressStatus = {
  /** False when this installation issues no free addresses. */
  available: boolean;
  suffix: string | null;
  currentHost: string | null;
  /** The part before the suffix; null when the main address is a custom domain. */
  currentName: string | null;
  /** Earlier free addresses that still open the shop. */
  otherAddresses: string[];
  /** When a brand-new name may next be taken; null when there is no wait. */
  nextNewNameAllowedAt: string | null;
  minLength: number;
  maxLength: number;
};

export type ShopAddressCheck = {
  name: string | null;
  host: string | null;
  available: boolean;
  reason: string | null;
};

export type ShopAddressChange = {
  host: string;
  previousHost: string | null;
  url: string;
  /** Channels the owner was told on: email, whatsapp, sms. */
  notified: string[];
};

export async function fetchMyShopAddress(): Promise<ShopAddressStatus> {
  const raw = await request<Partial<ShopAddressStatus>>(MY_SHOP_ADDRESS_PATH, {
    toast: false,
  });
  return {
    available: raw.available === true,
    suffix: raw.suffix ?? null,
    currentHost: raw.currentHost ?? null,
    currentName: raw.currentName ?? null,
    otherAddresses: Array.isArray(raw.otherAddresses) ? raw.otherAddresses : [],
    nextNewNameAllowedAt: raw.nextNewNameAllowedAt ?? null,
    minLength: Number(raw.minLength ?? 3),
    maxLength: Number(raw.maxLength ?? 40),
  };
}

export async function checkMyShopAddress(name: string): Promise<ShopAddressCheck> {
  const raw = await request<Partial<ShopAddressCheck>>(
    `${MY_SHOP_ADDRESS_PATH}/check?name=${encodeURIComponent(name)}`,
    { toast: false },
  );
  return {
    name: raw.name ?? null,
    host: raw.host ?? null,
    available: raw.available === true,
    reason: raw.reason ?? null,
  };
}

export async function changeMyShopAddress(name: string): Promise<ShopAddressChange> {
  const raw = await request<Partial<ShopAddressChange>>(MY_SHOP_ADDRESS_PATH, {
    method: "POST",
    body: { name },
    toast: false,
  });
  const host = raw.host ?? "";
  return {
    host,
    previousHost: raw.previousHost ?? null,
    url: raw.url ?? `https://${host}`,
    notified: Array.isArray(raw.notified) ? raw.notified : [],
  };
}

export async function fetchMyDomains(): Promise<DomainRecord[]> {
  return request<DomainRecord[]>(MY_DOMAINS_PATH);
}

export async function addMyDomain(domain: string): Promise<DomainRecord> {
  return request<DomainRecord>(MY_DOMAINS_PATH, {
    method: "POST",
    body: { domain },
  });
}

export async function setMyPrimaryDomain(
  domainId: string,
): Promise<DomainRecord> {
  return request<DomainRecord>(
    `${MY_DOMAINS_PATH}/${encodeURIComponent(domainId.trim())}/primary`,
    { method: "POST" },
  );
}

export async function setMyDomainRedirect(
  domainId: string,
  enabled: boolean,
): Promise<DomainRecord> {
  return request<DomainRecord>(
    `${MY_DOMAINS_PATH}/${encodeURIComponent(domainId.trim())}/redirect`,
    { method: "POST", body: { enabled } },
  );
}

export async function verifyMyDomain(domainId: string): Promise<DomainRecord> {
  return request<DomainRecord>(
    `${MY_DOMAINS_PATH}/${encodeURIComponent(domainId.trim())}/verify`,
    { method: "POST" },
  );
}

export async function searchDomainQuotes(query: string): Promise<DomainSearchResult> {
  return request<DomainSearchResult>(`${MY_DOMAIN_ORDERS_PATH}/search`, {
    method: "POST",
    body: { query },
  });
}

export async function fetchMyDomainOrders(): Promise<DomainOrder[]> {
  return request<DomainOrder[]>(MY_DOMAIN_ORDERS_PATH);
}

export async function createDomainOrder(fqdn: string): Promise<DomainOrder> {
  return request<DomainOrder>(MY_DOMAIN_ORDERS_PATH, {
    method: "POST",
    body: { fqdn },
  });
}

export async function syncDomainOrder(orderId: string): Promise<DomainOrder> {
  return request<DomainOrder>(
    `${MY_DOMAIN_ORDERS_PATH}/${encodeURIComponent(orderId.trim())}/sync`,
    { method: "POST" },
  );
}

export type PayDomainOrderResult = {
  orderId: string;
  checkoutRequestId?: string | null;
  status: string;
  message: string;
  accepted: boolean;
  order: DomainOrder;
};

export type DomainHelpKind =
  | "setup_domain"
  | "connect_owned"
  | "shop_online"
  | "theme"
  | "functionality"
  | "other_change";

export async function requestDomainHelp(body: {
  kind: DomainHelpKind;
  phoneNumber: string;
  domain?: string;
  note?: string;
}): Promise<{ accepted: boolean; message: string }> {
  return request(`${MY_DOMAIN_ORDERS_PATH}/help`, {
    method: "POST",
    body,
  });
}

export async function payDomainOrder(orderId: string, phoneNumber: string): Promise<PayDomainOrderResult> {
  return request<PayDomainOrderResult>(
    `${MY_DOMAIN_ORDERS_PATH}/${encodeURIComponent(orderId.trim())}/pay`,
    {
      method: "POST",
      body: { phoneNumber },
    },
  );
}

export async function deleteMyDomain(domainId: string): Promise<void> {
  await request(`${MY_DOMAINS_PATH}/${encodeURIComponent(domainId.trim())}`, {
    method: "DELETE",
  });
}

function usersListQuery(filters?: UserListFilters): string {
  const params = new URLSearchParams(DEFAULT_PAGE_QUERY);
  const status = filters?.status?.trim();
  if (status) {
    params.set("status", status);
  }
  const roleId = filters?.roleId?.trim();
  if (roleId) {
    params.set("roleId", roleId);
  }
  const branchId = filters?.branchId?.trim();
  if (branchId) {
    params.set("branchId", branchId);
  }
  return params.toString();
}

export async function fetchUsers(
  filters?: UserListFilters,
): Promise<UserRecord[]> {
  const path = `${API_ROUTES.users}?${usersListQuery(filters)}`;
  const payload = await request<unknown>(path);
  return parseList(payload);
}

export async function fetchBranches(): Promise<BranchRecord[]> {
  return shareInflight("branches:list", async () => {
    const path = `${API_ROUTES.branches}?${DEFAULT_PAGE_QUERY}`;
    const payload = await request<unknown>(path);
    return parseList(payload).map((row) =>
      normalizeBranchRecord(row as Record<string, unknown>),
    );
  });
}

export async function createBranch(
  body: CreateBranchPayload,
): Promise<BranchRecord> {
  const payload = await request<unknown>(API_ROUTES.branches, {
    method: "POST",
    body,
  });
  return normalizeBranchRecord(payload as Record<string, unknown>);
}

export async function patchBranch(
  branchId: string,
  body: PatchBranchPayload,
): Promise<void> {
  // A desktop receipt edit has to be written to the online shop first;
  // otherwise the next master sync replaces it with the older cloud copy.
  // Branch-name/address-only edits keep the ordinary local path.
  const path =
    IS_DESKTOP && body.receipt
      ? `/api/v1/desktop/branches/${encodeURIComponent(branchId)}`
      : `${API_ROUTES.branches}/${branchId}`;
  await request(path, {
    method: "PATCH",
    body,
  });
}

/**
 * Desktop only: write the clerk's sell/forward/print switches to the online
 * shop first and then to the local branch. This keeps the next master sync
 * from replacing the local choice with the older cloud value. Local-only tills
 * apply the same request locally; a linked till fails closed when the online
 * shop cannot be reached or refuses it.
 */
export async function patchDesktopClerkPolicy(
  branchId: string,
  policy: {
    sellEnabled: boolean;
    forwardEnabled: boolean;
    printReceipt: boolean;
    printUserId: string | null;
  },
): Promise<void> {
  await request(
    `/api/v1/desktop/branches/${encodeURIComponent(branchId)}/clerk-policy`,
    { method: "POST", body: policy },
  );
}

export async function fetchRoles(): Promise<RoleRecord[]> {
  const payload = await request<unknown>(API_ROUTES.roles);
  return parseList(payload);
}

export async function fetchItemTypes(): Promise<ItemTypeRecord[]> {
  return shareInflight("item-types:list", () =>
    request<ItemTypeRecord[]>(API_ROUTES.itemTypes),
  );
}

export async function createItemType(
  body: CreateItemTypePayload,
): Promise<ItemTypeRecord> {
  return request<ItemTypeRecord>(API_ROUTES.itemTypes, {
    method: "POST",
    body,
  });
}

export async function updateItemType(
  id: string,
  body: Partial<CreateItemTypePayload> & {
    active?: boolean;
    clearDefaultMarkup?: boolean;
  },
): Promise<ItemTypeRecord> {
  return request<ItemTypeRecord>(
    `${API_ROUTES.itemTypes}/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body,
    },
  );
}

export async function deleteItemType(id: string): Promise<void> {
  await request(`${API_ROUTES.itemTypes}/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export type AisleRecord = {
  id: string;
  name: string;
  code: string;
  sortOrder: number;
  active: boolean;
  productCount: number;
};

export type CreateAislePayload = {
  name: string;
  code: string;
  sortOrder?: number;
};

export async function fetchAisles(opts?: {
  itemTypeId?: string | null;
}): Promise<AisleRecord[]> {
  const params = new URLSearchParams();
  const itemTypeId = opts?.itemTypeId?.trim();
  if (itemTypeId) params.set("itemTypeId", itemTypeId);
  const suffix = params.toString();
  return request<AisleRecord[]>(
    `${API_ROUTES.aisles}${suffix ? `?${suffix}` : ""}`,
  );
}

export async function fetchUnassignedAisleCount(opts?: {
  itemTypeId?: string | null;
}): Promise<number> {
  const params = new URLSearchParams();
  const itemTypeId = opts?.itemTypeId?.trim();
  if (itemTypeId) params.set("itemTypeId", itemTypeId);
  const suffix = params.toString();
  // Products workspace and the department aisle hook both ask on mount.
  const res = await shareInflight(`aisles/unassigned-count:${suffix}`, () =>
    request<{ count: number }>(
      `${API_ROUTES.aisles}/unassigned-count${suffix ? `?${suffix}` : ""}`,
    ),
  );
  return res.count ?? 0;
}

export async function createAisle(
  body: CreateAislePayload,
): Promise<AisleRecord> {
  return request<AisleRecord>(API_ROUTES.aisles, {
    method: "POST",
    body,
  });
}

export async function updateAisle(
  id: string,
  body: Partial<CreateAislePayload> & { active?: boolean },
): Promise<AisleRecord> {
  return request<AisleRecord>(
    `${API_ROUTES.aisles}/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body,
    },
  );
}

export type StoreItemRecord = {
  id: string;
  name: string;
  barcode: string | null;
  /** Catalogue product this row mirrors, once the store room follows inventory. */
  itemId: string | null;
  quantity: number;
  expiryDate: string | null;
  buyingPrice: number | string | null;
  minStockLevel?: number | string | null;
  reorderLevel?: number | string | null;
  /** Earliest active batch expiry, or the row's own expiry date when not linked. */
  earliestExpiryDate?: string | null;
  lowStock?: boolean;
  /** Estimated cost of what is on hand. */
  stockValue?: number | string | null;
  /** Live on-hand read from inventory; null while the row is not linked. */
  inventoryQuantity: number | string | null;
  /** Name of the linked product, so a renamed row still says what it tracks. */
  inventoryItemName: string | null;
  createdAt: string;
  updatedAt: string;
};

/** How a store room's counts are kept. */
export type StoreRoomMode = "standalone" | "connected";

export type StoreRoomSettingsRecord = {
  /** null until the merchant answers the "follow inventory?" prompt. */
  mode: StoreRoomMode | null;
  connectedAt: string | null;
  /** Ask before more than this leaves stock; null = never ask. */
  approvalThreshold: number | string | null;
  /** When true, nobody may approve a take-out they raised themselves. */
  requireSeparateApprover: boolean;
  itemCount: number;
  linkedCount: number;
  unlinkedCount: number;
  /** Rows auto-linked by barcode during the request that made this connection. */
  linkedNow: number;
};

export type CreateStoreItemPayload = {
  name: string;
  barcode?: string | null;
  quantity: number;
  expiryDate?: string | null;
  buyingPrice?: number | null;
  /** Optional catalogue product to mirror straight away. */
  itemId?: string | null;
};

export type PatchStoreItemPayload = {
  name?: string;
  barcode?: string | null;
  quantity?: number;
  expiryDate?: string | null;
  clearExpiryDate?: boolean;
  buyingPrice?: number | null;
  clearBuyingPrice?: boolean;
  itemId?: string | null;
  clearItemId?: boolean;
};

/** Which way stock moved through the store-room door. */
export type StoreRoomDirection = "in" | "out";

/** What a movement did to stock. `none` = a location memo, not a stock change. */
export type StoreRoomStockEffect = "none" | "decrease" | "increase";

/** Why something left (or entered) the store room. Mirrors `StoreRoomReason`. */
export type StoreRoomReason =
  | "restock_to_shelf"
  | "kitchen_prep"
  | "counter_transfer"
  | "spoilage"
  | "expired"
  | "breakage"
  | "customer_return"
  | "theft"
  | "staff_use"
  | "count_correction"
  | "count_surplus"
  | "other"
  | "received_into_room"
  | "from_purchase_order";

/** Where a movement stands. Only `pending` means stock has NOT moved yet. */
export type StoreRoomMovementStatus = "applied" | "pending" | "rejected";

export type StoreRoomMovementRecord = {
  id: string;
  storeItemId: string | null;
  /** The register row's name at read time; null once the row is deleted. */
  storeItemName: string | null;
  itemId: string | null;
  /** The linked catalogue product's name, when there is one. */
  itemName: string | null;
  direction: StoreRoomDirection;
  reason: StoreRoomReason;
  stockEffect: StoreRoomStockEffect;
  status: StoreRoomMovementStatus;
  quantity: number | string;
  /** Estimated cost of this applied movement, when a buying price was known. */
  value?: number | string | null;
  note: string | null;
  /** The `stock_movements` row this produced, if it moved stock. */
  movementId: string | null;
  /** How many ledger rows were written — a wastage can split across batches. */
  movementCount: number;
  branchId: string | null;
  createdAt: string;
  createdBy: string | null;
  createdByName: string | null;
  decidedAt: string | null;
  decidedBy: string | null;
  decidedByName: string | null;
  decisionNote: string | null;
};

export type StoreRoomActivityRecord = {
  from: string;
  to: string;
  summary: {
    total: number;
    takeOuts: number;
    putIns: number;
    stockLossQuantity: number | string;
    stockLossValue?: number | string;
    /** Waiting on a decision — stock has NOT moved for these. */
    pending: number;
  };
  /** Filter options actually present in the window. */
  facets: {
    actors: { userId: string; name: string; count: number; lossValue?: number | string }[];
    reasons: { reason: StoreRoomReason; count: number; lossValue?: number | string }[];
  };
  movements: StoreRoomMovementRecord[];
};

export type CreateStoreRoomMovementPayload = {
  storeItemId: string;
  direction: StoreRoomDirection;
  reason: StoreRoomReason;
  quantity: number;
  note?: string | null;
  branchId?: string | null;
};

/**
 * The activity trail for a window. The client supplies the window because it knows
 * its own local day; the server has no opinion about what "today" means for a shop.
 */
export async function fetchStoreRoomActivity(params?: {
  from?: string;
  to?: string;
  limit?: number;
  reason?: string;
  createdBy?: string;
  direction?: StoreRoomDirection;
  status?: StoreRoomMovementStatus;
  branchId?: string | null;
}): Promise<StoreRoomActivityRecord> {
  const q = new URLSearchParams();
  if (params?.from) q.set("from", params.from);
  if (params?.to) q.set("to", params.to);
  if (params?.limit != null) q.set("limit", String(params.limit));
  if (params?.reason) q.set("reason", params.reason);
  if (params?.createdBy) q.set("createdBy", params.createdBy);
  if (params?.direction) q.set("direction", params.direction);
  if (params?.status) q.set("status", params.status);
  const branchId = params?.branchId?.trim();
  if (branchId) q.set("branchId", branchId);
  const qs = q.toString();
  return request<StoreRoomActivityRecord>(
    `${API_ROUTES.storeRoomMovements}${qs ? `?${qs}` : ""}`,
  );
}

/**
 * Records one take-out or put-in.
 *
 * `toast: false` because the caller owns the message — the likely failure is a
 * missing permission or not enough stock, and both read better inline than as a
 * generic toast.
 */
export async function postStoreRoomMovement(
  body: CreateStoreRoomMovementPayload,
): Promise<StoreRoomMovementRecord> {
  return request<StoreRoomMovementRecord>(API_ROUTES.storeRoomMovements, {
    method: "POST",
    body,
    toast: false,
    idempotencyKey:
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `store-movement-${Date.now()}`,
  });
}

/**
 * Approve or turn down a pending movement. Approving is where stock actually moves,
 * so it needs inventory write.
 */
export async function decideStoreRoomMovement(
  id: string,
  approve: boolean,
  note?: string | null,
): Promise<StoreRoomMovementRecord> {
  return request<StoreRoomMovementRecord>(
    `${API_ROUTES.storeRoomMovements}/${encodeURIComponent(id)}/${approve ? "approve" : "reject"}`,
    {
      method: "POST",
      body: note?.trim() ? { note: note.trim() } : {},
      toast: false,
    },
  );
}

export type StoreRoomInheritOrderLineRecord = {
  purchaseOrderLineId: string;
  itemId: string;
  itemName: string;
  barcode: string | null;
  qtyOrdered: number | string;
  qtyReceived: number | string;
  remaining: number | string;
  displayToHolderFactor: number | string;
  catalogPackUnit: string;
  storeItemId: string | null;
  onList: boolean;
};

export type StoreRoomInheritOrderPreviewRecord = {
  purchaseOrderId: string;
  poNumber: string;
  status: string;
  deliveryStatus: string | null;
  supplierId: string;
  branchId: string;
  expectedDate: string | null;
  createdAt: string | null;
  alreadyInherited: boolean;
  unpacked: boolean;
  lines: StoreRoomInheritOrderLineRecord[];
};

export type StoreRoomInheritOrderApplyRecord = {
  purchaseOrderId: string;
  poNumber: string;
  createdStoreItems: number;
  movements: number;
  recorded: StoreRoomMovementRecord[];
};

export async function fetchStoreRoomInheritPreview(
  purchaseOrderId: string,
): Promise<StoreRoomInheritOrderPreviewRecord> {
  const q = new URLSearchParams();
  q.set("purchaseOrderId", purchaseOrderId.trim());
  return request<StoreRoomInheritOrderPreviewRecord>(
    `${API_ROUTES.storeRoomInheritOrder}?${q.toString()}`,
    { toast: false },
  );
}

export async function postStoreRoomInheritOrder(body: {
  purchaseOrderId: string;
  confirmDuplicate?: boolean;
  lines: { purchaseOrderLineId: string; quantity: number }[];
  branchId?: string | null;
}): Promise<StoreRoomInheritOrderApplyRecord> {
  return request<StoreRoomInheritOrderApplyRecord>(
    API_ROUTES.storeRoomInheritOrder,
    { method: "POST", body, toast: false },
  );
}

export async function fetchStoreItems(opts?: {
  branchId?: string | null;
}): Promise<StoreItemRecord[]> {
  const params = new URLSearchParams();
  const branchId = opts?.branchId?.trim();
  if (branchId) {
    params.set("branchId", branchId);
  }
  const qs = params.toString();
  return request<StoreItemRecord[]>(
    `${API_ROUTES.storeItems}${qs ? `?${qs}` : ""}`,
  );
}

export async function fetchStoreRoomSettings(opts?: {
  branchId?: string | null;
}): Promise<StoreRoomSettingsRecord> {
  const params = new URLSearchParams();
  const branchId = opts?.branchId?.trim();
  if (branchId) params.set("branchId", branchId);
  const qs = params.toString();
  return request<StoreRoomSettingsRecord>(
    `${API_ROUTES.storeRoomSettings}${qs ? `?${qs}` : ""}`,
  );
}

/**
 * Records the standalone-vs-connected choice, sets or clears the approval threshold,
 * or both. Sending only a threshold leaves the mode alone.
 */
export async function updateStoreRoomSettings(
  patch: {
    mode?: StoreRoomMode;
    approvalThreshold?: number;
    clearApprovalThreshold?: boolean;
    requireSeparateApprover?: boolean;
  },
  opts?: { branchId?: string | null },
): Promise<StoreRoomSettingsRecord> {
  const params = new URLSearchParams();
  const branchId = opts?.branchId?.trim();
  if (branchId) params.set("branchId", branchId);
  const qs = params.toString();
  return request<StoreRoomSettingsRecord>(
    `${API_ROUTES.storeRoomSettings}${qs ? `?${qs}` : ""}`,
    {
      method: "PUT",
      body: patch,
    },
  );
}

export async function createStoreItem(
  body: CreateStoreItemPayload,
  opts?: { branchId?: string | null },
): Promise<StoreItemRecord> {
  const params = new URLSearchParams();
  const branchId = opts?.branchId?.trim();
  if (branchId) {
    params.set("branchId", branchId);
  }
  const qs = params.toString();
  return request<StoreItemRecord>(
    `${API_ROUTES.storeItems}${qs ? `?${qs}` : ""}`,
    {
      method: "POST",
      body,
    },
  );
}

export async function updateStoreItem(
  id: string,
  body: PatchStoreItemPayload,
  opts?: { branchId?: string | null },
): Promise<StoreItemRecord> {
  const params = new URLSearchParams();
  const branchId = opts?.branchId?.trim();
  if (branchId) {
    params.set("branchId", branchId);
  }
  const qs = params.toString();
  return request<StoreItemRecord>(
    `${API_ROUTES.storeItems}/${encodeURIComponent(id)}${qs ? `?${qs}` : ""}`,
    {
      method: "PATCH",
      body,
    },
  );
}

export async function deleteStoreItem(
  id: string,
  opts?: { branchId?: string | null },
): Promise<void> {
  const params = new URLSearchParams();
  const branchId = opts?.branchId?.trim();
  if (branchId) params.set("branchId", branchId);
  const qs = params.toString();
  await request(`${API_ROUTES.storeItems}/${encodeURIComponent(id)}${qs ? `?${qs}` : ""}`, {
    method: "DELETE",
  });
}

/** Uploads a custom department/type tile image and returns the Cloudinary HTTPS URL. */
export async function uploadItemTypeIcon(
  itemTypeId: string,
  file: File,
  businessId: string,
): Promise<string> {
  const id = itemTypeId.trim();
  const bid = businessId.trim();
  if (!id) {
    throw new Error("Item type id is required.");
  }
  if (!bid) {
    throw new Error("Business id is required.");
  }
  const folder = `ub/${bid}/item-types/${id}`;
  const sig = await getCloudinarySignature(folder);
  const result = await uploadToCloudinary(file, sig);
  const url = result.secure_url?.trim();
  if (!url) {
    throw new Error("Upload succeeded but no image URL was returned.");
  }
  return url;
}

export async function fetchCategories(): Promise<CategoryRecord[]> {
  return request<CategoryRecord[]>(API_ROUTES.categories);
}

export async function fetchCategoryTree(): Promise<CategoryTreeNodeRecord[]> {
  return shareInflight("categories:tree", () =>
    request<CategoryTreeNodeRecord[]>(`${API_ROUTES.categories}/tree`),
  );
}

export async function fetchCategoryChildren(
  categoryId: string,
): Promise<CategoryRecord[]> {
  return request<CategoryRecord[]>(
    `${API_ROUTES.categories}/${encodeURIComponent(categoryId.trim())}/children`,
  );
}

export async function fetchCategoryPriceRules(
  categoryId: string,
): Promise<CategoryLinkedPriceRuleRecord[]> {
  return request<CategoryLinkedPriceRuleRecord[]>(
    `/api/v1/categories/${encodeURIComponent(categoryId.trim())}/price-rules`,
  );
}

export async function postCategoryPriceRule(
  categoryId: string,
  body: { ruleId: string; precedence?: number },
): Promise<CategoryLinkedPriceRuleRecord> {
  return request<CategoryLinkedPriceRuleRecord>(
    `/api/v1/categories/${encodeURIComponent(categoryId.trim())}/price-rules`,
    { method: "POST", body },
  );
}

export async function deleteCategoryPriceRule(
  categoryId: string,
  ruleId: string,
): Promise<void> {
  await request(
    `/api/v1/categories/${encodeURIComponent(categoryId.trim())}/price-rules/${encodeURIComponent(ruleId.trim())}`,
    { method: "DELETE" },
  );
}

export async function createCategory(
  payload: CreateCategoryPayload,
): Promise<CategoryRecord> {
  return request<CategoryRecord>(API_ROUTES.categories, {
    method: "POST",
    body: payload,
  });
}

export async function patchCategory(
  categoryId: string,
  body: PatchCategoryPayload,
): Promise<CategoryRecord> {
  return request<CategoryRecord>(`${API_ROUTES.categories}/${categoryId}`, {
    method: "PATCH",
    body,
  });
}

export async function fetchCategoryImages(
  categoryId: string,
): Promise<ItemImageRecord[]> {
  return request<ItemImageRecord[]>(
    `/api/v1/categories/${encodeURIComponent(categoryId.trim())}/images`,
  );
}

export async function uploadCategoryImageToCloudinary(
  categoryId: string,
  file: File,
  opts?: { altText?: string; primary?: boolean },
): Promise<ItemImageRecord> {
  const form = new FormData();
  form.append("file", file);
  if (opts?.altText?.trim()) {
    form.append("altText", opts.altText.trim());
  }
  if (opts?.primary === false) {
    form.append("primary", "false");
  }
  return requestMultipartJson<ItemImageRecord>(
    `/api/v1/categories/${encodeURIComponent(categoryId.trim())}/images/upload`,
    form,
  );
}

export async function deleteCategoryImage(
  categoryId: string,
  imageId: string,
): Promise<void> {
  await request(
    `/api/v1/categories/${encodeURIComponent(categoryId.trim())}/images/${encodeURIComponent(imageId.trim())}`,
    { method: "DELETE" },
  );
}

export async function postCategorySupplierLink(
  categoryId: string,
  body: { supplierId: string; sortOrder?: number; primary?: boolean },
): Promise<CategorySupplierSummaryRecord> {
  return request<CategorySupplierSummaryRecord>(
    `/api/v1/categories/${encodeURIComponent(categoryId.trim())}/supplier-links`,
    { method: "POST", body },
  );
}

export async function patchCategorySupplierLink(
  categoryId: string,
  supplierId: string,
  body: { primary: boolean },
): Promise<CategorySupplierSummaryRecord> {
  return request<CategorySupplierSummaryRecord>(
    `/api/v1/categories/${encodeURIComponent(categoryId.trim())}/supplier-links/${encodeURIComponent(supplierId.trim())}`,
    { method: "PATCH", body },
  );
}

export async function deleteCategorySupplierLink(
  categoryId: string,
  supplierId: string,
): Promise<void> {
  await request(
    `/api/v1/categories/${encodeURIComponent(categoryId.trim())}/supplier-links/${encodeURIComponent(supplierId.trim())}`,
    { method: "DELETE" },
  );
}

export async function createUser(payload: CreateUserPayload): Promise<void> {
  await request(API_ROUTES.users, { method: "POST", body: payload });
}

export async function updateUser(
  userId: string,
  body: PatchUserPayload,
): Promise<void> {
  await request(`${API_ROUTES.users}/${userId}`, { method: "PATCH", body });
}

export async function assignUserRole(
  userId: string,
  roleId: string,
): Promise<void> {
  await request(`${API_ROUTES.users}/${userId}/role`, {
    method: "POST",
    body: { roleId },
  });
}

export async function deactivateUser(userId: string): Promise<void> {
  await request(`${API_ROUTES.users}/${userId}/deactivate`, { method: "POST" });
}

/** Restores a suspended user by setting their status to active. */
export async function reactivateUser(userId: string): Promise<void> {
  await updateUser(userId, { status: "active" });
}

/**
 * Soft-deletes a user (removed from directory and payroll). Owner/admin
 * accounts are rejected by the API.
 */
export async function deleteUser(userId: string): Promise<void> {
  await request(`${API_ROUTES.users}/${userId}`, { method: "DELETE" });
}

/**
 * Signs a user out of every device. Their password/PIN still works, so this is
 * for lost devices and abandoned sessions — deactivate to remove access.
 */
export async function forceLogoutUser(
  userId: string,
): Promise<{ revokedSessions: number }> {
  const payload = await request<{ revokedSessions?: number }>(
    `${API_ROUTES.users}/${userId}/force-logout`,
    { method: "POST" },
  );
  return {
    revokedSessions:
      typeof payload?.revokedSessions === "number" ? payload.revokedSessions : 0,
  };
}

/** Admin sets a user's password (no current-password check). */
export async function setUserPassword(
  userId: string,
  newPassword: string,
): Promise<void> {
  await request(`${API_ROUTES.users}/${userId}/password`, {
    method: "POST",
    body: { newPassword },
  });
}

export type UserPinPayload = {
  hasPin: boolean;
  recoverable: boolean;
  pin: string | null;
};

/** Admin reveal of a user's till PIN (audited). */
export async function fetchUserPin(userId: string): Promise<UserPinPayload> {
  const res = await request<{
    hasPin?: boolean;
    recoverable?: boolean;
    pin?: string | null;
  }>(`${API_ROUTES.users}/${userId}/pin`);
  return {
    hasPin: Boolean(res?.hasPin),
    recoverable: Boolean(res?.recoverable),
    pin: typeof res?.pin === "string" ? res.pin : null,
  };
}

/** Admin sets a user's till PIN (no current-PIN check). */
export async function setUserPin(userId: string, pin: string): Promise<void> {
  await request(`${API_ROUTES.users}/${userId}/pin`, {
    method: "POST",
    body: { pin },
  });
}

/**
 * List the department (item-type) IDs a user is restricted to. Only
 * meaningful for the `grocery_clerk` role today; other roles return an
 * empty list and are unrestricted.
 */
export async function fetchUserItemTypes(userId: string): Promise<string[]> {
  const res = await request<{ itemTypeIds?: string[] }>(
    `${API_ROUTES.users}/${userId}/item-types`,
  );
  return Array.isArray(res?.itemTypeIds) ? res.itemTypeIds : [];
}

/**
 * Replace the user's department assignments. Empty array clears all
 * assignments — for grocery clerks this means they will see no items until
 * an admin assigns at least one department again.
 */
export async function setUserItemTypes(
  userId: string,
  itemTypeIds: string[],
): Promise<string[]> {
  const res = await request<{ itemTypeIds?: string[] }>(
    `${API_ROUTES.users}/${userId}/item-types`,
    {
      method: "PUT",
      body: { itemTypeIds },
    },
  );
  return Array.isArray(res?.itemTypeIds) ? res.itemTypeIds : [];
}

export type CatalogListScope =
  "ALL" | "PARENTS_ONLY" | "VARIANTS_ONLY" | "SKUS_ONLY";

export type PriceStatusFilter =
  | "ALL"
  | "MISSING_BUYING"
  | "MISSING_SELLING"
  | "BOTH_MISSING"
  | "BOTH_SET";

export type PriceStatusCounts = {
  missingBuying: number;
  missingSelling: number;
  bothMissing: number;
  bothSet: number;
};

export type CatalogRowType = "PARENT" | "VARIANT" | "STANDALONE";

export type CatalogListStats = {
  parents: number;
  variants: number;
  standalones: number;
  missingBarcode: number;
  inactive: number;
  missingPrice: number;
  zeroStock: number;
  lowStock: number;
  /** Sellable things (packs plus standalone items), as counted by the server. Family rows are not products. */
  products: number;
  /** Shelf price set and below the buying price. */
  priceLoss: number;
};

/** @deprecated Use CatalogListStats */
export type CatalogRowTypeCounts = CatalogListStats;

export type FetchItemsOpts = {
  categoryId?: string;
  includeCategoryDescendants?: boolean;
  catalogScope?: CatalogListScope;
  /** When set (and catalogScope is ALL), limits rows to these structural buckets. */
  catalogRowTypes?: CatalogRowType[];
  barcode?: string;
  noBarcode?: boolean;
  includeInactive?: boolean;
  /** When true, only inactive catalog rows are returned (AND-combines with other attention filters). */
  inactiveOnly?: boolean;
  /** Sellable SKUs with no open selling price and no bundle price. */
  noPrice?: boolean;
  /** Stocked sellable SKUs with zero on-hand at branchId (requires branchId). */
  zeroStock?: boolean;
  /** Stocked sellable SKUs at/below reorder (or default) at branchId (requires branchId). */
  lowStock?: boolean;
  /** Stocked sellable SKUs with healthy on-hand at branchId (requires branchId). */
  inStock?: boolean;
  /** Buy / cost price missing or ≤ 0. */
  noBuyingPrice?: boolean;
  /** Server-side buying/selling completeness. Pagination stays on the server. */
  priceStatus?: PriceStatusFilter;
  /** Both prices set and sell &lt; buy. */
  priceLoss?: boolean;
  /** Both prices set, sell ≥ buy, but margin % below poorMarginMaxPct (default 15). */
  poorMargin?: boolean;
  /** Max margin percent for poorMargin (0–100). Defaults to 15 on the server. */
  poorMarginMaxPct?: number;
  /**
   * Server catalog list sort (preferred over raw Spring `sort` for profit/margin).
   * See backend `CatalogListSort`.
   */
  listSort?:
    | "NAME_ASC"
    | "NAME_DESC"
    | "SELL_ASC"
    | "SELL_DESC"
    | "BUY_ASC"
    | "BUY_DESC"
    | "PROFIT_DESC"
    | "PROFIT_ASC"
    | "MARGIN_DESC"
    | "MARGIN_ASC";
  page?: number;
  size?: number;
  /** When set, `stockQty` on each row is in-store on-hand at this branch (active batch sum). */
  branchId?: string;
  /** When set, only items with this item type are returned. */
  itemTypeId?: string;
  /** When set, only items in this shelf zone are returned. */
  aisleId?: string;
  /** When true, only items with no shelf zone are returned. */
  aisleUnset?: boolean;
  /** When set, omits items that already have a non-deleted supplier link to this supplier (e.g. supplier catalog picker). */
  excludeLinkedSupplierId?: string;
  /** Only products linked to this supplier (the item or its parent). */
  linkedSupplierId?: string;
  /** Spring Data sort tuples, e.g. `[{ property: 'name', direction: 'asc' }]`. */
  sort?: Array<{ property: string; direction: "asc" | "desc" }>;
  /**
   * POS catalog search: attempt refresh on 401 but never hard-redirect to login.
   * Implies toast suppression.
   */
  softAuth?: boolean;
  /** Abort superseded catalog searches. */
  signal?: AbortSignal;
};

export type ItemsPageResult<T> = {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
  last: boolean;
  first: boolean;
};

export async function fetchItemsPage(
  search: string | undefined,
  opts?: FetchItemsOpts,
): Promise<ItemsPageResult<ItemSummaryRecord>> {
  const params = new URLSearchParams();
  params.set("page", String(opts?.page ?? 0));
  params.set("size", String(opts?.size ?? 100));
  if (search?.trim()) {
    params.set("search", search.trim());
  }
  if (opts?.catalogScope && opts.catalogScope !== "ALL") {
    params.set("catalogScope", opts.catalogScope);
  }
  for (const rowType of opts?.catalogRowTypes ?? []) {
    params.append("catalogRowTypes", rowType);
  }
  if (opts?.categoryId?.trim()) {
    params.set("categoryId", opts.categoryId.trim());
    if (opts.includeCategoryDescendants) {
      params.set("includeCategoryDescendants", "true");
    }
  }
  if (opts?.barcode?.trim()) {
    params.set("barcode", opts.barcode.trim());
  }
  if (opts?.noBarcode) {
    params.set("noBarcode", "true");
  }
  if (opts?.includeInactive) {
    params.set("includeInactive", "true");
  }
  if (opts?.inactiveOnly) {
    params.set("inactiveOnly", "true");
  }
  if (opts?.noPrice) {
    params.set("noPrice", "true");
  }
  if (opts?.zeroStock) {
    params.set("zeroStock", "true");
  }
  if (opts?.lowStock) {
    params.set("lowStock", "true");
  }
  if (opts?.inStock) {
    params.set("inStock", "true");
  }
  if (opts?.noBuyingPrice) {
    params.set("noBuyingPrice", "true");
  }
  if (opts?.priceStatus && opts.priceStatus !== "ALL") {
    params.set("priceStatus", opts.priceStatus);
  }
  if (opts?.priceLoss) {
    params.set("priceLoss", "true");
  }
  if (opts?.poorMargin) {
    params.set("poorMargin", "true");
  }
  if (
    opts?.poorMarginMaxPct != null &&
    Number.isFinite(opts.poorMarginMaxPct)
  ) {
    params.set("poorMarginMaxPct", String(opts.poorMarginMaxPct));
  }
  if (opts?.listSort) {
    params.set("listSort", opts.listSort);
  }
  if (opts?.itemTypeId?.trim()) {
    params.set("itemTypeId", opts.itemTypeId.trim());
  }
  if (opts?.aisleUnset) {
    params.set("aisleUnset", "true");
  } else if (opts?.aisleId?.trim()) {
    params.set("aisleId", opts.aisleId.trim());
  }
  const exSup = opts?.excludeLinkedSupplierId?.trim();
  if (exSup) {
    params.set("excludeLinkedSupplierId", exSup);
  }
  const linkedSup = opts?.linkedSupplierId?.trim();
  if (linkedSup) {
    params.set("linkedSupplierId", linkedSup);
  }
  const stockBr = opts?.branchId?.trim();
  if (stockBr) {
    params.set("branchId", stockBr);
  }
  for (const s of opts?.sort ?? []) {
    const p = s.property?.trim();
    if (!p) {
      continue;
    }
    const d = s.direction === "desc" ? "desc" : "asc";
    params.append("sort", `${p},${d}`);
  }
  const path = `${API_ROUTES.items}?${params.toString()}`;
  const raw = await request<unknown>(path, {
    softAuth: opts?.softAuth,
    signal: opts?.signal,
    toast: opts?.softAuth ? false : undefined,
  });
  const content = extractPageContent<ItemSummaryRecord>(raw);
  const meta = extractSpringPageMeta(raw);
  if (!meta) {
    return {
      content,
      totalElements: content.length,
      totalPages: content.length > 0 ? 1 : 0,
      number: 0,
      size: content.length,
      last: true,
      first: true,
    };
  }
  return { content, ...meta };
}

export async function fetchPriceStatusCounts(
  search: string | undefined,
  opts?: FetchItemsOpts,
): Promise<PriceStatusCounts> {
  const params = new URLSearchParams();
  if (search?.trim()) params.set("search", search.trim());
  if (opts?.catalogScope && opts.catalogScope !== "ALL") {
    params.set("catalogScope", opts.catalogScope);
  }
  for (const rowType of opts?.catalogRowTypes ?? []) {
    params.append("catalogRowTypes", rowType);
  }
  if (opts?.categoryId?.trim()) {
    params.set("categoryId", opts.categoryId.trim());
    if (opts.includeCategoryDescendants) {
      params.set("includeCategoryDescendants", "true");
    }
  }
  if (opts?.barcode?.trim()) params.set("barcode", opts.barcode.trim());
  if (opts?.noBarcode) params.set("noBarcode", "true");
  if (opts?.includeInactive) params.set("includeInactive", "true");
  if (opts?.inactiveOnly) params.set("inactiveOnly", "true");
  if (opts?.noPrice) params.set("noPrice", "true");
  if (opts?.zeroStock) params.set("zeroStock", "true");
  if (opts?.lowStock) params.set("lowStock", "true");
  if (opts?.inStock) params.set("inStock", "true");
  if (opts?.noBuyingPrice) params.set("noBuyingPrice", "true");
  if (opts?.priceLoss) params.set("priceLoss", "true");
  if (opts?.poorMargin) {
    params.set("poorMargin", "true");
    if (opts.poorMarginMaxPct != null) {
      params.set("poorMarginMaxPct", String(opts.poorMarginMaxPct));
    }
  }
  if (opts?.itemTypeId?.trim()) params.set("itemTypeId", opts.itemTypeId.trim());
  const linkedSup = opts?.linkedSupplierId?.trim();
  if (linkedSup) params.set("linkedSupplierId", linkedSup);
  if (opts?.aisleUnset) {
    params.set("aisleUnset", "true");
  } else if (opts?.aisleId?.trim()) {
    params.set("aisleId", opts.aisleId.trim());
  }
  const stockBr = opts?.branchId?.trim();
  if (stockBr) params.set("branchId", stockBr);
  const raw = await request<Record<string, unknown>>(
    `${API_ROUTES.items}/price-status-counts?${params.toString()}`,
  );
  return {
    missingBuying: Number(raw?.missingBuying ?? 0),
    missingSelling: Number(raw?.missingSelling ?? 0),
    bothMissing: Number(raw?.bothMissing ?? 0),
    bothSet: Number(raw?.bothSet ?? 0),
  };
}

export type BulkPriceMode =
  | "SET_AMOUNT"
  | "INCREASE_PERCENT"
  | "DECREASE_PERCENT"
  | "PERCENT_OF_COUNTERPART";

export type PriceRounding = "NONE" | "NEAREST_1" | "NEAREST_5" | "NEAREST_10";

export type BulkPriceSide = {
  mode: BulkPriceMode;
  value: number;
  overwriteExisting: boolean;
};

export type BulkPriceRequest = {
  itemIds?: string[];
  selectAllMatching: boolean;
  excludedItemIds?: string[];
  search?: string;
  barcode?: string;
  categoryId?: string;
  includeCategoryDescendants?: boolean;
  noBarcode?: boolean;
  includeInactive?: boolean;
  inactiveOnly?: boolean;
  noPrice?: boolean;
  zeroStock?: boolean;
  lowStock?: boolean;
  inStock?: boolean;
  noBuyingPrice?: boolean;
  priceLoss?: boolean;
  poorMargin?: boolean;
  poorMarginMaxPct?: number;
  catalogScope?: CatalogListScope;
  catalogRowTypes?: CatalogRowType[];
  branchId?: string;
  itemTypeId?: string;
  linkedSupplierId?: string;
  aisleId?: string;
  aisleUnset?: boolean;
  priceStatus?: PriceStatusFilter;
  buying?: BulkPriceSide | null;
  selling?: BulkPriceSide | null;
  rounding: PriceRounding;
  acknowledgeLosses?: boolean;
};

export type BulkPricePreviewRow = {
  id: string;
  name: string;
  currentBuying: number | string | null;
  newBuying: number | string | null;
  currentSelling: number | string | null;
  newSelling: number | string | null;
  buyingChanged: boolean;
  sellingChanged: boolean;
  skippedExisting: boolean;
  loss: boolean;
  lowMargin: boolean;
};

export type BulkPricePreview = {
  matched: number;
  affected: number;
  skippedExisting: number;
  unchanged: number;
  losses: number;
  lowMargin: number;
  lowMarginPct: number | string;
  truncated: boolean;
  requiresLossAcknowledgement: boolean;
  rows: BulkPricePreviewRow[];
};

export type BulkPriceApplyResult = {
  updated: number;
  skippedExisting: number;
  unchanged: number;
  losses: number;
  lowMargin: number;
};

function bulkPriceBody(body: BulkPriceRequest): BulkPriceRequest {
  const flag = (value: boolean | null | undefined) => value === true;
  const side = (value: BulkPriceSide | null | undefined) =>
    value
      ? { ...value, overwriteExisting: flag(value.overwriteExisting) }
      : null;
  return {
    ...body,
    selectAllMatching: flag(body.selectAllMatching),
    includeCategoryDescendants: flag(body.includeCategoryDescendants),
    noBarcode: flag(body.noBarcode),
    includeInactive: flag(body.includeInactive),
    inactiveOnly: flag(body.inactiveOnly),
    noPrice: flag(body.noPrice),
    zeroStock: flag(body.zeroStock),
    lowStock: flag(body.lowStock),
    inStock: flag(body.inStock),
    noBuyingPrice: flag(body.noBuyingPrice),
    priceLoss: flag(body.priceLoss),
    poorMargin: flag(body.poorMargin),
    aisleUnset: flag(body.aisleUnset),
    acknowledgeLosses: flag(body.acknowledgeLosses),
    buying: side(body.buying),
    selling: side(body.selling),
  };
}

export async function previewBulkPrices(
  body: BulkPriceRequest,
): Promise<BulkPricePreview> {
  return request<BulkPricePreview>(`${API_ROUTES.items}/bulk-prices/preview`, {
    method: "POST",
    body: bulkPriceBody(body),
  });
}

export async function applyBulkPrices(
  body: BulkPriceRequest,
): Promise<BulkPriceApplyResult> {
  return request<BulkPriceApplyResult>(`${API_ROUTES.items}/bulk-prices`, {
    method: "POST",
    body: bulkPriceBody(body),
  });
}

export async function fetchCatalogListStats(
  search: string | undefined,
  opts?: Omit<
    FetchItemsOpts,
    | "page"
    | "size"
    | "sort"
    | "catalogRowTypes"
    | "noBarcode"
    | "includeInactive"
    | "inactiveOnly"
    | "noPrice"
    | "zeroStock"
    | "lowStock"
  >,
): Promise<CatalogListStats> {
  const params = new URLSearchParams();
  if (search?.trim()) {
    params.set("search", search.trim());
  }
  if (opts?.catalogScope && opts.catalogScope !== "ALL") {
    params.set("catalogScope", opts.catalogScope);
  }
  if (opts?.categoryId?.trim()) {
    params.set("categoryId", opts.categoryId.trim());
    if (opts.includeCategoryDescendants) {
      params.set("includeCategoryDescendants", "true");
    }
  }
  if (opts?.barcode?.trim()) {
    params.set("barcode", opts.barcode.trim());
  }
  if (opts?.itemTypeId?.trim()) {
    params.set("itemTypeId", opts.itemTypeId.trim());
  }
  if (opts?.aisleUnset) {
    params.set("aisleUnset", "true");
  } else if (opts?.aisleId?.trim()) {
    params.set("aisleId", opts.aisleId.trim());
  }
  const exSup = opts?.excludeLinkedSupplierId?.trim();
  if (exSup) {
    params.set("excludeLinkedSupplierId", exSup);
  }
  const linkedSup = opts?.linkedSupplierId?.trim();
  if (linkedSup) {
    params.set("linkedSupplierId", linkedSup);
  }
  const stockBr = opts?.branchId?.trim();
  if (stockBr) {
    params.set("branchId", stockBr);
  }
  const path = `${API_ROUTES.items}/row-type-counts?${params.toString()}`;
  // Onboarding provider and the merchant guide both ask for the same counts on
  // a cold load; one aggregation answers both.
  const raw = await shareInflight(`items/row-type-counts:${params.toString()}`, () =>
    request<Record<string, unknown>>(path),
  );
  return {
    parents: Number(raw?.parents ?? 0),
    variants: Number(raw?.variants ?? 0),
    standalones: Number(raw?.standalones ?? 0),
    missingBarcode: Number(raw?.missingBarcode ?? raw?.missing_barcode ?? 0),
    inactive: Number(raw?.inactive ?? 0),
    missingPrice: Number(raw?.missingPrice ?? raw?.missing_price ?? 0),
    zeroStock: Number(raw?.zeroStock ?? raw?.zero_stock ?? 0),
    lowStock: Number(raw?.lowStock ?? raw?.low_stock ?? 0),
    // An older server doesn't send the total; packs plus standalone items is the same figure.
    products: Number(
      raw?.products ??
        Number(raw?.variants ?? 0) + Number(raw?.standalones ?? 0),
    ),
    priceLoss: Number(raw?.priceLoss ?? raw?.price_loss ?? 0),
  };
}

/** @deprecated Use fetchCatalogListStats */
export async function fetchCatalogRowTypeCounts(
  search: string | undefined,
  opts?: Omit<
    FetchItemsOpts,
    "page" | "size" | "sort" | "catalogRowTypes" | "branchId"
  >,
): Promise<CatalogListStats> {
  const { noBarcode: _nb, includeInactive: _ia, ...rest } = opts ?? {};
  return fetchCatalogListStats(search, rest);
}

export async function fetchItems(
  search?: string,
  opts?: FetchItemsOpts,
): Promise<ItemSummaryRecord[]> {
  const page = await fetchItemsPage(search?.trim() || undefined, {
    ...opts,
    page: opts?.page ?? 0,
    size: opts?.size ?? 100,
  });
  return page.content;
}

/** Unified activity / audit log — mirrors backend `AuditEventResponse`. */
export type AuditEventCategory =
  | "SECURITY"
  | "STAFF"
  | "SALES"
  | "CASH_DRAWER"
  | "INVENTORY"
  | "ORDERS"
  | "CUSTOMERS"
  | "PRODUCTS"
  | "SUPPLIERS"
  | "SYSTEM"
  | "FINANCE";

export type AuditEventSeverity = "DEBUG" | "INFO" | "WARN" | "ERROR" | "CRITICAL";

export type AuditEventActorType =
  | "USER"
  | "API_KEY"
  | "SYSTEM"
  | "SCHEDULER"
  | "ANONYMOUS";

export type AuditEventRecord = {
  id: string;
  businessId: string;
  branchId: string | null;
  category: AuditEventCategory;
  eventType: string;
  severity: AuditEventSeverity;
  actorId: string | null;
  actorType: AuditEventActorType;
  actorName: string | null;
  targetType: string | null;
  targetId: string | null;
  targetLabel: string | null;
  /** Display name when the target is a staff user of this business. */
  targetName?: string | null;
  sessionId: string | null;
  correlationId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  source: string | null;
  terminalId: string | null;
  shiftId: string | null;
  /** JSON-encoded strings from the API — parse before rendering. */
  oldState: string | null;
  newState: string | null;
  diff: string | null;
  reason: string | null;
  metadata: string | null;
  createdAt: string;
};

export type AuditEventFilters = {
  branchId?: string | null;
  category?: AuditEventCategory | null;
  eventType?: string | null;
  /** Any of these event types (server joins with OR). Ignored when `eventType` is set. */
  eventTypes?: string[] | null;
  actorId?: string | null;
  severity?: AuditEventSeverity | null;
  /** Inclusive lower bound — WARN surfaces WARN/ERROR/CRITICAL (failures view). */
  minSeverity?: AuditEventSeverity | null;
  /** ISO instant. */
  from?: string | null;
  to?: string | null;
  page?: number;
  size?: number;
};

export type AuditEventSummary = {
  total: number;
  bySeverity: Partial<Record<AuditEventSeverity, number>>;
  byCategory: Partial<Record<AuditEventCategory, number>>;
  /** Count per `eventType` — what the diary's attention chips read. */
  byEventType: Record<string, number>;
};

function auditEventParams(
  filters: AuditEventFilters,
  pageable: boolean,
): URLSearchParams {
  const params = new URLSearchParams();
  if (pageable) {
    params.set("page", String(filters.page ?? 0));
    params.set("size", String(filters.size ?? 50));
  }
  if (filters.branchId?.trim()) {
    params.set("branchId", filters.branchId.trim());
  }
  if (filters.category) {
    params.set("category", filters.category);
  }
  if (filters.eventType?.trim()) {
    params.set("eventType", filters.eventType.trim());
  } else if (filters.eventTypes && filters.eventTypes.length > 0) {
    params.set("eventTypes", filters.eventTypes.join(","));
  }
  if (filters.actorId?.trim()) {
    params.set("actorId", filters.actorId.trim());
  }
  if (filters.severity) {
    params.set("severity", filters.severity);
  }
  if (filters.minSeverity) {
    params.set("minSeverity", filters.minSeverity);
  }
  if (filters.from) {
    params.set("from", filters.from);
  }
  if (filters.to) {
    params.set("to", filters.to);
  }
  return params;
}

export async function fetchAuditEvents(
  filters: AuditEventFilters = {},
): Promise<ItemsPageResult<AuditEventRecord>> {
  const raw = await request<unknown>(
    `${API_ROUTES.auditEvents}?${auditEventParams(filters, true).toString()}`,
  );
  const content = extractPageContent<AuditEventRecord>(raw);
  const meta = extractSpringPageMeta(raw);
  if (!meta) {
    return {
      content,
      totalElements: content.length,
      totalPages: content.length > 0 ? 1 : 0,
      number: 0,
      size: content.length,
      last: true,
      first: true,
    };
  }
  return { content, ...meta };
}

/** Period totals for the activity-log header cards (ignores page/size). */
export async function fetchAuditEventSummary(
  filters: Omit<AuditEventFilters, "page" | "size"> = {},
): Promise<AuditEventSummary> {
  const raw = await request<unknown>(
    `${API_ROUTES.auditEvents}/summary?${auditEventParams(filters, false).toString()}`,
  );
  const record = (raw ?? {}) as Record<string, unknown>;
  return {
    total: Number(record.total ?? 0),
    bySeverity: (record.bySeverity ?? {}) as Partial<
      Record<AuditEventSeverity, number>
    >,
    byCategory: (record.byCategory ?? {}) as Partial<
      Record<AuditEventCategory, number>
    >,
    byEventType: (record.byEventType ?? {}) as Record<string, number>,
  };
}

export async function fetchItemById(
  itemId: string,
  opts?: { branchId?: string | null; toast?: boolean },
): Promise<ItemDetailRecord> {
  const params = new URLSearchParams();
  const branchId = opts?.branchId?.trim();
  if (branchId) {
    params.set("branchId", branchId);
  }
  const qs = params.toString();
  return request<ItemDetailRecord>(
    `${API_ROUTES.items}/${encodeURIComponent(itemId.trim())}${qs ? `?${qs}` : ""}`,
    { toast: opts?.toast },
  );
}

export type ItemTimelineEntryRecord = {
  id: string;
  kind: "audit" | "stock" | string;
  eventType: string;
  title: string;
  summary: string | null;
  actorName: string | null;
  branchId: string | null;
  source: string | null;
  quantityDelta: number | string | null;
  referenceType: string | null;
  referenceId: string | null;
  metadata: string | null;
  createdAt: string;
};

export type ItemTimelineRecord = {
  itemId: string;
  entries: ItemTimelineEntryRecord[];
};

export type ItemScanSource =
  | "catalog"
  | "stock_take"
  | "missing_barcodes"
  | "camera"
  | "daily_audit";

export async function fetchItemTimeline(
  itemId: string,
  opts?: { limit?: number },
): Promise<ItemTimelineRecord> {
  const params = new URLSearchParams();
  if (opts?.limit != null) {
    params.set("limit", String(opts.limit));
  }
  const qs = params.toString();
  return request<ItemTimelineRecord>(
    `${API_ROUTES.items}/${encodeURIComponent(itemId.trim())}/timeline${qs ? `?${qs}` : ""}`,
  );
}

export type ItemEconomicsDayPoint = {
  date: string;
  unitsSold: number | string;
  revenue: number | string;
};

export type ItemSaleHistoryRow = {
  saleId: string;
  receiptNo: number | null;
  soldAt: string;
  branchId: string | null;
  branchName: string | null;
  itemId: string;
  quantity: number | string;
  unitPrice: number | string;
  lineTotal: number | string;
  costTotal: number | string;
  profit: number | string;
  customerId: string | null;
  customerName: string | null;
};

export type ItemCustomerBuyRow = {
  customerId: string | null;
  customerName: string;
  quantity: number | string;
  spend: number | string;
  saleCount: number | string;
  lastSoldAt: string | null;
};

export type ItemPurchaseHistoryRow = {
  invoiceId: string;
  invoiceNumber: string;
  invoiceDate: string;
  supplierId: string;
  supplierName: string;
  itemId: string;
  quantity: number | string;
  unitCost: number | string;
  lineTotal: number | string;
  status: string;
};

export type ItemSupplierSpendRow = {
  supplierId: string;
  supplierName: string;
  quantity: number | string;
  spend: number | string;
};

export type ItemEconomicsRecord = {
  itemId: string;
  name: string;
  includesVariants: boolean;
  skuCount: number;
  unitsSold: number | string;
  unitsSold7d: number | string;
  unitsSold30d: number | string;
  revenue: number | string;
  costOfGoods: number | string;
  grossProfit: number | string;
  saleCount: number | string;
  lastSoldAt: string | null;
  supplierSpend: number | string;
  unitsBought: number | string;
  onHand: number | string;
  last30Days: ItemEconomicsDayPoint[];
  buyers: ItemCustomerBuyRow[];
  supplierSpendBreakdown: ItemSupplierSpendRow[];
  sales: ItemSaleHistoryRow[];
  purchases: ItemPurchaseHistoryRow[];
};

export async function fetchItemEconomics(
  itemId: string,
): Promise<ItemEconomicsRecord> {
  return request<ItemEconomicsRecord>(
    `${API_ROUTES.items}/${encodeURIComponent(itemId.trim())}/economics`,
  );
}

/** Fire-and-forget friendly: records intentional non-POS scans on an item timeline. */
export async function recordItemScan(
  itemId: string,
  body: {
    source: ItemScanSource;
    barcode?: string | null;
    branchId?: string | null;
    sessionId?: string | null;
  },
): Promise<void> {
  await request<void>(
    `${API_ROUTES.items}/${encodeURIComponent(itemId.trim())}/scans`,
    {
      method: "POST",
      body: {
        source: body.source,
        barcode: body.barcode?.trim() || undefined,
        branchId: body.branchId?.trim() || undefined,
        sessionId: body.sessionId?.trim() || undefined,
      },
    },
  );
}

export async function fetchItemSupplierLinks(
  itemId: string,
): Promise<ItemSupplierLinkRecord[]> {
  return request<ItemSupplierLinkRecord[]>(
    `${API_ROUTES.items}/${itemId}/supplier-links`,
  );
}

export async function fetchSuggestedNextSku(opts?: {
  /** Category chosen for a new parent — drives SKU prefix from category slug. */
  categoryId?: string;
  /** Parent item when adding a variant — drives `{parentSku}-{option}` pattern. */
  parentItemId?: string;
  /** Option label for variant — included in the suggested segment. */
  variantName?: string;
  brand?: string;
  size?: string;
}): Promise<SuggestedSkuResponse> {
  const params = new URLSearchParams();
  const categoryId = opts?.categoryId?.trim();
  const parentItemId = opts?.parentItemId?.trim();
  const variantName = opts?.variantName?.trim();
  const brand = opts?.brand?.trim();
  const size = opts?.size?.trim();
  if (categoryId) {
    params.set("categoryId", categoryId);
  }
  if (parentItemId) {
    params.set("parentItemId", parentItemId);
  }
  if (variantName) {
    params.set("variantName", variantName);
  }
  if (brand) {
    params.set("brand", brand);
  }
  if (size) {
    params.set("size", size);
  }
  const q = params.toString();
  const path =
    q.length > 0
      ? `${API_ROUTES.items}/next-sku?${q}`
      : `${API_ROUTES.items}/next-sku`;
  return request<SuggestedSkuResponse>(path);
}

/** Drop whitespace-only sku so the server treats the field as omitted and can auto-allocate. */
function createPayloadWithoutBlankSku<T extends { sku?: string }>(body: T): T {
  const next = { ...body };
  if (next.sku !== undefined && next.sku.trim().length === 0) {
    delete next.sku;
  }
  return next;
}

export async function createItem(
  payload: CreateItemPayload,
): Promise<ItemCreateResponse> {
  const created = await request<ItemCreateResponse>(API_ROUTES.items, {
    method: "POST",
    body: createPayloadWithoutBlankSku({ ...payload }),
  });
  const { notifyTenantCatalogChanged } =
    await import("@/lib/tenant-catalog-events");
  notifyTenantCatalogChanged();
  return created;
}

export type PosQuickCreateVariantLinePayload = {
  variantName: string;
  barcode?: string;
  unitPrice: number;
  buyingPrice?: number;
  /** Opening on-hand qty at the till branch (defaults to 1 on the server). */
  initialStockQty?: number;
};

export type PosQuickCreateItemPayload = {
  name: string;
  itemTypeId: string;
  barcode?: string;
  categoryId?: string;
  unitType?: string;
  branchId?: string;
  /** Required for standalone / link-as-variant; ignored when createAsGroup. */
  unitPrice?: number;
  buyingPrice?: number;
  /** Opening on-hand qty at the till branch (defaults to 1 on the server). */
  initialStockQty?: number;
  /**
   * Link as a variant: pass a parent (creates a child) or another variant
   * (creates a sibling under the same parent).
   */
  relatedItemId?: string;
  /** Option label when linking as a variant (defaults to name on the server). */
  variantName?: string;
  /**
   * Create a non-sellable parent group named `name`, then each entry in `variants`.
   * Response is the first sellable variant.
   */
  createAsGroup?: boolean;
  variants?: PosQuickCreateVariantLinePayload[];
};

/** Cashier quick-create (sales.sell + admin-enabled flag, or catalog write). */
export async function createPosQuickItem(
  payload: PosQuickCreateItemPayload,
): Promise<ItemCreateResponse> {
  const created = await request<ItemCreateResponse>("/api/v1/pos/quick-items", {
    method: "POST",
    body: payload,
    idempotencyKey:
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `pos-qi-${Date.now()}`,
  });
  const { notifyTenantCatalogChanged } =
    await import("@/lib/tenant-catalog-events");
  notifyTenantCatalogChanged();
  return created;
}

/** Cashier cart: mark catalog item as sold by weight (flag or catalog write). */
export async function setPosItemWeighed(
  itemId: string,
  weighed: boolean,
): Promise<{ id: string; isWeighed: boolean; unitType?: string }> {
  const updated = await request<{
    id: string;
    isWeighed: boolean;
    unitType?: string;
  }>(`/api/v1/pos/items/${encodeURIComponent(itemId.trim())}/weighed`, {
    method: "PUT",
    body: { weighed },
  });
  const { notifyTenantCatalogChanged } =
    await import("@/lib/tenant-catalog-events");
  notifyTenantCatalogChanged();
  return updated;
}

export async function fetchSupplierItemLinks(
  supplierId: string,
  opts?: { branchId?: string | null; toast?: boolean },
): Promise<SupplierItemLinkRecord[]> {
  const branchId = opts?.branchId?.trim();
  const q =
    branchId != null && branchId !== ""
      ? `?branchId=${encodeURIComponent(branchId)}`
      : "";
  return request<SupplierItemLinkRecord[]>(
    `/api/v1/suppliers/${encodeURIComponent(supplierId.trim())}/item-links${q}`,
    opts?.toast === undefined ? undefined : { toast: opts.toast },
  );
}

export async function addItemSupplierLink(
  itemId: string,
  body: AddItemSupplierLinkPayload,
): Promise<void> {
  await request(`${API_ROUTES.items}/${itemId}/supplier-links`, {
    method: "POST",
    body,
  });
}

export async function deleteItemSupplierLink(
  itemId: string,
  linkId: string,
): Promise<void> {
  await request(
    `${API_ROUTES.items}/${encodeURIComponent(itemId.trim())}/supplier-links/${encodeURIComponent(linkId.trim())}`,
    {
      method: "DELETE",
    },
  );
}

export async function postItemSupplierLinkSetPrimary(
  itemId: string,
  linkId: string,
): Promise<void> {
  await request(
    `${API_ROUTES.items}/${encodeURIComponent(itemId.trim())}/supplier-links/${encodeURIComponent(linkId.trim())}/set-primary`,
    { method: "POST" },
  );
}

export type PatchItemSupplierLinkPayload = {
  supplierSku?: string;
  defaultCostPrice?: number;
  packSize?: number;
  packUnit?: string;
};

export async function patchItemSupplierLink(
  itemId: string,
  linkId: string,
  body: PatchItemSupplierLinkPayload,
): Promise<ItemSupplierLinkRecord> {
  return request<ItemSupplierLinkRecord>(
    `${API_ROUTES.items}/${encodeURIComponent(itemId.trim())}/supplier-links/${encodeURIComponent(linkId.trim())}`,
    { method: "PATCH", body },
  );
}

// ── Item pack options (multi-pack purchase shapes on a catalog item) ────────

export type ItemPackOptionRecord = {
  id: string;
  label: string | null;
  packUnit: string;
  unitsPerPack: number;
  /** Price for ONE pack; null = ask. */
  defaultPackPrice: number | null;
  barcode: string | null;
  skuSuffix: string | null;
  sortOrder: number;
  active: boolean;
  /** Optional second packaging level: outer unit → inner package → base item. */
  innerPackUnit?: string | null;
  innerPackCount?: number | string | null;
  baseUnitsPerInner?: number | string | null;
  /** Pre-selected purchase unit on new receipts; at most one per item. */
  defaultPurchase?: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CreateItemPackOptionPayload = {
  label?: string | null;
  packUnit: string;
  /** Must be > 1. */
  unitsPerPack: number;
  defaultPackPrice?: number | null;
  barcode?: string | null;
  skuSuffix?: string | null;
  sortOrder?: number;
  active?: boolean;
  /** Outer unit → inner package → base item (all three or none). */
  innerPackUnit?: string | null;
  innerPackCount?: number | null;
  baseUnitsPerInner?: number | null;
  defaultPurchase?: boolean;
};

export type PatchItemPackOptionPayload = Partial<CreateItemPackOptionPayload>;

export async function fetchItemPackOptions(
  itemId: string,
): Promise<ItemPackOptionRecord[]> {
  return request<ItemPackOptionRecord[]>(
    `${API_ROUTES.items}/${encodeURIComponent(itemId.trim())}/pack-options`,
  );
}

export async function createItemPackOption(
  itemId: string,
  body: CreateItemPackOptionPayload,
): Promise<ItemPackOptionRecord> {
  return request<ItemPackOptionRecord>(
    `${API_ROUTES.items}/${encodeURIComponent(itemId.trim())}/pack-options`,
    { method: "POST", body },
  );
}

export async function patchItemPackOption(
  itemId: string,
  optionId: string,
  body: PatchItemPackOptionPayload,
): Promise<ItemPackOptionRecord> {
  return request<ItemPackOptionRecord>(
    `${API_ROUTES.items}/${encodeURIComponent(itemId.trim())}/pack-options/${encodeURIComponent(optionId.trim())}`,
    { method: "PATCH", body },
  );
}

export async function deleteItemPackOption(
  itemId: string,
  optionId: string,
): Promise<void> {
  await request(
    `${API_ROUTES.items}/${encodeURIComponent(itemId.trim())}/pack-options/${encodeURIComponent(optionId.trim())}`,
    { method: "DELETE" },
  );
}

/** A trade order as the supplier's shop sees it. `lines` is absent in a list. */
export type SalesOrder = {
  id: string;
  code: string;
  status: string;
  currency: string;
  total: number;
  buyerName: string;
  buyerPhone: string;
  buyerEmail?: string | null;
  buyerBusinessName?: string | null;
  notes?: string | null;
  createdAt: string;
  /** "prepaid", or "credit" when the buyer's number has an approved account with this shop. */
  paymentTerms?: string | null;
  /** True when a signed-in marketplace buyer placed it for a shop they are staff of. */
  buyerVerified?: boolean;
  /** True when this order took the buyer's account over its credit limit. */
  overCreditLimit?: boolean;
  lines?: {
    id: string;
    itemId: string;
    itemName: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    status: string;
    acceptedQty?: number | null;
  }[];
};

export async function fetchSalesOrders(status?: string): Promise<SalesOrder[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  return request<SalesOrder[]>(`${API_ROUTES.salesOrders}${query}`);
}

export async function fetchSalesOrder(orderId: string): Promise<SalesOrder> {
  return request<SalesOrder>(`${API_ROUTES.salesOrders}/${encodeURIComponent(orderId.trim())}`);
}

/** For every line, how much will be supplied: all of it, less, or 0 for none. */
/** A supplier's "This is wrong" appeal on one counted order. Posted to its support chat with the order attached. */
export async function appealSalesOrder(orderId: string, reason: string): Promise<{ id: string }> {
  return request<{ id: string }>(`${API_ROUTES.salesOrders}/${encodeURIComponent(orderId.trim())}/appeal`, {
    method: "POST",
    body: { reason },
  });
}

export async function answerSalesOrder(
  orderId: string,
  lines: { lineId: string; acceptedQty: number }[],
): Promise<SalesOrder> {
  return request<SalesOrder>(`${API_ROUTES.salesOrders}/${encodeURIComponent(orderId.trim())}/answer`, {
    method: "POST",
    body: { lines },
  });
}

export async function dispatchSalesOrder(orderId: string): Promise<SalesOrder> {
  return request<SalesOrder>(`${API_ROUTES.salesOrders}/${encodeURIComponent(orderId.trim())}/dispatch`, {
    method: "POST",
  });
}

export async function cancelSalesOrder(orderId: string): Promise<SalesOrder> {
  return request<SalesOrder>(`${API_ROUTES.salesOrders}/${encodeURIComponent(orderId.trim())}/cancel`, {
    method: "POST",
  });
}

/**
 * Desktop till (trade sync on): answering, dispatching and cancelling are queued on the till and applied
 * by the online shop on the next sync. Same response shape as the web calls, so the UI flow is identical.
 */
const TILL_TRADE = "/api/v1/desktop/trade";
export async function answerSalesOrderOnTill(
  orderId: string,
  lines: { lineId: string; acceptedQty: number }[],
): Promise<SalesOrder> {
  return request<SalesOrder>(`${TILL_TRADE}/orders/${encodeURIComponent(orderId.trim())}/answer`, {
    method: "POST",
    body: { lines },
  });
}
export async function dispatchSalesOrderOnTill(orderId: string): Promise<SalesOrder> {
  return request<SalesOrder>(`${TILL_TRADE}/orders/${encodeURIComponent(orderId.trim())}/dispatch`, {
    method: "POST",
  });
}
export async function cancelSalesOrderOnTill(orderId: string): Promise<SalesOrder> {
  return request<SalesOrder>(`${TILL_TRADE}/orders/${encodeURIComponent(orderId.trim())}/cancel`, {
    method: "POST",
  });
}

/** Till (trade sync): record a payment; queued and applied by the online shop on the next sync. */
export async function recordSalesReceiptOnTill(
  invoiceId: string,
  body: { amount: number; method: "cash" | "mpesa" | "bank"; reference?: string },
): Promise<SalesInvoice> {
  return request<SalesInvoice>(`${TILL_TRADE}/invoices/${encodeURIComponent(invoiceId.trim())}/receipts`, {
    method: "POST",
    body: { amount: body.amount, method: body.method, reference: body.reference?.trim() || undefined },
  });
}

/** Till (trade sync): approve or change a buyer account; queued and applied online on the next sync. */
export async function decideTradeAccountOnTill(
  accountId: string,
  body: {
    status: "approved" | "declined" | "suspended";
    creditLimit: number | null;
    termsDays: number | null;
    discountPercent?: number | null;
  },
): Promise<void> {
  await request<void>(`${TILL_TRADE}/accounts/${encodeURIComponent(accountId.trim())}/decision`, {
    method: "POST",
    body,
  });
}

/** The record a supplier's shop and a buyer's shop share about one order. `lines` and `events` are absent in a list. */
export type TradeOrder = {
  id: string;
  orderCode: string;
  supplierName: string;
  orderState: string;
  deliveryState: string;
  moneyState: string;
  currency: string;
  total: number;
  createdAt: string;
  lines?: {
    productName: string;
    barcode?: string | null;
    packUnit?: string | null;
    packSize?: number | null;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    lineNo: number;
    /** What the buying shop says arrived. Absent until it has said. */
    receivedQty?: number | null;
  }[];
  /** Money the buying shop holds in escrow for this order, when it holds any. */
  escrow?: { status: string; amount: number } | null;
  events?: { eventNo: number; kind: string; actorSide: string; createdAt: string }[];
  /** True once the buying shop has made its purchase order from this. */
  hasPurchaseOrder?: boolean;
};

/** A line of a supplier's order and this shop's product with the same barcode, if it has one. */
export type TradeOrderMatch = {
  lineNo: number;
  productName: string;
  barcode?: string | null;
  itemId?: string | null;
  itemName?: string | null;
};

export async function fetchTradeOrderMatches(tradeOrderId: string): Promise<TradeOrderMatch[]> {
  return request<TradeOrderMatch[]>(
    `${API_ROUTES.tradeOrdersIncoming}/${encodeURIComponent(tradeOrderId.trim())}/matches`,
  );
}

/** Makes this shop's own draft purchase order from a confirmed order. */
export async function makePurchaseOrderFromTradeOrder(
  tradeOrderId: string,
  matches: { lineNo: number; itemId: string }[],
): Promise<{ purchaseOrderId: string; poNumber: string }> {
  return request<{ purchaseOrderId: string; poNumber: string }>(
    `${API_ROUTES.tradeOrdersIncoming}/${encodeURIComponent(tradeOrderId.trim())}/purchase-order`,
    { method: "POST", body: { matches } },
  );
}

export type ConnectedShop = { businessId: string; name: string };

/** Buyer's side: orders suppliers have sent this shop. */
export async function fetchIncomingTradeOrders(state?: string): Promise<TradeOrder[]> {
  const query = state ? `?state=${encodeURIComponent(state)}` : "";
  return request<TradeOrder[]>(`${API_ROUTES.tradeOrdersIncoming}${query}`);
}

export async function fetchIncomingTradeOrder(tradeOrderId: string): Promise<TradeOrder> {
  return request<TradeOrder>(`${API_ROUTES.tradeOrdersIncoming}/${encodeURIComponent(tradeOrderId.trim())}`);
}

export async function decideIncomingTradeOrder(
  tradeOrderId: string,
  decision: "confirm" | "decline",
): Promise<TradeOrder> {
  return request<TradeOrder>(
    `${API_ROUTES.tradeOrdersIncoming}/${encodeURIComponent(tradeOrderId.trim())}/decision`,
    { method: "POST", body: { decision } },
  );
}

/** Buyer's side: say what arrived, for every line. A shortage marks the order disputed. */
export async function recordTradeOrderReceived(
  tradeOrderId: string,
  lines: { lineNo: number; receivedQty: number }[],
): Promise<TradeOrder> {
  return request<TradeOrder>(
    `${API_ROUTES.tradeOrdersIncoming}/${encodeURIComponent(tradeOrderId.trim())}/received`,
    { method: "POST", body: { lines } },
  );
}

/** Supplier's side: what was sent to a shop for one of its sales orders. Null when nothing was sent. */
export async function fetchSentTradeOrder(salesOrderId: string): Promise<TradeOrder | null> {
  try {
    return await request<TradeOrder>(`${API_ROUTES.tradeOrdersOutgoing}/${encodeURIComponent(salesOrderId.trim())}`);
  } catch {
    return null;
  }
}

/** Supplier's side: the dispute the shop raised has been dealt with. */
export async function resolveTradeOrderDispute(salesOrderId: string): Promise<TradeOrder> {
  return request<TradeOrder>(
    `${API_ROUTES.tradeOrdersOutgoing}/${encodeURIComponent(salesOrderId.trim())}/resolve`,
    { method: "POST" },
  );
}

/** Takes money off what is owed on an invoice: a shortage, a return, a price put right. */
export async function issueSalesCreditNote(invoiceId: string, amount: number, reason: string): Promise<SalesInvoice> {
  return request<SalesInvoice>(`${API_ROUTES.salesInvoices}/${encodeURIComponent(invoiceId.trim())}/credit-notes`, {
    method: "POST",
    body: { amount, reason: reason.trim() },
  });
}

/** Supplier's side: shops with an active connection to this supplier. */
export async function fetchConnectedShops(): Promise<ConnectedShop[]> {
  return request<ConnectedShop[]>(`${API_ROUTES.tradeOrdersOutgoing}/connected-shops`);
}

/** Supplier's side: send an accepted order to a connected shop. Safe to repeat. */
export async function sendSalesOrderToShop(salesOrderId: string, buyerBusinessId: string): Promise<TradeOrder> {
  return request<TradeOrder>(`${API_ROUTES.tradeOrdersOutgoing}/${encodeURIComponent(salesOrderId.trim())}`, {
    method: "POST",
    body: { buyerBusinessId },
  });
}

/** What a buyer owes a supplier's shop for one dispatched trade order. `receipts` is absent in a list. */
export type SalesInvoice = {
  id: string;
  invoiceNo: string;
  salesOrderId: string;
  status: string;
  currency: string;
  total: number;
  amountPaid: number;
  balance: number;
  issuedOn: string;
  dueOn: string;
  buyerName: string;
  buyerBusinessName?: string | null;
  buyerPhone: string;
  receipts?: { id: string; amount: number; method: string; reference?: string | null; receivedOn: string }[];
  /** Taken off what is owed by credit notes. */
  amountCredited?: number | null;
};

export type ReceivablesAgeing = {
  currency: string | null;
  total: number;
  buyers: {
    buyer: string;
    buyerPhone: string;
    notYetDue: number;
    days1To30: number;
    days31To60: number;
    days61To90: number;
    over90: number;
    total: number;
  }[];
};

export async function fetchSalesInvoices(unpaidOnly: boolean): Promise<SalesInvoice[]> {
  return request<SalesInvoice[]>(`${API_ROUTES.salesInvoices}?unpaid=${unpaidOnly ? "true" : "false"}`);
}

export async function fetchSalesInvoice(invoiceId: string): Promise<SalesInvoice> {
  return request<SalesInvoice>(`${API_ROUTES.salesInvoices}/${encodeURIComponent(invoiceId.trim())}`);
}

export async function fetchReceivablesAgeing(): Promise<ReceivablesAgeing> {
  return request<ReceivablesAgeing>(`${API_ROUTES.salesInvoices}/ageing`);
}

export async function recordSalesReceipt(
  invoiceId: string,
  body: { amount: number; method: "cash" | "mpesa" | "bank"; reference?: string },
): Promise<SalesInvoice> {
  return request<SalesInvoice>(`${API_ROUTES.salesInvoices}/${encodeURIComponent(invoiceId.trim())}/receipts`, {
    method: "POST",
    body: { amount: body.amount, method: body.method, reference: body.reference?.trim() || undefined },
  });
}

/** A supplier's own trade figures over a number of days. */
export type SalesFigures = {
  days: number;
  currency: string | null;
  orders: number;
  waitingForAnAnswer: number;
  askedValue: number;
  acceptedValue: number;
  fillRatePercent: number | null;
  invoiced: number;
  stillOwed: number;
  topBuyers: { name: string; value: number; quantity: number }[];
  topProducts: { name: string; value: number; quantity: number }[];
  /** Only with the supplier engagement flag on; absent otherwise. */
  answeredSample?: number;
  /** Median working hours to answer, from five answered orders. Absent until then. */
  medianAnswerWorkingHours?: number | null;
};

/** An order a buying shop asked to be placed again every so many days. */
export type StandingOrder = {
  id: string;
  supplierName?: string | null;
  buyerBusinessName: string;
  everyDays: number;
  nextRunOn: string;
  lastResult?: string | null;
  lines: { itemName: string; quantity: number }[];
};

export async function fetchSalesFigures(days: number): Promise<SalesFigures> {
  return request<SalesFigures>(`${API_ROUTES.salesOrders}/figures?days=${encodeURIComponent(String(days))}`);
}

export async function fetchSupplierStandingOrders(): Promise<StandingOrder[]> {
  return request<StandingOrder[]>(`${API_ROUTES.salesOrders}/standing`);
}

/** One line of a supplier's own standing. Supplier-only; a null value means not measured yet. */
export type SupplierStandingMeasure = {
  key: string;
  label: string;
  value: number | null;
  unit: "hours" | "percent";
  sample: number;
};

/** A supplier's own standing over 90 days. State is off, new (below the sample floor) or measured. */
export type SupplierStanding = {
  enabled: boolean;
  state: "off" | "new" | "measured";
  answeredOrders: number;
  buyers: number;
  measures: SupplierStandingMeasure[];
  /** The supplier's own dispatch lead time, in working days. Absent when off. */
  dispatchLeadWorkingDays?: number | null;
  /** The dates the supplier has marked as closed, ISO. Absent when off. */
  closedDays?: string[] | null;
};

export async function fetchSupplierStanding(days: number): Promise<SupplierStanding> {
  return request<SupplierStanding>(
    `${API_ROUTES.salesOrders}/standing-measures?days=${encodeURIComponent(String(days))}`,
  );
}

/** Replaces the supplier's closed days (ISO dates). A closed day stops the working clock. */
export async function setSupplierClosedDays(dates: string[]): Promise<void> {
  await request(`${API_ROUTES.salesOrders}/closed-days`, {
    method: "PUT",
    body: JSON.stringify({ dates }),
  });
}

/** Sets how many working days the supplier takes to dispatch an accepted order (one to three). */
export async function setSupplierDispatchLeadTime(workingDays: number): Promise<void> {
  await request(`${API_ROUTES.salesOrders}/lead-time`, {
    method: "PUT",
    body: JSON.stringify({ workingDays }),
  });
}

export async function stopSupplierStandingOrder(standingOrderId: string): Promise<void> {
  await request(`${API_ROUTES.salesOrders}/standing/${encodeURIComponent(standingOrderId.trim())}/stop`, {
    method: "POST",
  });
}

/** Downloads the shop's sales invoices as a CSV file. */
export async function downloadSalesInvoicesCsv(): Promise<void> {
  const blob = await requestBinary(`${API_ROUTES.salesInvoices}/export.csv`);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "sales-invoices.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** One product's price for one buyer's account. */
export type TradeAccountPrice = { itemId: string; unitPrice: number; itemName?: string | null };

export async function fetchTradeAccountPrices(accountId: string): Promise<TradeAccountPrice[]> {
  return request<TradeAccountPrice[]>(`${API_ROUTES.tradeAccounts}/${encodeURIComponent(accountId.trim())}/prices`);
}

/** Replaces the buyer's price list with what is sent. */
export async function saveTradeAccountPrices(
  accountId: string,
  prices: { itemId: string; unitPrice: number }[],
): Promise<TradeAccountPrice[]> {
  return request<TradeAccountPrice[]>(`${API_ROUTES.tradeAccounts}/${encodeURIComponent(accountId.trim())}/prices`, {
    method: "PUT",
    body: prices,
  });
}

/** A buyer's account with this supplier's shop. */
export type TradeAccount = {
  id: string;
  status: string;
  buyerName: string;
  buyerPhone: string;
  businessName?: string | null;
  note?: string | null;
  creditLimit?: number | null;
  termsDays?: number | null;
  createdAt: string;
  /** True when the account belongs to a shop whose staff signed in, not just a phone number. */
  buyerVerified?: boolean;
  discountPercent?: number | null;
};

/** Opens or updates the account of the shop a signed-in marketplace buyer ordered for. */
export async function decideSalesOrderAccount(
  orderId: string,
  body: {
    status: "approved" | "declined" | "suspended";
    creditLimit: number | null;
    termsDays: number | null;
    discountPercent: number | null;
  },
): Promise<TradeAccount> {
  return request<TradeAccount>(`${API_ROUTES.salesOrders}/${encodeURIComponent(orderId.trim())}/account`, {
    method: "POST",
    body,
  });
}

export async function fetchTradeAccounts(status?: string): Promise<TradeAccount[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  return request<TradeAccount[]>(`${API_ROUTES.tradeAccounts}${query}`);
}

export async function decideTradeAccount(
  accountId: string,
  body: {
    status: "approved" | "declined" | "suspended";
    creditLimit: number | null;
    termsDays: number | null;
    discountPercent?: number | null;
  },
): Promise<TradeAccount> {
  return request<TradeAccount>(
    `${API_ROUTES.tradeAccounts}/${encodeURIComponent(accountId.trim())}/decision`,
    { method: "POST", body },
  );
}

/** "From `minQty` upwards, each one costs `unitPrice`." */
export type ItemPriceBreak = { minQty: number; unitPrice: number };

/** Wholesale terms on one product. They apply to online orders, not the till. */
export type ItemTradeTerms = {
  minOrderQty: number | null;
  priceBreaks: ItemPriceBreak[];
};

export async function fetchItemTradeTerms(itemId: string): Promise<ItemTradeTerms> {
  const terms = await request<Partial<ItemTradeTerms>>(
    `${API_ROUTES.items}/${encodeURIComponent(itemId.trim())}/trade-terms`,
  );
  return { minOrderQty: terms.minOrderQty ?? null, priceBreaks: terms.priceBreaks ?? [] };
}

/** Replaces the product's terms with what is sent. */
export async function saveItemTradeTerms(itemId: string, body: ItemTradeTerms): Promise<ItemTradeTerms> {
  const terms = await request<Partial<ItemTradeTerms>>(
    `${API_ROUTES.items}/${encodeURIComponent(itemId.trim())}/trade-terms`,
    { method: "PUT", body },
  );
  return { minOrderQty: terms.minOrderQty ?? null, priceBreaks: terms.priceBreaks ?? [] };
}

export async function patchItem(
  itemId: string,
  body: PatchItemPayload,
): Promise<void> {
  await request(`${API_ROUTES.items}/${itemId}`, { method: "PATCH", body });
  const { notifyTenantCatalogChanged } =
    await import("@/lib/tenant-catalog-events");
  notifyTenantCatalogChanged();
}

/**
 * Sets or clears one item's barcode (`PUT /items/{id}/barcode`, ADR 0066). Allowed with
 * `catalog.items.write` or the till's narrower `catalog.items.barcode`. `null` / blank clears it.
 * Throws `ApiRequestError` 400 (would not scan), 409 (on another product), 403 (no permission).
 * The caller shows those itself, so no automatic toast.
 */
export async function setItemBarcode(
  itemId: string,
  barcode: string | null,
): Promise<ItemDetailRecord> {
  const saved = await request<ItemDetailRecord>(
    `${API_ROUTES.items}/${encodeURIComponent(itemId)}/barcode`,
    { method: "PUT", body: { barcode }, toast: false },
  );
  const { notifyTenantCatalogChanged } = await import("@/lib/tenant-catalog-events");
  notifyTenantCatalogChanged();
  return saved;
}

export type BulkItemImageImportResponse = {
  rowsParsed: number;
  updated: number;
  notFound: { line: number; sku: string; message: string }[];
  invalid: { line: number; sku: string; message: string }[];
};

/** Bulk-set item images from a CSV of {@code sku,image_url} (missing-images page). */
export async function postBulkItemImageImport(
  file: File,
): Promise<BulkItemImageImportResponse> {
  const form = new FormData();
  form.append("file", file);
  const result = await requestMultipartJson<BulkItemImageImportResponse>(
    `${API_ROUTES.items}/images/import`,
    form,
  );
  const { notifyTenantCatalogChanged } =
    await import("@/lib/tenant-catalog-events");
  notifyTenantCatalogChanged();
  return result;
}

/**
 * Bulk-upload SKU-named image files ({@code SKU-001.jpg} → SKU {@code SKU-001})
 * to the missing-images page. Each file becomes the item's cover image.
 */
export async function postBulkItemImageUpload(
  files: File[],
): Promise<BulkItemImageImportResponse> {
  const form = new FormData();
  for (const f of files) {
    form.append("files", f);
  }
  const result = await requestMultipartJson<BulkItemImageImportResponse>(
    `${API_ROUTES.items}/images/upload-bulk`,
    form,
  );
  const { notifyTenantCatalogChanged } =
    await import("@/lib/tenant-catalog-events");
  notifyTenantCatalogChanged();
  return result;
}

/** Grocery / counter: set min + reorder + order-up-to without full catalog write. */
export async function patchItemStockThresholds(
  itemId: string,
  body: {
    minStockLevel?: number;
    reorderLevel?: number;
    reorderQty?: number;
  },
): Promise<{
  itemId: string;
  minStockLevel?: number | string | null;
  reorderLevel?: number | string | null;
  reorderQty?: number | string | null;
}> {
  const result = await request<{
    itemId: string;
    minStockLevel?: number | string | null;
    reorderLevel?: number | string | null;
    reorderQty?: number | string | null;
  }>(
    `/api/v1/inventory/items/${encodeURIComponent(itemId.trim())}/stock-thresholds`,
    { method: "PATCH", body },
  );
  const { notifyTenantCatalogChanged } =
    await import("@/lib/tenant-catalog-events");
  notifyTenantCatalogChanged();
  return result;
}

/** `r2`: the server stores the file itself (POST /api/v1/media/upload); no Cloudinary fields. */
const BACKEND_UPLOAD_PROVIDER = "r2";

export type CloudinarySignature = {
  /** Omitted by older servers, which always mean Cloudinary. */
  provider?: "cloudinary" | typeof BACKEND_UPLOAD_PROVIDER | string;
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  /** Defaults to image when omitted (older servers). */
  resourceType?: "image" | "auto" | "raw" | string;
};

export type MediaUploadResult = {
  public_id: string;
  secure_url: string;
  width?: number;
  height?: number;
  bytes?: number;
  format?: string;
  version?: number;
  phash?: string;
  predominant_color?: string;
  resource_type?: string;
};

/** Posts the file to the backend store; `resourceType` other than image stores a support attachment. */
export type BackendMediaUpload = (
  file: File,
  folder: string,
  resourceType?: string,
) => Promise<MediaUploadResult>;

const IMAGE_RESOURCE_TYPE = "image";

export function buildMediaUploadForm(file: File, folder: string, resourceType?: string): FormData {
  const form = new FormData();
  form.append("file", file);
  form.append("folder", folder);
  if (resourceType && resourceType.toLowerCase() !== IMAGE_RESOURCE_TYPE) {
    form.append("resourceType", resourceType);
  }
  return form;
}

const uploadMediaViaBackend: BackendMediaUpload = (file, folder, resourceType) =>
  requestMultipartJson<MediaUploadResult>(
    "/api/v1/media/upload",
    buildMediaUploadForm(file, folder, resourceType),
  );

export async function getCloudinarySignature(
  folder: string,
  resourceType: "image" | "auto" | "raw" = "image",
): Promise<CloudinarySignature> {
  return request<CloudinarySignature>("/api/v1/media/cloudinary-signature", {
    method: "POST",
    body: { folder, resourceType },
  });
}

/**
 * Uploads to wherever the signature handshake points: Cloudinary, or the backend's R2 store.
 * Pass `backendUpload` when the caller authenticates differently (super-admin, guest chat).
 */
export async function uploadToCloudinary(
  file: File,
  signature: CloudinarySignature,
  backendUpload: BackendMediaUpload = uploadMediaViaBackend,
): Promise<MediaUploadResult> {
  if (signature.provider === BACKEND_UPLOAD_PROVIDER) {
    return backendUpload(file, signature.folder, signature.resourceType);
  }
  const form = new FormData();
  form.append("file", file);
  form.append("api_key", signature.apiKey);
  form.append("timestamp", String(signature.timestamp));
  form.append("signature", signature.signature);
  form.append("folder", signature.folder);
  const resourceType = (signature.resourceType || "image").toLowerCase();
  if (resourceType === "image") {
    form.append("phash", "true");
    form.append("colors", "true");
  }

  const url = `https://api.cloudinary.com/v1_1/${signature.cloudName}/${resourceType}/upload`;
  const res = await fetch(url, { method: "POST", body: form });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const msg =
      body?.error?.message || `Cloudinary upload failed (${res.status})`;
    throw new Error(msg);
  }
  return res.json();
}

export async function registerItemImage(
  itemId: string,
  payload: {
    cloudinaryPublicId: string;
    secureUrl: string;
    width?: number | null;
    height?: number | null;
    bytes?: number | null;
    format?: string | null;
    contentType?: string | null;
    altText?: string | null;
    primary?: boolean;
    assetSignature?: string | null;
    predominantColorHex?: string | null;
    phash?: string | null;
  },
): Promise<ItemImageRecord> {
  return request<ItemImageRecord>(
    `/api/v1/items/${encodeURIComponent(itemId.trim())}/images`,
    { method: "POST", body: payload },
  );
}

export async function uploadItemImageToCloudinary(
  itemId: string,
  file: File,
  opts?: { altText?: string; primary?: boolean },
): Promise<ItemImageRecord> {
  const businessId =
    typeof window !== "undefined"
      ? window.sessionStorage.getItem(STORAGE_KEYS.tenantId)?.trim() ||
        window.localStorage.getItem(STORAGE_KEYS.tenantId)?.trim() ||
        null
      : null;
  const folder = businessId
    ? `ub/${businessId}/items/${itemId}`
    : `ub/items/${itemId}`;
  const sig = await getCloudinarySignature(folder);
  const result = await uploadToCloudinary(file, sig);

  return registerItemImage(itemId, {
    cloudinaryPublicId: result.public_id,
    secureUrl: result.secure_url,
    width: result.width ?? null,
    height: result.height ?? null,
    bytes: result.bytes ?? null,
    format: result.format ?? null,
    contentType: file.type || null,
    altText: opts?.altText?.trim() || null,
    primary: opts?.primary !== false,
    assetSignature: result.version ? String(result.version) : null,
    predominantColorHex: extractPredominantHex(result) || null,
    phash: result.phash || null,
  });
}

/** Server-side multipart upload (preferred for stock managers / daily audit). */
export async function uploadItemImageFile(
  itemId: string,
  file: File,
  opts?: { altText?: string; primary?: boolean },
): Promise<ItemImageRecord> {
  const form = new FormData();
  form.append("file", file);
  if (opts?.altText?.trim()) {
    form.append("altText", opts.altText.trim());
  }
  if (opts?.primary === false) {
    form.append("primary", "false");
  }
  return requestMultipartJson<ItemImageRecord>(
    `/api/v1/items/${encodeURIComponent(itemId.trim())}/images/upload`,
    form,
  );
}

function extractPredominantHex(result: unknown): string | undefined {
  if (typeof result !== "object" || result === null) return undefined;
  const r = result as Record<string, unknown>;
  const colors = r.colors;
  if (Array.isArray(colors) && colors.length > 0) {
    const first = colors[0];
    if (
      Array.isArray(first) &&
      first.length > 0 &&
      typeof first[0] === "string"
    ) {
      return first[0];
    }
  }
  return undefined;
}

export async function deleteItemImage(
  itemId: string,
  imageId: string,
): Promise<void> {
  await request(
    `/api/v1/items/${encodeURIComponent(itemId.trim())}/images/${encodeURIComponent(imageId.trim())}`,
    { method: "DELETE" },
  );
}

export async function deleteItem(
  itemId: string,
  cascadeVariants = false,
): Promise<void> {
  const q = cascadeVariants ? "?cascadeVariants=true" : "";
  await request(`${API_ROUTES.items}/${itemId}${q}`, { method: "DELETE" });
  const { notifyTenantCatalogChanged } =
    await import("@/lib/tenant-catalog-events");
  notifyTenantCatalogChanged();
}

export async function createItemVariant(
  parentItemId: string,
  body: CreateVariantPayload,
): Promise<ItemCreateResponse> {
  const created = await request<ItemCreateResponse>(
    `${API_ROUTES.items}/${parentItemId}/variants`,
    {
      method: "POST",
      body: createPayloadWithoutBlankSku({ ...body }),
    },
  );
  const { notifyTenantCatalogChanged } =
    await import("@/lib/tenant-catalog-events");
  notifyTenantCatalogChanged();
  return created;
}

/** One existing product to nest under a family (keeps the same item id / SKU). */
export type AttachVariantLinePayload = {
  itemId: string;
  variantName: string;
  /** This row sells as a pack of the base product (shared stock pool). */
  sellsAsPack?: boolean;
  /** Base units per sale of this row (24 for a crate). */
  unitsPerPack?: number | string;
  /** Unit label ("Crate"); server defaults to the variant name. */
  packUnitName?: string;
};

export type AttachVariantsPayload = {
  items: AttachVariantLinePayload[];
  /** Default true on the server — family label is not sold at the till. */
  makeParentNonSellable?: boolean;
};

export type CreateGroupFromItemsPayload = {
  name: string;
  itemTypeId: string;
  categoryId?: string;
  aisleId?: string;
  items: AttachVariantLinePayload[];
};

/** Nest existing standalones under an existing parent. Returns the parent with variants. */
export async function attachItemVariants(
  parentItemId: string,
  body: AttachVariantsPayload,
): Promise<ItemDetailRecord> {
  const result = await request<ItemDetailRecord>(
    `${API_ROUTES.items}/${parentItemId}/variants/attach`,
    { method: "POST", body },
  );
  const { notifyTenantCatalogChanged } =
    await import("@/lib/tenant-catalog-events");
  notifyTenantCatalogChanged();
  return result;
}

/** Create a non-sellable family and attach existing standalones under it. */
export async function createGroupFromItems(
  body: CreateGroupFromItemsPayload,
): Promise<ItemDetailRecord> {
  const result = await request<ItemDetailRecord>(
    `${API_ROUTES.items}/groups/from-items`,
    { method: "POST", body },
  );
  const { notifyTenantCatalogChanged } =
    await import("@/lib/tenant-catalog-events");
  notifyTenantCatalogChanged();
  return result;
}

// --- Global catalog ---------------------------------------------------------

export type GlobalCategoryRecord = {
  id: string;
  name: string;
  slug: string;
  position: number;
  tenantCategorySlugHint?: string | null;
  /** Parent global category id when this is a nested department. */
  parentId?: string | null;
};

export type GlobalProductPackRecord = {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  storeKitId?: string | null;
  productCount: number;
  sortOrder: number;
};

export type GlobalCatalogMetaRecord = {
  catalogId: string;
  catalogCode?: string;
  catalogName: string;
  currency: string;
  categories: GlobalCategoryRecord[];
  packs: GlobalProductPackRecord[];
};

export type GlobalProductImageRecord = {
  id: string;
  imageUrl: string;
  sortOrder: number;
  altText?: string | null;
  width?: number | null;
  height?: number | null;
};

export type GlobalProductRecord = {
  id: string;
  catalogId: string;
  globalCategoryId?: string | null;
  categoryName?: string | null;
  skuTemplate?: string | null;
  name: string;
  brand?: string | null;
  size?: string | null;
  variantName?: string | null;
  description?: string | null;
  barcode?: string | null;
  unitType: string;
  weighed: boolean;
  sellable: boolean;
  stocked: boolean;
  packageVariant?: boolean;
  variantOfGlobalProductId?: string | null;
  packagingUnitName?: string | null;
  packagingUnitQty?: number | null;
  recommendedBuyingPrice?: number | null;
  recommendedSellingPrice?: number | null;
  suggestedMarginPct?: number | null;
  defaultReorderLevel?: number | null;
  defaultReorderQty?: number | null;
  defaultMinStockLevel?: number | null;
  hasExpiry: boolean;
  expiresAfterDays?: number | null;
  imageUrl?: string | null;
  /** Full gallery when present; cover is also mirrored in imageUrl. */
  images?: GlobalProductImageRecord[];
  itemTypeKeyHint?: string | null;
  sortOrder: number;
  alreadyImported: boolean;
  adoptedItemId?: string | null;
};

export type GlobalProductPackDetailRecord = {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  products: GlobalProductRecord[];
};

export type GlobalCatalogAdoptLine = {
  globalProductId: string;
  sku?: string | null;
  categoryId?: string | null;
  sellingPrice?: number | null;
  buyingPrice?: number | null;
  openingQty?: number | null;
  openingUnitCost?: number | null;
  reorderLevel?: number | null;
  reorderQty?: number | null;
  minStockLevel?: number | null;
  /** skip | merge | rename — when preview reports a SKU conflict */
  onSkuConflict?: "skip" | "merge" | "rename" | null;
  /** When false, created items stay off the online storefront. Default true. */
  webPublished?: boolean | null;
  /**
   * Explicit opt-in to adopt a variant flat when its parent is unavailable. Without it the
   * server refuses such lines with status {@code error_parent_unavailable} instead of
   * silently flattening them.
   */
  adoptAsStandalone?: boolean | null;
};

export type GlobalCatalogAdoptResultLine = {
  globalProductId: string;
  status: string;
  itemId?: string | null;
  sku?: string | null;
  message?: string | null;
};

export type GlobalCatalogAdoptResult = {
  importedCount: number;
  skippedCount: number;
  lines: GlobalCatalogAdoptResultLine[];
};

export async function fetchGlobalCatalogMeta(): Promise<GlobalCatalogMetaRecord> {
  return request<GlobalCatalogMetaRecord>(`${API_ROUTES.globalCatalog}/meta`);
}

export async function fetchGlobalCatalogProducts(params?: {
  categoryId?: string | null;
  q?: string | null;
  barcode?: string | null;
  onlyNotImported?: boolean;
  page?: number;
  size?: number;
}): Promise<ItemsPageResult<GlobalProductRecord>> {
  const q = new URLSearchParams();
  if (params?.categoryId) q.set("categoryId", params.categoryId);
  if (params?.q?.trim()) q.set("q", params.q.trim());
  if (params?.barcode?.trim()) q.set("barcode", params.barcode.trim());
  if (params?.onlyNotImported === false) q.set("onlyNotImported", "false");
  else q.set("onlyNotImported", "true");
  q.set("page", String(params?.page ?? 0));
  q.set("size", String(params?.size ?? 50));
  const payload = await request<unknown>(
    `${API_ROUTES.globalCatalog}/products?${q}`,
  );
  const meta = extractSpringPageMeta(payload);
  return {
    content: extractPageContent<GlobalProductRecord>(payload),
    totalElements: meta?.totalElements ?? 0,
    totalPages: meta?.totalPages ?? 0,
    number: meta?.number ?? 0,
    size: meta?.size ?? 0,
    last: meta?.last ?? true,
    first: meta?.first ?? true,
  };
}

/** Loads every matching global-catalog product by paging (avoids a hard UI cap). */
export async function fetchAllGlobalCatalogProducts(
  params?: {
    categoryId?: string | null;
    q?: string | null;
    barcode?: string | null;
    onlyNotImported?: boolean;
  },
  opts?: {
    pageSize?: number;
    onProgress?: (loaded: number, total: number) => void;
    /** Each page as it lands, so the shelf can show and select products before the last page. */
    onPage?: (
      page: GlobalProductRecord[],
      loaded: number,
      total: number,
    ) => void;
    signal?: { cancelled: boolean };
  },
): Promise<GlobalProductRecord[]> {
  const pageSize = Math.min(Math.max(opts?.pageSize ?? 200, 50), 500);
  const out: GlobalProductRecord[] = [];
  let page = 0;
  let total = 0;

  for (;;) {
    if (opts?.signal?.cancelled) {
      return out;
    }
    const result = await fetchGlobalCatalogProducts({
      ...params,
      page,
      size: pageSize,
    });
    total = result.totalElements;
    out.push(...result.content);
    opts?.onProgress?.(out.length, total);
    opts?.onPage?.(result.content, out.length, total);
    if (result.last || result.content.length === 0) {
      break;
    }
    page += 1;
    // Safety: never spin forever if the API misreports `last`.
    if (page > 200 || out.length >= total) {
      break;
    }
  }

  return out;
}

export async function fetchGlobalCatalogProduct(
  id: string,
): Promise<GlobalProductRecord> {
  return request<GlobalProductRecord>(
    `${API_ROUTES.globalCatalog}/products/${encodeURIComponent(id)}`,
  );
}

export async function lookupGlobalCatalogProducts(params: {
  barcode?: string | null;
  q?: string | null;
}): Promise<GlobalProductRecord[]> {
  const q = new URLSearchParams();
  if (params.barcode?.trim()) q.set("barcode", params.barcode.trim());
  if (params.q?.trim()) q.set("q", params.q.trim());
  return request<GlobalProductRecord[]>(
    `${API_ROUTES.globalCatalog}/lookup?${q}`,
  );
}

export type GlobalProductFamilyRecord = {
  /** The base product — the product itself, or its parent when it is a pack size. */
  root: GlobalProductRecord | null;
  /** Published variants (tray, crate, sizes) of the root. */
  variants: GlobalProductRecord[];
};

/** Root + published variants around one global product ("also add its pack sizes"). */
export async function fetchGlobalCatalogProductFamily(
  globalProductId: string,
): Promise<GlobalProductFamilyRecord> {
  return request<GlobalProductFamilyRecord>(
    `${API_ROUTES.globalCatalog}/products/${encodeURIComponent(globalProductId)}/family`,
  );
}

export async function fetchGlobalCatalogPack(
  id: string,
  opts?: { onlyNotImported?: boolean },
): Promise<GlobalProductPackDetailRecord> {
  const q = new URLSearchParams();
  if (opts?.onlyNotImported === false) q.set("onlyNotImported", "false");
  else q.set("onlyNotImported", "true");
  const query = q.toString();
  return request<GlobalProductPackDetailRecord>(
    `${API_ROUTES.globalCatalog}/packs/${encodeURIComponent(id)}?${query}`,
  );
}

export type GlobalProductPackSliceRecord = {
  id: string;
  name: string;
  /** Every product in the pack, whether or not the shop already has it. */
  total: number;
  offset: number;
  nextOffset: number;
  done: boolean;
  products: GlobalProductRecord[];
};

/** One slice of a starter pack, so a pack of thousands can be shown as it arrives. */
export async function fetchGlobalCatalogPackSlice(
  id: string,
  opts: { offset: number; limit: number; onlyNotImported?: boolean },
): Promise<GlobalProductPackSliceRecord> {
  const q = new URLSearchParams();
  q.set("offset", String(opts.offset));
  q.set("limit", String(opts.limit));
  q.set("onlyNotImported", opts.onlyNotImported === false ? "false" : "true");
  return request<GlobalProductPackSliceRecord>(
    `${API_ROUTES.globalCatalog}/packs/${encodeURIComponent(id)}/products?${q.toString()}`,
  );
}

const SYNC_ADOPT_MAX_LINES = 25;
/** Must match backend {@code GlobalCatalogJobService.JOB_ADOPT_MAX_LINES}. */
const JOB_ADOPT_MAX_LINES = 500;
const ADOPT_JOB_POLL_MS = 1500;
/** Fail only when a chunk stops making progress, not on a fixed wall clock. */
const ADOPT_JOB_STALL_TIMEOUT_MS = 5 * 60 * 1000;

export async function previewGlobalCatalogAdopt(
  lines: GlobalCatalogAdoptLine[],
  opts?: { createMissingCategories?: boolean; includeVariants?: boolean },
): Promise<GlobalCatalogAdoptResult> {
  const createMissingCategories = opts?.createMissingCategories === true;
  const includeVariants = opts?.includeVariants === true;
  // Keep preview payloads within the same size we use for adopt jobs.
  if (lines.length <= JOB_ADOPT_MAX_LINES) {
    return request<GlobalCatalogAdoptResult>(
      `${API_ROUTES.globalCatalog}/adopt/preview`,
      {
        method: "POST",
        body: {
          lines,
          createMissingCategories,
          includeVariants,
        },
      },
    );
  }
  const parts: GlobalCatalogAdoptResult[] = [];
  for (let i = 0; i < lines.length; i += JOB_ADOPT_MAX_LINES) {
    const chunk = lines.slice(i, i + JOB_ADOPT_MAX_LINES);
    parts.push(
      await request<GlobalCatalogAdoptResult>(
        `${API_ROUTES.globalCatalog}/adopt/preview`,
        {
          method: "POST",
          body: {
            lines: chunk,
            createMissingCategories,
            includeVariants,
          },
        },
      ),
    );
  }
  return mergeAdoptResults(parts);
}

export type GlobalCatalogJobStatus = {
  id: string;
  kind: string;
  status: "pending" | "processing" | "completed" | "failed" | string;
  businessId: string | null;
  rowsTotal: number | null;
  rowsProcessed: number;
  rowsCommitted: number | null;
  statusMessage: string | null;
  result: GlobalCatalogAdoptResult | null;
  createdAt: string;
  completedAt: string | null;
};

async function enqueueGlobalCatalogAdoptJob(
  openingBranchId: string,
  lines: GlobalCatalogAdoptLine[],
  createMissingCategories?: boolean,
  packId?: string,
  includeVariants?: boolean,
): Promise<string> {
  const created = await request<{ jobId: string }>(
    `${API_ROUTES.globalCatalog}/adopt/jobs`,
    {
      method: "POST",
      body: {
        openingBranchId,
        lines,
        createMissingCategories: createMissingCategories === true,
        includeVariants: includeVariants === true,
        ...(packId ? { packId } : {}),
      },
    },
  );
  return created.jobId;
}

async function fetchGlobalCatalogAdoptJob(jobId: string): Promise<GlobalCatalogJobStatus> {
  return request<GlobalCatalogJobStatus>(
    `${API_ROUTES.globalCatalog}/adopt/jobs/${encodeURIComponent(jobId)}`,
  );
}

export type GlobalCatalogAdoptProgress = {
  phase: "queued" | "importing" | "finishing";
  processed: number;
  total: number;
  percent: number;
  message?: string | null;
  /** 0-based batch index when the import is split across jobs. */
  chunkIndex?: number;
  chunkCount?: number;
};

function reportAdoptProgress(
  onProgress: ((progress: GlobalCatalogAdoptProgress) => void) | undefined,
  progress: GlobalCatalogAdoptProgress,
) {
  onProgress?.(progress);
}

/** Pull the live product name from a backend status line like "Importing 12 of 500 — Milk". */
function productNameFromAdoptStatusMessage(message: string | null | undefined): string | null {
  if (!message) {
    return null;
  }
  const dash = message.indexOf(" — ");
  if (dash < 0) {
    return null;
  }
  const name = message.slice(dash + 3).trim();
  return name.length > 0 ? name : null;
}

function formatAdoptProgressMessage(params: {
  phase: GlobalCatalogAdoptProgress["phase"];
  processed: number;
  total: number;
  backendMessage?: string | null;
  chunkIndex?: number;
  chunkCount?: number;
}): string {
  const { phase, processed, total, backendMessage, chunkIndex, chunkCount } = params;
  const product = productNameFromAdoptStatusMessage(backendMessage);
  const batchSuffix =
    chunkCount != null && chunkCount > 1 && chunkIndex != null
      ? ` · batch ${chunkIndex + 1} of ${chunkCount}`
      : "";
  if (phase === "queued") {
    return chunkCount != null && chunkCount > 1 && chunkIndex != null
      ? `Queuing batch ${chunkIndex + 1} of ${chunkCount}…`
      : "Queued…";
  }
  if (phase === "finishing") {
    return `Imported ${total} product${total === 1 ? "" : "s"}`;
  }
  if (product) {
    return `Importing ${processed} of ${total}${batchSuffix} — ${product}`;
  }
  return `Importing ${processed} of ${total}${batchSuffix}…`;
}

function adoptProgressFromJob(
  job: GlobalCatalogJobStatus,
  fallbackTotal: number,
): GlobalCatalogAdoptProgress {
  const total = Math.max(job.rowsTotal ?? fallbackTotal, 1);
  const processed = Math.min(Math.max(job.rowsProcessed, 0), total);
  if (job.status === "pending") {
    return {
      phase: "queued",
      processed: 0,
      total,
      percent: 2,
      message: job.statusMessage ?? "Queued…",
    };
  }
  if (job.status === "completed") {
    return {
      phase: "finishing",
      processed: total,
      total,
      percent: 100,
      message: job.statusMessage ?? "Finishing…",
    };
  }
  const percent = Math.min(99, Math.max(4, Math.round((processed / total) * 100)));
  return {
    phase: "importing",
    processed,
    total,
    percent,
    message: job.statusMessage,
  };
}

async function waitForGlobalCatalogAdoptJob(
  jobId: string,
  opts?: {
    fallbackTotal?: number;
    /** Absolute processed count before this chunk (for multi-chunk imports). */
    processedOffset?: number;
    /** Absolute total across all chunks. */
    grandTotal?: number;
    chunkIndex?: number;
    chunkCount?: number;
    onProgress?: (progress: GlobalCatalogAdoptProgress) => void;
  },
): Promise<GlobalCatalogAdoptResult> {
  const fallbackTotal = Math.max(opts?.fallbackTotal ?? 1, 1);
  const processedOffset = Math.max(opts?.processedOffset ?? 0, 0);
  const grandTotal = Math.max(opts?.grandTotal ?? fallbackTotal, 1);
  const chunkIndex = opts?.chunkIndex;
  const chunkCount = opts?.chunkCount;
  let lastMovementAt = Date.now();
  let lastSignature = "";

  const emit = (
    phase: GlobalCatalogAdoptProgress["phase"],
    absoluteProcessed: number,
    backendMessage?: string | null,
  ) => {
    const capped = Math.min(grandTotal, Math.max(0, absoluteProcessed));
    const percent =
      phase === "finishing"
        ? 100
        : Math.min(99, Math.max(2, Math.round((capped / grandTotal) * 100)));
    reportAdoptProgress(opts?.onProgress, {
      phase,
      processed: capped,
      total: grandTotal,
      percent,
      chunkIndex,
      chunkCount,
      message: formatAdoptProgressMessage({
        phase,
        processed: capped,
        total: grandTotal,
        backendMessage,
        chunkIndex,
        chunkCount,
      }),
    });
  };

  emit("queued", processedOffset);
  for (;;) {
    const job = await fetchGlobalCatalogAdoptJob(jobId);
    const chunkProgress = adoptProgressFromJob(job, fallbackTotal);
    const absoluteProcessed = Math.min(
      grandTotal,
      processedOffset + chunkProgress.processed,
    );
    if (job.status === "completed") {
      if (!job.result) {
        throw new Error(job.statusMessage || "Adopt job completed without a result.");
      }
      // Don't flash 100% between batches — caller advances the offset.
      emit(
        chunkCount != null && chunkIndex != null && chunkIndex + 1 < chunkCount
          ? "importing"
          : "finishing",
        absoluteProcessed,
        job.statusMessage,
      );
      return job.result;
    }
    if (job.status === "failed") {
      throw new Error(job.statusMessage || "Adopt job failed.");
    }
    emit(
      chunkProgress.phase === "queued" ? "queued" : "importing",
      absoluteProcessed,
      job.statusMessage,
    );
    const signature = `${job.status}:${job.rowsProcessed}:${job.statusMessage ?? ""}`;
    if (signature !== lastSignature) {
      lastSignature = signature;
      lastMovementAt = Date.now();
    } else if (Date.now() - lastMovementAt > ADOPT_JOB_STALL_TIMEOUT_MS) {
      throw new Error(
        "Adopt job stalled (no progress for 5 minutes). It may still finish in the background — refresh and check imported products.",
      );
    }
    await new Promise((resolve) => setTimeout(resolve, ADOPT_JOB_POLL_MS));
  }
}

function mergeAdoptResults(parts: GlobalCatalogAdoptResult[]): GlobalCatalogAdoptResult {
  let importedCount = 0;
  let skippedCount = 0;
  const lines: GlobalCatalogAdoptResultLine[] = [];
  for (const part of parts) {
    importedCount += part.importedCount ?? 0;
    skippedCount += part.skippedCount ?? 0;
    lines.push(...(part.lines ?? []));
  }
  return { importedCount, skippedCount, lines };
}

async function adoptWithSimulatedProgress<T>(
  total: number,
  onProgress: ((progress: GlobalCatalogAdoptProgress) => void) | undefined,
  work: () => Promise<T>,
): Promise<T> {
  const safeTotal = Math.max(total, 1);
  let stopped = false;
  let shown = 0;
  reportAdoptProgress(onProgress, {
    phase: "importing",
    processed: 0,
    total: safeTotal,
    percent: 4,
    message: "Importing…",
  });
  const timer = setInterval(() => {
    if (stopped) return;
    const step = Math.max(1, Math.ceil(safeTotal / 18));
    shown = Math.min(shown + step, Math.floor(safeTotal * 0.9));
    reportAdoptProgress(onProgress, {
      phase: "importing",
      processed: shown,
      total: safeTotal,
      percent: Math.min(90, Math.round((shown / safeTotal) * 100)),
      message: "Importing…",
    });
  }, 180);
  try {
    const result = await work();
    stopped = true;
    reportAdoptProgress(onProgress, {
      phase: "finishing",
      processed: safeTotal,
      total: safeTotal,
      percent: 100,
      message: "Finishing…",
    });
    return result;
  } finally {
    stopped = true;
    clearInterval(timer);
  }
}

export async function globalCatalogAdopt(
  openingBranchId: string,
  lines: GlobalCatalogAdoptLine[],
  opts?: {
    createMissingCategories?: boolean;
    packId?: string | null;
    includeVariants?: boolean;
    onProgress?: (progress: GlobalCatalogAdoptProgress) => void;
  },
): Promise<GlobalCatalogAdoptResult> {
  const createMissingCategories = opts?.createMissingCategories === true;
  const includeVariants = opts?.includeVariants === true;
  const packId = opts?.packId?.trim() || undefined;
  const onProgress = opts?.onProgress;
  const total = lines.length;

  let result: GlobalCatalogAdoptResult;
  if (total <= SYNC_ADOPT_MAX_LINES) {
    const body = {
      openingBranchId,
      lines,
      createMissingCategories,
      includeVariants,
      ...(packId ? { packId } : {}),
    };
    result = await adoptWithSimulatedProgress(total, onProgress, () =>
      request<GlobalCatalogAdoptResult>(`${API_ROUTES.globalCatalog}/adopt`, {
        method: "POST",
        body,
      }),
    );
  } else {
    // Backend rejects a single job above JOB_ADOPT_MAX_LINES — chunk like promote.
    const chunks: GlobalCatalogAdoptLine[][] = [];
    for (let i = 0; i < lines.length; i += JOB_ADOPT_MAX_LINES) {
      chunks.push(lines.slice(i, i + JOB_ADOPT_MAX_LINES));
    }
    const parts: GlobalCatalogAdoptResult[] = [];
    let processedOffset = 0;
    for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex++) {
      const chunk = chunks[chunkIndex];
      const chunkResult = await waitForGlobalCatalogAdoptJob(
        await enqueueGlobalCatalogAdoptJob(
          openingBranchId,
          chunk,
          createMissingCategories,
          // Pack telemetry only on the first chunk to avoid double-counting.
          chunkIndex === 0 ? packId : undefined,
          includeVariants,
        ),
        {
          fallbackTotal: chunk.length,
          processedOffset,
          grandTotal: total,
          chunkIndex,
          chunkCount: chunks.length,
          onProgress,
        },
      );
      parts.push(chunkResult);
      processedOffset += chunk.length;
    }
    result = mergeAdoptResults(parts);
    reportAdoptProgress(onProgress, {
      phase: "finishing",
      processed: total,
      total: Math.max(total, 1),
      percent: 100,
      chunkIndex: chunks.length - 1,
      chunkCount: chunks.length,
      message: formatAdoptProgressMessage({
        phase: "finishing",
        processed: total,
        total: Math.max(total, 1),
        chunkIndex: chunks.length - 1,
        chunkCount: chunks.length,
      }),
    });
  }

  const { notifyTenantCatalogChanged } =
    await import("@/lib/tenant-catalog-events");
  notifyTenantCatalogChanged();
  return result;
}

export type GlobalCatalogRefreshLine = {
  globalProductId: string;
  itemId: string | null;
  status: string;
  message: string | null;
  currentSellingPrice: number | null;
  recommendedSellingPrice: number | null;
  currentBuyingPrice: number | null;
  recommendedBuyingPrice: number | null;
  sellingUpdated: boolean;
  buyingUpdated: boolean;
  imageUpdated: boolean;
};

export type GlobalCatalogRefreshResult = {
  updatedCount: number;
  skippedCount: number;
  lines: GlobalCatalogRefreshLine[];
};

export type GlobalCatalogRefreshInput = {
  branchId: string;
  globalProductIds: string[];
  refreshSellingPrice?: boolean;
  refreshBuyingPrice?: boolean;
  refreshImage?: boolean;
  forceImage?: boolean;
  skipCustomizedSellingPrice?: boolean;
};

export async function previewGlobalCatalogRefresh(
  body: GlobalCatalogRefreshInput,
): Promise<GlobalCatalogRefreshResult> {
  return request<GlobalCatalogRefreshResult>(`${API_ROUTES.globalCatalog}/refresh/preview`, {
    method: "POST",
    body,
  });
}

export async function refreshGlobalCatalog(
  body: GlobalCatalogRefreshInput,
): Promise<GlobalCatalogRefreshResult> {
  const result = await request<GlobalCatalogRefreshResult>(`${API_ROUTES.globalCatalog}/refresh`, {
    method: "POST",
    body,
  });
  if (result.updatedCount > 0) {
    const { notifyTenantCatalogChanged } =
      await import("@/lib/tenant-catalog-events");
    notifyTenantCatalogChanged();
  }
  return result;
}

export type GlobalCatalogReplaceEligibility = {
  eligible: boolean;
  blockReason: string | null;
  activeItemCount: number;
  hasSales: boolean;
  hasNonZeroBatches: boolean;
  packId: string;
  packName: string;
  packProductCount: number;
};

export type GlobalCatalogReplaceResult = {
  softDeletedCount: number;
  adopt: GlobalCatalogAdoptResult;
};

export async function previewGlobalCatalogReplace(
  packId: string,
): Promise<GlobalCatalogReplaceEligibility> {
  const q = new URLSearchParams({ packId: packId.trim() });
  return request<GlobalCatalogReplaceEligibility>(
    `${API_ROUTES.globalCatalog}/replace/preview?${q}`,
  );
}

export async function replaceGlobalCatalog(
  openingBranchId: string,
  packId: string,
): Promise<GlobalCatalogReplaceResult> {
  const result = await request<GlobalCatalogReplaceResult>(
    `${API_ROUTES.globalCatalog}/replace`,
    {
      method: "POST",
      body: { openingBranchId, packId },
    },
  );
  const { notifyTenantCatalogChanged } =
    await import("@/lib/tenant-catalog-events");
  notifyTenantCatalogChanged();
  return result;
}

export type BatchAllocationLineRecord = {
  batchId: string;
  quantity: number | string;
  unitCost: number | string;
};

export async function fetchAllocationPreview(params: {
  itemId: string;
  branchId: string;
  quantity: number | string;
}): Promise<BatchAllocationLineRecord[]> {
  const q = new URLSearchParams({
    itemId: params.itemId.trim(),
    branchId: params.branchId.trim(),
    quantity: String(params.quantity),
  });
  return request<BatchAllocationLineRecord[]>(
    `/api/v1/inventory/allocation-preview?${q}`,
  );
}

export async function postBatchDecrease(body: {
  batchId: string;
  quantity: number | string;
  reason?: string | null;
}): Promise<InventoryMutationResponseRecord> {
  const payload: Record<string, unknown> = {
    batchId: body.batchId.trim(),
    quantity: body.quantity,
  };
  if (body.reason?.trim()) {
    payload.reason = body.reason.trim();
  }
  return request<InventoryMutationResponseRecord>(
    "/api/v1/inventory/batch-decrease",
    {
      method: "POST",
      body: payload,
    },
  );
}

export async function postStockIncrease(body: {
  branchId: string;
  itemId: string;
  quantity: number | string;
  unitCost: number | string;
  notes?: string | null;
}): Promise<InventoryMutationResponseRecord> {
  const payload: Record<string, unknown> = {
    branchId: body.branchId.trim(),
    itemId: body.itemId.trim(),
    quantity: body.quantity,
    unitCost: body.unitCost,
  };
  if (body.notes?.trim()) {
    payload.notes = body.notes.trim();
  }
  return request<InventoryMutationResponseRecord>(
    "/api/v1/inventory/stock-increase",
    {
      method: "POST",
      body: payload,
    },
  );
}

export type VariantStockFoldResponseRecord = {
  parentItemId: string;
  parentItemName: string | null;
  movedRowUnits: number;
  movedBaseUnits: number;
  batchesMoved: number;
};

/**
 * Fold a family option's own on-hand stock into its base product's shared
 * pool (pack rows convert by their units-per-pack). Used by the regroup
 * flow and the "option row still holds stock" repair action.
 */
export async function foldVariantStockIntoBase(body: {
  itemId: string;
  notes?: string | null;
}): Promise<VariantStockFoldResponseRecord> {
  const payload: Record<string, unknown> = { itemId: body.itemId.trim() };
  if (body.notes?.trim()) {
    payload.notes = body.notes.trim();
  }
  return request<VariantStockFoldResponseRecord>(
    "/api/v1/inventory/variant-stock-fold",
    {
      method: "POST",
      body: payload,
    },
  );
}

export type SpendBySupplierCategoryRow = {
  supplierId: string;
  supplierName: string;
  categoryId: string;
  categoryName: string;
  spendTotal: number;
};

export type PriceCompetitivenessRow = {
  supplierInvoiceLineId: string;
  supplierInvoiceId: string;
  invoicingSupplierId: string;
  itemId: string;
  itemSku: string;
  paidUnitCost: number;
  primarySupplierId: string;
  primaryLastCostPrice: number | null;
  variancePercentVsPrimary: number | null;
  purchasedFromPrimarySupplier: boolean;
};

export type SingleSourceRiskRow = {
  itemId: string;
  sku: string;
  name: string;
  soleSupplierId: string;
  soleSupplierName: string;
};

function intelligenceDateQuery(
  from?: string,
  to?: string,
  branchId?: string,
): string {
  const params = new URLSearchParams();
  if (from?.trim()) {
    params.set("from", from.trim());
  }
  if (to?.trim()) {
    params.set("to", to.trim());
  }
  if (branchId?.trim()) {
    params.set("branchId", branchId.trim());
  }
  const q = params.toString();
  return q ? `?${q}` : "";
}

export async function fetchSpendBySupplierCategory(
  from?: string,
  to?: string,
): Promise<SpendBySupplierCategoryRow[]> {
  return request<SpendBySupplierCategoryRow[]>(
    `/api/v1/purchasing/intelligence/spend-by-supplier-category${intelligenceDateQuery(from, to)}`,
  );
}

export async function fetchPriceCompetitiveness(
  from?: string,
  to?: string,
): Promise<PriceCompetitivenessRow[]> {
  return request<PriceCompetitivenessRow[]>(
    `/api/v1/purchasing/intelligence/price-competitiveness${intelligenceDateQuery(from, to)}`,
  );
}

export async function fetchSingleSourceRisk(): Promise<SingleSourceRiskRow[]> {
  return request<SingleSourceRiskRow[]>(
    "/api/v1/purchasing/intelligence/single-source-risk",
  );
}

export type PurchasingIntelligenceSummary = {
  totalSpend: number | string;
  supplierCount: number;
  invoiceLineCount: number;
  itemCount: number;
  avgVariancePercent: number | string;
  abovePrimaryCount: number;
  belowPrimaryCount: number;
  singleSourceRiskCount: number;
};

export type SpendTrendPoint = {
  date: string;
  spend: number | string;
};

export type SupplierSpendPoint = {
  supplierId: string;
  supplierName: string;
  spend: number | string;
  lineCount: number;
};

export type CategorySpendPoint = {
  categoryId: string;
  categoryName: string;
  spend: number | string;
  lineCount: number;
};

export type PriceVarianceAlert = {
  itemId: string;
  itemSku: string;
  invoiceId: string;
  paidUnitCost: number | string;
  primaryLastCost: number | string | null;
  variancePercent: number | string;
  fromPrimarySupplier: boolean;
};

export type PurchasingInsight = {
  kind: string;
  message: string;
};

export type PurchasingIntelligenceDashboardResponse = {
  summary: PurchasingIntelligenceSummary;
  spendTrend: SpendTrendPoint[];
  topSuppliers: SupplierSpendPoint[];
  topCategories: CategorySpendPoint[];
  priceAlerts: PriceVarianceAlert[];
  singleSourceRisks: SingleSourceRiskRow[];
  insights: PurchasingInsight[];
};

export async function fetchPurchasingIntelligenceDashboard(
  from?: string,
  to?: string,
  branchId?: string,
  opts?: { toast?: boolean },
): Promise<PurchasingIntelligenceDashboardResponse> {
  return request<PurchasingIntelligenceDashboardResponse>(
    `/api/v1/purchasing/intelligence/dashboard${intelligenceDateQuery(from, to, branchId)}`,
    { toast: opts?.toast },
  );
}

export type RevenueByCategoryRow = {
  categoryId: string;
  categoryName: string;
  netRevenue: number | string;
  netProfit: number | string;
};

export async function fetchSalesRevenueByCategory(
  from?: string,
  to?: string,
  categoryId?: string,
  branchId?: string,
  itemTypeId?: string,
): Promise<RevenueByCategoryRow[]> {
  const params = new URLSearchParams();
  if (from?.trim()) params.set("from", from.trim());
  if (to?.trim()) params.set("to", to.trim());
  if (categoryId?.trim()) params.set("categoryId", categoryId.trim());
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  if (itemTypeId?.trim()) params.set("itemTypeId", itemTypeId.trim());
  const qs = params.toString();
  return request<RevenueByCategoryRow[]>(
    `/api/v1/sales/intelligence/revenue-by-category${qs ? `?${qs}` : ""}`,
  );
}

export type CategoryDailyRevenueRow = {
  date: string;
  grossRevenue: number | string;
  refundAmount: number | string;
  netRevenue: number | string;
  netProfit: number | string;
};

export async function fetchCategoryDailyRevenue(
  categoryId: string,
  from?: string,
  to?: string,
): Promise<CategoryDailyRevenueRow[]> {
  const params = new URLSearchParams();
  if (from?.trim()) params.set("from", from.trim());
  if (to?.trim()) params.set("to", to.trim());
  const qs = params.toString();
  return request<CategoryDailyRevenueRow[]>(
    `/api/v1/sales/intelligence/revenue-by-category/${encodeURIComponent(categoryId)}/daily${qs ? `?${qs}` : ""}`,
  );
}

export type ItemRevenueRow = {
  itemId: string;
  itemName: string;
  sku: string;
  quantitySold: number | string;
  grossRevenue: number | string;
  refundAmount: number | string;
  netRevenue: number | string;
  netProfit: number | string;
};

export async function fetchCategoryItemRevenue(
  categoryId: string,
  from?: string,
  to?: string,
): Promise<ItemRevenueRow[]> {
  const params = new URLSearchParams();
  if (from?.trim()) params.set("from", from.trim());
  if (to?.trim()) params.set("to", to.trim());
  const qs = params.toString();
  return request<ItemRevenueRow[]>(
    `/api/v1/sales/intelligence/revenue-by-category/${encodeURIComponent(categoryId)}/items${qs ? `?${qs}` : ""}`,
  );
}

export type RecentSaleRow = {
  saleId: string;
  /** Short sequential receipt number (POS sales); null for web orders / older sales. */
  receiptNo?: number | null;
  soldAt: string;
  cashierName: string;
  customerName: string;
  paymentMethod: string;
  /** Comma-separated payment methods on the sale (when provided by API). */
  paymentMethods?: string | null;
  /** Comma-separated M-Pesa and other tender references on the sale. */
  paymentReferences?: string | null;
  /** walk_in (POS) or online_store (storefront). */
  channel?: string | null;
  itemId: string;
  itemName: string;
  itemSku?: string | null;
  itemBarcode?: string | null;
  quantity: number | string;
  unitPrice: number | string;
  lineTotal: number | string;
  profit: number | string;
  status: string;
  /** True when M-Pesa was confirmed via KopoKopo webhook/STK. */
  mpesaVerified?: boolean | null;
  customerId?: string | null;
  customerNo?: number | null;
  customerMaskedHint?: string | null;
  customerPhoneVerified?: boolean | null;
};

export type SalesHourSale = {
  saleId: string;
  receiptNo?: number | null;
  soldAt: string;
  cashierName: string;
  paymentMethod: string;
  total: number | string;
};

export type SalesHourRow = {
  hour: number;
  saleCount: number;
  revenue: number | string;
  omitted: number;
  sales: SalesHourSale[];
};

export type SalesByHourResponse = {
  timezone: string;
  saleCount: number;
  revenue: number | string;
  hours: SalesHourRow[];
};

export async function fetchSalesByHour(
  from?: string,
  to?: string,
  branchId?: string,
  itemTypeId?: string,
): Promise<SalesByHourResponse> {
  const params = new URLSearchParams();
  if (from?.trim()) params.set("from", from.trim());
  if (to?.trim()) params.set("to", to.trim());
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  if (itemTypeId?.trim()) params.set("itemTypeId", itemTypeId.trim());
  const qs = params.toString();
  return request<SalesByHourResponse>(
    `/api/v1/sales/intelligence/sales-by-hour${qs ? `?${qs}` : ""}`,
  );
}

export async function fetchRecentSales(
  from?: string,
  to?: string,
  branchId?: string,
  itemTypeId?: string,
  itemId?: string,
  limit?: number,
  includeVoided = false,
): Promise<RecentSaleRow[]> {
  const params = new URLSearchParams();
  if (from?.trim()) params.set("from", from.trim());
  if (to?.trim()) params.set("to", to.trim());
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  if (itemTypeId?.trim()) params.set("itemTypeId", itemTypeId.trim());
  if (itemId?.trim()) params.set("itemId", itemId.trim());
  if (limit != null && Number.isFinite(limit) && limit > 0) {
    params.set("limit", String(Math.floor(limit)));
  }
  if (includeVoided) params.set("includeVoided", "true");
  const qs = params.toString();
  return request<RecentSaleRow[]>(
    `/api/v1/sales/intelligence/recent-sales${qs ? `?${qs}` : ""}`,
  );
}

/**
 * One sale line as the hub's live-activity tape sees it.
 *
 * The server projects this from the same query as {@link RecentSaleRow}: the
 * tape groups lines into sales and paints cashier, tender and total, so
 * customer identity, receipt number, SKU/barcode, unit price, channel and
 * M-Pesa verification are not sent.
 */
export type RecentSaleTapeRow = {
  saleId: string;
  soldAt: string;
  cashierName: string;
  paymentMethod: string;
  paymentMethods?: string | null;
  itemName: string;
  quantity: number | string;
  lineTotal: number | string;
  profit: number | string;
  status: string;
};

export async function fetchRecentSalesTape(
  from?: string,
  to?: string,
  branchId?: string,
  itemTypeId?: string,
  limit = 150,
): Promise<RecentSaleTapeRow[]> {
  const params = new URLSearchParams();
  if (from?.trim()) params.set("from", from.trim());
  if (to?.trim()) params.set("to", to.trim());
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  if (itemTypeId?.trim()) params.set("itemTypeId", itemTypeId.trim());
  if (limit > 0) params.set("limit", String(Math.floor(limit)));
  const qs = params.toString();
  return request<RecentSaleTapeRow[]>(
    `/api/v1/sales/intelligence/recent-sales/tape${qs ? `?${qs}` : ""}`,
  );
}

/**
 * One sale line for the till's "Recent sales" panel. Narrower than
 * {@link RecentSaleTapeRow}: no profit, so cashiers can be given it.
 */
export type TillRecentSaleRow = {
  saleId: string;
  soldAt: string;
  cashierName: string;
  paymentMethod: string;
  paymentMethods?: string | null;
  itemName: string;
  quantity: number | string;
  lineTotal: number | string;
  status: string;
};

/**
 * Latest sale lines at the caller's branch (last seven days, newest first) for
 * the till's "Recent sales" panel. Needs `sales.sell`; cashiers also need the
 * business toggle `inventory.checkout.allowCashierRecentSales` (on by default),
 * otherwise 403. Branch-locked roles always get their own branch.
 */
export async function fetchTillRecentSales(
  branchId?: string,
  limit?: number,
): Promise<TillRecentSaleRow[]> {
  const params = new URLSearchParams();
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  if (limit && limit > 0) params.set("limit", String(Math.floor(limit)));
  const qs = params.toString();
  return request<TillRecentSaleRow[]>(
    `/api/v1/sales/recent-tape${qs ? `?${qs}` : ""}`,
  );
}

export type ItemVelocityRow = {
  itemId: string;
  itemName: string;
  sku: string | null;
  currentStock: number | string;
  todayQty: number | string;
  todayRevenue: number | string;
  yesterdayQty: number | string;
  yesterdayRevenue: number | string;
  last3Qty: number | string;
  last3Revenue: number | string;
  last7Qty: number | string;
  last7Revenue: number | string;
  last30Qty: number | string;
  last30Revenue: number | string;
  buyingPrice: number | string | null;
  sellingPrice: number | string | null;
  imageKey: string | null;
};

export async function fetchItemVelocity(
  branchId?: string,
  itemTypeId?: string,
  limit?: number,
): Promise<ItemVelocityRow[]> {
  const params = new URLSearchParams();
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  if (itemTypeId?.trim()) params.set("itemTypeId", itemTypeId.trim());
  if (limit != null) params.set("limit", String(limit));
  const qs = params.toString();
  return request<ItemVelocityRow[]>(
    `/api/v1/sales/intelligence/item-velocity${qs ? `?${qs}` : ""}`,
  );
}

export type ItemPeriodBuckets = {
  todayQty: number | string;
  todayRevenue: number | string;
  yesterdayQty: number | string;
  yesterdayRevenue: number | string;
  last3Qty: number | string;
  last3Revenue: number | string;
  last7Qty: number | string;
  last7Revenue: number | string;
  last30Qty: number | string;
  last30Revenue: number | string;
};

export type ItemDailySalesRow = {
  day: string;
  qty: number | string;
  revenue: number | string;
  cost: number | string;
  profit: number | string;
};

export type ItemStockInRow = {
  id: string;
  movementType: string;
  quantityDelta: number | string;
  branchId: string;
  reason: string | null;
  notes: string | null;
  createdAt: string;
};

export type ItemActivitySummary = {
  itemId: string;
  itemName: string;
  sku: string | null;
  currentStock: number | string;
  buyingPrice: number | string | null;
  sellingPrice: number | string | null;
  imageKey: string | null;
  lastReceiptAt: string | null;
  lastReceiptQty: number | string | null;
  soldSinceLastReceipt: number | string;
  sellThroughPct: number | string | null;
  avgUnitsPerDay7d: number | string;
};

export type ItemActivityResponse = {
  summary: ItemActivitySummary;
  periods: ItemPeriodBuckets;
  daily: ItemDailySalesRow[];
  stockIns: ItemStockInRow[];
  recentSales: RecentSaleRow[];
};

export async function fetchItemActivity(
  itemId: string,
  opts?: {
    branchId?: string;
    from?: string;
    to?: string;
  },
): Promise<ItemActivityResponse> {
  const params = new URLSearchParams();
  if (opts?.branchId?.trim()) params.set("branchId", opts.branchId.trim());
  if (opts?.from?.trim()) params.set("from", opts.from.trim());
  if (opts?.to?.trim()) params.set("to", opts.to.trim());
  const qs = params.toString();
  return request<ItemActivityResponse>(
    `/api/v1/sales/intelligence/items/${encodeURIComponent(itemId)}/activity${qs ? `?${qs}` : ""}`,
  );
}

export async function fetchRecentWebOrderLines(
  from?: string,
  to?: string,
  branchId?: string,
  itemTypeId?: string,
): Promise<RecentSaleRow[]> {
  const params = new URLSearchParams();
  if (from?.trim()) params.set("from", from.trim());
  if (to?.trim()) params.set("to", to.trim());
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  if (itemTypeId?.trim()) params.set("itemTypeId", itemTypeId.trim());
  const qs = params.toString();
  return request<RecentSaleRow[]>(
    `/api/v1/sales/intelligence/recent-web-order-lines${qs ? `?${qs}` : ""}`,
  );
}

export type PaymentMethodBreakdownRow = {
  method: string;
  transactionCount: number;
  totalAmount: number | string;
};

export async function fetchPaymentsByMethod(
  from?: string,
  to?: string,
  branchId?: string,
  itemTypeId?: string,
): Promise<PaymentMethodBreakdownRow[]> {
  const params = new URLSearchParams();
  if (from?.trim()) params.set("from", from.trim());
  if (to?.trim()) params.set("to", to.trim());
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  if (itemTypeId?.trim()) params.set("itemTypeId", itemTypeId.trim());
  const qs = params.toString();
  return request<PaymentMethodBreakdownRow[]>(
    `/api/v1/sales/intelligence/payments-by-method${qs ? `?${qs}` : ""}`,
  );
}

/** One tender line for the day payment ledger. */
export type PaymentLedgerRow = {
  paymentId: string;
  saleId: string;
  receiptNo?: number | null;
  soldAt: string;
  method: string;
  amount: number | string;
  reference: string | null;
  sortOrder: number;
  status: string;
  branchId: string;
  cashierName: string;
  customerName: string;
  saleGrandTotal: number | string;
  /** Gateway/STK receipt present on this tender. */
  mpesaVerified?: boolean | null;
};

/**
 * Chronological sale payment tenders for a day (or short date range).
 * GET /api/v1/sales/intelligence/payment-ledger
 */
export async function fetchPaymentLedger(
  from?: string,
  to?: string,
  branchId?: string,
): Promise<PaymentLedgerRow[]> {
  const params = new URLSearchParams();
  if (from?.trim()) params.set("from", from.trim());
  if (to?.trim()) params.set("to", to.trim());
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  const qs = params.toString();
  return request<PaymentLedgerRow[]>(
    `/api/v1/sales/intelligence/payment-ledger${qs ? `?${qs}` : ""}`,
  );
}

export type StaffPerformanceRow = {
  userId: string;
  userName: string;
  saleCount: number;
  itemCount: number;
  totalRevenue: number | string;
  totalProfit: number | string;
};

export async function fetchStaffPerformance(
  from?: string,
  to?: string,
  branchId?: string,
  itemTypeId?: string,
): Promise<StaffPerformanceRow[]> {
  const params = new URLSearchParams();
  if (from?.trim()) params.set("from", from.trim());
  if (to?.trim()) params.set("to", to.trim());
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  if (itemTypeId?.trim()) params.set("itemTypeId", itemTypeId.trim());
  const qs = params.toString();
  return request<StaffPerformanceRow[]>(
    `/api/v1/sales/intelligence/staff-performance${qs ? `?${qs}` : ""}`,
  );
}

export type BranchCogsRow = {
  branchId: string;
  branchName: string;
  cogs: number | string;
};

export async function fetchCogsByBranch(
  from?: string,
  to?: string,
  categoryId?: string,
  branchId?: string,
  itemTypeId?: string,
): Promise<BranchCogsRow[]> {
  const params = new URLSearchParams();
  if (from?.trim()) params.set("from", from.trim());
  if (to?.trim()) params.set("to", to.trim());
  if (categoryId?.trim()) params.set("categoryId", categoryId.trim());
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  if (itemTypeId?.trim()) params.set("itemTypeId", itemTypeId.trim());
  const qs = params.toString();
  return request<BranchCogsRow[]>(
    `/api/v1/sales/intelligence/cogs-by-branch${qs ? `?${qs}` : ""}`,
  );
}

export async function fetchItemsByProfit(
  from?: string,
  to?: string,
  opts?: {
    categoryId?: string;
    branchId?: string;
    itemTypeId?: string;
    limit?: number;
  },
): Promise<ItemRevenueRow[]> {
  const params = new URLSearchParams();
  if (from?.trim()) params.set("from", from.trim());
  if (to?.trim()) params.set("to", to.trim());
  if (opts?.categoryId?.trim()) params.set("categoryId", opts.categoryId.trim());
  if (opts?.branchId?.trim()) params.set("branchId", opts.branchId.trim());
  if (opts?.itemTypeId?.trim()) params.set("itemTypeId", opts.itemTypeId.trim());
  if (opts?.limit != null) params.set("limit", String(opts.limit));
  const qs = params.toString();
  return request<ItemRevenueRow[]>(
    `/api/v1/sales/intelligence/items-by-profit${qs ? `?${qs}` : ""}`,
  );
}

export type MarginLeakRow = {
  itemId: string;
  itemName: string;
  sku: string | null;
  quantitySold: number | string;
  netRevenue: number | string;
  netProfit: number | string;
  shareOfLossPct: number | string;
  reasons: string[];
  /** Base units removed per pack. Absent when the SKU is not a pack. */
  unitsPerPack?: number | string | null;
  /** Product whose stock the pack draws from. */
  stockSourceName?: string | null;
};

/**
 * “Why negative?” drawer payload. The bridge reconciles the item list with the card:
 * `grossProfit = listedProfit + refundsInWindow + removedItemsProfit + airtimeProfit`.
 */
export type MarginLeaksResponse = {
  from: string | null;
  to: string | null;
  branchId: string | null;
  grossProfit: number | string;
  listedProfit: number | string;
  refundsInWindow: number | string;
  removedItemsProfit: number | string;
  airtimeProfit: number | string;
  rows: MarginLeakRow[];
};

export async function fetchMarginLeaks(
  from?: string,
  to?: string,
  opts?: {
    branchId?: string;
    itemTypeId?: string;
    limit?: number;
  },
): Promise<MarginLeaksResponse> {
  const params = new URLSearchParams();
  if (from?.trim()) params.set("from", from.trim());
  if (to?.trim()) params.set("to", to.trim());
  if (opts?.branchId?.trim()) params.set("branchId", opts.branchId.trim());
  if (opts?.itemTypeId?.trim()) params.set("itemTypeId", opts.itemTypeId.trim());
  if (opts?.limit != null) params.set("limit", String(opts.limit));
  const qs = params.toString();
  return request<MarginLeaksResponse>(
    `/api/v1/sales/intelligence/margin-leaks${qs ? `?${qs}` : ""}`,
  );
}

export type MonthlyCustomerRow = {
  year: number;
  month: number;
  customerCount: number;
};

export type CustomerTrendResponse = {
  totalDistinct: number;
  months: MonthlyCustomerRow[];
};

export async function fetchCustomersByMonth(
  from?: string,
  to?: string,
  branchId?: string,
): Promise<CustomerTrendResponse> {
  const params = new URLSearchParams();
  if (from?.trim()) params.set("from", from.trim());
  if (to?.trim()) params.set("to", to.trim());
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  const qs = params.toString();
  return request<CustomerTrendResponse>(
    `/api/v1/sales/intelligence/customers-by-month${qs ? `?${qs}` : ""}`,
  );
}

export type CustomerSpendCohort =
  | "champion"
  | "regular"
  | "at_risk"
  | "dormant"
  | "new_face"
  | "one_off";

export type CustomerSpendRow = {
  rank: number;
  customerId: string;
  customerNo: number | null;
  name: string;
  origin: string;
  maskedHint: string | null;
  phoneVerified: boolean | null;
  saleCount: number;
  visitDays: number;
  spend: number | string;
  avgBasket: number | string;
  sharePct: number | string;
  firstVisit: string | null;
  lastVisit: string | null;
  daysSinceLastVisit: number | null;
  weekStreak: number;
  longestWeekStreak: number;
  cadence: string;
  favoriteWeekday: string | null;
  cohort: CustomerSpendCohort | string;
  wholesalePinned: boolean;
};

export type CustomerSpendResponse = {
  asOf: string;
  identifiedCustomerCount: number;
  identifiedSaleCount: number;
  identifiedSpend: number | string;
  walkInSaleCount: number;
  walkInSpend: number | string;
  truncated: boolean;
  rows: CustomerSpendRow[];
};

export async function fetchCustomerSpend(
  from?: string,
  to?: string,
  branchId?: string,
  limit?: number,
): Promise<CustomerSpendResponse> {
  const params = new URLSearchParams();
  if (from?.trim()) params.set("from", from.trim());
  if (to?.trim()) params.set("to", to.trim());
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  if (limit != null) params.set("limit", String(limit));
  const qs = params.toString();
  return request<CustomerSpendResponse>(
    `/api/v1/sales/intelligence/customer-spend${qs ? `?${qs}` : ""}`,
  );
}

export type CaptureHealthTenderSplit = {
  tender: string;
  totalSales: number;
  identifiedSales: number;
  identifiedPct: number | string;
};

export type CaptureHealthResponse = {
  from: string;
  to: string;
  totalSales: number;
  identifiedSales: number;
  identifiedPct: number | string;
  tenders: CaptureHealthTenderSplit[];
};

export async function fetchCaptureHealth(
  from?: string,
  to?: string,
  branchId?: string,
): Promise<CaptureHealthResponse> {
  const params = new URLSearchParams();
  if (from?.trim()) params.set("from", from.trim());
  if (to?.trim()) params.set("to", to.trim());
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  const qs = params.toString();
  return request<CaptureHealthResponse>(
    `/api/v1/sales/intelligence/capture-health${qs ? `?${qs}` : ""}`,
  );
}

export type FinancePulseResponse = {
  date: string;
  branchId: string | null;
  salesCount: number;
  revenue: number | string;
  cogs: number | string;
  grossProfit: number | string;
  grossMarginPct: number | string;
  expensesTotal: number | string;
  netOperating: number | string;
  openShifts: number;
};

export async function fetchFinancePulse(
  date?: string,
  branchId?: string,
  itemTypeId?: string,
): Promise<FinancePulseResponse> {
  const params = new URLSearchParams();
  if (date?.trim()) params.set("date", date.trim());
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  if (itemTypeId?.trim()) params.set("itemTypeId", itemTypeId.trim());
  const qs = params.toString();
  return request<FinancePulseResponse>(
    `/api/v1/finance/pulse${qs ? `?${qs}` : ""}`,
  );
}

export type ProfitAndLossResponse = {
  from: string;
  to: string;
  branchId: string | null;
  revenue: number | string;
  cogs: number | string;
  grossProfit: number | string;
  operatingExpenses: number | string;
  netOperating: number | string;
  revenueLines: {
    accountCode: string;
    accountName: string;
    amount: number | string;
  }[];
  cogsLines: {
    accountCode: string;
    accountName: string;
    amount: number | string;
  }[];
  expenseLines: {
    accountCode: string;
    accountName: string;
    amount: number | string;
  }[];
};

export async function fetchFinancePL(
  from: string,
  to: string,
  branchId?: string,
  itemTypeId?: string,
): Promise<ProfitAndLossResponse> {
  const params = new URLSearchParams();
  params.set("from", from.trim());
  params.set("to", to.trim());
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  if (itemTypeId?.trim()) params.set("itemTypeId", itemTypeId.trim());
  return request<ProfitAndLossResponse>(
    `/api/v1/finance/pl?${params.toString()}`,
  );
}

export type DailyProfitPoint = {
  date: string;
  revenue: number | string;
  cogs: number | string;
  grossProfit: number | string;
  operatingExpenses: number | string;
  netOperating: number | string;
  /** False when the day had no journal activity at all. */
  hasActivity?: boolean;
};

/** One ledger-P&L point per calendar day (zero-filled) — drives the daily net strip. */
export async function fetchFinancePLDaily(
  from: string,
  to: string,
  branchId?: string,
): Promise<DailyProfitPoint[]> {
  const params = new URLSearchParams();
  params.set("from", from.trim());
  params.set("to", to.trim());
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  return request<DailyProfitPoint[]>(
    `/api/v1/finance/pl/daily?${params.toString()}`,
  );
}

export type VatReportTaxCodeRow = {
  /** KRA tax code (A/B/C/D/E); empty string when the line carried no tax rate. */
  taxCode: string;
  taxableAmount: number | string;
  taxAmount: number | string;
  lineCount: number;
};

/** VAT position for a period — the figures to remit to KRA. */
export type VatReportRecord = {
  from: string;
  to: string;
  branchId: string | null;
  /** VAT charged on sales in the period. */
  vatCollected: number | string;
  /** VAT reversed by voids and refunds in the period. */
  vatReversed: number | string;
  /** Net VAT due for the period (collected − reversed). */
  vatPayable: number | string;
  /** Sales revenue in the period, net of VAT. */
  netRevenue: number | string;
  byTaxCode: VatReportTaxCodeRow[];
};

export async function fetchVatReport(
  from: string,
  to: string,
  branchId?: string,
): Promise<VatReportRecord> {
  const params = new URLSearchParams();
  params.set("from", from.trim());
  params.set("to", to.trim());
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  // The VAT report page renders the summary and the buckets independently and
  // owns a single de-duplicated error toast for the pair, so suppress the
  // generic per-request toast here.
  return request<VatReportRecord>(
    `/api/v1/finance/vat?${params.toString()}`,
    { toast: false },
  );
}

export type VatBucketRecord = {
  /** First day of the bucket. */
  periodStart: string;
  /** Last day of the bucket (equal to periodStart for a day bucket). */
  periodEnd: string;
  vatCollected: number | string;
  vatReversed: number | string;
  vatPayable: number | string;
  netRevenue: number | string;
};

/**
 * The VAT report split into day or month buckets, zero-filled across the range
 * so a chart has no gaps. Same ledger source as {@link fetchVatReport}.
 */
export async function fetchVatReportBuckets(
  from: string,
  to: string,
  bucket: "day" | "month" = "day",
  branchId?: string,
): Promise<VatBucketRecord[]> {
  const params = new URLSearchParams();
  params.set("from", from.trim());
  params.set("to", to.trim());
  params.set("bucket", bucket);
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  return request<VatBucketRecord[]>(
    `/api/v1/finance/vat/buckets?${params.toString()}`,
    { toast: false },
  );
}

/**
 * Download the VAT report as a CSV file — a summary block, a "By tax code"
 * block, and a "Breakdown by day|month" block. Backend:
 * {@code GET /api/v1/finance/vat/export.csv}. Returns the file body as a blob;
 * callers turn it into a browser download.
 */
export async function fetchVatReportExportCsv(
  from: string,
  to: string,
  bucket: "day" | "month" = "day",
  branchId?: string,
): Promise<Blob> {
  const params = new URLSearchParams();
  params.set("from", from.trim());
  params.set("to", to.trim());
  params.set("bucket", bucket);
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  return requestBinary(`/api/v1/finance/vat/export.csv?${params.toString()}`);
}

export type FinanceExpenseResponse = {
  id: string;
  branchId: string | null;
  expenseDate: string;
  name: string;
  categoryType: string;
  source: string;
  /** Set when a system flow posted this row (e.g. a cash drawout id). */
  sourceReference?: string | null;
  categoryCode: string | null;
  amount: number | string;
  paymentMethod: string;
  vendorMpesaNumber: string | null;
  paidAt: string | null;
  includeInCashDrawer: boolean;
  approvalStatus: string;
  approvedBy: string | null;
  approvedAt: string | null;
  receiptS3Key: string | null;
  expenseLedgerAccountId: string;
  journalEntryId: string | null;
  createdBy: string;
  createdAt: string;
};

export type FinanceExpenseListResponse = {
  expenses: FinanceExpenseResponse[];
  totalCount: number;
  page: number;
  size: number;
  hasMore: boolean;
};

export async function fetchFinanceExpenses(
  date?: string,
): Promise<FinanceExpenseResponse[]> {
  const params = new URLSearchParams();
  if (date?.trim()) params.set("date", date.trim());
  const qs = params.toString();
  return request<FinanceExpenseResponse[]>(
    `/api/v1/finance/expenses${qs ? `?${qs}` : ""}`,
  );
}

export async function fetchFinanceExpensesRange(options: {
  from: string;
  to: string;
  branchId?: string;
  categoryType?: string;
  categoryCode?: string;
  source?: string;
  approvalStatus?: string;
  q?: string;
  page?: number;
  size?: number;
}): Promise<FinanceExpenseListResponse> {
  const params = new URLSearchParams();
  params.set("from", options.from.trim());
  params.set("to", options.to.trim());
  if (options.branchId?.trim()) params.set("branchId", options.branchId.trim());
  if (options.categoryType?.trim()) {
    params.set("categoryType", options.categoryType.trim());
  }
  if (options.categoryCode?.trim()) {
    params.set("categoryCode", options.categoryCode.trim());
  }
  if (options.source?.trim()) params.set("source", options.source.trim());
  if (options.approvalStatus?.trim()) {
    params.set("approvalStatus", options.approvalStatus.trim());
  }
  if (options.q?.trim()) params.set("q", options.q.trim());
  if (options.page != null) params.set("page", String(options.page));
  if (options.size != null) params.set("size", String(options.size));
  return request<FinanceExpenseListResponse>(
    `/api/v1/finance/expenses?${params.toString()}`,
  );
}

export type FinanceExpenseSummaryResponse = {
  from: string;
  to: string;
  branchId: string | null;
  totalAmount: number | string;
  postedAmount: number | string;
  pendingAmount: number | string;
  rejectedAmount: number | string;
  postedFixedAmount: number | string;
  postedVariableAmount: number | string;
  totalCount: number;
  postedCount: number;
  pendingCount: number;
  rejectedCount: number;
  categories: {
    categoryCode: string;
    postedAmount: number | string;
    pendingAmount: number | string;
    rejectedAmount: number | string;
    count: number;
  }[];
};

/**
 * Exact totals for a period/filter combination without paging the list.
 * Posted, pending, and rejected money stay separate so a pending bill is
 * never counted as an operating expense.
 */
export async function fetchFinanceExpenseSummary(options: {
  from: string;
  to: string;
  branchId?: string;
  categoryType?: string;
  categoryCode?: string;
  source?: string;
  approvalStatus?: string;
  q?: string;
}): Promise<FinanceExpenseSummaryResponse> {
  const params = new URLSearchParams();
  params.set("from", options.from.trim());
  params.set("to", options.to.trim());
  if (options.branchId?.trim()) params.set("branchId", options.branchId.trim());
  if (options.categoryType?.trim()) {
    params.set("categoryType", options.categoryType.trim());
  }
  if (options.categoryCode?.trim()) {
    params.set("categoryCode", options.categoryCode.trim());
  }
  if (options.source?.trim()) params.set("source", options.source.trim());
  if (options.approvalStatus?.trim()) {
    params.set("approvalStatus", options.approvalStatus.trim());
  }
  if (options.q?.trim()) params.set("q", options.q.trim());
  return request<FinanceExpenseSummaryResponse>(
    `/api/v1/finance/expenses/summary?${params.toString()}`,
    { toast: false },
  );
}

export async function patchFinanceExpense(
  expenseId: string,
  body: {
    expenseDate: string;
    name: string;
    amount: number;
    paymentMethod: string;
    categoryCode: string;
    categoryType: string;
  },
): Promise<FinanceExpenseResponse> {
  return request<FinanceExpenseResponse>(
    `/api/v1/finance/expenses/${encodeURIComponent(expenseId)}`,
    { method: "PATCH", body },
  );
}

export async function deleteFinanceExpense(expenseId: string): Promise<void> {
  await request<unknown>(
    `/api/v1/finance/expenses/${encodeURIComponent(expenseId)}`,
    { method: "DELETE" },
  );
}

export type ExpenseScheduleRecord = {
  id: string;
  branchId: string | null;
  name: string;
  categoryType: string;
  categoryCode?: string | null;
  amount: number;
  paymentMethod: string;
  frequency: string;
  startDate: string;
  endDate: string | null;
  active: boolean;
  includeInCashDrawer: boolean;
  receiptS3Key: string | null;
  expenseLedgerAccountId: string;
  lastGeneratedOn: string | null;
  automationMode?: string;
  vendorContactName?: string | null;
  vendorPhone?: string | null;
  vendorMpesaNumber?: string | null;
  vendorLeaseNote?: string | null;
  createdBy: string;
};

export async function fetchExpenseSchedules(): Promise<ExpenseScheduleRecord[]> {
  return request<ExpenseScheduleRecord[]>("/api/v1/finance/expense-schedules");
}

export async function createExpenseSchedule(body: {
  name: string;
  categoryType: string;
  categoryCode?: string | null;
  amount: number;
  paymentMethod: string;
  frequency: string;
  startDate: string;
  endDate?: string | null;
  includeInCashDrawer: boolean;
  branchId?: string | null;
  receiptS3Key?: string | null;
  expenseLedgerAccountId?: string | null;
  automationMode?: string;
  vendorContactName?: string | null;
  vendorPhone?: string | null;
  vendorMpesaNumber?: string | null;
  vendorLeaseNote?: string | null;
}): Promise<ExpenseScheduleRecord> {
  return request<ExpenseScheduleRecord>("/api/v1/finance/expense-schedules", {
    method: "POST",
    body,
  });
}

export async function patchExpenseSchedule(
  scheduleId: string,
  body: {
    name?: string;
    amount?: number;
    paymentMethod?: string;
    frequency?: string;
    endDate?: string | null;
    active?: boolean;
    includeInCashDrawer?: boolean;
    branchId?: string | null;
    receiptS3Key?: string | null;
    expenseLedgerAccountId?: string | null;
    automationMode?: string;
    vendorContactName?: string | null;
    vendorPhone?: string | null;
    vendorMpesaNumber?: string | null;
    vendorLeaseNote?: string | null;
    categoryCode?: string | null;
  },
): Promise<ExpenseScheduleRecord> {
  return request<ExpenseScheduleRecord>(
    `/api/v1/finance/expense-schedules/${encodeURIComponent(scheduleId)}`,
    { method: "PATCH", body },
  );
}

export async function deactivateExpenseSchedule(
  scheduleId: string,
): Promise<ExpenseScheduleRecord> {
  return request<ExpenseScheduleRecord>(
    `/api/v1/finance/expense-schedules/${encodeURIComponent(scheduleId)}`,
    { method: "DELETE" },
  );
}

export type ExpenseOccurrenceStatus =
  | "posted"
  | "failed"
  | "skipped"
  | "due"
  | "upcoming";

export type ExpenseScheduleOccurrenceRecord = {
  id: string | null;
  scheduleId: string;
  scheduleName: string;
  branchId: string | null;
  occurrenceDate: string;
  status: ExpenseOccurrenceStatus;
  amount: number;
  paymentMethod: string;
  expenseId: string | null;
  postedAt: string | null;
  failureReason: string | null;
};

export type FixedCostCalendarStatus =
  | "posted"
  | "pending"
  | "failed"
  | "future"
  | "empty";

export type FixedCostCalendarMonth = {
  month: number;
  status: FixedCostCalendarStatus;
  dueCount: number;
  postedCount: number;
  failedCount: number;
  skippedCount: number;
  commitment: number | string;
  postedTotal: number | string;
};

export type FixedCostCalendar = {
  year: number;
  months: FixedCostCalendarMonth[];
};

export async function fetchExpenseScheduleOccurrences(
  year: number,
  month: number,
  options?: { branchId?: string },
): Promise<ExpenseScheduleOccurrenceRecord[]> {
  const params = new URLSearchParams({
    year: String(year),
    month: String(month),
  });
  if (options?.branchId?.trim()) params.set("branchId", options.branchId.trim());
  return request<ExpenseScheduleOccurrenceRecord[]>(
    `/api/v1/finance/expense-schedules/occurrences?${params}`,
  );
}

/** Occurrences across an arbitrary window — fixes ranges that cross month ends. */
export async function fetchExpenseScheduleOccurrencesRange(
  from: string,
  to: string,
  options?: { branchId?: string },
): Promise<ExpenseScheduleOccurrenceRecord[]> {
  const params = new URLSearchParams({
    from: from.trim(),
    to: to.trim(),
  });
  if (options?.branchId?.trim()) params.set("branchId", options.branchId.trim());
  return request<ExpenseScheduleOccurrenceRecord[]>(
    `/api/v1/finance/expense-schedules/occurrences/range?${params}`,
    { toast: false },
  );
}

export async function fetchFixedCostCalendar(
  year: number,
  options?: { branchId?: string },
): Promise<FixedCostCalendar> {
  const params = new URLSearchParams({ year: String(year) });
  if (options?.branchId?.trim()) params.set("branchId", options.branchId.trim());
  return request<FixedCostCalendar>(
    `/api/v1/finance/expense-schedules/calendar?${params}`,
  );
}

export async function postExpenseScheduleOccurrence(
  occurrenceId: string,
): Promise<ExpenseScheduleOccurrenceRecord> {
  return request<ExpenseScheduleOccurrenceRecord>(
    `/api/v1/finance/expense-schedules/occurrences/${encodeURIComponent(occurrenceId)}/post`,
    { method: "POST" },
  );
}

export async function postExpenseScheduleOccurrenceByDate(body: {
  scheduleId: string;
  occurrenceDate: string;
}): Promise<ExpenseScheduleOccurrenceRecord> {
  return request<ExpenseScheduleOccurrenceRecord>(
    "/api/v1/finance/expense-schedules/occurrences/post",
    { method: "POST", body },
  );
}

export async function skipExpenseScheduleOccurrence(
  occurrenceId: string,
): Promise<ExpenseScheduleOccurrenceRecord> {
  return request<ExpenseScheduleOccurrenceRecord>(
    `/api/v1/finance/expense-schedules/occurrences/${encodeURIComponent(occurrenceId)}/skip`,
    { method: "POST" },
  );
}

export async function skipExpenseScheduleOccurrenceByDate(body: {
  scheduleId: string;
  occurrenceDate: string;
}): Promise<ExpenseScheduleOccurrenceRecord> {
  return request<ExpenseScheduleOccurrenceRecord>(
    "/api/v1/finance/expense-schedules/occurrences/skip",
    { method: "POST", body },
  );
}

export async function processExpenseSchedulesForDate(
  date: string,
): Promise<{ date: string; postedCount: number }> {
  const params = new URLSearchParams({ date: date.slice(0, 10) });
  return request<{ date: string; postedCount: number }>(
    `/api/v1/finance/expense-schedules/process?${params}`,
    { method: "POST" },
  );
}

export async function postFinanceExpense(body: {
  expenseDate: string;
  name: string;
  categoryType: string;
  amount: number;
  paymentMethod: string;
  includeInCashDrawer: boolean;
  branchId?: string | null;
  receiptS3Key?: string | null;
  expenseLedgerAccountId?: string | null;
  paidAt?: string | null;
  categoryCode?: string | null;
  source?: string | null;
  vendorMpesaNumber?: string | null;
}): Promise<FinanceExpenseResponse> {
  return request<FinanceExpenseResponse>("/api/v1/finance/expenses", {
    method: "POST",
    body,
  });
}

export type ExpensePayOptionsRecord = {
  amount: number | string;
  payoutEnabled: boolean;
  payoutGatewayReady: boolean;
  payoutGatewayLabel: string | null;
  platformPayoutGatewayEnabled: boolean;
  destinationConfigured: boolean;
  destinationPhone: string | null;
  kopokopoPayEligible: boolean;
  pendingDisbursement: boolean;
  pendingDisbursementId: string | null;
  latestDisbursementStatus: string | null;
  latestDisbursementMessage: string | null;
  alreadyPaid: boolean;
};

export type ExpenseKopokopoPayRecord = {
  accepted: boolean;
  disbursementId: string | null;
  kopokopoSendMoneyId: string | null;
  status: string;
  message: string | null;
};

export async function fetchExpensePayOptions(
  expenseId: string,
): Promise<ExpensePayOptionsRecord> {
  return request<ExpensePayOptionsRecord>(
    `/api/v1/finance/expenses/${encodeURIComponent(expenseId)}/pay-options`,
  );
}

export async function initiateExpenseKopokopoPay(
  expenseId: string,
): Promise<ExpenseKopokopoPayRecord> {
  return request<ExpenseKopokopoPayRecord>(
    `/api/v1/finance/expenses/${encodeURIComponent(expenseId)}/pay/kopokopo`,
    { method: "POST" },
  );
}

export async function fetchExpenseKopokopoPayStatus(
  expenseId: string,
): Promise<ExpenseKopokopoPayRecord> {
  return request<ExpenseKopokopoPayRecord>(
    `/api/v1/finance/expenses/${encodeURIComponent(expenseId)}/pay/kopokopo`,
  );
}

export async function cancelExpenseKopokopoPay(
  expenseId: string,
): Promise<ExpenseKopokopoPayRecord> {
  return request<ExpenseKopokopoPayRecord>(
    `/api/v1/finance/expenses/${encodeURIComponent(expenseId)}/pay/kopokopo/cancel`,
    { method: "POST" },
  );
}

export async function approveFinanceExpense(
  expenseId: string,
): Promise<FinanceExpenseResponse> {
  return request<FinanceExpenseResponse>(
    `/api/v1/finance/expenses/${encodeURIComponent(expenseId)}/approve`,
    { method: "POST" },
  );
}

export async function rejectFinanceExpense(
  expenseId: string,
): Promise<FinanceExpenseResponse> {
  return request<FinanceExpenseResponse>(
    `/api/v1/finance/expenses/${encodeURIComponent(expenseId)}/reject`,
    { method: "POST" },
  );
}

export type OwnerDashboardResponse = {
  pulseToday: FinancePulseResponse;
  payablesAging: {
    asOf: string;
    buckets: {
      current: number;
      days1To30: number;
      days31To60: number;
      days61To90: number;
      daysOver90: number;
    };
    totalOpen: number;
    totalSupplierPrepaymentBalance: number;
  };
  topSkusLast30Days: {
    itemId: string;
    itemName: string;
    revenueLast30Days: number | string;
  }[];
};

export async function fetchDashboardOwnerSummary(
  branchId?: string,
  itemTypeId?: string,
): Promise<OwnerDashboardResponse> {
  const params = new URLSearchParams();
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  if (itemTypeId?.trim()) params.set("itemTypeId", itemTypeId.trim());
  const qs = params.toString();
  return request<OwnerDashboardResponse>(
    `/api/v1/dashboard/owner-summary${qs ? `?${qs}` : ""}`,
  );
}

export type SalesRegisterDay = {
  day: string;
  branchId: string;
  qty: number | string;
  revenue: number | string;
  cost: number | string;
  profit: number | string;
};

export type SalesRegisterResponse = {
  from: string;
  to: string;
  branchId: string | null;
  days: SalesRegisterDay[];
  totalQty: number | string;
  totalRevenue: number | string;
  totalCost: number | string;
  totalProfit: number | string;
};

export async function fetchSalesRegister(
  from: string,
  to: string,
  branchId?: string,
  itemTypeId?: string,
): Promise<SalesRegisterResponse> {
  const params = new URLSearchParams();
  params.set("from", from.trim());
  params.set("to", to.trim());
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  if (itemTypeId?.trim()) params.set("itemTypeId", itemTypeId.trim());
  return request<SalesRegisterResponse>(
    `/api/v1/reports/sales/register?${params.toString()}`,
  );
}

export type InventoryExpiryBucket = {
  batchCount: number;
  qtyRemaining: number | string;
};

export type InventoryExpiryPipelineResponse = {
  branchId: string | null;
  buckets: Record<string, InventoryExpiryBucket>;
};

export async function fetchInventoryExpiryPipeline(
  branchId?: string,
  asOf?: string,
  itemTypeId?: string,
): Promise<InventoryExpiryPipelineResponse> {
  const params = new URLSearchParams();
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  if (asOf?.trim()) params.set("asOf", asOf.trim());
  if (itemTypeId?.trim()) params.set("itemTypeId", itemTypeId.trim());
  const qs = params.toString();
  return request<InventoryExpiryPipelineResponse>(
    `/api/v1/reports/inventory/expiry-pipeline${qs ? `?${qs}` : ""}`,
  );
}

export type WebOrderSummary = {
  id: string;
  /** Canonical short order code (scope D11). */
  orderCode?: string | null;
  /** "WHATSAPP" | "WEB" (scope D5/§12). */
  channel?: string | null;
  status: string;
  fulfillmentStatus?: string | null;
  /** opened | reopened | expired — observable handoff state (Phase 3). */
  handoffState?: string | null;
  handoffOpenedAt?: string | null;
  /** When an unconfirmed WhatsApp order releases its stock. */
  expiresAt?: string | null;
  grandTotal: number | string;
  currency: string;
  customerName: string;
  customerPhone: string;
  catalogBranchId: string;
  catalogBranchName: string;
  createdAt: string;
};

export type WebOrderLineSnapshot = {
  itemId: string;
  itemName: string;
  variantName: string | null;
  quantity: number | string;
  unitPrice: number | string;
  lineTotal: number | string;
  lineIndex: number;
};

export type WebOrderShipmentSummary = {
  carrier: string;
  mode: string;
  destinationLabel?: string | null;
  locationDescription?: string | null;
  quotedFeeKes?: number | string | null;
  shopperFeeKes?: number | string | null;
  feeMode?: string | null;
  bookStatus: string;
  bookError?: string | null;
  trackId?: string | null;
  receiptNo?: string | null;
  paymentStatus?: string | null;
  upstreamState?: string | null;
  lastTrackDescription?: string | null;
  lastPolledAt?: string | null;
  bookedAt?: string | null;
};

export type WebOrderDetail = {
  id: string;
  orderCode?: string | null;
  channel?: string | null;
  cartId: string;
  status: string;
  fulfillmentStatus?: string | null;
  handoffState?: string | null;
  handoffOpenedAt?: string | null;
  expiresAt?: string | null;
  grandTotal: number | string;
  currency: string;
  catalogBranchId: string;
  catalogBranchName: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  notes: string | null;
  createdAt: string;
  lines: WebOrderLineSnapshot[];
  /** Carrier shipment when the order uses one; null/absent otherwise. */
  shipment?: WebOrderShipmentSummary | null;
};

export async function fetchWebOrders(
  page = 0,
  size = 50,
): Promise<WebOrderSummary[]> {
  const payload = await request<unknown>(
    `/api/v1/web-orders?page=${page}&size=${size}`,
  );
  return extractPageContent<WebOrderSummary>(payload);
}

export async function fetchWebOrderDetail(
  orderId: string,
): Promise<WebOrderDetail> {
  return request<WebOrderDetail>(
    `/api/v1/web-orders/${encodeURIComponent(orderId.trim())}`,
  );
}

export type WebOrderPickupTicketClaimResult = {
  claimed: boolean;
  reason: string;
};

/**
 * Atomically claim a one-time cashier auto-print of a web-order pickup ticket.
 * Returns claimed=false when already printed or the order is older than 1 hour.
 */
export async function claimWebOrderPickupTicket(
  orderId: string,
): Promise<WebOrderPickupTicketClaimResult> {
  const id = orderId.trim();
  if (!id) {
    return { claimed: false, reason: "not_found" };
  }
  return request<WebOrderPickupTicketClaimResult>(
    `/api/v1/web-orders/${encodeURIComponent(id)}/pickup-ticket/claim`,
    { method: "POST", toast: false },
  );
}

export type NotificationCampaignRecipientScope =
  | "ALL_BUYERS"
  | "ACTIVE_BUYERS_90D"
  | "INACTIVE_BUYERS_30D"
  | "BRANCH_ACTIVE_BUYERS_90D";

export type NotificationCampaign = {
  id: string;
  name: string;
  campaignType: string;
  status: string;
  title: string;
  body: string;
  actionUrl?: string | null;
  recipientScope: NotificationCampaignRecipientScope | string;
  catalogBranchId?: string | null;
  scheduledAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  recipientsTargeted: number;
  recipientsSent: number;
  createdAt?: string;
};

export async function fetchNotificationCampaigns(): Promise<
  NotificationCampaign[]
> {
  return request<NotificationCampaign[]>("/api/v1/notification-campaigns");
}

export async function createNotificationCampaign(body: {
  name: string;
  campaignType: "FLASH_SALE" | "WEEKLY_DEALS";
  title: string;
  body: string;
  actionUrl?: string;
  recipientScope?: NotificationCampaignRecipientScope;
  catalogBranchId?: string;
  scheduledAt?: string;
}): Promise<NotificationCampaign> {
  return request<NotificationCampaign>("/api/v1/notification-campaigns", {
    method: "POST",
    body,
  });
}

export async function runNotificationCampaign(
  campaignId: string,
): Promise<NotificationCampaign> {
  return request<NotificationCampaign>(
    `/api/v1/notification-campaigns/${encodeURIComponent(campaignId)}/run`,
    { method: "POST" },
  );
}

export async function cancelNotificationCampaign(
  campaignId: string,
): Promise<NotificationCampaign> {
  return request<NotificationCampaign>(
    `/api/v1/notification-campaigns/${encodeURIComponent(campaignId)}/cancel`,
    { method: "POST" },
  );
}

export async function voidWebOrder(orderId: string): Promise<WebOrderDetail> {
  return request<WebOrderDetail>(
    `/api/v1/web-orders/${encodeURIComponent(orderId.trim())}/void`,
    { method: "POST" },
  );
}

export type WebOrderClearResult = {
  voided: number;
  failed: number;
  moreRemaining: boolean;
};

/** Void every open web order. Pass the desk's branch so other branches stay. */
export async function clearOpenWebOrders(
  branchId?: string | null,
): Promise<WebOrderClearResult> {
  const params = new URLSearchParams();
  const branch = branchId?.trim();
  if (branch) params.set("branchId", branch);
  const qs = params.toString();
  return request<WebOrderClearResult>(
    `/api/v1/web-orders/clear${qs ? `?${qs}` : ""}`,
    { method: "POST", toast: false },
  );
}

/**
 * Record that payment was received off-platform (cash, send-money, till).
 * Unlocks the fulfilment path for a previously `pending_payment` order.
 */
export async function markWebOrderPaid(orderId: string): Promise<WebOrderDetail> {
  return request<WebOrderDetail>(
    `/api/v1/web-orders/${encodeURIComponent(orderId.trim())}/payment/mark-paid`,
    { method: "POST", toast: false },
  );
}

export type WebOrderStkResult = {
  accepted: boolean;
  checkoutRequestId?: string | null;
  message?: string | null;
};

/** M-Pesa prompt registered against this order, so a PIN marks it paid. */
export async function requestWebOrderStk(
  orderId: string,
): Promise<WebOrderStkResult> {
  return request<WebOrderStkResult>(
    `/api/v1/web-orders/${encodeURIComponent(orderId.trim())}/payment/stk`,
    { method: "POST", toast: false },
  );
}

export type WebOrderMessageResult = {
  sent: boolean;
  channel?: string | null;
  detail?: string | null;
};

/**
 * Merchant-initiated customer message for an order. `kind: "payment_request"`
 * sends the standard payment nudge; `kind: "custom"` sends the given text.
 * WhatsApp first with SMS fallback.
 */
export async function sendWebOrderMessage(
  orderId: string,
  body: { kind: "payment_request" | "custom"; text?: string },
): Promise<WebOrderMessageResult> {
  return request<WebOrderMessageResult>(
    `/api/v1/web-orders/${encodeURIComponent(orderId.trim())}/message`,
    { method: "POST", body, toast: false },
  );
}

export async function updateWebOrderFulfillment(
  orderId: string,
  fulfillmentStatus: "confirmed" | "dispatched" | "completed",
): Promise<WebOrderDetail> {
  return request<WebOrderDetail>(
    `/api/v1/web-orders/${encodeURIComponent(orderId.trim())}/fulfillment`,
    {
      method: "PATCH",
      body: { fulfillmentStatus },
    },
  );
}

/** Manual booking of a paid order's Pickup Mtaani parcel (scope §8). */
export async function bookPickupMtaaniShipment(
  orderId: string,
): Promise<WebOrderDetail> {
  return request<WebOrderDetail>(
    `/api/v1/web-orders/${encodeURIComponent(orderId.trim())}/shipments/pickup-mtaani`,
    { method: "POST", toast: false },
  );
}

/** Poll the parcel now and return the refreshed order (scope §8, §12). */
export async function refreshPickupMtaaniShipment(
  orderId: string,
): Promise<WebOrderDetail> {
  return request<WebOrderDetail>(
    `/api/v1/web-orders/${encodeURIComponent(orderId.trim())}/shipments/pickup-mtaani/refresh`,
    { method: "POST", toast: false },
  );
}

/** Cancel the parcel while it is still a request (scope §8, §13). */
export async function cancelPickupMtaaniShipment(
  orderId: string,
): Promise<WebOrderDetail> {
  return request<WebOrderDetail>(
    `/api/v1/web-orders/${encodeURIComponent(orderId.trim())}/shipments/pickup-mtaani/cancel`,
    { method: "POST", toast: false },
  );
}

export type ApAgingBuckets = {
  current: number;
  days1To30: number;
  days31To60: number;
  days61To90: number;
  daysOver90: number;
};

export type ApAgingTotalsResponse = {
  asOf: string;
  buckets: ApAgingBuckets;
  totalOpen: number;
  totalSupplierPrepaymentBalance: number;
};

export type BranchValuationLineRecord = {
  branchId: string;
  branchName: string;
  extensionValue: number | string;
};

export type InventoryValuationResponseRecord = {
  businessId: string;
  byBranch: BranchValuationLineRecord[];
  totalExtensionValue: number | string;
};

export async function fetchApAging(
  asOf?: string,
  supplierId?: string,
): Promise<ApAgingTotalsResponse> {
  const params = new URLSearchParams();
  if (asOf?.trim()) {
    params.set("asOf", asOf.trim());
  }
  if (supplierId?.trim()) {
    params.set("supplierId", supplierId.trim());
  }
  const q = params.toString();
  return request<ApAgingTotalsResponse>(
    `/api/v1/purchasing/ap-aging${q ? `?${q}` : ""}`,
  );
}

export type CostIssueRowRecord = {
  itemId: string;
  name: string;
  sku: string;
  unitType: string;
  currentStock: number | string | null;
  activeQty: number | string | null;
  activeBatchCount: number;
  effectiveCost: number | string | null;
  batchWac: number | string | null;
  buyingPrice: number | string | null;
  sellPrice: number | string | null;
  marginPct: number | string | null;
  costSource: "batch" | "reference" | "none";
  primaryIssue: "zero_cost" | "sells_at_loss" | "thin_margin" | "high_margin";
  zeroCost: boolean;
  sellsAtLoss: boolean;
  thinMargin: boolean;
  highMargin: boolean;
};

export type CostIssuesResponseRecord = {
  branchId: string | null;
  thinMarginPct: number | string;
  highMarginPct: number | string;
  total: number;
  zeroCostCount: number;
  sellsAtLossCount: number;
  thinMarginCount: number;
  highMarginCount: number;
  items: CostIssueRowRecord[];
};

export type AdjustItemCostPayload = {
  unitCost: number;
  sellPrice?: number | null;
  branchId?: string | null;
  reason?: string | null;
};

export async function fetchCostIssues(
  branchId?: string,
  thinMarginPct?: number,
  highMarginPct?: number,
): Promise<CostIssuesResponseRecord> {
  const params = new URLSearchParams();
  if (branchId?.trim()) {
    params.set("branchId", branchId.trim());
  }
  if (thinMarginPct != null && Number.isFinite(thinMarginPct)) {
    params.set("thinMarginPct", String(thinMarginPct));
  }
  if (highMarginPct != null && Number.isFinite(highMarginPct)) {
    params.set("highMarginPct", String(highMarginPct));
  }
  const q = params.toString();
  return request<CostIssuesResponseRecord>(
    `/api/v1/inventory/cost-issues${q ? `?${q}` : ""}`,
  );
}

export async function adjustItemCost(
  itemId: string,
  payload: AdjustItemCostPayload,
): Promise<CostIssueRowRecord> {
  return request<CostIssueRowRecord>(
    `/api/v1/inventory/cost-issues/${encodeURIComponent(itemId)}/adjust`,
    { method: "POST", body: payload },
  );
}

export type StockCostSyncPayload = {
  itemIds: string[];
  branchId?: string | null;
};

/** Preview / result of setting on-hand batch costs to each product's buying price. */
export type StockCostSyncRecord = {
  matchedItems: number;
  missingItems: number;
  itemsRecosted: number;
  itemsAlreadyInSync: number;
  itemsWithoutBuyingPrice: number;
  itemsWithoutStock: number;
  batchesRecosted: number;
  valueBefore: number | string;
  valueAfter: number | string;
};

export async function previewStockCostSync(
  payload: StockCostSyncPayload,
): Promise<StockCostSyncRecord> {
  return request<StockCostSyncRecord>(
    "/api/v1/inventory/cost-issues/sync-costs/preview",
    { method: "POST", body: payload },
  );
}

export async function syncStockCosts(
  payload: StockCostSyncPayload,
): Promise<StockCostSyncRecord> {
  return request<StockCostSyncRecord>(
    "/api/v1/inventory/cost-issues/sync-costs",
    { method: "POST", body: payload },
  );
}

export async function fetchInventoryValuation(
  branchId?: string,
  itemTypeId?: string,
): Promise<InventoryValuationResponseRecord> {
  const params = new URLSearchParams();
  if (branchId?.trim()) {
    params.set("branchId", branchId.trim());
  }
  if (itemTypeId?.trim()) {
    params.set("itemTypeId", itemTypeId.trim());
  }
  const q = params.toString();
  return request<InventoryValuationResponseRecord>(
    `/api/v1/inventory/valuation${q ? `?${q}` : ""}`,
  );
}

/** Correcting journals for equity-funded clearances that wrongly hit shrinkage OpEx. */
export type EquityClearanceCorrectionLine = {
  originalJournalEntryId: string;
  correctionJournalEntryId: string | null;
  branchId: string | null;
  entryDate: string;
  supplyBatchId: string;
  batchNumber: string;
  batchSourceType: string;
  amount: number | string;
};

export type EquityClearanceCorrectionResponse = {
  dryRun: boolean;
  candidates: number;
  corrected: number;
  skipped: number;
  totalAmount: number | string;
  lines: EquityClearanceCorrectionLine[];
};

export function previewEquityClearanceCorrection(): Promise<EquityClearanceCorrectionResponse> {
  return request<EquityClearanceCorrectionResponse>(
    "/api/v1/inventory/repairs/equity-clearance-correction",
  );
}

export function applyEquityClearanceCorrection(): Promise<EquityClearanceCorrectionResponse> {
  return request<EquityClearanceCorrectionResponse>(
    "/api/v1/inventory/repairs/equity-clearance-correction",
    { method: "POST" },
  );
}

// ── Supply Batches ──────────────────────────────────────────────────────────

export type SupplyBatchSummaryRecord = {
  id: string;
  batchNumber: string;
  batchName: string | null;
  supplierId: string | null;
  supplierName: string | null;
  branchId: string;
  receivedAt: string;
  status: string;
  itemCount: number;
  /** Item names in this batch (capped preview — see {@link itemCount}). */
  itemNames?: string[] | null;
  totalInitialQuantity: number | string;
  totalRemainingQuantity: number | string;
  closedAt: string | null;
  closedBy: string | null;
  // ── Financial fields ──
  totalCost: number | string;
  totalRevenue: number | string;
  totalAssociatedCosts: number | string;
  soldPercentage: number;
};

export type SupplyBatchItemRecord = {
  inventoryBatchId: string;
  itemId: string;
  itemName: string | null;
  itemSku: string | null;
  parentName?: string | null;
  variantName?: string | null;
  batchNumber: string;
  initialQuantity: number | string;
  quantityRemaining: number | string;
  quantitySold: number | string;
  quantityWasted: number | string;
  unitCost: number | string;
  expiryDate: string | null;
  status: string;
};

export type SupplyBatchDetailRecord = SupplyBatchSummaryRecord & {
  sourceType: string;
  items: SupplyBatchItemRecord[];
  expenses: SupplyBatchExpenseRecord[];
};

export type SupplyBatchSaleLineRecord = {
  saleItemId: string;
  saleId: string;
  receiptNo: number | string | null;
  soldAt: string;
  quantity: number | string;
  unitPrice: number | string;
  lineTotal: number | string;
  saleStatus: string;
};

export type SupplyBatchItemSalesRecord = {
  inventoryBatchId: string;
  itemId: string;
  itemName: string | null;
  itemSku: string | null;
  parentName: string | null;
  variantName: string | null;
  batchNumber: string;
  initialQuantity: number | string;
  quantitySold: number | string;
  quantityRemaining: number | string;
  quantityWasted: number | string;
  unitCost: number | string;
  expiryDate: string | null;
  status: string;
  currentSellingPrice: number | string | null;
  revenue: number | string;
  costOfGoods: number | string;
  grossProfit: number | string;
  sales: SupplyBatchSaleLineRecord[];
};

export type SupplyBatchItemSalesHistoryRecord = {
  supplyBatchId: string;
  batchNumber: string;
  items: SupplyBatchItemSalesRecord[];
};

export type SupplyBatchExpenseRecord = {
  id: string;
  supplyBatchId: string;
  category: string;
  amount: number | string;
  description: string | null;
  createdAt: string;
  createdBy: string | null;
};

export type SupplyBatchStatusCountsRecord = {
  total: number;
  active: number;
  soldout: number;
  closed: number;
};

export type SupplyBatchPageRecord = {
  content: SupplyBatchSummaryRecord[];
  totalElements: number;
  page: number;
  size: number;
  totalPages: number;
  hasMore: boolean;
  statusCounts: SupplyBatchStatusCountsRecord;
};

export type SupplyBatchListParams = {
  branchId?: string;
  supplierId?: string;
  status?: string;
  search?: string;
  sortBy?: string;
  sortDir?: "asc" | "desc";
};

function supplyBatchQuery(params?: SupplyBatchListParams): URLSearchParams {
  const query = new URLSearchParams();
  if (params?.branchId?.trim()) query.set("branchId", params.branchId.trim());
  if (params?.supplierId?.trim())
    query.set("supplierId", params.supplierId.trim());
  if (params?.status?.trim()) query.set("status", params.status.trim());
  if (params?.search?.trim()) query.set("search", params.search.trim());
  if (params?.sortBy?.trim()) query.set("sortBy", params.sortBy.trim());
  if (params?.sortDir) query.set("sortDir", params.sortDir);
  return query;
}

/** One server-side page of supply batches, with whole-filter status counts. */
export async function fetchSupplyBatchesPage(
  params?: SupplyBatchListParams & { page?: number; size?: number },
): Promise<SupplyBatchPageRecord> {
  const query = supplyBatchQuery(params);
  query.set("page", String(Math.max(0, params?.page ?? 0)));
  query.set("size", String(params?.size ?? 25));
  return request<SupplyBatchPageRecord>(
    `/api/v1/inventory/supply-batches/page?${query.toString()}`,
  );
}

/**
 * Every supply batch matching the filters, gathered one page at a time.
 * Views that need the whole set (pulse, dashboard) use this; list views page.
 */
export async function fetchSupplyBatches(
  params?: SupplyBatchListParams,
): Promise<SupplyBatchSummaryRecord[]> {
  const all: SupplyBatchSummaryRecord[] = [];
  let page = 0;
  for (;;) {
    const result = await fetchSupplyBatchesPage({
      ...params,
      page,
      size: 100,
    });
    all.push(...result.content);
    if (!result.hasMore || result.content.length === 0) break;
    page += 1;
  }
  return all;
}

export async function fetchSupplyBatchDetail(
  id: string,
): Promise<SupplyBatchDetailRecord> {
  return request<SupplyBatchDetailRecord>(
    `/api/v1/inventory/supply-batches/${id}`,
  );
}

export async function fetchSupplyBatchItemSales(
  id: string,
): Promise<SupplyBatchItemSalesHistoryRecord> {
  return request<SupplyBatchItemSalesHistoryRecord>(
    `/api/v1/inventory/supply-batches/${encodeURIComponent(id)}/item-sales`,
    { toast: false },
  );
}

export async function patchSupplyBatch(
  id: string,
  body: { batchName?: string; status?: string },
): Promise<void> {
  return request<void>(`/api/v1/inventory/supply-batches/${id}`, {
    method: "PATCH",
    body,
  });
}

export async function recalculateSupplyBatch(id: string): Promise<void> {
  return request<void>(`/api/v1/inventory/supply-batches/${id}/recalculate`, {
    method: "POST",
  });
}

export type ClearSupplyBatchResponse = {
  supplyBatchId: string;
  batchNumber: string;
  hadRemainingStock: boolean;
  totalWriteOffValue: number | string;
  journalEntryId: string | null;
};

export async function clearSupplyBatch(
  id: string,
  body: { reason: string; notes?: string | null },
): Promise<ClearSupplyBatchResponse> {
  return request<ClearSupplyBatchResponse>(
    `/api/v1/inventory/supply-batches/${id}/clear`,
    {
      method: "POST",
      body,
    },
  );
}

// ── Standalone wastage ─────────────────────────────────────────────────

export async function postStandaloneWastage(
  body: {
    branchId: string;
    itemId: string;
    batchId?: string | null;
    quantity: number | string;
    unitCost: number | string;
    reason: string;
    wastageReason: string;
    /** Only write off batches received from this supplier. */
    supplierId?: string | null;
  },
  idempotencyKey?: string,
): Promise<{
  journalEntryId: string;
  stockMovementId: string;
  inventoryBatchId: string | null;
}> {
  return request("/api/v1/inventory/wastage", {
    method: "POST",
    body,
    ...(idempotencyKey?.trim()
      ? { idempotencyKey: idempotencyKey.trim() }
      : {}),
    // The caller (grocery spoils flow) owns the error toast — the global
    // handler previously fired a second identical toast, and a multi-line
    // save stacked several copies of the same failure.
    toast: false,
  });
}

export async function addSupplyBatchExpense(
  batchId: string,
  body: { category: string; amount: number; description?: string | null },
  opts?: { toast?: boolean },
): Promise<void> {
  return request("/api/v1/inventory/supply-batches/" + batchId + "/expenses", {
    method: "POST",
    body,
    toast: opts?.toast,
  });
}

export async function deleteSupplyBatchExpense(
  batchId: string,
  expenseId: string,
): Promise<void> {
  await request(
    `/api/v1/inventory/supply-batches/${encodeURIComponent(batchId.trim())}/expenses/${encodeURIComponent(expenseId.trim())}`,
    { method: "DELETE" },
  );
}

// ── Batch Analytics ─────────────────────────────────────────────────────────

export type BatchSummaryCards = {
  totalBatchesToday: number;
  totalBatchesThisWeek: number;
  totalBatchesThisMonth: number;
  activeBatches: number;
  completedBatches: number;
  zeroQuantityBatches: number;
  lowQuantityBatches: number;
  expiredBatches: number;
  totalUnitsProduced: number | string;
  totalProductionCost: number | string;
  estimatedStockValue: number | string;
  averageQuantityPerBatch: number | string;
};

export type BatchTrendPoint = {
  date: string;
  batchesCreated: number;
  quantityProduced: number | string;
  productionCost: number | string;
};

export type StatusDistributionPoint = {
  status: string;
  count: number;
};

export type TopProductPoint = {
  itemId: string;
  itemName: string;
  itemSku: string;
  batchCount: number;
  totalQuantity: number | string;
  totalValue: number | string;
};

export type ExpiringBatchPoint = {
  batchId: string;
  supplyBatchId: string;
  batchNumber: string;
  itemId: string;
  itemName: string;
  quantityRemaining: number | string;
  expiryDate: string | null;
  daysUntilExpiry: number;
};

export type LowStockProductPoint = {
  itemId: string;
  itemName: string;
  itemSku: string;
  currentStock: number | string;
  reorderLevel: number | string;
  categoryName: string;
};

export type BatchAlert = {
  kind: string;
  message: string;
  count: number | null;
};

export type BatchDashboardResponse = {
  summary: BatchSummaryCards;
  dailyTrend: BatchTrendPoint[];
  statusDistribution: StatusDistributionPoint[];
  topProducts: TopProductPoint[];
  expiringBatches: ExpiringBatchPoint[];
  lowStockProducts: LowStockProductPoint[];
  alerts: BatchAlert[];
};

export type BatchTableRow = {
  id: string;
  supplyBatchId: string;
  batchNumber: string;
  itemId: string;
  itemName: string;
  itemSku: string;
  categoryName: string;
  branchId: string;
  branchName: string | null;
  initialQuantity: number | string;
  quantityRemaining: number | string;
  unitCost: number | string;
  totalValue: number | string;
  expiryDate: string | null;
  status: string;
  receivedAt: string;
  supplierName: string;
};

export type BatchTableResponse = {
  rows: BatchTableRow[];
  total: number;
  page: number;
  size: number;
};

export async function fetchBatchDashboard(params?: {
  branchId?: string;
  from?: string;
  to?: string;
}): Promise<BatchDashboardResponse> {
  const query = new URLSearchParams();
  if (params?.branchId?.trim()) query.set("branchId", params.branchId.trim());
  if (params?.from?.trim()) query.set("from", params.from.trim());
  if (params?.to?.trim()) query.set("to", params.to.trim());
  const q = query.toString();
  return request<BatchDashboardResponse>(
    `/api/v1/inventory/supply-batches/analytics/dashboard${q ? `?${q}` : ""}`,
  );
}

export async function fetchBatchTable(params?: {
  branchId?: string;
  status?: string;
  search?: string;
  from?: string;
  to?: string;
  quantityMin?: string;
  quantityMax?: string;
  page?: number;
  size?: number;
  sortBy?: string;
  sortDir?: string;
}): Promise<BatchTableResponse> {
  const query = new URLSearchParams();
  if (params?.branchId?.trim()) query.set("branchId", params.branchId.trim());
  if (params?.status?.trim()) query.set("status", params.status.trim());
  if (params?.search?.trim()) query.set("search", params.search.trim());
  if (params?.from?.trim()) query.set("from", params.from.trim());
  if (params?.to?.trim()) query.set("to", params.to.trim());
  if (params?.quantityMin?.trim())
    query.set("quantityMin", params.quantityMin.trim());
  if (params?.quantityMax?.trim())
    query.set("quantityMax", params.quantityMax.trim());
  query.set("page", String(params?.page ?? 0));
  query.set("size", String(params?.size ?? 25));
  if (params?.sortBy?.trim()) query.set("sortBy", params.sortBy.trim());
  if (params?.sortDir?.trim()) query.set("sortDir", params.sortDir.trim());
  return request<BatchTableResponse>(
    `/api/v1/inventory/supply-batches/analytics/table?${query.toString()}`,
  );
}

export type PostStockTransferLinePayload = {
  itemId: string;
  quantity: number | string;
};

export type PostStockTransferPayload = {
  fromBranchId: string;
  toBranchId: string;
  notes?: string | null;
  lines: PostStockTransferLinePayload[];
};

export type StockTransferCreatedRecord = {
  id: string;
  status: string;
};

export type StockTransferLineRecord = {
  itemId: string;
  itemName: string | null;
  quantity: number | string;
};

export type StockTransferSummaryRecord = {
  id: string;
  status: string;
  fromBranchId: string;
  toBranchId: string;
  notes: string | null;
  createdAt: string;
  createdBy: string | null;
  lines: StockTransferLineRecord[];
};

/** Transfers list — newest first; branch filter matches from OR to. */
export async function fetchStockTransfers(params?: {
  status?: string;
  branchId?: string;
}): Promise<StockTransferSummaryRecord[]> {
  const query = new URLSearchParams();
  if (params?.status?.trim()) query.set("status", params.status.trim());
  if (params?.branchId?.trim()) query.set("branchId", params.branchId.trim());
  const q = query.toString();
  return request<StockTransferSummaryRecord[]>(
    `/api/v1/inventory/transfers${q ? `?${q}` : ""}`,
  );
}

export async function postStockTransfer(
  body: PostStockTransferPayload,
): Promise<StockTransferCreatedRecord> {
  return request<StockTransferCreatedRecord>("/api/v1/inventory/transfers", {
    method: "POST",
    body,
  });
}

export async function postCompleteStockTransfer(
  transferId: string,
): Promise<void> {
  await request(
    `/api/v1/inventory/transfers/${encodeURIComponent(transferId)}/complete`,
    {
      method: "POST",
    },
  );
}

/** Phase 9: Send a draft transfer — marks goods in-transit. */
export async function postSendStockTransfer(transferId: string): Promise<void> {
  await request(
    `/api/v1/inventory/transfers/${encodeURIComponent(transferId)}/send`,
    { method: "POST" },
  );
}

/** Phase 9: Receive an in-transit transfer — activates goods at destination. */
export async function postReceiveStockTransfer(
  transferId: string,
): Promise<void> {
  await request(
    `/api/v1/inventory/transfers/${encodeURIComponent(transferId)}/receive`,
    { method: "POST" },
  );
}

/** Cancel a draft, or an in-transit transfer (stock returns to source). */
export async function postCancelStockTransfer(
  transferId: string,
): Promise<void> {
  await request(
    `/api/v1/inventory/transfers/${encodeURIComponent(transferId)}/cancel`,
    { method: "POST" },
  );
}

export type StockTakeLineBatchRecord = {
  id: string;
  batchId: string;
  batchNumber: string | null;
  expiryDate: string | null;
  systemQtySnapshot: number | string;
  countedQty: number | string | null;
  sortOrder: number;
};

export type StockTakeLineRecord = {
  id: string;
  itemId: string;
  itemName: string;
  itemSku: string | null;
  systemQtySnapshot: number | string;
  countedQty: number | string | null;
  adminQuantity: number | string | null;
  note: string | null;
  aisle: string | null;
  status: string;
  submittedBy: string | null;
  submittedAt: string | null;
  confirmedBy: string | null;
  confirmedAt: string | null;
  updatedAt: string | null;
  batches: StockTakeLineBatchRecord[];
};

export type StockAdjustmentRequestRecord = {
  id: string;
  stockTakeLineId: string;
  itemId: string;
  varianceQty: number | string;
  systemQtySnapshot: number | string;
  countedQty: number | string;
  status: string;
};

export type StockTakeSessionSummary = {
  totalCount: number;
  pendingCount: number;
  submittedCount: number;
  confirmedCount: number;
  remainingCount: number;
};

export type StockTakeSessionRecord = {
  id: string;
  sessionNumber: number;
  branchId: string;
  status: string;
  sessionType: string;
  sessionDate: string;
  name: string;
  notes: string | null;
  startedBy: string | null;
  closedAt: string | null;
  closedBy: string | null;
  lines: StockTakeLineRecord[];
  adjustmentRequests: StockAdjustmentRequestRecord[];
  summary: StockTakeSessionSummary;
};

export type ActiveStockTakeSessionResponse = {
  session: StockTakeSessionRecord | null;
  hasStaleSession: boolean;
  staleSessionDate: string | null;
  staleSessionId: string | null;
};

export type ReconciliationLineRecord = {
  itemId: string;
  itemName: string;
  sku: string;
  openingStock: number | string;
  unitsSold: number | string;
  expectedClosing: number | string;
  actualClosing: number | string;
  variance: number | string;
};

export type ReconciliationResponseRecord = {
  morningSessionId: string;
  eveningSessionId: string;
  morningSessionName: string;
  eveningSessionName: string;
  totalReconciled: number;
  zeroVariance: number;
  withVariance: number;
  morningConfirmedCount: number;
  eveningConfirmedCount: number;
  lines: ReconciliationLineRecord[];
};

export async function postStockTakeStart(body: {
  branchId: string;
  sessionType: string;
  sessionDate?: string;
  notes?: string | null;
  itemIds?: string[] | null;
}): Promise<StockTakeSessionRecord> {
  return request<StockTakeSessionRecord>(
    "/api/v1/inventory/stock-take/sessions",
    {
      method: "POST",
      body,
    },
  );
}

export async function fetchStockTakeSession(
  sessionId: string,
): Promise<StockTakeSessionRecord> {
  return request<StockTakeSessionRecord>(
    `/api/v1/inventory/stock-take/sessions/${encodeURIComponent(sessionId)}`,
  );
}

export async function patchStockTakeCounts(
  sessionId: string,
  lines: {
    lineId: string;
    countedQty: number | string;
    aisle?: string | null;
  }[],
): Promise<StockTakeSessionRecord> {
  return request<StockTakeSessionRecord>(
    `/api/v1/inventory/stock-take/sessions/${encodeURIComponent(sessionId)}/lines`,
    { method: "PATCH", body: { lines } },
  );
}

export async function patchStockTakeSingleLine(
  sessionId: string,
  lineId: string,
  countedQty: number | string,
  aisle?: string | null,
  batches?: { batchId: string; countedQty: number | string }[],
): Promise<StockTakeSessionRecord> {
  const body: Record<string, unknown> = { countedQty, aisle: aisle || null };
  if (batches && batches.length > 0) body.batches = batches;
  return request<StockTakeSessionRecord>(
    `/api/v1/inventory/stock-take/sessions/${encodeURIComponent(sessionId)}/lines/${encodeURIComponent(lineId)}`,
    { method: "PATCH", body },
  );
}

export async function postStockTakeClose(
  sessionId: string,
  force?: boolean,
): Promise<StockTakeSessionRecord> {
  const query = force ? "?force=true" : "";
  return request<StockTakeSessionRecord>(
    `/api/v1/inventory/stock-take/sessions/${encodeURIComponent(sessionId)}/close${query}`,
    { method: "POST" },
  );
}

export async function deleteStockTakeSession(sessionId: string): Promise<void> {
  return request<void>(
    `/api/v1/inventory/stock-take/sessions/${encodeURIComponent(sessionId)}`,
    { method: "DELETE" },
  );
}

export async function fetchActiveStockTakeSession(
  branchId: string,
  date?: string,
): Promise<ActiveStockTakeSessionResponse> {
  const params = new URLSearchParams({ branchId });
  if (date) params.set("date", date);
  return request<ActiveStockTakeSessionResponse>(
    `/api/v1/inventory/stock-take/sessions/active?${params.toString()}`,
  );
}

export async function fetchStockTakeSessions(params?: {
  branchId?: string;
  status?: string;
  from?: string;
  to?: string;
}): Promise<StockTakeSessionRecord[]> {
  const qs = new URLSearchParams();
  if (params?.branchId) qs.set("branchId", params.branchId);
  if (params?.status) qs.set("status", params.status);
  if (params?.from) qs.set("from", params.from);
  if (params?.to) qs.set("to", params.to);
  const query = qs.toString();
  return request<StockTakeSessionRecord[]>(
    `/api/v1/inventory/stock-take/sessions${query ? `?${query}` : ""}`,
  );
}

export type StockTakeMyStatsRecord = {
  month: string;
  timezone: string;
  from: string;
  to: string;
  daysInPeriod: number;
  itemsCounted: number;
  sessionsStarted: number;
  morningSessions: number;
  eveningSessions: number;
  dailyAuditSessions: number;
  daysActive: number;
  coveragePct: number;
  approvedCounts: number;
  escalatedCounts: number;
  pendingReview: number;
  cleanRatePct: number | null;
  currentStreakDays: number;
  bestStreakDays: number;
  restockFlags: number;
  notesLeft: number;
  title: string;
  highlight: string;
};

export async function fetchStockTakeMyStats(
  month?: string,
): Promise<StockTakeMyStatsRecord> {
  const qs = new URLSearchParams();
  if (month?.trim()) qs.set("month", month.trim());
  const query = qs.toString();
  return request<StockTakeMyStatsRecord>(
    `/api/v1/inventory/stock-take/my-stats${query ? `?${query}` : ""}`,
  );
}

export async function postStockTakeAddLine(
  sessionId: string,
  itemId: string,
  aisle?: string | null,
): Promise<StockTakeSessionRecord> {
  return request<StockTakeSessionRecord>(
    `/api/v1/inventory/stock-take/sessions/${encodeURIComponent(sessionId)}/lines`,
    { method: "POST", body: { itemId, aisle: aisle || null } },
  );
}

export async function postStockTakeCreateItemAndAddLine(
  sessionId: string,
  body: {
    name: string;
    barcode?: string;
    unitType?: string;
    itemTypeId: string;
    categoryId?: string;
    brand?: string;
    size?: string;
    isStocked?: boolean;
    isSellable?: boolean;
    countedQty: number | string;
    aisle?: string | null;
  },
): Promise<StockTakeSessionRecord> {
  return request<StockTakeSessionRecord>(
    `/api/v1/inventory/stock-take/sessions/${encodeURIComponent(sessionId)}/lines/with-product`,
    { method: "POST", body },
  );
}

export async function postStockTakeConfirmLine(
  sessionId: string,
  lineId: string,
  adminQuantity?: number | string | null,
): Promise<StockTakeSessionRecord> {
  return request<StockTakeSessionRecord>(
    `/api/v1/inventory/stock-take/sessions/${encodeURIComponent(sessionId)}/lines/${encodeURIComponent(lineId)}/confirm`,
    { method: "POST", body: adminQuantity != null ? { adminQuantity } : {} },
  );
}

export async function fetchStockTakeReconciliation(
  morningSessionId?: string,
  eveningSessionId?: string,
  branchId?: string,
  date?: string,
): Promise<ReconciliationResponseRecord> {
  const params = new URLSearchParams();
  if (morningSessionId?.trim())
    params.set("morningSessionId", morningSessionId.trim());
  if (eveningSessionId?.trim())
    params.set("eveningSessionId", eveningSessionId.trim());
  if (branchId?.trim()) params.set("branchId", branchId.trim());
  if (date?.trim()) params.set("date", date.trim());
  const qs = params.toString();
  return request<ReconciliationResponseRecord>(
    `/api/v1/inventory/stock-take/sessions/reconciliation${qs ? `?${qs}` : ""}`,
  );
}

/** One bottle on the bar usage report (ADR 0024): where its stock went and the count variance. */
export type BarUsageLineRecord = {
  itemId: string;
  name: string;
  sku: string | null;
  openingOnHand: number;
  poured: number;
  directSold: number;
  wasted: number;
  otherMoved: number;
  systemOnHand: number;
  counted: number | null;
  variance: number | null;
};

export type BarUsageResponseRecord = {
  branchId: string;
  from: string;
  to: string;
  bottleCount: number;
  withVariance: number;
  lines: BarUsageLineRecord[];
};

/** Where each bottle's stock went over a day at a branch — pours, whole sales, waste. */
export async function fetchBarUsage(
  branchId: string,
  date?: string,
): Promise<BarUsageResponseRecord> {
  const params = new URLSearchParams();
  params.set("branchId", branchId);
  if (date?.trim()) params.set("date", date.trim());
  return request<BarUsageResponseRecord>(
    `/api/v1/inventory/stock-take/bar-usage?${params.toString()}`,
  );
}

export async function postApproveStockAdjustment(
  sessionId: string,
  adjustmentRequestId: string,
  body?: { unitCost?: number | string } | null,
): Promise<void> {
  const hasCost = body?.unitCost != null && String(body.unitCost).trim() !== "";
  await request(
    `/api/v1/inventory/stock-take/sessions/${encodeURIComponent(sessionId)}/adjustment-requests/${encodeURIComponent(adjustmentRequestId)}/approve`,
    {
      method: "POST",
      body: hasCost ? { unitCost: body.unitCost } : undefined,
    },
  );
}

export async function postRejectStockAdjustment(
  sessionId: string,
  adjustmentRequestId: string,
  notes?: string | null,
): Promise<void> {
  await request(
    `/api/v1/inventory/stock-take/sessions/${encodeURIComponent(sessionId)}/adjustment-requests/${encodeURIComponent(adjustmentRequestId)}/reject`,
    {
      method: "POST",
      body: notes?.trim() ? { notes: notes.trim() } : {},
    },
  );
}

// ── Daily stock audit (random 25) ─────────────────────────────────────

export type DailyAuditItemSummary = {
  itemId: string;
  itemName: string;
  itemSku: string | null;
  barcode: string | null;
  categoryName: string | null;
  unitType: string | null;
  imageUrl: string | null;
  sortOrder: number;
};

export type DailyAuditSessionSummary = {
  sessionId: string;
  sessionType: string;
  status: string;
  currentLineIndex: number;
  submittedCount: number;
  totalCount: number;
};

export type DailyAuditTodayRecord = {
  auditId: string;
  auditDate: string;
  branchId: string;
  itemCount: number;
  generatedAt: string;
  items: DailyAuditItemSummary[];
  morningSession: DailyAuditSessionSummary | null;
  eveningSession: DailyAuditSessionSummary | null;
  morningStartsAt?: string;
  morningEndsAt?: string;
  eveningStartsAt?: string;
  eveningEndsAt?: string;
  timezone?: string;
  activeSessionType?: "morning" | "evening" | null;
  phaseEndsAt?: string | null;
  nextOpensAt?: string | null;
};

export type DailyAuditLineRecord = {
  lineId: string;
  itemId: string;
  itemName: string;
  itemSku: string | null;
  barcode: string | null;
  categoryName: string | null;
  unitType: string | null;
  imageUrl: string | null;
  countedQty: number | string | null;
  note: string | null;
  status: string;
  submittedAt: string | null;
  sortOrder: number;
  systemStock?: number | string | null;
};

export type DailyAuditSessionRecord = {
  sessionId: string;
  auditId: string;
  auditDate: string;
  branchId: string;
  sessionType: string;
  status: string;
  currentLineIndex: number;
  totalCount: number;
  submittedCount: number;
  lines: DailyAuditLineRecord[];
};

export type DailyAuditReviewLineRecord = {
  itemId: string;
  itemName: string;
  itemSku: string | null;
  barcode: string | null;
  categoryName: string | null;
  unitType: string | null;
  imageUrl: string | null;
  morningCount: number | string | null;
  eveningCount: number | string | null;
  systemStock: number | string | null;
  expectedStock: number | string | null;
  variance: number | string | null;
  matches: boolean;
  reviewStatus: string;
  reviewNotes: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  sortOrder: number;
};

export type DailyAuditReviewRecord = {
  auditId: string;
  auditDate: string;
  branchId: string;
  itemCount: number;
  lines: DailyAuditReviewLineRecord[];
};

export type DailyAuditInvestigationRecord = {
  auditId: string;
  auditDate: string;
  branchId: string;
  itemId: string;
  itemName: string;
  itemSku: string | null;
  morningCount: number | string | null;
  eveningCount: number | string | null;
  systemStock: number | string | null;
  expectedStock: number | string | null;
  variance: number | string | null;
  reviewNotes: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
};

export async function fetchDailyAuditToday(
  branchId: string,
  auditDate?: string,
): Promise<DailyAuditTodayRecord> {
  const params = new URLSearchParams({ branchId });
  if (auditDate?.trim()) params.set("auditDate", auditDate.trim());
  return request<DailyAuditTodayRecord>(
    `/api/v1/inventory/stock-take/daily-audits/today?${params}`,
  );
}

export async function postDailyAuditSession(body: {
  branchId: string;
  sessionType: "morning" | "evening";
  auditDate?: string;
}): Promise<DailyAuditSessionRecord> {
  return request<DailyAuditSessionRecord>(
    "/api/v1/inventory/stock-take/daily-audits/sessions",
    { method: "POST", body },
  );
}

export async function fetchDailyAuditSession(
  sessionId: string,
): Promise<DailyAuditSessionRecord> {
  return request<DailyAuditSessionRecord>(
    `/api/v1/inventory/stock-take/daily-audits/sessions/${encodeURIComponent(sessionId)}`,
  );
}

export async function patchDailyAuditLine(
  sessionId: string,
  lineId: string,
  body: { countedQty: number | string; note?: string | null },
): Promise<DailyAuditSessionRecord> {
  return request<DailyAuditSessionRecord>(
    `/api/v1/inventory/stock-take/daily-audits/sessions/${encodeURIComponent(sessionId)}/lines/${encodeURIComponent(lineId)}`,
    { method: "PATCH", body },
  );
}

export async function patchDailyAuditProgress(
  sessionId: string,
  currentLineIndex: number,
): Promise<DailyAuditSessionRecord> {
  return request<DailyAuditSessionRecord>(
    `/api/v1/inventory/stock-take/daily-audits/sessions/${encodeURIComponent(sessionId)}/progress`,
    { method: "PATCH", body: { currentLineIndex } },
  );
}

export async function postDailyAuditComplete(
  sessionId: string,
): Promise<DailyAuditSessionRecord> {
  return request<DailyAuditSessionRecord>(
    `/api/v1/inventory/stock-take/daily-audits/sessions/${encodeURIComponent(sessionId)}/complete`,
    { method: "POST" },
  );
}

export async function fetchDailyAuditReview(
  branchId: string,
  auditDate?: string,
): Promise<DailyAuditReviewRecord> {
  const params = new URLSearchParams({ branchId });
  if (auditDate?.trim()) params.set("auditDate", auditDate.trim());
  return request<DailyAuditReviewRecord>(
    `/api/v1/inventory/stock-take/daily-audits/review?${params}`,
  );
}

export async function postDailyAuditApprove(
  auditId: string,
  itemId: string,
  notes?: string | null,
): Promise<DailyAuditReviewRecord> {
  return request<DailyAuditReviewRecord>(
    `/api/v1/inventory/stock-take/daily-audits/${encodeURIComponent(auditId)}/items/${encodeURIComponent(itemId)}/approve`,
    { method: "POST", body: notes?.trim() ? { notes: notes.trim() } : {} },
  );
}

export async function postDailyAuditBulkApprove(
  auditId: string,
  itemIds: string[],
  notes?: string | null,
): Promise<DailyAuditReviewRecord> {
  return request<DailyAuditReviewRecord>(
    `/api/v1/inventory/stock-take/daily-audits/${encodeURIComponent(auditId)}/approve-bulk`,
    {
      method: "POST",
      body: {
        itemIds,
        ...(notes?.trim() ? { notes: notes.trim() } : {}),
      },
    },
  );
}

export async function postDailyAuditEscalate(
  auditId: string,
  itemId: string,
  notes?: string | null,
): Promise<DailyAuditReviewRecord> {
  return request<DailyAuditReviewRecord>(
    `/api/v1/inventory/stock-take/daily-audits/${encodeURIComponent(auditId)}/items/${encodeURIComponent(itemId)}/escalate`,
    { method: "POST", body: notes?.trim() ? { notes: notes.trim() } : {} },
  );
}

export async function fetchDailyAuditInvestigations(params?: {
  branchId?: string;
  from?: string;
  to?: string;
}): Promise<DailyAuditInvestigationRecord[]> {
  const qs = new URLSearchParams();
  if (params?.branchId?.trim()) qs.set("branchId", params.branchId.trim());
  if (params?.from?.trim()) qs.set("from", params.from.trim());
  if (params?.to?.trim()) qs.set("to", params.to.trim());
  const suffix = qs.toString();
  return request<DailyAuditInvestigationRecord[]>(
    `/api/v1/inventory/stock-take/daily-audits/investigations${suffix ? `?${suffix}` : ""}`,
  );
}

export type CountCycleStatus = "active" | "completed" | "cancelled";

export type CountCycleBatchSummary = {
  sessionId: string;
  batchNumber: number;
  status: string;
  sessionDate: string;
  totalCount: number;
  countedCount: number;
  awaitingApplyCount: number;
  closedAt: string | null;
};

export type CountCycleRecord = {
  cycleId: string;
  branchId: string;
  status: CountCycleStatus;
  batchSize: number;
  totalItems: number;
  countedItems: number;
  remainingItems: number;
  batchesDone: number;
  daysRemaining: number;
  projectedFinishDate: string;
  countedToday: boolean;
  startedAt: string;
  completedAt: string | null;
  activeBatch: {
    sessionId: string;
    batchNumber: number;
    totalCount: number;
    countedCount: number;
  } | null;
  awaitingApplyCount: number;
  batches: CountCycleBatchSummary[];
};

export type CountCycleHomeRecord = {
  cycle: CountCycleRecord | null;
  catalogSize: number;
  defaultBatchSize: number;
};

export type CountCycleBatchLine = {
  lineId: string;
  itemId: string;
  itemName: string;
  itemSku: string | null;
  barcode: string | null;
  categoryName: string | null;
  unitType: string | null;
  imageUrl: string | null;
  aisle: string | null;
  countedQty: number | string | null;
  systemQty: number | string | null;
  status: string;
};

export type CountCycleBatchRecord = {
  sessionId: string;
  cycleId: string;
  batchNumber: number;
  status: string;
  sessionDate: string;
  totalCount: number;
  countedCount: number;
  showsSystemStock: boolean;
  lines: CountCycleBatchLine[];
};

const COUNT_CYCLES_PATH = "/api/v1/inventory/stock-take/count-cycles";

export async function fetchCountCycleHome(
  branchId: string,
): Promise<CountCycleHomeRecord> {
  const params = new URLSearchParams({ branchId });
  return request<CountCycleHomeRecord>(`${COUNT_CYCLES_PATH}/home?${params}`);
}

export async function postCountCycle(body: {
  branchId: string;
  batchSize: number;
}): Promise<CountCycleRecord> {
  return request<CountCycleRecord>(COUNT_CYCLES_PATH, { method: "POST", body });
}

export async function postCountCycleBatch(
  cycleId: string,
): Promise<CountCycleBatchRecord> {
  return request<CountCycleBatchRecord>(
    `${COUNT_CYCLES_PATH}/${encodeURIComponent(cycleId)}/batches`,
    { method: "POST" },
  );
}

export async function postCountCycleCancel(
  cycleId: string,
): Promise<CountCycleRecord> {
  return request<CountCycleRecord>(
    `${COUNT_CYCLES_PATH}/${encodeURIComponent(cycleId)}/cancel`,
    { method: "POST" },
  );
}

export async function fetchCountCycleBatch(
  sessionId: string,
): Promise<CountCycleBatchRecord> {
  return request<CountCycleBatchRecord>(
    `${COUNT_CYCLES_PATH}/batches/${encodeURIComponent(sessionId)}`,
  );
}

export async function fetchCountCycleBatchReview(
  sessionId: string,
): Promise<CountCycleBatchRecord> {
  return request<CountCycleBatchRecord>(
    `${COUNT_CYCLES_PATH}/batches/${encodeURIComponent(sessionId)}/review`,
  );
}

export async function patchCountCycleLine(
  sessionId: string,
  lineId: string,
  countedQty: number,
): Promise<CountCycleBatchRecord> {
  return request<CountCycleBatchRecord>(
    `${COUNT_CYCLES_PATH}/batches/${encodeURIComponent(sessionId)}/lines/${encodeURIComponent(lineId)}`,
    { method: "PATCH", body: { countedQty } },
  );
}

export async function postCountCycleFinishBatch(
  sessionId: string,
): Promise<CountCycleRecord> {
  return request<CountCycleRecord>(
    `${COUNT_CYCLES_PATH}/batches/${encodeURIComponent(sessionId)}/finish`,
    { method: "POST" },
  );
}

export async function postCountCycleApplyBatch(
  sessionId: string,
  lineIds?: string[],
): Promise<CountCycleBatchRecord> {
  return request<CountCycleBatchRecord>(
    `${COUNT_CYCLES_PATH}/batches/${encodeURIComponent(sessionId)}/apply`,
    { method: "POST", body: lineIds?.length ? { lineIds } : {} },
  );
}

export type StockTakeRestockItemStatus =
  | "pending"
  | "approved"
  | "order_drafted"
  | "ordered"
  | "received"
  | "rejected";

export type StockTakeRestockSupplierOptionRecord = {
  supplierId: string;
  supplierName: string;
  primary: boolean;
  defaultCostPrice: number | string | null;
  lastCostPrice: number | string | null;
  buyingPrice: number | string | null;
  packSize: number | string | null;
  packUnit: string | null;
  lastPurchaseAt: string | null;
};

export type StockTakeRestockItemRecord = {
  id: string;
  businessId: string;
  branchId: string;
  dailyAuditId: string | null;
  stockTakeSessionId: string;
  stockTakeLineId: string;
  itemId: string;
  itemName: string;
  itemSku: string | null;
  supplierId: string;
  supplierName: string;
  suggestedQty: number | string;
  buyingPrice: number | string | null;
  supplierPackSize: number | string | null;
  supplierPackUnit: string | null;
  lineTotal: number | string | null;
  addedById: string;
  addedByName: string;
  addedAt: string;
  notes: string | null;
  status: StockTakeRestockItemStatus;
  rejectionReason: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  purchaseOrderId: string | null;
  orderNumber: string | null;
  createdAt: string;
  updatedAt: string;
};

export type StockTakeRestockSupplierGroupRecord = {
  supplierId: string;
  supplierName: string;
  supplierPhone: string | null;
  supplierEmail: string | null;
  supplierLocation: string | null;
  items: StockTakeRestockItemRecord[];
  supplierSubtotal: number | string | null;
};

export type StockTakeRestockReviewRecord = {
  branchId: string | null;
  dailyAuditId: string | null;
  auditDate: string | null;
  status: StockTakeRestockItemStatus | "all";
  groups: StockTakeRestockSupplierGroupRecord[];
};

export type StockTakeRestockSupplierOptionsRecord = {
  options: StockTakeRestockSupplierOptionRecord[];
  pendingSuggestion: StockTakeRestockItemRecord | null;
};

export type RestockOrderSummaryRecord = {
  orderNumber: string;
  supplierId: string;
  supplierName: string;
  itemCount: number;
  supplierSubtotal: number | string | null;
  status: StockTakeRestockItemStatus;
  orderDraftedAt: string | null;
  purchaseOrderId: string | null;
};

export type ConvertRestockOrderRecord = {
  orderNumber: string;
  purchaseOrderId: string;
  poNumber: string;
  status: StockTakeRestockItemStatus;
};

export async function fetchDailyAuditRestockSupplierOptions(
  sessionId: string,
  lineId: string,
): Promise<StockTakeRestockSupplierOptionsRecord> {
  return request<StockTakeRestockSupplierOptionsRecord>(
    `/api/v1/inventory/stock-take/restock-items/daily-audit/sessions/${encodeURIComponent(sessionId)}/lines/${encodeURIComponent(lineId)}/supplier-options`,
  );
}

export async function postDailyAuditRestock(
  sessionId: string,
  body: {
    lineId: string;
    supplierId: string;
    suggestedQty: number | string;
    note?: string | null;
  },
): Promise<StockTakeRestockItemRecord> {
  return request<StockTakeRestockItemRecord>(
    `/api/v1/inventory/stock-take/restock-items/daily-audit/sessions/${encodeURIComponent(sessionId)}`,
    { method: "POST", body: JSON.stringify(body) },
  );
}

export async function fetchStockTakeRestockReview(
  branchId: string,
  auditDate?: string,
  status?: string,
  supplierId?: string,
): Promise<StockTakeRestockReviewRecord> {
  const params = new URLSearchParams({ branchId });
  if (auditDate?.trim()) params.set("auditDate", auditDate.trim());
  if (status?.trim()) params.set("status", status.trim());
  if (supplierId?.trim()) params.set("supplierId", supplierId.trim());
  return request<StockTakeRestockReviewRecord>(
    `/api/v1/inventory/stock-take/restock-items/review?${params}`,
  );
}

export async function patchStockTakeRestockItem(
  restockItemId: string,
  body: {
    supplierId?: string;
    suggestedQty?: number | string;
    buyingPrice?: number | string | null;
    notes?: string | null;
  },
): Promise<StockTakeRestockItemRecord> {
  return request<StockTakeRestockItemRecord>(
    `/api/v1/inventory/stock-take/restock-items/${encodeURIComponent(restockItemId)}`,
    { method: "PATCH", body: JSON.stringify(body) },
  );
}

export async function postStockTakeRestockApprove(
  restockItemId: string,
): Promise<StockTakeRestockItemRecord> {
  return request<StockTakeRestockItemRecord>(
    `/api/v1/inventory/stock-take/restock-items/${encodeURIComponent(restockItemId)}/approve`,
    { method: "POST" },
  );
}

export async function postStockTakeRestockReject(
  restockItemId: string,
  reason: string,
): Promise<StockTakeRestockItemRecord> {
  return request<StockTakeRestockItemRecord>(
    `/api/v1/inventory/stock-take/restock-items/${encodeURIComponent(restockItemId)}/reject`,
    { method: "POST", body: JSON.stringify({ reason }) },
  );
}

export async function deleteStockTakeRestockItem(restockItemId: string): Promise<void> {
  await request<void>(
    `/api/v1/inventory/stock-take/restock-items/${encodeURIComponent(restockItemId)}`,
    { method: "DELETE" },
  );
}

export async function postStockTakeRestockGenerateOrder(
  branchId: string,
  auditDate?: string,
  body?: {
    supplierIds?: string[];
    itemIds?: string[];
    adminNotes?: string | null;
    createPathAPurchaseOrders?: boolean;
    sendPurchaseOrders?: boolean;
  },
): Promise<{ orders: RestockOrderSummaryRecord[] }> {
  const params = new URLSearchParams({ branchId });
  if (auditDate?.trim()) params.set("auditDate", auditDate.trim());
  return request<{ orders: RestockOrderSummaryRecord[] }>(
    `/api/v1/inventory/stock-take/restock-items/generate-order?${params}`,
    { method: "POST", body: JSON.stringify(body ?? {}) },
  );
}

export async function fetchStockTakeRestockOrders(params?: {
  from?: string;
  to?: string;
  supplierId?: string;
  status?: string;
}): Promise<RestockOrderSummaryRecord[]> {
  const qs = new URLSearchParams();
  if (params?.from?.trim()) qs.set("from", params.from.trim());
  if (params?.to?.trim()) qs.set("to", params.to.trim());
  if (params?.supplierId?.trim()) qs.set("supplierId", params.supplierId.trim());
  if (params?.status?.trim()) qs.set("status", params.status.trim());
  const suffix = qs.toString();
  return request<RestockOrderSummaryRecord[]>(
    `/api/v1/inventory/stock-take/restock-items/orders${suffix ? `?${suffix}` : ""}`,
  );
}

export async function fetchStockTakeRestockOrderPdf(orderNumber: string): Promise<Blob> {
  return requestBinary(
    `/api/v1/inventory/stock-take/restock-items/orders/${encodeURIComponent(orderNumber.trim())}/pdf`,
  );
}

export async function postStockTakeRestockConvertToPo(
  orderNumber: string,
  body?: {
    adminNotes?: string | null;
    sendPurchaseOrder?: boolean;
  },
): Promise<ConvertRestockOrderRecord> {
  return request<ConvertRestockOrderRecord>(
    `/api/v1/inventory/stock-take/restock-items/orders/${encodeURIComponent(orderNumber.trim())}/convert-to-po`,
    { method: "POST", body: JSON.stringify(body ?? {}) },
  );
}

export async function postStockTakeRestockMarkOrdered(orderId: string): Promise<void> {
  await request<void>(
    `/api/v1/inventory/stock-take/restock-items/orders/${encodeURIComponent(orderId)}/mark-ordered`,
    { method: "POST" },
  );
}

export async function postStockTakeRestockMarkReceived(orderId: string): Promise<void> {
  await request<void>(
    `/api/v1/inventory/stock-take/restock-items/orders/${encodeURIComponent(orderId)}/mark-received`,
    { method: "POST" },
  );
}

/* ── Shared order pad (cashier / stock manager → admin checklist) ── */

export type OrderPadItemRecord = {
  id: string;
  businessId: string;
  branchId: string;
  itemId: string | null;
  itemName: string;
  quantity: number | string | null;
  note: string | null;
  ordered: boolean;
  orderedById: string | null;
  orderedByName: string | null;
  orderedAt: string | null;
  createdById: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
};

export type OrderPadLineInput = {
  itemId?: string | null;
  itemName?: string | null;
  quantity?: number | string | null;
  note?: string | null;
};

export async function fetchOrderPadItems(opts: {
  branchId: string;
  ordered?: boolean;
}): Promise<OrderPadItemRecord[]> {
  const params = new URLSearchParams();
  params.set("branchId", opts.branchId.trim());
  if (opts.ordered != null) params.set("ordered", String(opts.ordered));
  return request<OrderPadItemRecord[]>(
    `/api/v1/inventory/order-pad/items?${params}`,
  );
}

export async function postOrderPadItemsBatch(body: {
  branchId: string;
  lines: OrderPadLineInput[];
}): Promise<OrderPadItemRecord[]> {
  return request<OrderPadItemRecord[]>(`/api/v1/inventory/order-pad/items/batch`, {
    method: "POST",
    body,
  });
}

export async function postOrderPadItemOrdered(
  itemId: string,
  ordered: boolean,
): Promise<OrderPadItemRecord> {
  return request<OrderPadItemRecord>(
    `/api/v1/inventory/order-pad/items/${encodeURIComponent(itemId)}/ordered`,
    { method: "POST", body: { ordered } },
  );
}

export async function deleteOrderPadItem(itemId: string): Promise<void> {
  await request<void>(
    `/api/v1/inventory/order-pad/items/${encodeURIComponent(itemId)}`,
    { method: "DELETE" },
  );
}

export type SellPriceSuggestionRecord = {
  latestUnitCost: number | string | null;
  marginPercent: number | string | null;
  ruleName: string | null;
  suggestedSellPrice: number | string | null;
  note: string | null;
  currentSellPrice: number | string | null;
};

/** Open-ended shelf price for POS (no cost / margin fields). */
export type CurrentSellingPriceRecord = {
  price: number | string | null;
};

export type ResolvedDiscountRefRecord = {
  id: string;
  name: string;
  method: string;
  value: number | string;
  scope: string;
};

export type ResolvedPriceRecord = {
  regularPrice: number | string | null;
  finalPrice: number | string | null;
  savedAmount: number | string | null;
  discount: ResolvedDiscountRefRecord | null;
};

export type DiscountRecord = {
  id: string;
  name: string;
  description: string | null;
  kind: string;
  method: string;
  value: number | string;
  scope: string;
  branchId: string | null;
  startAt: string;
  endAt: string | null;
  paused: boolean;
  publishedAt: string | null;
  priority: number;
  version: number;
  status: string;
  affectedCount: number;
  itemIds: string[];
  categoryIds: string[];
  supplierIds: string[];
  includeAnyLinkedSupplier: boolean;
  excludedItemIds: string[];
  createdAt: string;
  updatedAt: string;
};

export type CreateDiscountPayload = {
  name: string;
  description?: string;
  method: string;
  value: number;
  scope: string;
  branchId?: string | null;
  startAt: string;
  endAt?: string | null;
  itemIds?: string[];
  categoryIds?: string[];
  supplierIds?: string[];
  includeAnyLinkedSupplier?: boolean;
  excludedItemIds?: string[];
  publish?: boolean;
};

export type DiscountPreviewLine = {
  itemId: string;
  itemName: string;
  regularPrice: number | string | null;
  finalPrice: number | string | null;
  savedAmount: number | string | null;
};

export type DiscountPreviewResponse = {
  affectedCount: number;
  sample: DiscountPreviewLine[];
  minSavedPerItem: number | string | null;
  maxSavedPerItem: number | string | null;
  warnings: string[];
  errors: string[];
};

export type PreviewDiscountPayload = {
  method: string;
  value: number;
  scope: string;
  branchId?: string | null;
  startAt?: string | null;
  endAt?: string | null;
  itemIds?: string[];
  categoryIds?: string[];
  supplierIds?: string[];
  includeAnyLinkedSupplier?: boolean;
  excludedItemIds?: string[];
};

export type PriceRuleRecord = {
  id: string;
  name: string;
  ruleType: string;
  paramsJson: string;
  active: boolean;
};

export type SellingPriceResponseRecord = {
  id: string;
  itemId: string;
  branchId: string | null;
  price: number | string;
  effectiveFrom: string;
  effectiveTo: string | null;
};

export async function fetchSellPriceSuggestion(
  itemId: string,
  supplierId?: string,
  branchId?: string,
  unitCost?: number | null,
): Promise<SellPriceSuggestionRecord> {
  const params = new URLSearchParams({ itemId: itemId.trim() });
  if (supplierId?.trim()) {
    params.set("supplierId", supplierId.trim());
  }
  if (branchId?.trim()) {
    params.set("branchId", branchId.trim());
  }
  if (unitCost != null && Number.isFinite(unitCost) && unitCost > 0) {
    params.set("unitCost", String(unitCost));
  }
  return request<SellPriceSuggestionRecord>(
    `/api/v1/pricing/suggest/sell?${params.toString()}`,
  );
}

export async function fetchCurrentSellingPrice(
  itemId: string,
  branchId?: string,
  options?: Pick<RequestOptions, "toast">,
): Promise<CurrentSellingPriceRecord> {
  const params = new URLSearchParams({ itemId: itemId.trim() });
  if (branchId?.trim()) {
    params.set("branchId", branchId.trim());
  }
  return request<CurrentSellingPriceRecord>(
    `/api/v1/pricing/current-selling-price?${params.toString()}`,
    options,
  );
}

export async function fetchResolvedPrice(
  itemId: string,
  branchId?: string,
  options?: Pick<RequestOptions, "toast">,
): Promise<ResolvedPriceRecord> {
  const params = new URLSearchParams({ itemId: itemId.trim() });
  if (branchId?.trim()) {
    params.set("branchId", branchId.trim());
  }
  return request<ResolvedPriceRecord>(
    `/api/v1/pricing/resolved-price?${params.toString()}`,
    options,
  );
}

const RESOLVED_PRICES_BATCH_MAX = 200;

/**
 * Batch discount-aware shelf prices for POS tiles (avoids N× resolved-price).
 * Chunks requests when {@code itemIds.length} exceeds the server cap (200).
 */
export async function fetchResolvedPrices(
  itemIds: readonly string[],
  branchId?: string,
  options?: Pick<RequestOptions, "toast">,
): Promise<Record<string, ResolvedPriceRecord>> {
  const ids = Array.from(
    new Set(
      itemIds
        .map((id) => id.trim())
        .filter((id) => id.length > 0),
    ),
  );
  if (ids.length === 0) {
    return {};
  }
  const out: Record<string, ResolvedPriceRecord> = {};
  const bid = branchId?.trim() || undefined;
  for (let i = 0; i < ids.length; i += RESOLVED_PRICES_BATCH_MAX) {
    const chunk = ids.slice(i, i + RESOLVED_PRICES_BATCH_MAX);
    const chunkOut = await request<Record<string, ResolvedPriceRecord>>(
      "/api/v1/pricing/resolved-prices",
      {
        method: "POST",
        body: {
          itemIds: chunk,
          ...(bid ? { branchId: bid } : {}),
        },
        ...options,
      },
    );
    if (chunkOut && typeof chunkOut === "object") {
      Object.assign(out, chunkOut);
    }
  }
  return out;
}

export async function fetchDiscounts(): Promise<DiscountRecord[]> {
  return request<DiscountRecord[]>("/api/v1/discounts");
}

export async function createDiscount(
  payload: CreateDiscountPayload,
): Promise<DiscountRecord> {
  return request<DiscountRecord>("/api/v1/discounts", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function publishDiscount(discountId: string): Promise<DiscountRecord> {
  return request<DiscountRecord>(
    `/api/v1/discounts/${encodeURIComponent(discountId)}/publish`,
    { method: "POST" },
  );
}

export async function pauseDiscount(discountId: string): Promise<DiscountRecord> {
  return request<DiscountRecord>(
    `/api/v1/discounts/${encodeURIComponent(discountId)}/pause`,
    { method: "POST" },
  );
}

export async function resumeDiscount(discountId: string): Promise<DiscountRecord> {
  return request<DiscountRecord>(
    `/api/v1/discounts/${encodeURIComponent(discountId)}/resume`,
    { method: "POST" },
  );
}

export async function previewDiscount(
  payload: PreviewDiscountPayload,
): Promise<DiscountPreviewResponse> {
  return request<DiscountPreviewResponse>("/api/v1/discounts/preview", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchPriceRules(): Promise<PriceRuleRecord[]> {
  return request<PriceRuleRecord[]>("/api/v1/pricing/price-rules");
}

export type TaxRateRecord = {
  id: string;
  name: string;
  ratePercent: number | string;
  inclusive: boolean;
  active: boolean;
  /** KRA eTIMS tax code (A/B/C/D/E); null when unset. */
  etimsTaxCode: string | null;
};

export async function fetchTaxRates(
  includeInactive = false,
): Promise<TaxRateRecord[]> {
  const query = includeInactive ? "?includeInactive=true" : "";
  return request<TaxRateRecord[]>(`/api/v1/pricing/tax-rates${query}`);
}

export async function postPriceRule(body: {
  name: string;
  ruleType: string;
  paramsJson: string;
  active: boolean;
}): Promise<PriceRuleRecord> {
  return request<PriceRuleRecord>("/api/v1/pricing/price-rules", {
    method: "POST",
    body,
  });
}

export async function putPriceRule(
  ruleId: string,
  body: {
    name: string;
    ruleType: string;
    paramsJson: string;
    active: boolean;
  },
): Promise<PriceRuleRecord> {
  return request<PriceRuleRecord>(
    `/api/v1/pricing/price-rules/${encodeURIComponent(ruleId)}`,
    {
      method: "PUT",
      body,
    },
  );
}

export async function postTaxRate(body: {
  name: string;
  ratePercent: number | string;
  inclusive: boolean;
  active: boolean;
  etimsTaxCode?: string | null;
}): Promise<TaxRateRecord> {
  return request<TaxRateRecord>("/api/v1/pricing/tax-rates", {
    method: "POST",
    body,
  });
}

export async function putTaxRate(
  taxRateId: string,
  body: {
    name: string;
    ratePercent: number | string;
    inclusive: boolean;
    active: boolean;
    etimsTaxCode?: string | null;
  },
): Promise<TaxRateRecord> {
  return request<TaxRateRecord>(
    `/api/v1/pricing/tax-rates/${encodeURIComponent(taxRateId)}`,
    {
      method: "PUT",
      body,
    },
  );
}

export async function postSellingPrice(body: {
  itemId: string;
  branchId?: string | null;
  price: number | string;
  effectiveFrom: string;
  notes?: string | null;
}): Promise<SellingPriceResponseRecord> {
  const payload: Record<string, unknown> = {
    itemId: body.itemId.trim(),
    price: body.price,
    effectiveFrom: body.effectiveFrom,
  };
  if (body.branchId?.trim()) {
    payload.branchId = body.branchId.trim();
  }
  if (body.notes?.trim()) {
    payload.notes = body.notes.trim();
  }
  return request<SellingPriceResponseRecord>("/api/v1/pricing/selling-prices", {
    toast: false,
    method: "POST",
    body: payload,
  });
}

export type DenominationEntry = {
  denomination: number;
  denominationType: string;
  quantity: number;
};

export type DenominationRecord = {
  id: string;
  countType: string;
  denomination: number;
  denominationType: string;
  quantity: number;
  total: number | string;
};

export type ShiftRecord = {
  id: string;
  branchId: string;
  branchName?: string;
  status: string;
  openingCash: number | string;
  expectedClosingCash: number | string;
  countedClosingCash: number | string | null;
  /** Cash removed from the till at close. Null on shifts closed before this was recorded. */
  cashTakenOut?: number | string | null;
  closingVariance: number | string | null;
  openingNotes: string | null;
  closingNotes: string | null;
  varianceReason: string | null;
  openedBy: string;
  openedByName?: string;
  closedBy: string | null;
  closedByName?: string | null;
  openedAt: string;
  closedAt: string | null;
  closeJournalEntryId: string | null;
  tillDeviceKey?: string | null;
  tillLabel?: string | null;
  openingDenominations?: DenominationRecord[];
  closingDenominations?: DenominationRecord[];
  /**
   * A shift a Kiosk Desktop till owns (cloud only). Its close, float edits,
   * drawouts and sale voids/refunds happen on that till; the API refuses them.
   */
  ownedByTill?: boolean;
};

export async function postOpenShift(body: {
  branchId: string;
  openingCash: number | string;
  notes?: string | null;
  denominations?: DenominationEntry[];
}): Promise<ShiftRecord> {
  const payload: Record<string, unknown> = {
    branchId: body.branchId.trim(),
    openingCash: body.openingCash,
  };
  if (body.notes?.trim()) {
    payload.notes = body.notes.trim();
  }
  if (body.denominations) {
    payload.denominations = body.denominations;
  }
  return request<ShiftRecord>("/api/v1/shifts/open", {
    method: "POST",
    body: payload,
  });
}

export async function fetchCurrentShift(
  branchId: string,
  opts?: { toast?: boolean },
): Promise<ShiftRecord> {
  const bid = branchId.trim();
  return shareInflight(`shifts/current:${bid}`, () => {
    const params = new URLSearchParams({ branchId: bid });
    return request<ShiftRecord>(`/api/v1/shifts/current?${params.toString()}`, {
      toast: opts?.toast,
    });
  });
}

/**
 * Your own open shifts at this branch that sit on another till. Offered when a cashier
 * signs in on a different device (power cut, broken till) instead of opening a second drawer.
 */
export async function fetchTransferableShifts(
  branchId: string,
): Promise<ShiftRecord[]> {
  const params = new URLSearchParams({ branchId: branchId.trim() });
  return request<ShiftRecord[]>(
    `/api/v1/shifts/transferable?${params.toString()}`,
    { toast: false },
  );
}

/** Moves your open shift onto this device's till. Safe to retry. */
export async function postTransferShift(shiftId: string): Promise<ShiftRecord> {
  return request<ShiftRecord>(
    `/api/v1/shifts/${encodeURIComponent(shiftId)}/transfer`,
    { method: "POST", toast: false },
  );
}

/** A colleague who could take this till: active, allowed to open shifts here, with a PIN. */
export type HandoverCandidate = { userId: string; name: string | null };

/** A till handed from one cashier to another. No expected cash: the incoming count is blind. */
export type ShiftHandoverRecord = {
  id: string;
  shiftId: string;
  branchId: string;
  tillLabel: string | null;
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUserName: string;
  status: "pending" | "accepted" | "cancelled" | "declined" | "expired" | string;
  requestedAt: string;
  expiresAt: string;
  countedCash: number | string | null;
  newShiftId: string | null;
};

export async function fetchHandoverCandidates(
  branchId: string,
): Promise<HandoverCandidate[]> {
  const params = new URLSearchParams({ branchId: branchId.trim() });
  return request<HandoverCandidate[]>(
    `/api/v1/shifts/handover-candidates?${params.toString()}`,
    { toast: false },
  );
}

/** Asks a colleague to take the shift open on this till. */
export async function postShiftHandover(
  shiftId: string,
  toUserId: string,
): Promise<ShiftHandoverRecord> {
  return request<ShiftHandoverRecord>(
    `/api/v1/shifts/${encodeURIComponent(shiftId)}/handovers`,
    { method: "POST", body: { toUserId }, toast: false },
  );
}

/** Handovers waiting for you on this till. */
export async function fetchIncomingHandovers(
  branchId: string,
): Promise<ShiftHandoverRecord[]> {
  const params = new URLSearchParams({ branchId: branchId.trim() });
  return request<ShiftHandoverRecord[]>(
    `/api/v1/shifts/handovers/incoming?${params.toString()}`,
    { toast: false },
  );
}

/** Your count of the drawer and your PIN. Returns your new shift. Safe to retry. */
export async function postAcceptHandover(
  handoverId: string,
  body: {
    countedCash: number;
    denominations?: DenominationEntry[];
    pin: string;
    notes?: string | null;
  },
): Promise<ShiftRecord> {
  const payload: Record<string, unknown> = {
    countedCash: body.countedCash,
    pin: body.pin,
  };
  if (body.denominations && body.denominations.length > 0) {
    payload.denominations = body.denominations;
  }
  if (body.notes?.trim()) {
    payload.notes = body.notes.trim();
  }
  return request<ShiftRecord>(
    `/api/v1/shifts/handovers/${encodeURIComponent(handoverId)}/accept`,
    { method: "POST", body: payload, toast: false },
  );
}

/** Calls off a handover: the outgoing cashier cancels, the incoming one declines. */
export async function postCancelHandover(
  handoverId: string,
): Promise<ShiftHandoverRecord> {
  return request<ShiftHandoverRecord>(
    `/api/v1/shifts/handovers/${encodeURIComponent(handoverId)}/cancel`,
    { method: "POST", toast: false },
  );
}

export async function postCloseShift(
  shiftId: string,
  body: {
    countedClosingCash: number | string;
    notes?: string | null;
    varianceReason?: string | null;
    denominations?: DenominationEntry[];
    cashTakenOut?: number | string | null;
  },
): Promise<ShiftRecord> {
  const payload: Record<string, unknown> = {
    countedClosingCash: body.countedClosingCash,
  };
  if (body.cashTakenOut != null && body.cashTakenOut !== "") {
    payload.cashTakenOut = body.cashTakenOut;
  }
  if (body.notes?.trim()) {
    payload.notes = body.notes.trim();
  }
  if (body.varianceReason?.trim()) {
    payload.varianceReason = body.varianceReason.trim();
  }
  if (body.denominations) {
    payload.denominations = body.denominations;
  }
  return request<ShiftRecord>(
    `/api/v1/shifts/${encodeURIComponent(shiftId)}/close`,
    {
      method: "POST",
      body: payload,
    },
  );
}

/** Owner/admin: correct opening float (+ denominations) on an open shift. */
export async function patchShiftOpening(
  shiftId: string,
  body: {
    openingCash?: number | string;
    notes?: string | null;
    denominations?: DenominationEntry[];
    reason: string;
  },
): Promise<ShiftRecord> {
  const payload: Record<string, unknown> = {
    reason: body.reason.trim(),
  };
  if (body.openingCash != null) {
    payload.openingCash = body.openingCash;
  }
  if (body.notes !== undefined) {
    payload.notes = body.notes?.trim() || null;
  }
  if (body.denominations) {
    payload.denominations = body.denominations;
  }
  return request<ShiftRecord>(
    `/api/v1/shifts/${encodeURIComponent(shiftId)}/opening`,
    {
      method: "PATCH",
      body: payload,
    },
  );
}

export type ShiftListItem = {
  id: string;
  branchId: string;
  branchName: string;
  status: string;
  cashierName: string;
  cashierId: string;
  openedAt: string;
  closedAt: string | null;
  openingFloat: number | string;
  actualCountedCash: number | string | null;
  expectedCash: number | string;
  variance: number | string | null;
  transactionCount: number;
  totalSales: number | string;
  registerName?: string | null;
  shiftNumber?: string | null;
  cashTakenOut?: number | string | null;
  /** The hidden shift the system keeps for a till while shifts are switched off. */
  autoManaged?: boolean;
  /**
   * A shift a Kiosk Desktop till owns (cloud only). Its close, float edits,
   * drawouts and sale voids/refunds happen on that till; the API refuses them.
   */
  ownedByTill?: boolean;
};

export type ShiftListResponse = {
  shifts: ShiftListItem[];
  totalCount: number;
  page: number;
  size: number;
  hasMore: boolean;
};

export async function fetchShifts(params?: {
  branchId?: string;
  status?: string;
  openedBy?: string;
  page?: number;
  size?: number;
}): Promise<ShiftListResponse> {
  const query = new URLSearchParams();
  if (params?.branchId) query.set("branchId", params.branchId);
  if (params?.status) query.set("status", params.status);
  if (params?.openedBy) query.set("openedBy", params.openedBy);
  query.set("page", String(params?.page ?? 0));
  query.set("size", String(params?.size ?? 50));
  return request<ShiftListResponse>(`/api/v1/shifts?${query.toString()}`);
}

export type CashDrawerOpenLogRow = {
  id: string;
  openedAt: string;
  closedAt: string | null;
  source: "KEY" | "TRIGGERED";
  reason: "KEY" | "CASH_SALE" | "REPRINT" | "UNKNOWN";
  matched: boolean;
  matchKind: "CASH" | "DRAWOUT" | null;
  matchLabel: string | null;
  matchAmount: number | string | null;
  matchAt: string | null;
};

export type CashDrawerOpenLogTender = {
  id: string;
  kind: "CASH" | "DRAWOUT";
  label: string | null;
  amount: number | string | null;
  at: string | null;
  coincided: boolean;
  drawerOpenedAt: string | null;
};

export type CashDrawerOpenLogResponse = {
  rows: CashDrawerOpenLogRow[];
  unmatched: number;
  tenders?: CashDrawerOpenLogTender[];
};

export async function fetchCashDrawerOpenLog(
  shiftId: string,
): Promise<CashDrawerOpenLogResponse> {
  const query = new URLSearchParams({ shiftId });
  return request<CashDrawerOpenLogResponse>(
    `/api/v1/cash-drawer/opens/log?${query.toString()}`,
  );
}

export type LastClosedShiftFloatRecord = {
  shiftId: string | null;
  branchId: string;
  closedAt: string | null;
  countedClosingCash: number | string | null;
  closingDenominations: DenominationRecord[];
};

/** Closing float from the most recently closed shift at a branch (for opening prefill). */
export async function fetchLastClosedShiftFloat(
  branchId: string,
): Promise<LastClosedShiftFloatRecord> {
  const query = new URLSearchParams({ branchId });
  return request<LastClosedShiftFloatRecord>(
    `/api/v1/shifts/last-closed?${query.toString()}`,
  );
}

/** Raw type matching the backend's ShiftDetailResponse field names (openingFloat, expectedCash, etc.). */
type ShiftDetailRaw = {
  id: string;
  branchId: string;
  branchName?: string;
  status: string;
  openingFloat: number | string;
  expectedCash: number | string;
  actualCountedCash: number | string | null;
  variance: number | string | null;
  cashTakenOut?: number | string | null;
  openingNotes: string | null;
  closingNotes: string | null;
  varianceReason: string | null;
  openedBy: string;
  openedByName?: string;
  closedBy: string | null;
  closedByName?: string | null;
  openedAt: string;
  closedAt: string | null;
  openingDenominations?: DenominationRecord[];
  closingDenominations?: DenominationRecord[];
  salesSummary?: unknown[];
  expenses?: unknown[];
  auditLog?: unknown[];
  ownedByTill?: boolean;
};

export async function fetchShiftDetail(shiftId: string): Promise<ShiftRecord> {
  const raw = await request<ShiftDetailRaw>(
    `/api/v1/shifts/${encodeURIComponent(shiftId)}`,
  );
  // Map backend field names (ShiftDetailResponse) to frontend ShiftRecord names
  return {
    id: raw.id,
    branchId: raw.branchId,
    branchName: raw.branchName,
    status: raw.status,
    openingCash: raw.openingFloat,
    expectedClosingCash: raw.expectedCash,
    countedClosingCash: raw.actualCountedCash,
    cashTakenOut: raw.cashTakenOut ?? null,
    closingVariance: raw.variance,
    openingNotes: raw.openingNotes,
    closingNotes: raw.closingNotes,
    varianceReason: raw.varianceReason,
    openedBy: raw.openedBy,
    openedByName: raw.openedByName,
    closedBy: raw.closedBy,
    closedByName: raw.closedByName,
    openedAt: raw.openedAt,
    closedAt: raw.closedAt,
    closeJournalEntryId: null,
    openingDenominations: raw.openingDenominations,
    closingDenominations: raw.closingDenominations,
    ownedByTill: raw.ownedByTill === true,
  };
}

// ─── Cash Drawer Ledger (per-denomination expected balances) ────────────────

export type DrawerBalanceRowRecord = {
  denomination: number;
  denominationType: string;
  quantity: number;
  total: number | string;
};

export type DrawerBalanceRecord = {
  shiftId: string;
  branchId: string;
  openedBy: string;
  expectedClosingCash: number | string;
  /** Sum of denomination × quantity; reconciles to expectedClosingCash when consistent. */
  ledgerTotal: number | string;
  consistent: boolean;
  balances: DrawerBalanceRowRecord[];
};

/** Expected per-denomination drawer balance (opening + ledger movements). */
export async function fetchDrawerBalances(
  shiftId: string,
): Promise<DrawerBalanceRecord> {
  return request<DrawerBalanceRecord>(
    `/api/v1/shifts/${encodeURIComponent(shiftId)}/drawer-balances`,
    { toast: false },
  );
}

// ─── Cash Drawout Types & APIs ─────────────────────────────────────────────

export type DrawoutRecord = {
  id: string;
  shiftId: string;
  category: string;
  amount: number | string;
  description: string;
  recipientName: string;
  recipientContact: string | null;
  reference: string | null;
  status: string;
  approvalTier: number;
  initiatedBy: string;
  initiatedByName: string;
  approvedBy: string | null;
  approvedByName: string | null;
  rejectedBy: string | null;
  rejectionReason: string | null;
  voidedBy: string | null;
  voidReason: string | null;
  expiresAt: string | null;
  createdAt: string;
};

export async function initiateDrawout(
  shiftId: string,
  body: {
    amount: number | string;
    category: string;
    description: string;
    recipientName: string;
    recipientContact?: string | null;
    reference?: string | null;
    recurringItemId?: string | null;
  },
): Promise<DrawoutRecord> {
  return request<DrawoutRecord>(
    `/api/v1/shifts/${encodeURIComponent(shiftId)}/drawouts`,
    { method: "POST", body },
  );
}

export async function approveDrawout(
  drawoutId: string,
): Promise<DrawoutRecord> {
  return request<DrawoutRecord>(
    `/api/v1/drawouts/${encodeURIComponent(drawoutId)}/approve`,
    { method: "POST", body: { approvalMethod: "PIN" } },
  );
}

/** Classify a till drawout as operating expense (manager review of `OTHER`). */
export async function postDrawoutExpense(
  drawoutId: string,
  categoryCode: string,
): Promise<DrawoutRecord> {
  return request<DrawoutRecord>(
    `/api/v1/drawouts/${encodeURIComponent(drawoutId)}/expense`,
    { method: "POST", body: { categoryCode } },
  );
}

export async function rejectDrawout(
  drawoutId: string,
  reason: string,
): Promise<DrawoutRecord> {
  return request<DrawoutRecord>(
    `/api/v1/drawouts/${encodeURIComponent(drawoutId)}/reject`,
    { method: "POST", body: { rejectionReason: reason } },
  );
}

export async function voidDrawout(
  drawoutId: string,
  reason: string,
): Promise<DrawoutRecord> {
  return request<DrawoutRecord>(
    `/api/v1/drawouts/${encodeURIComponent(drawoutId)}/void`,
    { method: "POST", body: { voidReason: reason } },
  );
}

export async function fetchShiftDrawouts(
  shiftId: string,
): Promise<DrawoutRecord[]> {
  const result = await request<unknown>(
    `/api/v1/shifts/${encodeURIComponent(shiftId)}/drawouts`,
  );
  return Array.isArray(result) ? result : [];
}

export async function fetchPendingDrawouts(): Promise<DrawoutRecord[]> {
  const result = await request<unknown>("/api/v1/drawouts/pending");
  return Array.isArray(result) ? result : [];
}

export async function fetchDrawout(drawoutId: string): Promise<DrawoutRecord> {
  return request<DrawoutRecord>(
    `/api/v1/drawouts/${encodeURIComponent(drawoutId)}`,
  );
}

export type PublicDrawoutReview = {
  drawoutId: string;
  shiftId: string;
  status: string;
  category: string;
  amount: number | string;
  currency: string;
  description: string;
  recipientName: string;
  initiatedByName: string;
  shopName: string;
  createdAt: string;
  expiresAt: string | null;
  canApprove: boolean;
};

export async function fetchPublicDrawoutReview(
  token: string,
): Promise<PublicDrawoutReview> {
  return request<PublicDrawoutReview>(
    `/api/v1/public/drawouts/review?token=${encodeURIComponent(token)}`,
    { requiresAuth: false },
  );
}

export async function postPublicDrawoutApprove(
  token: string,
): Promise<DrawoutRecord> {
  return request<DrawoutRecord>(
    `/api/v1/public/drawouts/approve?token=${encodeURIComponent(token)}`,
    { method: "POST", requiresAuth: false },
  );
}

export async function postPublicDrawoutReject(
  token: string,
  reason?: string,
): Promise<DrawoutRecord> {
  return request<DrawoutRecord>(
    `/api/v1/public/drawouts/reject?token=${encodeURIComponent(token)}`,
    {
      method: "POST",
      requiresAuth: false,
      body: { reason: reason?.trim() || null },
    },
  );
}

export type PublicTillAccessReview = {
  requestId: string;
  status: string;
  shopName: string;
  branchName: string;
  cashierName: string;
  cashierEmail: string;
  suggestedLabel: string;
  deviceShortId: string;
  userAgent: string | null;
  lastSeenAt: string;
  createdAt: string;
  canApprove: boolean;
};

export async function fetchPublicTillAccessReview(
  token: string,
): Promise<PublicTillAccessReview> {
  return request<PublicTillAccessReview>(
    `/api/v1/public/tills/review?token=${encodeURIComponent(token)}`,
    { requiresAuth: false, toast: false },
  );
}

export async function postPublicTillAccessApprove(
  token: string,
  label?: string,
): Promise<PublicTillAccessReview> {
  return request<PublicTillAccessReview>(
    `/api/v1/public/tills/approve?token=${encodeURIComponent(token)}`,
    {
      method: "POST",
      requiresAuth: false,
      toast: false,
      body: { label: label?.trim() || null },
    },
  );
}

export async function postPublicTillAccessDismiss(
  token: string,
): Promise<PublicTillAccessReview> {
  return request<PublicTillAccessReview>(
    `/api/v1/public/tills/dismiss?token=${encodeURIComponent(token)}`,
    { method: "POST", requiresAuth: false, toast: false },
  );
}

export type SalePaymentMethod =
  | "cash"
  | "mpesa_manual"
  | "card"
  | "customer_credit"
  | "customer_wallet"
  | "loyalty_redeem";

export type VariableWeightBarcodeLookupRecord = {
  itemId: string;
  itemName: string;
  pluCode: string;
  quantity: number | string;
  unitPrice: number | string;
  lineTotal: number | string;
  embeddedField: "weight" | "price" | string;
};

/** One row of the server-aggregated POS top sellers feed (units sold). */
export type PosTopProductRecord = {
  id: string;
  name: string;
  sku?: string | null;
  thumbnailUrl?: string | null;
  saleCount: number;
  totalQuantity: number | string;
  lastSoldAt?: string | null;
  variantName?: string | null;
  brand?: string | null;
  size?: string | null;
  variantOfItemId?: string | null;
  packageVariant?: boolean | null;
  packageUnitsPerSale?: number | string | null;
  weighed?: boolean | null;
  unitType?: string | null;
  parentName?: string | null;
};

/**
 * Server-aggregated top sellers for the POS catalog. Ranked by units sold at
 * the branch from completed, non-voided sales.
 *
 * GET /api/v1/sales/top-products?branchId=...&limit=20
 */
export async function fetchPosTopProducts(
  branchId: string,
  opts?: { limit?: number; itemTypeId?: string },
): Promise<PosTopProductRecord[]> {
  const bid = branchId?.trim() ?? "";
  const limit = opts?.limit ?? 20;
  const typeId = opts?.itemTypeId?.trim() ?? "";
  const key = `sales/top-products:${bid}:${limit}:${typeId}`;
  return shareInflight(key, async () => {
    const params = new URLSearchParams();
    if (bid) params.set("branchId", bid);
    params.set("limit", String(Math.max(1, Math.min(limit, 100))));
    if (typeId) params.set("itemTypeId", typeId);
    const list = await request<PosTopProductRecord[]>(
      `/api/v1/sales/top-products?${params.toString()}`,
      { toast: false },
    );
    return Array.isArray(list) ? list : [];
  });
}

export async function fetchVariableWeightBarcode(
  barcode: string,
  branchId: string,
): Promise<VariableWeightBarcodeLookupRecord> {
  const params = new URLSearchParams({
    barcode: barcode.trim(),
    branchId: branchId.trim(),
  });
  return request<VariableWeightBarcodeLookupRecord>(
    `/api/v1/sales/variable-weight-barcode?${params.toString()}`,
  );
}

export type PostSaleLinePayload = {
  itemId?: string;
  quantity: number | string;
  unitPrice: number | string;
  kind?: "ITEM" | "AIRTIME" | "SERVICE" | "DISH";
  label?: string;
  airtimePhone?: string;
  airtimeNetwork?: string;
  /** `SERVICE` lines: the service sold and the staff profile that performed it. */
  serviceId?: string;
  performerStaffProfileId?: string;
  /**
   * The restaurant menu item the line was rung from. Required for a `DISH` line; on a product
   * line it only tells the kitchen where the product is prepared, if anywhere.
   */
  menuItemId?: string;
  /** `DISH` lines: the modifier options chosen. */
  modifierOptionIds?: string[];
  /** What the customer asked for on this line ("no onions"); shown to the kitchen. */
  note?: string;
};

/** A tip for a staff member who performed a service on the sale; not part of the sale total. */
export type PostSaleTipPayload = {
  staffProfileId: string;
  amount: number | string;
};

export type PostSalePaymentPayload = {
  method: SalePaymentMethod;
  amount: number | string;
  reference?: string | null;
};

export type PostSalePayload = {
  branchId: string;
  /** Required when any payment uses `customer_credit` (tab / AR). */
  customerId?: string | null;
  lines: PostSaleLinePayload[];
  payments: PostSalePaymentPayload[];
  /** ISO-8601 instant when the cashier completed the sale (offline-safe; server may clamp skew). */
  clientSoldAt?: string | null;
  /** Notes handed over — printed as Received / Change. On a split, only the cash share. */
  cashReceived?: number | string | null;
  /**
   * Admin-only override: allow this sale to drive stock negative when an item is
   * short on hand. Requires `inventory.write`; ignored otherwise.
   */
  allowOutOfStock?: boolean;
  /** Tips for staff on this sale. The payments must cover the total plus the tips. */
  tips?: PostSaleTipPayload[];
  /** Dispensing details when the cart holds prescription-only or controlled medicines. */
  dispensing?: SaleDispensingPayload;
  /** The name a counter order is called by ("Kevin"). Not a customer record; never a phone number. */
  customerName?: string | null;
};

export type SaleItemResponseRecord = {
  id: string;
  lineIndex: number;
  itemId?: string | null;
  batchId?: string | null;
  lineKind?: string | null;
  /** `DISH` lines: the restaurant menu item sold; what was chosen on it is in `lineLabel`. */
  menuItemId?: string | null;
  /** `DISH` lines: what the customer asked for. */
  lineNote?: string | null;
  lineLabel?: string | null;
  /** Canonical product title frozen on the sale line at checkout. */
  displayName?: string | null;
  quantity: number | string;
  unitPrice: number | string;
  lineTotal: number | string;
  unitCost: number | string;
  costTotal: number | string;
  profit: number | string;
  taxRatePercent?: number | string | null;
};

export type SalePaymentResponseRecord = {
  method: string;
  amount: number | string;
  reference: string | null;
};

export type SaleRecord = {
  id: string;
  /** Short sequential receipt number per business (1, 2, 3, ...). */
  receiptNo?: number | null;
  branchId: string;
  customerId?: string | null;
  shiftId: string;
  status: string;
  grandTotal: number | string;
  /** Tax contained in grandTotal. Prices are tax-inclusive. */
  taxTotal?: number | string | null;
  /** Cash handed over (full cash sales); used for Received / Change on receipts. */
  cashReceived?: number | string | null;
  refundedTotal: number | string;
  journalEntryId: string;
  payments: SalePaymentResponseRecord[];
  items: SaleItemResponseRecord[];
  voidedAt?: string | null;
  voidedBy?: string | null;
  soldByName?: string | null;
  voidJournalEntryId?: string | null;
  voidNotes?: string | null;
};

export type PostRefundLinePayload = {
  saleItemId: string;
  quantity: number | string;
};

export type PostRefundPaymentPayload = {
  method: SalePaymentMethod;
  amount: number | string;
  reference?: string | null;
};

export type PostRefundPayload = {
  lines: PostRefundLinePayload[];
  payments: PostRefundPaymentPayload[];
  reason: string;
};

export type RefundLineRecord = {
  saleItemId: string;
  quantity: number | string;
  amount: number | string;
};

export type RefundPaymentRecord = {
  method: string;
  amount: number | string;
  reference: string | null;
};

export type RefundRecord = {
  id: string;
  saleId: string;
  totalRefunded: number | string;
  journalEntryId: string;
  refundedAt: string;
  reason: string;
  lines: RefundLineRecord[];
  payments: RefundPaymentRecord[];
  sale: SaleRecord;
};

export type PostVoidSalePayload = {
  notes?: string | null;
};

function buildJsonPostSaleBody(body: PostSalePayload): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    branchId: body.branchId.trim(),
    lines: body.lines.map((l) => {
      const row: Record<string, unknown> = {
        quantity: l.quantity,
        unitPrice: l.unitPrice,
      };
      if (l.itemId?.trim()) {
        row.itemId = l.itemId.trim();
      }
      if (l.kind) {
        row.kind = l.kind;
      }
      if (l.label?.trim()) {
        row.label = l.label.trim();
      }
      if (l.airtimePhone?.trim()) {
        row.airtimePhone = l.airtimePhone.trim();
      }
      if (l.airtimeNetwork?.trim()) {
        row.airtimeNetwork = l.airtimeNetwork.trim();
      }
      if (l.serviceId?.trim()) {
        row.serviceId = l.serviceId.trim();
      }
      if (l.performerStaffProfileId?.trim()) {
        row.performerStaffProfileId = l.performerStaffProfileId.trim();
      }
      if (l.menuItemId?.trim()) {
        row.menuItemId = l.menuItemId.trim();
      }
      if (l.modifierOptionIds && l.modifierOptionIds.length > 0) {
        row.modifierOptionIds = l.modifierOptionIds;
      }
      if (l.note?.trim()) {
        row.note = l.note.trim().slice(0, 255);
      }
      return row;
    }),
    payments: body.payments.map((p) => {
      const row: Record<string, unknown> = {
        method: p.method,
        amount: p.amount,
      };
      if (p.reference?.trim()) {
        row.reference = p.reference.trim();
      }
      return row;
    }),
  };
  const soldAt = body.clientSoldAt?.trim();
  if (soldAt) {
    payload.clientSoldAt = soldAt;
  }
  const cust = body.customerId?.trim();
  if (cust) {
    payload.customerId = cust;
  }
  if (body.tips && body.tips.length > 0) {
    payload.tips = body.tips.map((t) => ({
      staffProfileId: t.staffProfileId.trim(),
      amount: t.amount,
    }));
  }
  if (body.cashReceived != null && body.cashReceived !== "") {
    payload.cashReceived = body.cashReceived;
  }
  if (body.allowOutOfStock) {
    payload.allowOutOfStock = true;
  }
  if (body.dispensing) {
    payload.dispensing = cleanDispensingPayload(body.dispensing);
  }
  return payload;
}

export type PostSaleAttemptResult =
  | { ok: true; sale: SaleRecord }
  | {
      ok: false;
      status: number;
      message: string;
      /** Set when the API says something has to be set up first (no open shift, unregistered till). */
      setup?: SetupRequiredDetail;
      /** Set when a medicine in the sale needs a dispensing record, an approval or a class. */
      dispensing?: DispensingRequiredDetail;
    };

function isTransientSaleFailure(r: PostSaleAttemptResult): boolean {
  if (r.ok) {
    return false;
  }
  return r.status === 0 || r.status >= 500;
}

const POST_SALE_RETRY_ATTEMPTS = 12;
const POST_SALE_RETRY_DELAY_MS = 400;
/** LAN till only: per-attempt cap so a sleeping shop computer can't hang a sale. */
const POST_SALE_LAN_TIMEOUT_MS = 8_000;

export async function tryPostSale(
  body: PostSalePayload,
  idempotencyKey: string,
): Promise<PostSaleAttemptResult> {
  const path = "/api/v1/sales";
  const method: RequestMethod = "POST";
  const key = idempotencyKey.trim();
  // Sales are till-critical: never hard-redirect mid-tender on session failure.
  const soft = true;

  const execute = async (): Promise<
    | { kind: "response"; response: Response }
    | { kind: "network"; message: string }
  > => {
    let session = getSessionTokens();

    // Cookie-only sessions (Gap G3) may not provide an in-memory access token.
    // In that case we should still proceed: the browser cookies are sent via
    // `credentials: "include"` and server-side auth will succeed.
    if (!session && !hasAccessSession()) {
      // Best-effort: attempt restore then refresh.
      const restored = await restoreClientSessionFromCookie({ force: true });
      session = restored ? getSessionTokens() : null;
      if (!session) {
        const refresh = await refreshAccessToken();
        if (refresh.kind === "ok") {
          session = getSessionTokens();
        }
      }
    }

    if (!session && !hasAccessSession()) {
      return { kind: "network", message: "Not signed in." };
    }

    const headersInit = buildRequestHeaders(true, session?.accessToken, method);
    const headers = new Headers(headersInit);
    headers.set("Idempotency-Key", key);
    // LAN till: a sleeping shop computer can leave the request hanging with
    // no answer, so give up after POST_SALE_LAN_TIMEOUT_MS. Safe to retry or
    // queue: the server dedupes on the Idempotency-Key.
    const controller = isRemoteDesktopClient() ? new AbortController() : null;
    const timeout = controller
      ? setTimeout(() => controller.abort(), POST_SALE_LAN_TIMEOUT_MS)
      : null;
    try {
      const response = await fetch(apiUrl(path), {
        method,
        headers,
        credentials: AUTH_FETCH_CREDENTIALS,
        body: JSON.stringify(buildJsonPostSaleBody(body)),
        signal: controller?.signal,
      });
      return { kind: "response", response };
    } catch {
      const detail = getNetworkErrorMessage();
      recordOpsClientError({
        message: detail,
        kind: "api_unreachable",
        path,
      });
      return { kind: "network", message: USER_API_UNREACHABLE_MESSAGE };
    } finally {
      if (timeout) {
        clearTimeout(timeout);
      }
    }
  };

  const outcome = await execute();
  if (outcome.kind === "network") {
    return { ok: false, status: 0, message: outcome.message };
  }
  let response = outcome.response;

  if (response.status === 401) {
    try {
      response = await resolveUnauthorizedResponse(
        response,
        async () => {
          const retry = await execute();
          if (retry.kind === "network") {
            throw new Error(retry.message);
          }
          return retry.response;
        },
        { softAuth: soft },
      );
    } catch (err) {
      const message =
        err instanceof ApiRequestError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Please sign in to continue.";
      const status = err instanceof ApiRequestError ? err.status : 401;
      return { ok: false, status, message };
    }
  }

  if (response.ok) {
    return { ok: true, sale: (await response.json()) as SaleRecord };
  }

  const payload = await response.json().catch(() => ({}));
  const message = formatApiProblemMessage(payload);
  if (signOutClientForProblem(response.status, payload, { softAuth: soft })) {
    return { ok: false, status: response.status, message };
  }
  const setup = parseSetupRequired(payload);
  if (setup) {
    return { ok: false, status: response.status, message, setup };
  }
  const dispensing = parseDispensingRequired(payload);
  return dispensing
    ? { ok: false, status: response.status, message, dispensing }
    : { ok: false, status: response.status, message };
}

export async function tryPostSaleWithRetries(
  body: PostSalePayload,
  idempotencyKey: string,
  maxAttempts: number = POST_SALE_RETRY_ATTEMPTS,
  delayMs: number = POST_SALE_RETRY_DELAY_MS,
): Promise<PostSaleAttemptResult> {
  let last: PostSaleAttemptResult = {
    ok: false,
    status: 0,
    message: "unreachable",
  };
  for (let i = 0; i < maxAttempts; i++) {
    last = await tryPostSale(body, idempotencyKey);
    if (last.ok) {
      markHostAnswered();
      return last;
    }
    if (!isTransientSaleFailure(last)) {
      return last;
    }
    // LAN till: no answer at all counts as a miss and triggers a probe. If the
    // shop computer is down, queue the sale now instead of spending the rest
    // of the retry budget on it.
    if (isRemoteDesktopClient()) {
      const hostUp = last.status === 0 ? await reportHostMiss() : isHostReachable();
      if (!hostUp) {
        return last;
      }
    }
    if (i < maxAttempts - 1) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  return last;
}

/** Requires an explicit idempotency key per attempt (retry with the same key is safe). */
export async function postSale(
  body: PostSalePayload,
  idempotencyKey: string,
): Promise<SaleRecord> {
  const result = await tryPostSaleWithRetries(body, idempotencyKey, 1, 0);
  if (result.ok) {
    return result.sale;
  }
  throw new Error(result.message);
}

/** Voids a completed sale on the same open shift; idempotent if already voided. */
export async function postVoidSale(
  saleId: string,
  payload?: PostVoidSalePayload,
): Promise<SaleRecord> {
  const notes = payload?.notes?.trim();
  return request<SaleRecord>(
    `/api/v1/sales/${encodeURIComponent(saleId.trim())}/void`,
    {
      method: "POST",
      body: notes ? { notes } : {},
    },
  );
}

export async function fetchSale(saleId: string): Promise<SaleRecord> {
  return request<SaleRecord>(
    `/api/v1/sales/${encodeURIComponent(saleId.trim())}`,
    { toast: false },
  );
}

/** Resolve a sale by its short sequential receipt number for this business. */
export async function fetchSaleByReceiptNo(
  receiptNo: number,
): Promise<SaleRecord> {
  const n = Math.trunc(receiptNo);
  if (!Number.isSafeInteger(n) || n <= 0) {
    throw new Error("Receipt number must be a positive integer.");
  }
  return request<SaleRecord>(`/api/v1/sales/by-receipt/${n}`, { toast: false });
}

/** Find a sale by the M-Pesa code on its payment, including outside the open period. */
export async function fetchSaleByMpesaCode(code: string): Promise<SaleRecord> {
  const compact = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (compact.length < 6) {
    throw new Error("Enter an M-Pesa transaction code.");
  }
  return request<SaleRecord>(
    `/api/v1/sales/by-mpesa-code/${encodeURIComponent(compact)}`,
    { toast: false },
  );
}

export type AdjustSalePaymentsPayload = {
  payments: PostSalePaymentPayload[];
  reason?: string | null;
};

/** Admin correction when tender was mis-recorded (cash ↔ M-Pesa ↔ credit ↔ card). */
export async function adjustSalePayments(
  saleId: string,
  body: AdjustSalePaymentsPayload,
): Promise<SaleRecord> {
  const payments = body.payments.map((p) => {
    const row: Record<string, unknown> = {
      method: p.method,
      amount: p.amount,
    };
    if (p.reference?.trim()) {
      row.reference = p.reference.trim();
    }
    return row;
  });
  const reason = body.reason?.trim();
  return request<SaleRecord>(
    `/api/v1/sales/${encodeURIComponent(saleId.trim())}/payments`,
    {
      method: "PATCH",
      body: {
        payments,
        ...(reason ? { reason } : {}),
      },
    },
  );
}

/** Idempotent per Idempotency-Key; requires an open shift for drawer-affecting refunds. */
export async function postSaleRefund(
  saleId: string,
  body: PostRefundPayload,
  idempotencyKey: string,
): Promise<RefundRecord> {
  const lines = body.lines.map((l) => ({
    saleItemId: l.saleItemId.trim(),
    quantity: l.quantity,
  }));
  const payments = body.payments.map((p) => {
    const row: Record<string, unknown> = {
      method: p.method,
      amount: p.amount,
    };
    if (p.reference?.trim()) {
      row.reference = p.reference.trim();
    }
    return row;
  });
  return request<RefundRecord>(
    `/api/v1/sales/${encodeURIComponent(saleId.trim())}/refund`,
    {
      method: "POST",
      body: {
        lines,
        payments,
        reason: body.reason.trim(),
      },
      idempotencyKey,
    },
  );
}

export type OpenSupplierInvoiceRow = {
  id: string;
  supplierId: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string | null;
  grandTotal: number;
  openBalance: number;
};

export async function fetchOpenSupplierInvoices(
  supplierId?: string,
): Promise<OpenSupplierInvoiceRow[]> {
  const params = new URLSearchParams();
  if (supplierId?.trim()) {
    params.set("supplierId", supplierId.trim());
  }
  const q = params.toString();
  return request<OpenSupplierInvoiceRow[]>(
    `/api/v1/purchasing/open-supplier-invoices${q ? `?${q}` : ""}`,
  );
}

export type PostSupplierPaymentAllocationLine = {
  supplierInvoiceId: string;
  amount: number;
};

export type PostSupplierPaymentPayload = {
  supplierId: string;
  paidAt: string;
  paymentMethod: string;
  paymentAmount: number;
  creditApplied: number;
  reference?: string;
  notes?: string;
  allocations: PostSupplierPaymentAllocationLine[];
  /** When false, records payment without SMS / portal payment notification. Default true. */
  notifySupplier?: boolean;
  /** Optional override for the confirmation SMS destination. */
  notifyPhone?: string;
};

export type PostSupplierPaymentResult = {
  supplierPaymentId: string;
  journalEntryId: string;
  totalAllocated: number;
  supplierPrepaymentBalanceAfter: number;
};

export async function postSupplierPayment(
  body: PostSupplierPaymentPayload,
): Promise<PostSupplierPaymentResult> {
  return request<PostSupplierPaymentResult>(
    "/api/v1/purchasing/supplier-payments",
    {
      method: "POST",
      body,
    },
  );
}

const PATH_B_SESSIONS = "/api/v1/purchasing/path-b/sessions";

export type CreatePathBSessionPayload = {
  supplierId: string;
  branchId: string;
  /** ISO-8601 instant (e.g. from `Date.toISOString()`). */
  receivedAt: string;
  notes?: string | null;
  /** Opaque JSON for client draft extras / UI flags. */
  clientDraftJson?: string | null;
};

export type PathBLineRecord = {
  id: string;
  sortOrder: number;
  descriptionText: string;
  amountMoney: number | string;
  suggestedItemId: string | null;
  lineStatus: string;
  draftQty?: number | string | null;
  draftUnitCost?: number | string | null;
  draftSellPrice?: number | string | null;
  /** ISO date `YYYY-MM-DD`. */
  draftExpiryDate?: string | null;
  /** Saved item pack option the line was received in; null = unit / custom pack. */
  packOptionId?: string | null;
  /** Manufacturer's lot number typed on the draft line. */
  draftLotNumber?: string | null;
  /** Packaging as entered, so a reloaded draft still reads "5 cartons × 24". */
  purchaseUnit?: string | null;
  purchaseQty?: number | string | null;
  unitsPerPurchaseUnit?: number | string | null;
  packPrice?: number | string | null;
};

export type PathBSessionDetailRecord = {
  id: string;
  supplierId: string;
  branchId: string;
  receivedAt: string;
  notes: string | null;
  status: string;
  clientDraftJson?: string | null;
  lines: PathBLineRecord[];
};

export type AddPathBLinePayload = {
  description: string;
  amountMoney: number | string;
  suggestedItemId?: string | null;
  draftQty?: number | string | null;
  draftUnitCost?: number | string | null;
  draftSellPrice?: number | string | null;
  /** ISO date `YYYY-MM-DD`. */
  draftExpiryDate?: string | null;
  /** Saved item pack option. When set, {@link draftQty} is the pack count and the
   *  server expands it to stock units + unit cost authoritatively. */
  packOptionId?: string | null;
  /** Manufacturer's lot number; required at post time when the item is a medicine. */
  draftLotNumber?: string | null;
  /** Purchase unit typed at receive time ("carton", "bale", "sack"…). */
  purchaseUnit?: string | null;
  /** Number of purchase units bought; null = legacy unit-mode line. */
  purchaseQty?: number | string | null;
  /** Base items in one purchase unit; required for inline custom packs. */
  unitsPerPurchaseUnit?: number | string | null;
  /** Price of one purchase unit; derived from the line total when absent. */
  packPrice?: number | string | null;
};

export type PatchPathBSessionPayload = {
  receivedAt?: string;
  notes?: string | null;
  clientDraftJson?: string | null;
};

export type PostPathBLineBreakdownPayload = {
  lineId: string;
  itemId: string;
  usableQty: number | string;
  wastageQty: number | string;
  /** ISO calendar date `YYYY-MM-DD`; optional batch expiry. */
  expiryDate?: string | null;
  /** Manufacturer's lot number; required with an expiry date when the item is a medicine. */
  lotNumber?: string | null;
  /** As-entered purchase qty/unit — server validates conversion when present. */
  purchaseQty?: number | string;
  purchaseUnit?: string;
  /** Base items per purchase unit; must match the stored draft-line snapshot. */
  unitsPerPurchaseUnit?: number | string;
  /** Price of one purchase unit, kept on the posted invoice line. */
  packPrice?: number | string;
  /** Saved pack option used at receive time, kept on the posted invoice line. */
  packOptionId?: string | null;
};

export type PostPathBPayload = {
  lines: PostPathBLineBreakdownPayload[];
};

export type PostPathBResult = {
  sessionId: string;
  sessionStatus: string;
  supplierInvoiceId: string;
  invoiceNumber: string;
  journalEntryId: string;
  grandTotal: number | string;
  linesPosted: number;
  supplyBatchId: string;
};

export type PathBSessionListRowRecord = {
  id: string;
  supplierId: string;
  branchId: string;
  receivedAt: string;
  status: string;
  lineCount: number;
  totalAmount: number | string;
};

export type PathAPurchaseOrderLineRecord = {
  id: string;
  sortOrder: number;
  itemId: string;
  qtyOrdered: number | string;
  qtyReceived: number | string;
  unitEstimatedCost: number | string;
  supplierLineStatus?: string | null;
  qtyAccepted?: number | string | null;
  supplierNote?: string | null;
  /** Packaging as ordered (null for legacy lines). */
  packOptionId?: string | null;
  purchaseUnit?: string | null;
  purchaseQty?: number | string | null;
  unitsPerPurchaseUnit?: number | string | null;
  packPrice?: number | string | null;
  baseUnit?: string | null;
};

export type PathAPurchaseOrderDetailRecord = {
  id: string;
  supplierId: string;
  branchId: string;
  poNumber: string;
  expectedDate: string;
  status: string;
  notes: string | null;
  source?: string | null;
  sentToSupplierAt?: string | null;
  supplierResponseAt?: string | null;
  /** not_shipped | in_transit | delivered — arrival only; stock still needs GRN. */
  deliveryStatus?: string | null;
  createdAt?: string | null;
  lines: PathAPurchaseOrderLineRecord[];
};

export type PathAPurchaseOrderListRowRecord = {
  id: string;
  supplierId: string;
  branchId: string;
  poNumber: string;
  expectedDate: string;
  status: string;
  /** not_shipped | in_transit | delivered — arrival only; stock still needs GRN. */
  deliveryStatus?: string | null;
  lineCount: number;
  totalOrdered: number | string;
  totalReceived: number | string;
  createdAt?: string | null;
};

export async function fetchPathBSessions(opts?: {
  supplierId?: string;
  status?: string;
}): Promise<PathBSessionListRowRecord[]> {
  const params = new URLSearchParams();
  const supplierId = opts?.supplierId?.trim();
  const status = opts?.status?.trim();
  if (supplierId) params.set("supplierId", supplierId);
  if (status) params.set("status", status);
  const qs = params.toString();
  return request<PathBSessionListRowRecord[]>(
    `${PATH_B_SESSIONS}${qs ? `?${qs}` : ""}`,
  );
}

const PATH_A_PURCHASE_ORDERS = "/api/v1/purchasing/path-a/purchase-orders";
const TILL_PRINTS = "/api/v1/purchasing/till-prints";

export type TillPrintCashier = {
  id: string;
  name: string;
};

export type TillPrintSlipPayload = {
  reference: string;
  supplierName?: string | null;
  businessName?: string | null;
  branchName?: string | null;
  placedByName?: string | null;
  currency?: string | null;
  customerName?: string | null;
  departmentLabel?: string | null;
  lines: {
    name: string;
    qty: number;
    unitCost: number;
    lineTotal: number;
  }[];
};

export type TillPrintPendingJob = {
  id: string;
  kind: "order" | "receipt" | "invoice" | string;
  reference: string;
  createdAt?: string | null;
  slip: TillPrintSlipPayload;
};

export type TillPrintClaimedJob = {
  id: string;
  kind: "order" | "receipt" | "invoice" | string;
  slip: TillPrintSlipPayload;
};

export async function fetchTillCashiers(
  branchId?: string | null,
): Promise<TillPrintCashier[]> {
  const params = new URLSearchParams();
  const bid = branchId?.trim();
  if (bid) params.set("branchId", bid);
  const qs = params.toString();
  return request<TillPrintCashier[]>(`${TILL_PRINTS}/cashiers${qs ? `?${qs}` : ""}`, {
    toast: false,
  });
}

export async function dispatchTillPrint(body: {
  kind: "order" | "receipt" | "invoice";
  branchId?: string | null;
  targetUserIds: string[];
  slip: TillPrintSlipPayload;
}): Promise<{
  jobIds: string[];
  tills?: { userId: string; name: string; online: boolean }[];
}> {
  return request<{
    jobIds: string[];
    tills?: { userId: string; name: string; online: boolean }[];
  }>(TILL_PRINTS, {
    method: "POST",
    body,
    toast: false,
  });
}

export async function fetchPendingTillPrints(): Promise<TillPrintPendingJob[]> {
  // Background poll on every dashboard page that has acted as a till.
  // A 401 must refresh quietly and must not take down the Business screen —
  // session recovery belongs to the shell, not this queue.
  const rows = await request<unknown>(`${TILL_PRINTS}/pending`, {
    toast: false,
    softAuth: true,
  });
  return Array.isArray(rows) ? (rows as TillPrintPendingJob[]) : [];
}

export async function claimTillPrint(
  jobId: string,
): Promise<TillPrintClaimedJob | null> {
  try {
    return await request<TillPrintClaimedJob>(
      `${TILL_PRINTS}/${encodeURIComponent(jobId)}/claim`,
      { method: "POST", toast: false },
    );
  } catch {
    return null;
  }
}

export async function fetchPathAPurchaseOrders(opts?: {
  supplierId?: string;
  status?: string;
  /** Several board columns in one request (`status=sent,draft`). */
  statuses?: string[];
  toast?: boolean;
}): Promise<PathAPurchaseOrderListRowRecord[]> {
  const params = new URLSearchParams();
  const supplierId = opts?.supplierId?.trim();
  const status = opts?.status?.trim();
  const statuses = (opts?.statuses ?? [])
    .map((value) => value.trim())
    .filter(Boolean);
  if (supplierId) params.set("supplierId", supplierId);
  if (statuses.length > 0) {
    params.set("status", statuses.join(","));
  } else if (status) {
    params.set("status", status);
  }
  const qs = params.toString();
  return request<PathAPurchaseOrderListRowRecord[]>(
    `${PATH_A_PURCHASE_ORDERS}${qs ? `?${qs}` : ""}`,
    { toast: opts?.toast },
  );
}

export async function fetchPathAPurchaseOrder(
  purchaseOrderId: string,
): Promise<PathAPurchaseOrderDetailRecord> {
  return request<PathAPurchaseOrderDetailRecord>(
    `${PATH_A_PURCHASE_ORDERS}/${encodeURIComponent(purchaseOrderId.trim())}`,
  );
}

export async function postPathAPurchaseOrder(body: {
  supplierId: string;
  branchId: string;
  expectedDate?: string | null;
  poNumber?: string | null;
  notes?: string | null;
}): Promise<PathAPurchaseOrderDetailRecord> {
  return request<PathAPurchaseOrderDetailRecord>(PATH_A_PURCHASE_ORDERS, {
    method: "POST",
    body,
  });
}

export async function postPathAPurchaseOrderLine(
  purchaseOrderId: string,
  body: {
    itemId: string;
    qtyOrdered: number | string;
    unitEstimatedCost: number | string;
    /** Packaging as ordered; qtyOrdered stays in base units. */
    purchaseUnit?: string | null;
    purchaseQty?: number | string | null;
    unitsPerPurchaseUnit?: number | string | null;
    packPrice?: number | string | null;
    packOptionId?: string | null;
  },
): Promise<PathAPurchaseOrderLineRecord> {
  return request<PathAPurchaseOrderLineRecord>(
    `${PATH_A_PURCHASE_ORDERS}/${encodeURIComponent(purchaseOrderId.trim())}/lines`,
    { method: "POST", body },
  );
}

export async function patchPathAPurchaseOrderLine(
  purchaseOrderId: string,
  lineId: string,
  body: {
    qtyOrdered?: number | string;
    unitEstimatedCost?: number | string;
    purchaseUnit?: string | null;
    purchaseQty?: number | string | null;
    unitsPerPurchaseUnit?: number | string | null;
    packPrice?: number | string | null;
    packOptionId?: string | null;
  },
): Promise<PathAPurchaseOrderLineRecord> {
  return request<PathAPurchaseOrderLineRecord>(
    `${PATH_A_PURCHASE_ORDERS}/${encodeURIComponent(purchaseOrderId.trim())}/lines/${encodeURIComponent(lineId.trim())}`,
    { method: "PATCH", body },
  );
}

export async function deletePathAPurchaseOrderLine(
  purchaseOrderId: string,
  lineId: string,
): Promise<void> {
  await request<void>(
    `${PATH_A_PURCHASE_ORDERS}/${encodeURIComponent(purchaseOrderId.trim())}/lines/${encodeURIComponent(lineId.trim())}`,
    { method: "DELETE" },
  );
}

export async function postPathAPurchaseOrderCancel(
  purchaseOrderId: string,
): Promise<PathAPurchaseOrderDetailRecord> {
  return request<PathAPurchaseOrderDetailRecord>(
    `${PATH_A_PURCHASE_ORDERS}/${encodeURIComponent(purchaseOrderId.trim())}/cancel`,
    { method: "POST" },
  );
}

/** Physical arrival only — does not raise stock. Unpack via goods receipt. */
export async function postPathAPurchaseOrderMarkArrived(
  purchaseOrderId: string,
): Promise<PathAPurchaseOrderDetailRecord> {
  return request<PathAPurchaseOrderDetailRecord>(
    `${PATH_A_PURCHASE_ORDERS}/${encodeURIComponent(purchaseOrderId.trim())}/mark-arrived`,
    { method: "POST" },
  );
}

export async function postPathAPurchaseOrderSend(
  purchaseOrderId: string,
): Promise<PathAPurchaseOrderDetailRecord> {
  return request<PathAPurchaseOrderDetailRecord>(
    `${PATH_A_PURCHASE_ORDERS}/${encodeURIComponent(purchaseOrderId.trim())}/send`,
    { method: "POST" },
  );
}

export async function postPathAPurchaseOrderSendToSupplier(
  purchaseOrderId: string,
  opts?: { toast?: boolean },
): Promise<PathAPurchaseOrderDetailRecord> {
  return request<PathAPurchaseOrderDetailRecord>(
    `${PATH_A_PURCHASE_ORDERS}/${encodeURIComponent(purchaseOrderId.trim())}/send-to-supplier`,
    { method: "POST", toast: opts?.toast },
  );
}

// ── Supplier replenishment ("Generate Order") ──────────────────────────────

const supplierReplenishmentPath = (supplierId: string) =>
  `/api/v1/suppliers/${encodeURIComponent(supplierId.trim())}/replenishment-orders`;

export type SupplierReplenishmentLineRecord = {
  id: string;
  itemId: string;
  itemName: string;
  sku: string | null;
  barcode?: string | null;
  unit: string | null;
  qtyOrdered: number | string;
  qtyReceived: number | string;
  unitEstimatedCost: number | string;
  lineTotal: number | string;
  stockOnHand: number | string;
  reorderLevel: number | string | null;
  /** True when reorderLevel was estimated at half the usual purchase (no configured level). */
  estimatedReorderLevel?: boolean;
  inboundQty: number | string;
  historicalAvgQty: number | string;
  purchaseCount: number;
  lastSoldAt?: string | null;
  lastBoughtAt?: string | null;
  evidence: string;
};

export type SupplierReplenishmentOrderRecord = {
  id: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  branchId: string;
  branchName: string | null;
  status: string;
  source: string;
  notes: string | null;
  expectedDate: string | null;
  createdAt: string | null;
  editable: boolean;
  total: number | string;
  lineCount: number;
  lines: SupplierReplenishmentLineRecord[];
};

export type SupplierReplenishmentSkippedRecord = {
  itemId: string;
  itemName: string;
  reason: string;
};

export type SupplierReplenishmentGenerateRecord = {
  order: SupplierReplenishmentOrderRecord | null;
  reusedExistingDraft: boolean;
  message: string;
  consideredCount: number;
  lowStockCount: number;
  skipped: SupplierReplenishmentSkippedRecord[];
  activityWindowDays?: number | null;
  activityFilteredCount?: number;
};

export type SupplierOrderActivityRecord = {
  event: string;
  createdAt: string;
  actorUserId: string | null;
  detail: string | null;
};

export type SupplierReplenishmentHistoryRowRecord = {
  id: string;
  poNumber: string;
  status: string;
  createdAt: string;
  total: number | string;
  lineCount: number;
  activities: SupplierOrderActivityRecord[];
};

/** Generate (or re-open) the waiting draft supplier order for one supplier + branch. */
export async function postSupplierReplenishmentOrder(
  supplierId: string,
  body: { branchId: string; activityWindowDays?: 0 | 7 | 30 },
): Promise<SupplierReplenishmentGenerateRecord> {
  return request<SupplierReplenishmentGenerateRecord>(
    supplierReplenishmentPath(supplierId),
    { method: "POST", body },
  );
}

export async function fetchSupplierReplenishmentOrders(
  supplierId: string,
  opts?: { toast?: boolean },
): Promise<SupplierReplenishmentHistoryRowRecord[]> {
  return request<SupplierReplenishmentHistoryRowRecord[]>(
    supplierReplenishmentPath(supplierId),
    { toast: opts?.toast },
  );
}

export async function fetchSupplierReplenishmentOrder(
  supplierId: string,
  purchaseOrderId: string,
): Promise<SupplierReplenishmentOrderRecord> {
  return request<SupplierReplenishmentOrderRecord>(
    `${supplierReplenishmentPath(supplierId)}/${encodeURIComponent(purchaseOrderId.trim())}`,
  );
}

export async function addSupplierReplenishmentLine(
  supplierId: string,
  purchaseOrderId: string,
  body: { itemId: string; qtyOrdered: number | string; unitEstimatedCost: number | string },
): Promise<SupplierReplenishmentOrderRecord> {
  return request<SupplierReplenishmentOrderRecord>(
    `${supplierReplenishmentPath(supplierId)}/${encodeURIComponent(purchaseOrderId.trim())}/lines`,
    { method: "POST", body },
  );
}

export async function patchSupplierReplenishmentLine(
  supplierId: string,
  purchaseOrderId: string,
  lineId: string,
  body: { qtyOrdered?: number | string; unitEstimatedCost?: number | string },
): Promise<SupplierReplenishmentOrderRecord> {
  return request<SupplierReplenishmentOrderRecord>(
    `${supplierReplenishmentPath(supplierId)}/${encodeURIComponent(purchaseOrderId.trim())}/lines/${encodeURIComponent(lineId.trim())}`,
    { method: "PATCH", body },
  );
}

export async function deleteSupplierReplenishmentLine(
  supplierId: string,
  purchaseOrderId: string,
  lineId: string,
): Promise<SupplierReplenishmentOrderRecord> {
  return request<SupplierReplenishmentOrderRecord>(
    `${supplierReplenishmentPath(supplierId)}/${encodeURIComponent(purchaseOrderId.trim())}/lines/${encodeURIComponent(lineId.trim())}`,
    { method: "DELETE" },
  );
}

export async function recordSupplierReplenishmentActivity(
  supplierId: string,
  purchaseOrderId: string,
  body: { event: "downloaded" | "shared" | "sent" | "printed"; detail?: string | null },
): Promise<SupplierOrderActivityRecord> {
  return request<SupplierOrderActivityRecord>(
    `${supplierReplenishmentPath(supplierId)}/${encodeURIComponent(purchaseOrderId.trim())}/activity`,
    { method: "POST", body, toast: false },
  );
}

export type SupplierReplenishmentPrintRecord = {
  jobIds: string[];
  tills?: { userId: string; name: string; online: boolean }[];
};

/** Print the saved order to one cashier till (the till's receipt printer). */
export async function postSupplierReplenishmentPrint(
  supplierId: string,
  purchaseOrderId: string,
  body: { targetUserIds: string[] },
): Promise<SupplierReplenishmentPrintRecord> {
  return request<SupplierReplenishmentPrintRecord>(
    `${supplierReplenishmentPath(supplierId)}/${encodeURIComponent(purchaseOrderId.trim())}/print`,
    { method: "POST", body },
  );
}

export async function discardSupplierReplenishmentDraft(
  supplierId: string,
  purchaseOrderId: string,
): Promise<SupplierReplenishmentOrderRecord> {
  return request<SupplierReplenishmentOrderRecord>(
    `${supplierReplenishmentPath(supplierId)}/${encodeURIComponent(purchaseOrderId.trim())}/discard`,
    { method: "POST" },
  );
}

export type PurchaseOrderNotifyChannel = "whatsapp" | "sms" | "both";

export type PostPathAPurchaseOrderNotifyPayload = {
  notifyAdmin: boolean;
  adminChannel?: PurchaseOrderNotifyChannel;
  notifySupplier: boolean;
  supplierChannel?: PurchaseOrderNotifyChannel;
};

export type PurchaseOrderNotifyDelivery = {
  recipient: "admin" | "supplier";
  channel: PurchaseOrderNotifyChannel;
  outcome: "sent" | "failed" | "skipped";
  /** Short, user-safe explanation (e.g. "WhatsApp sent; SMS failed."). */
  detail: string;
  phoneMasked: string | null;
};

/**
 * Optional WhatsApp / SMS copy of a saved order to the admin and/or supplier.
 * Delivery problems come back per recipient; only a bad request or unknown order throws.
 */
export async function postPathAPurchaseOrderNotify(
  purchaseOrderId: string,
  body: PostPathAPurchaseOrderNotifyPayload,
  opts?: { toast?: boolean },
): Promise<{ deliveries: PurchaseOrderNotifyDelivery[] }> {
  return request<{ deliveries: PurchaseOrderNotifyDelivery[] }>(
    `${PATH_A_PURCHASE_ORDERS}/${encodeURIComponent(purchaseOrderId.trim())}/notify`,
    { method: "POST", body, toast: opts?.toast },
  );
}

export type PostPathAGoodsReceiptLinePayload = {
  purchaseOrderLineId: string;
  qtyReceived: number;
};

export type PostPathAGoodsReceiptPayload = {
  purchaseOrderId: string;
  branchId: string;
  receivedAt: string;
  notes?: string | null;
  lines: PostPathAGoodsReceiptLinePayload[];
  /** When two-step delivery is on, skip Mark arrived and unpack now. */
  overrideArrival?: boolean;
};

export type PostPathAGoodsReceiptResult = {
  goodsReceiptId: string;
  grniAmount: number | string;
  lineCount: number;
};

const PATH_A_GOODS_RECEIPTS = "/api/v1/purchasing/path-a/goods-receipts";

export async function postPathAGoodsReceipt(
  body: PostPathAGoodsReceiptPayload,
  idempotencyKey?: string,
): Promise<PostPathAGoodsReceiptResult> {
  return request<PostPathAGoodsReceiptResult>(PATH_A_GOODS_RECEIPTS, {
    method: "POST",
    body,
    idempotencyKey,
  });
}

export type PostPathAGrnSupplierInvoiceLinePayload = {
  itemId: string;
  qty: number;
  unitCost: number;
  lineTotal: number;
};

export type PostPathAGrnSupplierInvoicePayload = {
  invoiceNumber: string;
  invoiceDate: string;
  dueDate?: string | null;
  lines: PostPathAGrnSupplierInvoiceLinePayload[];
};

export type PostPathAGrnSupplierInvoiceResult = {
  supplierInvoiceId: string;
  invoiceNumber: string;
  journalEntryId: string;
  grandTotal: number | string;
};

export async function postPathAGrnSupplierInvoice(
  goodsReceiptId: string,
  body: PostPathAGrnSupplierInvoicePayload,
  idempotencyKey?: string,
): Promise<PostPathAGrnSupplierInvoiceResult> {
  return request<PostPathAGrnSupplierInvoiceResult>(
    `${PATH_A_GOODS_RECEIPTS}/${encodeURIComponent(goodsReceiptId.trim())}/supplier-invoice`,
    {
      method: "POST",
      body,
      idempotencyKey,
    },
  );
}

export async function createPathBSession(
  body: CreatePathBSessionPayload,
  opts?: { toast?: boolean },
): Promise<PathBSessionDetailRecord> {
  return request<PathBSessionDetailRecord>(PATH_B_SESSIONS, {
    method: "POST",
    body,
    toast: opts?.toast,
  });
}

export async function patchPathBSession(
  sessionId: string,
  body: PatchPathBSessionPayload,
): Promise<PathBSessionDetailRecord> {
  return request<PathBSessionDetailRecord>(
    `${PATH_B_SESSIONS}/${encodeURIComponent(sessionId.trim())}`,
    { method: "PATCH", body },
  );
}

export async function fetchPathBSession(
  sessionId: string,
): Promise<PathBSessionDetailRecord> {
  return request<PathBSessionDetailRecord>(
    `${PATH_B_SESSIONS}/${encodeURIComponent(sessionId.trim())}`,
  );
}

export async function addPathBLine(
  sessionId: string,
  body: AddPathBLinePayload,
  opts?: { toast?: boolean },
): Promise<PathBLineRecord> {
  return request<PathBLineRecord>(
    `${PATH_B_SESSIONS}/${encodeURIComponent(sessionId.trim())}/lines`,
    { method: "POST", body, toast: opts?.toast },
  );
}

export async function patchPathBLine(
  sessionId: string,
  lineId: string,
  body: AddPathBLinePayload,
): Promise<PathBLineRecord> {
  return request<PathBLineRecord>(
    `${PATH_B_SESSIONS}/${encodeURIComponent(sessionId.trim())}/lines/${encodeURIComponent(lineId.trim())}`,
    { method: "PATCH", body },
  );
}

export async function deletePathBLine(
  sessionId: string,
  lineId: string,
): Promise<void> {
  await request(
    `${PATH_B_SESSIONS}/${encodeURIComponent(sessionId.trim())}/lines/${encodeURIComponent(lineId.trim())}`,
    { method: "DELETE" },
  );
}

export async function postPathBSession(
  sessionId: string,
  body: PostPathBPayload,
  opts?: { idempotencyKey?: string; toast?: boolean },
): Promise<PostPathBResult> {
  return request<PostPathBResult>(
    `${PATH_B_SESSIONS}/${encodeURIComponent(sessionId.trim())}/post`,
    {
      method: "POST",
      body,
      toast: opts?.toast,
      ...(opts?.idempotencyKey?.trim()
        ? { idempotencyKey: opts.idempotencyKey.trim() }
        : {}),
    },
  );
}

export type PathBSupplyListRowRecord = {
  supplierInvoiceId: string;
  supplierId: string;
  supplierName: string;
  invoiceNumber: string;
  createdAt: string;
  /** Business date printed on the supplier bill (`YYYY-MM-DD`). */
  invoiceDate?: string | null;
  lineCount: number;
  grandTotal: number | string;
  amountPaid: number | string;
  balanceOpen: number | string;
  paymentStatus: string;
  branchId?: string | null;
  /** Direct receive (`path_b`) or confirmed order / GRN (`path_a`). */
  source?: "path_a" | "path_b" | string | null;
};

export type SupplyPaymentHistoryRecord = {
  supplierPaymentId: string;
  allocationId: string;
  paidAt: string;
  paymentMethod: string;
  paymentCashAmount: number | string;
  amountAppliedToInvoice: number | string;
  reference: string | null;
  notes: string | null;
};

export async function fetchPathBSupplies(opts?: {
  branchId?: string | null;
  toast?: boolean;
  /** Newest N invoices only — the hub bill strip does not need the whole board. */
  limit?: number;
}): Promise<PathBSupplyListRowRecord[]> {
  const params = new URLSearchParams();
  const branchId = opts?.branchId?.trim();
  if (branchId) {
    params.set("branchId", branchId);
  }
  if (opts?.limit != null && Number.isFinite(opts.limit) && opts.limit > 0) {
    params.set("limit", String(Math.floor(opts.limit)));
  }
  const qs = params.toString();
  return request<PathBSupplyListRowRecord[]>(
    `/api/v1/purchasing/supplies${qs ? `?${qs}` : ""}`,
    { toast: opts?.toast },
  );
}

export type PathBSupplyInvoiceLineRecord = {
  id: string;
  description: string;
  itemId: string | null;
  qty: number | string;
  unitCost: number | string;
  lineTotal: number | string;
  sortOrder: number;
  usableQty: number | string;
  wastageQty: number | string;
  /** Packaging snapshot captured when the receipt was posted (null for legacy lines). */
  purchaseUnit?: string | null;
  purchaseQty?: number | string | null;
  unitsPerPurchaseUnit?: number | string | null;
  packPrice?: number | string | null;
  baseUnit?: string | null;
};

export type PathBSupplyExpenseRecord = {
  id: string;
  category: string;
  amount: number | string;
  description: string | null;
};

export type PatchPathBSupplyInvoiceLinePayload = {
  supplierInvoiceLineId: string;
  usableQty: number;
  wastageQty: number;
  lineTotal: number;
  description?: string | null;
};

export type PathBSupplyInvoiceDetailRecord = {
  supplierInvoiceId: string;
  supplierId: string;
  supplierName: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string | null;
  notes: string | null;
  createdAt: string;
  grandTotal: number | string;
  amountPaid: number | string;
  balanceOpen: number | string;
  paymentStatus: string;
  /** Branch the receipt was posted into (for shelf-price updates). */
  branchId?: string | null;
  /** Linked supply batch for extra costs, when present. */
  supplyBatchId?: string | null;
  expenses?: PathBSupplyExpenseRecord[];
  lines: PathBSupplyInvoiceLineRecord[];
  /** Direct receive (`path_b`) or confirmed order / GRN (`path_a`). */
  source?: "path_a" | "path_b" | string | null;
};

export async function fetchPathBSupplyInvoiceDetail(
  invoiceId: string,
): Promise<PathBSupplyInvoiceDetailRecord> {
  return request<PathBSupplyInvoiceDetailRecord>(
    `/api/v1/purchasing/supplies/${encodeURIComponent(invoiceId.trim())}`,
  );
}

export async function patchPathBSupplyInvoice(
  invoiceId: string,
  body: {
    invoiceNumber: string;
    invoiceDate: string;
    dueDate: string | null;
    notes: string | null;
    lines?: PatchPathBSupplyInvoiceLinePayload[] | null;
  },
): Promise<PathBSupplyInvoiceDetailRecord> {
  const payload: Record<string, unknown> = {
    invoiceNumber: body.invoiceNumber.trim(),
    invoiceDate: body.invoiceDate,
    dueDate: body.dueDate,
    notes: body.notes?.trim() ? body.notes.trim() : null,
  };
  if (body.lines != null && body.lines.length > 0) {
    payload.lines = body.lines.map((ln) => ({
      supplierInvoiceLineId: ln.supplierInvoiceLineId.trim(),
      usableQty: ln.usableQty,
      wastageQty: ln.wastageQty,
      lineTotal: ln.lineTotal,
      description: ln.description?.trim() ? ln.description.trim() : null,
    }));
  }
  return request<PathBSupplyInvoiceDetailRecord>(
    `/api/v1/purchasing/supplies/${encodeURIComponent(invoiceId.trim())}`,
    {
      method: "PATCH",
      body: payload,
    },
  );
}

export async function deletePathBSupplyInvoice(invoiceId: string): Promise<void> {
  await request(
    `/api/v1/purchasing/supplies/${encodeURIComponent(invoiceId.trim())}`,
    { method: "DELETE" },
  );
}

export async function fetchSupplyPaymentHistory(
  invoiceId: string,
): Promise<SupplyPaymentHistoryRecord[]> {
  return request<SupplyPaymentHistoryRecord[]>(
    `/api/v1/purchasing/supplies/${encodeURIComponent(invoiceId.trim())}/payment-history`,
  );
}

export type SupplyPayOptionsRecord = {
  balanceOpen: number;
  supplierPayoutEnabled: boolean;
  supplierPayoutGatewayReady: boolean;
  supplierPayoutGatewayLabel: string | null;
  /** Super-admin has enabled a Send Money gateway (KopoKopo). When false, hide all KopoKopo UI. */
  platformPayoutGatewayEnabled: boolean;
  /** True when supplier has any automated KopoKopo destination (phone, till, or paybill). */
  supplierMobilePayoutConfigured: boolean;
  payoutType: string | null;
  payoutPhone: string | null;
  payoutTillNumber: string | null;
  payoutPaybillNumber: string | null;
  payoutPaybillAccount: string | null;
  kopokopoPayEligible: boolean;
  pendingDisbursement: boolean;
  pendingDisbursementId: string | null;
  latestDisbursementStatus?: string | null;
  latestDisbursementMessage?: string | null;
};

export type SupplierPayoutGatewayOptionRecord = {
  configId: string;
  gatewayType: string;
  label: string;
  status: string;
};

export type SupplierPayoutSettingsRecord = {
  enabled: boolean;
  paymentGatewayConfigId: string | null;
  gatewayType: string | null;
  gatewayLabel: string | null;
  gatewayReady: boolean;
  autoPayEnabled: boolean;
  /** Local HH:mm times in Africa/Nairobi (e.g. ["00:00","18:00"]). */
  autoPayTimes: string[];
  selectableGateways: SupplierPayoutGatewayOptionRecord[];
  /** Super-admin has enabled a Send Money gateway (KopoKopo). */
  platformPayoutGatewayEnabled: boolean;
};

export type UpdateSupplierPayoutSettingsPayload = {
  enabled?: boolean;
  paymentGatewayConfigId?: string | null;
  autoPayEnabled?: boolean;
  autoPayTimes?: string[];
};

export async function fetchSupplierPayoutSettings(): Promise<SupplierPayoutSettingsRecord> {
  return request<SupplierPayoutSettingsRecord>(
    "/api/v1/payments/supplier-payout",
  );
}

export async function updateSupplierPayoutSettings(
  body: UpdateSupplierPayoutSettingsPayload,
): Promise<SupplierPayoutSettingsRecord> {
  return request<SupplierPayoutSettingsRecord>(
    "/api/v1/payments/supplier-payout",
    {
      method: "PUT",
      body,
    },
  );
}

export type EasyTaxEnvironment = "SANDBOX" | "PRODUCTION";

/** Optional opt-in EasyTax (KRA eTIMS) tax integration settings. */
export type EasyTaxSettingsRecord = {
  enabled: boolean;
  environment: EasyTaxEnvironment;
  username: string | null;
  /** The password is write-only; the stored value is never returned. */
  hasPassword: boolean;
  tin: string | null;
  /** This shop has supplied its own username, password and TIN. */
  configured: boolean;
  /** Platform administrators have made EasyTax available to tenants. */
  platformEnabled: boolean;
  /** Endpoint chosen by the platform for the selected environment. */
  resolvedBaseUrl: string | null;
  /** ISO-8601 timestamp of the last connection test, or null if never tested. */
  lastTestedAt: string | null;
  lastTestOk: boolean | null;
  lastTestMessage: string | null;
};

export type UpdateEasyTaxSettingsPayload = {
  enabled?: boolean;
  environment?: EasyTaxEnvironment;
  username?: string;
  /** Write-only. Omit or leave blank to keep the stored password. */
  password?: string;
  tin?: string;
};

export type EasyTaxBranchSettingsRecord = {
  branchId: string;
  kraBranchId: string | null;
  deviceSerial: string | null;
  /** The branch has both its KRA branch id and device serial. */
  configured: boolean;
};

export type UpdateEasyTaxBranchSettingsPayload = {
  kraBranchId?: string;
  deviceSerial?: string;
};

export type EasyTaxTestResult = {
  ok: boolean;
  message: string;
  /** ISO-8601 timestamp of when the test ran. */
  checkedAt: string;
};

export async function fetchEasyTaxSettings(): Promise<EasyTaxSettingsRecord> {
  return request<EasyTaxSettingsRecord>("/api/v1/integrations/easytax");
}

export async function updateEasyTaxSettings(
  body: UpdateEasyTaxSettingsPayload,
): Promise<EasyTaxSettingsRecord> {
  return request<EasyTaxSettingsRecord>("/api/v1/integrations/easytax", {
    method: "PUT",
    body,
  });
}

export async function testEasyTaxConnection(): Promise<EasyTaxTestResult> {
  return request<EasyTaxTestResult>("/api/v1/integrations/easytax/test", {
    method: "POST",
  });
}

export async function fetchEasyTaxBranchSettings(
  branchId: string,
): Promise<EasyTaxBranchSettingsRecord> {
  return request<EasyTaxBranchSettingsRecord>(
    `/api/v1/integrations/easytax/branches/${encodeURIComponent(branchId)}`,
  );
}

export async function updateEasyTaxBranchSettings(
  branchId: string,
  body: UpdateEasyTaxBranchSettingsPayload,
): Promise<EasyTaxBranchSettingsRecord> {
  return request<EasyTaxBranchSettingsRecord>(
    `/api/v1/integrations/easytax/branches/${encodeURIComponent(branchId)}`,
    {
      method: "PUT",
      body,
    },
  );
}

export type ProfitPocketSendRailOptionRecord = {
  id: string;
  label: string;
  ready: boolean;
  detail: string | null;
};

export type ProfitPocketSettingsRecord = {
  enabled: boolean;
  configured: boolean;
  destinationType: string | null;
  destinationLabel: string | null;
  destinationAccount: string | null;
  destinationBankName: string | null;
  destinationPaybill: string | null;
  destinationPaybillAccount: string | null;
  defaultFloat: number | string;
  destinationSummary: string | null;
  marginGuardMode: "warn" | "approve" | "hard" | string;
  fridayReminderEnabled: boolean;
  collidesWithCustomerPay: boolean;
  customerPayCollisionMessage: string | null;
  profitJarPct: number | string | null;
  marginBudgetDaily: number | string | null;
  sendRail: string | null;
  availableSendRails: ProfitPocketSendRailOptionRecord[];
  stkPhone: string | null;
};

export type UpdateProfitPocketSettingsPayload = {
  enabled?: boolean;
  destinationType?: string | null;
  destinationLabel?: string | null;
  destinationAccount?: string | null;
  destinationBankName?: string | null;
  destinationPaybill?: string | null;
  destinationPaybillAccount?: string | null;
  defaultFloat?: number;
  marginGuardMode?: "warn" | "approve" | "hard";
  fridayReminderEnabled?: boolean;
  profitJarPct?: number | null;
  marginBudgetDaily?: number | null;
  sendRail?: string | null;
  stkPhone?: string | null;
};

export async function fetchProfitPocketSettings(
  options?: Pick<RequestOptions, "toast">,
): Promise<ProfitPocketSettingsRecord> {
  return request<ProfitPocketSettingsRecord>(
    "/api/v1/payments/profit-pocket",
    options,
  );
}

/** Till-safe margin-guard mode (no pocket destination details). */
export async function fetchMarginGuardSettings(
  options?: Pick<RequestOptions, "toast">,
): Promise<{ marginGuardMode: string }> {
  return shareInflight("payments/profit-pocket/margin-guard", () =>
    request<{ marginGuardMode: string }>(
      "/api/v1/payments/profit-pocket/margin-guard",
      options,
    ),
  );
}

export async function updateProfitPocketSettings(
  body: UpdateProfitPocketSettingsPayload,
): Promise<ProfitPocketSettingsRecord> {
  return request<ProfitPocketSettingsRecord>("/api/v1/payments/profit-pocket", {
    method: "PUT",
    body,
  });
}

export type ProfitPocketTestRecord = {
  status: string;
  sendMoneyId: string | null;
  message: string | null;
};

/** Send KES 1 to the saved Profit Pocket destination (Daraja Express or KopoKopo). */
export async function testProfitPocketDestination(opts?: {
  phoneNumber?: string;
}): Promise<ProfitPocketTestRecord> {
  return request<ProfitPocketTestRecord>("/api/v1/payments/profit-pocket/test", {
    method: "POST",
    body: opts?.phoneNumber ? { phoneNumber: opts.phoneNumber } : {},
  });
}

export type CashSurplusRecord = {
  from: string;
  to: string;
  branchId: string | null;
  cashTakings: number | string;
  mpesaTakings: number | string;
  creditTakings: number | string;
  defaultFloat: number | string;
  suggestedPocket: number | string;
  grossProfit: number | string;
  /** Net operating profit (gross − operating expenses). Pocket suggestion is built from this. */
  netProfit?: number | string;
  openShifts: number;
  destinationConfigured: boolean;
  destinationSummary: string | null;
  collidesWithCustomerPay: boolean;
  customerPayCollisionMessage: string | null;
  profitJarPct: number | string;
  rawSurplus: number | string;
  alreadyPocketed?: number | string;
  profitBalance?: number | string;
};

export async function fetchCashSurplus(opts: {
  from: string;
  to: string;
  branchId?: string;
}): Promise<CashSurplusRecord> {
  const params = new URLSearchParams({
    from: opts.from.trim(),
    to: opts.to.trim(),
  });
  if (opts.branchId?.trim()) params.set("branchId", opts.branchId.trim());
  return request<CashSurplusRecord>(
    `/api/v1/finance/cash-surplus?${params.toString()}`,
  );
}

export type PostProfitPocketPayload = {
  periodFrom: string;
  periodTo: string;
  branchId?: string;
  amount: number;
  leaveFloat?: number;
  fundingMethod?: "cash" | "mpesa_manual" | "bank";
  acknowledgedWarnings?: string[];
  note?: string;
};

export type ProfitPocketRecord = {
  profitPocketId: string;
  journalEntryId: string;
  amount: number | string;
  periodFrom: string;
  periodTo: string;
  destinationSummary: string | null;
  createdAt: string;
  sendMoneyStatus?: string | null;
  kopokopoSendMoneyId?: string | null;
  sendMoneyMessage?: string | null;
  note?: string | null;
};

export async function postProfitPocket(
  body: PostProfitPocketPayload,
): Promise<ProfitPocketRecord> {
  return request<ProfitPocketRecord>("/api/v1/finance/profit-pockets", {
    method: "POST",
    body,
  });
}

export async function fetchProfitPocket(
  id: string,
): Promise<ProfitPocketRecord> {
  return request<ProfitPocketRecord>(
    `/api/v1/finance/profit-pockets/${encodeURIComponent(id.trim())}`,
  );
}

export async function fetchProfitPockets(opts?: {
  limit?: number;
}): Promise<ProfitPocketRecord[]> {
  const params = new URLSearchParams();
  if (opts?.limit != null) params.set("limit", String(opts.limit));
  const qs = params.toString();
  return request<ProfitPocketRecord[]>(
    `/api/v1/finance/profit-pockets${qs ? `?${qs}` : ""}`,
  );
}

export type ProfitPocketCalendarDay = {
  date: string;
  saleCount: number;
  liveProfit: number | string;
  profitAmount: number | string;
  pocketedAmount: number | string;
  remainingProfit: number | string;
  pocketingPercentage: number | string | null;
  status: string;
  note: string | null;
  skipReason: string | null;
  source: string | null;
  aboveProfit: boolean;
  profitMoved: boolean;
  entries: {
    id: string;
    amount: number | string;
    attributedAmount: number | string;
    periodFrom: string;
    periodTo: string;
    destinationSummary: string | null;
    createdAt: string;
    note: string | null;
  }[];
  revisions: {
    at: string;
    pocketedAmount: number | string;
    note: string | null;
  }[];
};

export type ProfitPocketMonthSummary = {
  month: string;
  label: string;
  totalProfit: number | string;
  totalPocketed: number | string;
  totalRetained: number | string;
  averageDailyPercentage: number | string | null;
  overallPercentage: number | string | null;
  pocketingDays: number;
  partialDays: number;
  fullDays: number;
  missedDays: number;
  unreviewedDays: number;
  skippedDays: number;
  noProfitDays: number;
  longestStreak: number;
  highestPocketDate: string | null;
  highestPocketAmount: number | string;
  averagePocketedPerDay: number | string;
  profitNotPocketed: number | string;
};

export type ProfitPocketingInsight = {
  code: string;
  current: number | string | null;
  previous: number | string | null;
  delta: number | string | null;
};

export type ProfitPocketCalendar = {
  month: string;
  branchId: string | null;
  today: string;
  currentStreak: number;
  longestStreak: number;
  days: ProfitPocketCalendarDay[];
  summary: ProfitPocketMonthSummary;
  insights: ProfitPocketingInsight[];
  months: ProfitPocketMonthSummary[];
};

export async function fetchProfitPocketCalendar(opts: {
  month: string;
  branchId?: string;
}): Promise<ProfitPocketCalendar> {
  const params = new URLSearchParams({ month: opts.month });
  if (opts.branchId?.trim()) params.set("branchId", opts.branchId.trim());
  return request<ProfitPocketCalendar>(
    `/api/v1/finance/profit-pocket-calendar?${params.toString()}`,
  );
}

export async function recordProfitPocketDay(body: {
  date: string;
  branchId?: string;
  pocketedAmount: number;
  note?: string;
  allowAboveProfit?: boolean;
  refreshProfit?: boolean;
}): Promise<ProfitPocketCalendar> {
  return request<ProfitPocketCalendar>("/api/v1/finance/profit-pocket-days", {
    method: "PUT",
    body,
  });
}

export async function skipProfitPocketDay(body: {
  date: string;
  branchId?: string;
  reason?: string;
}): Promise<ProfitPocketCalendar> {
  return request<ProfitPocketCalendar>("/api/v1/finance/profit-pocket-days/skip", {
    method: "POST",
    body,
  });
}

export async function unskipProfitPocketDay(body: {
  date: string;
  branchId?: string;
}): Promise<ProfitPocketCalendar> {
  return request<ProfitPocketCalendar>(
    "/api/v1/finance/profit-pocket-days/unskip",
    { method: "POST", body },
  );
}

export type SupplyKopokopoPayRecord = {
  accepted: boolean;
  disbursementId: string | null;
  kopokopoSendMoneyId: string | null;
  status: string;
  message: string | null;
};

export async function fetchSupplyPayOptions(
  invoiceId: string,
): Promise<SupplyPayOptionsRecord> {
  return request<SupplyPayOptionsRecord>(
    `/api/v1/purchasing/supplies/${encodeURIComponent(invoiceId.trim())}/pay-options`,
  );
}

export async function postSupplyKopokopoPay(
  invoiceId: string,
): Promise<SupplyKopokopoPayRecord> {
  return request<SupplyKopokopoPayRecord>(
    `/api/v1/purchasing/supplies/${encodeURIComponent(invoiceId.trim())}/pay-kopokopo`,
    { method: "POST" },
  );
}

export async function fetchSupplyDisbursementStatus(
  invoiceId: string,
): Promise<SupplyKopokopoPayRecord> {
  return request<SupplyKopokopoPayRecord>(
    `/api/v1/purchasing/supplies/${encodeURIComponent(invoiceId.trim())}/disbursement-status`,
  );
}

export async function cancelSupplyDisbursement(
  invoiceId: string,
): Promise<SupplyKopokopoPayRecord> {
  return request<SupplyKopokopoPayRecord>(
    `/api/v1/purchasing/supplies/${encodeURIComponent(invoiceId.trim())}/disbursement-cancel`,
    { method: "POST" },
  );
}

export type SupplierPayoutType =
  | "manual"
  | "mobile_wallet"
  | "till"
  | "paybill";

export type SupplierRecord = {
  id: string;
  name: string;
  code: string | null;
  supplierType: string;
  vatPin: string | null;
  taxExempt: boolean;
  creditTermsDays: number | null;
  creditLimit: number | null;
  /** Cash deposited / overpaid and not yet applied to invoices. */
  prepaymentBalance?: number | string | null;
  rating: number | null;
  status: string;
  notes: string | null;
  paymentMethodPreferred: string | null;
  paymentDetails: string | null;
  payoutType: string | null;
  payoutPhone: string | null;
  payoutTillNumber?: string | null;
  payoutPaybillNumber?: string | null;
  payoutPaybillAccount?: string | null;
  /** ISO timestamp when M-Pesa payout phone was OTP-verified; null = unverified (still payable). */
  payoutPhoneVerifiedAt?: string | null;
  marketplaceSupplierId?: string | null;
  supplierNumber?: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  /** Markup on cost. Wins over the category and department when this supplier is chosen. */
  defaultMarkupPct?: number | string | null;
  /** Shop department. Empty means every department. */
  itemTypeId?: string | null;
};

export type SupplierContactRecord = {
  id: string;
  name: string | null;
  roleLabel: string | null;
  phone: string | null;
  email: string | null;
  primaryContact: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CreateSupplierPayload = {
  name: string;
  code?: string;
  supplierType?: string;
  status?: string;
  notes?: string;
  vatPin?: string;
  taxExempt?: boolean;
  creditTermsDays?: number;
  creditLimit?: number;
  paymentMethodPreferred?: string;
  paymentDetails?: string;
  payoutType?: string;
  payoutPhone?: string;
  payoutTillNumber?: string;
  payoutPaybillNumber?: string;
  payoutPaybillAccount?: string;
  defaultMarkupPct?: number | null;
};

export type PatchSupplierPayload = {
  name?: string;
  code?: string;
  supplierType?: string;
  status?: string;
  notes?: string;
  vatPin?: string;
  taxExempt?: boolean;
  creditTermsDays?: number | null;
  creditLimit?: number | null;
  paymentMethodPreferred?: string;
  paymentDetails?: string;
  payoutType?: string;
  payoutPhone?: string | null;
  payoutTillNumber?: string | null;
  payoutPaybillNumber?: string | null;
  payoutPaybillAccount?: string | null;
  defaultMarkupPct?: number | null;
  clearDefaultMarkup?: boolean;
  /** Shop department. Blank clears it. */
  itemTypeId?: string | null;
};

export type CreateSupplierContactPayload = {
  name?: string;
  roleLabel?: string;
  phone?: string;
  email?: string;
  primaryContact?: boolean;
};

export type PatchSupplierContactPayload = {
  name?: string;
  roleLabel?: string;
  phone?: string;
  email?: string;
  primaryContact?: boolean;
};

export type FetchSuppliersOpts = {
  search?: string;
  /** Exact match on supplier status (e.g. active, inactive, blocked). */
  status?: string;
  /**
   * Restrict to suppliers with an active link to a catalog item in these
   * departments. Pass `[]` for an explicit empty scope (no suppliers).
   */
  itemTypeIds?: string[];
  page?: number;
  size?: number;
};

export async function fetchSuppliersPage(
  opts?: FetchSuppliersOpts,
): Promise<ItemsPageResult<SupplierRecord>> {
  const params = new URLSearchParams();
  params.set("page", String(opts?.page ?? 0));
  params.set("size", String(opts?.size ?? 80));
  if (opts?.search?.trim()) {
    params.set("search", opts.search.trim());
  }
  if (opts?.status?.trim()) {
    params.set("status", opts.status.trim());
  }
  if (opts?.itemTypeIds !== undefined) {
    for (const id of opts.itemTypeIds) {
      const trimmed = id?.trim();
      if (trimmed) params.append("itemTypeIds", trimmed);
    }
    // Explicit empty list: send a blank so the server returns no suppliers.
    if (opts.itemTypeIds.length === 0) {
      params.append("itemTypeIds", "");
    }
  }
  const path = `/api/v1/suppliers?${params.toString()}`;
  const raw = await request<unknown>(path);
  const content = extractPageContent<SupplierRecord>(raw);
  const meta = extractSpringPageMeta(raw);
  if (!meta) {
    return {
      content,
      totalElements: content.length,
      totalPages: content.length > 0 ? 1 : 0,
      number: 0,
      size: content.length,
      last: true,
      first: true,
    };
  }
  return { content, ...meta };
}

export async function fetchSuppliers(
  opts?: Pick<FetchSuppliersOpts, "itemTypeIds">,
): Promise<SupplierRecord[]> {
  const page = await fetchSuppliersPage({ page: 0, size: 100, ...opts });
  return page.content;
}

export async function fetchSupplierById(
  supplierId: string,
  opts?: { includeDeleted?: boolean },
): Promise<SupplierRecord> {
  const params = new URLSearchParams();
  if (opts?.includeDeleted) {
    params.set("includeDeleted", "true");
  }
  const qs = params.toString();
  return request<SupplierRecord>(
    `/api/v1/suppliers/${encodeURIComponent(supplierId.trim())}${qs ? `?${qs}` : ""}`,
  );
}

export async function createSupplier(
  body: CreateSupplierPayload,
): Promise<SupplierRecord> {
  return request<SupplierRecord>("/api/v1/suppliers", { method: "POST", body });
}

export async function patchSupplier(
  supplierId: string,
  body: PatchSupplierPayload,
): Promise<SupplierRecord> {
  return request<SupplierRecord>(`/api/v1/suppliers/${supplierId}`, {
    method: "PATCH",
    body,
  });
}

export type SendSupplierPayoutPhoneVerificationResult = {
  phone: string;
  expiresAt: string;
  channel: string;
  maskedPhone: string;
};

export async function sendSupplierPayoutPhoneVerification(
  supplierId: string,
): Promise<SendSupplierPayoutPhoneVerificationResult> {
  return request<SendSupplierPayoutPhoneVerificationResult>(
    `/api/v1/suppliers/${encodeURIComponent(supplierId.trim())}/payout-phone-verifications`,
    { method: "POST", body: {}, toast: false },
  );
}

export type VerifySupplierPayoutPhoneResult = {
  phone: string;
  maskedPhone: string;
  payoutPhoneVerifiedAt: string;
};

export async function verifySupplierPayoutPhone(
  supplierId: string,
  code: string,
): Promise<VerifySupplierPayoutPhoneResult> {
  return request<VerifySupplierPayoutPhoneResult>(
    `/api/v1/suppliers/${encodeURIComponent(supplierId.trim())}/payout-phone-verifications/verify`,
    { method: "POST", body: { code }, toast: false },
  );
}

export async function deleteSupplier(supplierId: string): Promise<void> {
  await request(`/api/v1/suppliers/${encodeURIComponent(supplierId.trim())}`, {
    method: "DELETE",
  });
}

export type SupplierPortalInviteResult = {
  inviteId: string;
  marketplaceSupplierId: string;
  claimCode: string;
  phone: string | null;
  expiresAt: string;
  smsSent: boolean;
  claimUrl: string;
};

export async function inviteSupplierToPortal(
  supplierId: string,
  opts?: { sendSms?: boolean },
): Promise<SupplierPortalInviteResult> {
  const params = new URLSearchParams();
  params.set("sendSms", String(opts?.sendSms ?? true));
  return request<SupplierPortalInviteResult>(
    `/api/v1/suppliers/${encodeURIComponent(supplierId.trim())}/portal-invite?${params}`,
    { method: "POST" },
  );
}

/** What a connected supplier may see of this shop's records (business_supplier_connections). */
export type SupplierPortalVisibilityRecord = {
  connected: boolean;
  status: string | null;
  canViewPurchaseHistory: boolean;
  canViewStockLevels: boolean;
  canViewLowStockAlerts: boolean;
  canViewSalesVelocity: boolean;
  canViewDemandForecast: boolean;
  canSuggestRestock: boolean;
  canCreateDraftPo: boolean;
};

export type SupplierPortalVisibilityPatch = Partial<
  Pick<
    SupplierPortalVisibilityRecord,
    | "canViewPurchaseHistory"
    | "canViewStockLevels"
    | "canViewLowStockAlerts"
    | "canViewSalesVelocity"
    | "canViewDemandForecast"
    | "canSuggestRestock"
    | "canCreateDraftPo"
  >
>;

export async function fetchSupplierPortalVisibility(
  supplierId: string,
): Promise<SupplierPortalVisibilityRecord> {
  return request<SupplierPortalVisibilityRecord>(
    `/api/v1/suppliers/${encodeURIComponent(supplierId.trim())}/portal-visibility`,
    { toast: false },
  );
}

export async function updateSupplierPortalVisibility(
  supplierId: string,
  patch: SupplierPortalVisibilityPatch,
): Promise<SupplierPortalVisibilityRecord> {
  return request<SupplierPortalVisibilityRecord>(
    `/api/v1/suppliers/${encodeURIComponent(supplierId.trim())}/portal-visibility`,
    { method: "PATCH", body: patch, toast: false },
  );
}

export async function fetchSupplierContacts(
  supplierId: string,
  opts?: { toast?: boolean },
): Promise<SupplierContactRecord[]> {
  return request<SupplierContactRecord[]>(
    `/api/v1/suppliers/${supplierId}/contacts`,
    opts?.toast === undefined ? undefined : { toast: opts.toast },
  );
}

export type SupplierPurchaseHistorySummaryRecord = {
  totalSpent: number;
  totalPaid: number;
  openBalance: number;
  partialOpenBalance?: number;
  invoiceCount: number;
  lastInvoiceDate: string | null;
};

export type SupplierPurchaseHistoryOrderRecord = {
  supplierInvoiceId: string;
  invoiceNumber: string;
  invoiceDate: string;
  createdAt: string;
  lineCount: number;
  grandTotal: number;
  amountPaid: number;
  balanceOpen: number;
  paymentStatus: string;
  sourceType: "DIRECT_SUPPLY" | "GOODS_RECEIPT" | "INVOICE" | string;
};

export type SupplierPurchaseHistoryRecord = {
  summary: SupplierPurchaseHistorySummaryRecord;
  orders: SupplierPurchaseHistoryOrderRecord[];
};

export async function fetchSupplierPurchaseHistory(
  supplierId: string,
  opts?: { limit?: number },
): Promise<SupplierPurchaseHistoryRecord> {
  const params = new URLSearchParams();
  if (opts?.limit != null) {
    params.set("limit", String(opts.limit));
  }
  const q = params.toString();
  return request<SupplierPurchaseHistoryRecord>(
    `/api/v1/suppliers/${supplierId}/purchase-history${q ? `?${q}` : ""}`,
  );
}

export async function createSupplierContact(
  supplierId: string,
  body: CreateSupplierContactPayload,
): Promise<SupplierContactRecord> {
  return request<SupplierContactRecord>(
    `/api/v1/suppliers/${supplierId}/contacts`,
    {
      method: "POST",
      body,
    },
  );
}

export async function patchSupplierContact(
  supplierId: string,
  contactId: string,
  body: PatchSupplierContactPayload,
): Promise<SupplierContactRecord> {
  return request<SupplierContactRecord>(
    `/api/v1/suppliers/${encodeURIComponent(supplierId.trim())}/contacts/${encodeURIComponent(contactId.trim())}`,
    {
      method: "PATCH",
      body,
    },
  );
}

export async function deleteSupplierContact(
  supplierId: string,
  contactId: string,
): Promise<void> {
  await request(
    `/api/v1/suppliers/${encodeURIComponent(supplierId.trim())}/contacts/${encodeURIComponent(contactId.trim())}`,
    { method: "DELETE" },
  );
}

export type CustomerPhoneRecord = {
  id: string;
  phone: string | null;
  maskedMsisdn?: string | null;
  assignedMsisdn?: string | null;
  maskedHint?: string | null;
  primary: boolean;
  verifiedAt?: string | null;
  createdAt: string;
};

export type CreditAccountSummaryRecord = {
  balanceOwed: number | string;
  walletBalance: number | string;
  loyaltyPoints: number;
  creditLimit: number | string | null;
  creditSuspended?: boolean;
  version: number;
};

export type CustomerRecord = {
  id: string;
  customerNo?: number | null;
  name: string;
  firstName?: string | null;
  lastName?: string | null;
  origin?: string | null;
  email: string | null;
  notes: string | null;
  tags?: string[] | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  phones: CustomerPhoneRecord[];
  credit: CreditAccountSummaryRecord;
};

export type CreateCustomerPayload = {
  name: string;
  email?: string | null;
  notes?: string | null;
  creditLimit?: number | string | null;
  phones: { phone: string; primary?: boolean | null }[];
  phoneVerificationToken?: string | null;
};

export type SendCustomerPhoneVerificationResult = {
  phone: string;
  expiresAt: string;
  channel: string;
  maskedHint: string;
};

export type VerifyCustomerPhoneVerificationResult = {
  phoneVerificationToken: string;
  expiresAt: string;
};

export async function sendCustomerPhoneVerification(
  phone: string,
): Promise<SendCustomerPhoneVerificationResult> {
  return request<SendCustomerPhoneVerificationResult>(
    "/api/v1/customers/phone-verifications",
    {
      method: "POST",
      body: { phone },
    },
  );
}

export async function verifyCustomerPhoneVerification(
  phone: string,
  code: string,
): Promise<VerifyCustomerPhoneVerificationResult> {
  return request<VerifyCustomerPhoneVerificationResult>(
    "/api/v1/customers/phone-verifications/verify",
    {
      method: "POST",
      body: { phone, code },
    },
  );
}

export async function sendCustomerRevealPhone(
  customerId: string,
  missingDigits: string,
): Promise<SendCustomerPhoneVerificationResult> {
  return request<SendCustomerPhoneVerificationResult>(
    `/api/v1/customers/${encodeURIComponent(customerId)}/reveal-phone`,
    {
      method: "POST",
      body: { missingDigits },
    },
  );
}

export async function verifyCustomerRevealPhone(
  customerId: string,
  missingDigits: string,
  code: string,
): Promise<CustomerRecord> {
  return request<CustomerRecord>(
    `/api/v1/customers/${encodeURIComponent(customerId)}/reveal-phone/verify`,
    {
      method: "POST",
      body: { missingDigits, code },
    },
  );
}

export async function fetchCustomers(
  phoneOrQuery?: string,
  opts?: {
    page?: number;
    size?: number;
    createdFrom?: string;
    createdTo?: string;
    /** When true, send as `q` (name or phone contains) instead of exact `phone`. */
    flexible?: boolean;
  },
): Promise<CustomerRecord[]> {
  const page = await fetchCustomersPage({
    phone: opts?.flexible ? undefined : phoneOrQuery,
    q: opts?.flexible ? phoneOrQuery : undefined,
    page: opts?.page,
    size: opts?.size,
    createdFrom: opts?.createdFrom,
    createdTo: opts?.createdTo,
  });
  return page.content;
}

export async function fetchCustomersPage(opts?: {
  phone?: string;
  /** Name contains and/or phone digit contains. */
  q?: string;
  page?: number;
  size?: number;
  createdFrom?: string;
  createdTo?: string;
}): Promise<{
  content: CustomerRecord[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
  last: boolean;
  first: boolean;
}> {
  const params = new URLSearchParams({
    page: String(opts?.page ?? 0),
    size: String(opts?.size ?? 100),
  });
  const flexible = opts?.q?.trim();
  if (flexible) {
    params.set("q", flexible);
  } else {
    const phone = opts?.phone?.trim();
    if (phone) {
      params.set("phone", phone);
    }
  }
  const createdFrom = opts?.createdFrom?.trim();
  if (createdFrom) {
    params.set("createdFrom", createdFrom);
  }
  const createdTo = opts?.createdTo?.trim();
  if (createdTo) {
    params.set("createdTo", createdTo);
  }
  const payload = await request<unknown>(`/api/v1/customers?${params}`);
  const content = extractPageContent<CustomerRecord>(payload);
  const meta = extractSpringPageMeta(payload);
  if (!meta) {
    return {
      content,
      totalElements: content.length,
      totalPages: content.length > 0 ? 1 : 0,
      number: 0,
      size: content.length,
      last: true,
      first: true,
    };
  }
  return { content, ...meta };
}

/** Load the full customer directory (paged). */
export async function fetchAllCustomers(opts?: {
  phone?: string;
  pageSize?: number;
  createdFrom?: string;
  createdTo?: string;
}): Promise<CustomerRecord[]> {
  const pageSize = opts?.pageSize ?? 100;
  const all: CustomerRecord[] = [];
  let page = 0;
  for (;;) {
    const result = await fetchCustomersPage({
      phone: opts?.phone,
      createdFrom: opts?.createdFrom,
      createdTo: opts?.createdTo,
      page,
      size: pageSize,
    });
    all.push(...result.content);
    if (result.last || result.content.length === 0) {
      break;
    }
    page += 1;
    if (page > 50) {
      break;
    }
  }
  return all;
}

export async function fetchCustomerById(
  customerId: string,
): Promise<CustomerRecord> {
  return request<CustomerRecord>(`/api/v1/customers/${customerId}`);
}

export type CreditStatementLineRecord = {
  /** Ledger row id; a charge sends this to mark it paid or pending. */
  id?: string;
  at: string;
  kind: string;
  debit: number | string;
  credit: number | string;
  memo: string;
  /** Charged credits only: an unreversed payment is tied to this charge. */
  settled?: boolean | null;
  /** Payments only: a payment_reversal points at this payment. */
  reversed?: boolean | null;
};

export type CreditStatementRecord = {
  customerId: string;
  customerName: string;
  balanceOwed: number | string;
  walletBalance: number | string;
  loyaltyPoints: number;
  creditSuspended?: boolean;
  creditLimit?: number | string | null;
  totalCharged?: number | string;
  totalPaid?: number | string;
  lines: CreditStatementLineRecord[];
};

export async function fetchCustomerCreditStatement(
  customerId: string,
): Promise<CreditStatementRecord> {
  return request<CreditStatementRecord>(
    `/api/v1/customers/${encodeURIComponent(customerId)}/credit-statement`,
  );
}

export type CreditChargeSettlementRecord = {
  chargeTxnId: string;
  paymentTxnId?: string | null;
  balanceOwed: number | string;
  paid: boolean;
};

/**
 * Mark one charged credit paid: records a cash/M-Pesa payment for the charge and
 * links it to that charge. Repeating it while paid does not record more money.
 */
export async function markCreditChargePaid(
  chargeTxnId: string,
  body: { channel: "cash" | "mpesa"; reference?: string | null },
): Promise<CreditChargeSettlementRecord> {
  return request<CreditChargeSettlementRecord>(
    `/api/v1/credits/tab-charges/${encodeURIComponent(chargeTxnId)}/mark-paid`,
    {
      method: "POST",
      body: {
        channel: body.channel,
        reference: body.reference?.trim() || null,
      },
    },
  );
}

/**
 * Put one charged credit back to pending: reverses the payment written by
 * {@link markCreditChargePaid}. Repeating it while pending does nothing more.
 */
export async function markCreditChargePending(
  chargeTxnId: string,
): Promise<CreditChargeSettlementRecord> {
  return request<CreditChargeSettlementRecord>(
    `/api/v1/credits/tab-charges/${encodeURIComponent(chargeTxnId)}/mark-pending`,
    { method: "POST", body: {} },
  );
}

export async function postCustomerWalletTopUp(
  customerId: string,
  body: { amount: number | string },
): Promise<void> {
  return request<void>(
    `/api/v1/customers/${encodeURIComponent(customerId)}/wallet/top-ups`,
    {
      method: "POST",
      body: { amount: body.amount },
    },
  );
}

export type IssuePaymentClaimResponseRecord = {
  claimId: string;
  plaintextToken: string;
};

export async function issueCustomerPaymentClaim(
  customerId: string,
): Promise<IssuePaymentClaimResponseRecord> {
  return request<IssuePaymentClaimResponseRecord>(
    `/api/v1/customers/${encodeURIComponent(customerId)}/payment-claims`,
    { method: "POST" },
  );
}

export type PublicPaymentClaimRecord = {
  id: string;
  businessId: string;
  creditAccountId: string;
  customerId?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  status: string;
  source?: string | null;
  proposedChannel?: string | null;
  submittedAmount: number | string | null;
  submittedReference: string | null;
  creditNote: string | null;
  submittedByUserId?: string | null;
  approvedJournalId: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
};

export type OutstandingTabRowRecord = {
  customerId: string;
  name: string;
  primaryPhone: string | null;
  balanceOwed: number | string;
  creditSuspended?: boolean;
};

export type TabPurchaseLineRecord = {
  itemName: string;
  itemSku?: string | null;
  itemBarcode?: string | null;
  quantity: number | string;
  unitPrice: number | string;
  lineTotal: number | string;
};

export type TabPurchaseRowRecord = {
  saleId: string;
  receiptNo?: number | null;
  soldAt: string;
  status: string;
  creditAmount: number | string;
  grandTotal: number | string;
  walletCredited?: number | string | null;
  lines: TabPurchaseLineRecord[];
};

export async function fetchOutstandingTabs(
  q?: string,
): Promise<OutstandingTabRowRecord[]> {
  const params = new URLSearchParams();
  if (q?.trim()) params.set("q", q.trim());
  const qs = params.toString();
  // The analytics board and the credits board can both ask on the same load.
  return shareInflight(`customers/outstanding-tabs:${qs}`, () =>
    request<OutstandingTabRowRecord[]>(
      `/api/v1/customers/outstanding-tabs${qs ? `?${qs}` : ""}`,
    ),
  );
}

/** Paid collections in range + live open-tab total for the credits board. */
export type CreditCollectionRowRecord = {
  id: string;
  customerId: string;
  name: string;
  paidAt: string;
  amount: number | string;
};

export type CreditsActivitySummaryRecord = {
  totalPaid: number | string;
  paymentCount: number;
  totalOwed: number | string;
  openTabCount: number;
  collections?: CreditCollectionRowRecord[];
};

export async function fetchCreditsActivitySummary(
  from: string,
  to: string,
): Promise<CreditsActivitySummaryRecord> {
  const params = new URLSearchParams({ from, to });
  return shareInflight(`credits/activity-summary:${from}:${to}`, () =>
    request<CreditsActivitySummaryRecord>(
      `/api/v1/credits/activity-summary?${params}`,
    ),
  );
}

export type TabPurchasesPageRecord = {
  rows: TabPurchaseRowRecord[];
  offset: number;
  limit: number;
  hasMore: boolean;
};

export async function fetchCustomerTabPurchases(
  customerId: string,
  opts?: { offset?: number; limit?: number; q?: string },
): Promise<TabPurchasesPageRecord> {
  const params = new URLSearchParams();
  if (opts?.offset != null) params.set("offset", String(opts.offset));
  if (opts?.limit != null) params.set("limit", String(opts.limit));
  if (opts?.q?.trim()) params.set("q", opts.q.trim());
  const qs = params.toString();
  // The customer drawer and the insights column can ask for the same first page
  // in the same commit.
  return shareInflight(
    `customers/${customerId}/tab-purchases:${qs}`,
    () =>
      request<TabPurchasesPageRecord>(
        `/api/v1/customers/${encodeURIComponent(customerId)}/tab-purchases${qs ? `?${qs}` : ""}`,
      ),
  );
}

export type LastSaleSummaryRecord = {
  soldAt: string | null;
  itemNames: string[];
  itemCount: number;
  hint: string | null;
};

/** Till last-basket line. Fail-open: keep timeout short and suppress toasts. */
export async function fetchCustomerLastSaleSummary(
  customerId: string,
  opts?: { signal?: AbortSignal },
): Promise<LastSaleSummaryRecord> {
  return request<LastSaleSummaryRecord>(
    `/api/v1/customers/${encodeURIComponent(customerId)}/last-sale-summary`,
    {
      timeoutMs: 900,
      toast: false,
      softAuth: true,
      signal: opts?.signal,
    },
  );
}

export async function proposeTabClearance(body: {
  customerId: string;
  amount: number | string;
  channel: "cash" | "mpesa";
  reference?: string | null;
}): Promise<{ claimId: string }> {
  return request<{ claimId: string }>("/api/v1/credits/tab-clearances", {
    method: "POST",
    body: {
      customerId: body.customerId,
      amount: body.amount,
      channel: body.channel,
      reference: body.reference?.trim() || null,
    },
  });
}

/** Immediately clear tab debt (partial or full). Requires claims.review. */
export async function recordTabPayment(body: {
  customerId: string;
  amount: number | string;
  channel: "cash" | "mpesa";
  reference?: string | null;
}): Promise<{ claimId: string; balanceOwed: string }> {
  return request<{ claimId: string; balanceOwed: string }>(
    "/api/v1/credits/tab-payments",
    {
      method: "POST",
      body: {
        customerId: body.customerId,
        amount: body.amount,
        channel: body.channel,
        reference: body.reference?.trim() || null,
      },
    },
  );
}

/**
 * Restore the balance owed after a mistaken tab payment (reverses the most
 * recent payment on the account). Requires claims.review.
 */
export async function reverseTabPayment(
  customerId: string,
): Promise<{ claimId: string; balanceOwed: string }> {
  return request<{ claimId: string; balanceOwed: string }>(
    "/api/v1/credits/tab-payments/reverse",
    {
      method: "POST",
      body: { customerId },
    },
  );
}

/**
 * Reverse a mistaken tab payment and record the corrected amount in one step.
 * Requires claims.review.
 */
export async function amendTabPayment(body: {
  customerId: string;
  amount: number | string;
  channel: "cash" | "mpesa";
  reference?: string | null;
}): Promise<{ claimId: string; balanceOwed: string }> {
  return request<{ claimId: string; balanceOwed: string }>(
    "/api/v1/credits/tab-payments/amend",
    {
      method: "POST",
      body: {
        customerId: body.customerId,
        amount: body.amount,
        channel: body.channel,
        reference: body.reference?.trim() || null,
      },
    },
  );
}

/** Send a WhatsApp/SMS balance reminder to one customer. */
export async function remindCustomerPayment(
  customerId: string,
  channel: "auto" | "whatsapp" | "sms" = "auto",
): Promise<CreditSaleReminderTestResult> {
  return request<CreditSaleReminderTestResult>(
    `/api/v1/customers/${encodeURIComponent(customerId)}/remind-payment`,
    {
      method: "POST",
      body: { channel },
    },
  );
}

export async function listSubmittedPaymentClaims(): Promise<
  PublicPaymentClaimRecord[]
> {
  return request<PublicPaymentClaimRecord[]>(
    "/api/v1/credits/payment-claims/submitted",
  );
}

export async function approvePaymentClaim(
  claimId: string,
  channel: "cash" | "mpesa",
): Promise<void> {
  return request<void>(
    `/api/v1/credits/payment-claims/${encodeURIComponent(claimId)}/approve`,
    {
      method: "POST",
      body: { channel },
    },
  );
}

export async function rejectPaymentClaim(
  claimId: string,
  reason?: string | null,
): Promise<void> {
  return request<void>(
    `/api/v1/credits/payment-claims/${encodeURIComponent(claimId)}/reject`,
    {
      method: "POST",
      body: { reason: reason?.trim() || null },
    },
  );
}

export async function submitPublicPaymentClaim(
  plaintextToken: string,
  body: { amount: number | string; reference?: string | null },
): Promise<void> {
  return request<void>(
    `/api/v1/public/credits/payment-claims/${encodeURIComponent(plaintextToken)}`,
    {
      method: "POST",
      body: {
        amount: body.amount,
        reference: body.reference?.trim() || null,
      },
    },
  );
}

export type MpesaStkIntentResponseRecord = {
  intentId: string;
  checkoutRequestId: string;
  status: string;
  amount: number | string;
};

export async function initiateMpesaStkIntent(
  body: { customerId: string; amount: number | string },
  idempotencyKey: string,
): Promise<MpesaStkIntentResponseRecord> {
  return request<MpesaStkIntentResponseRecord>(
    "/api/v1/payments/mpesa/stk/intents",
    {
      method: "POST",
      body,
      idempotencyKey,
    },
  );
}

/**
 * Kiosk Desktop relays STK calls to the online shop (the gateway callback
 * needs a public URL the till does not have) — see DesktopStkRelayController.
 */
function posStkBase(): string {
  return IS_DESKTOP
    ? "/api/v1/desktop/payments/stk"
    : "/api/v1/payments/mpesa/stk";
}

export type PosStkPushResponseRecord = {
  accepted: boolean;
  checkoutRequestId: string | null;
  message: string;
  responseCode: string | null;
};

/** Cashier/POS: STK push to an explicit phone (no wallet intent). */
export async function initiatePosStkPush(
  body: {
    phoneNumber: string;
    amount: number | string;
    description?: string;
    /** ACTIVE STK / custody config id from {@link fetchPosStkRails}. */
    configId?: string;
  },
  idempotencyKey: string,
): Promise<PosStkPushResponseRecord> {
  return request<PosStkPushResponseRecord>(`${posStkBase()}/push`, {
    method: "POST",
    body,
    idempotencyKey,
    // Backend may poll KopoKopo + backoff ~45–60s when Safaricom still holds a phone lock.
    timeoutMs: 70_000,
  });
}

export type PosStkRailRecord = {
  configId: string;
  gatewayType: string;
  label: string;
  displayName: string;
  isDefault: boolean;
};

/** Active STK / custody rails for the cashier M-Pesa lane picker. */
export async function fetchPosStkRails(): Promise<PosStkRailRecord[]> {
  return shareInflight("payments/mpesa/stk/rails", () =>
    request<PosStkRailRecord[]>(`${posStkBase()}/rails`),
  );
}

export type StkPushStatusRecord = {
  status: string;
  checkoutRequestId: string;
  merchantReference: string;
  contextType: string;
  contextId: string | null;
  gatewayTransactionId: string | null;
  failureReason: string | null;
  success: boolean;
  failed: boolean;
  pending: boolean;
  /** Verified / awaited amount on the gateway push (KES). */
  amount?: number | string | null;
};

export async function fetchPosStkPushStatus(
  checkoutRequestId: string,
): Promise<StkPushStatusRecord> {
  const q = new URLSearchParams({ checkoutRequestId });
  return request<StkPushStatusRecord>(
    `${posStkBase()}/push/status?${q.toString()}`,
  );
}

/** Cashier waits for a direct Buy Goods till payment (no STK prompt). */
export async function registerPosTillAwait(
  body: {
    amount: number | string;
    phoneNumber?: string | null;
    /** Cart tab this await belongs to: the till then keeps one await per tab. */
    slot?: string;
    /** Tabs still open on this till; awaits for any other tab are closed. */
    liveSlots?: string[];
  },
  idempotencyKey: string,
): Promise<{ accepted: boolean; checkoutRequestId: string | null; message: string }> {
  return request("/api/v1/payments/mpesa/stk/till-await", {
    method: "POST",
    body,
    idempotencyKey,
    // Best-effort: missing ACTIVE KopoKopo must not toast-spam the cashier (STK still works).
    toast: false,
  });
}

export async function simulateMpesaStkComplete(body: {
  businessId: string;
  intentId: string;
  secret?: string | null;
}): Promise<void> {
  const headers = new Headers({ "Content-Type": "application/json" });
  const secret = body.secret?.trim();
  if (secret) {
    headers.set("X-Mpesa-Simulate-Secret", secret);
  }
  try {
    const resp = await fetch(apiUrl("/webhooks/mpesa/stk/complete"), {
      method: "POST",
      headers,
      body: JSON.stringify({
        businessId: body.businessId,
        intentId: body.intentId,
      }),
    });
    if (!resp.ok) {
      const payload = await resp.json().catch(() => ({}));
      throw new Error(formatApiProblemMessage(payload));
    }
  } catch (e) {
    if (e instanceof Error && /Cannot reach API/.test(e.message)) {
      throw e;
    }
    throw e instanceof Error ? e : new Error("STK simulate failed.");
  }
}

export async function createCustomer(
  body: CreateCustomerPayload,
): Promise<CustomerRecord> {
  return request<CustomerRecord>("/api/v1/customers", {
    method: "POST",
    body,
  });
}

export type PatchCustomerPayload = {
  name?: string;
  email?: string | null;
  notes?: string | null;
  tags?: string[];
  creditLimit?: number | string | null;
  creditSuspended?: boolean;
  version?: number;
  creditAccountVersion?: number;
};

export async function patchCustomer(
  customerId: string,
  body: PatchCustomerPayload,
): Promise<CustomerRecord> {
  return request<CustomerRecord>(
    `/api/v1/customers/${encodeURIComponent(customerId)}`,
    { method: "PATCH", body },
  );
}

/** Fuse duplicate credit customers into one keep record. */
export async function mergeCustomers(body: {
  keepId: string;
  absorbIds: string[];
}): Promise<CustomerRecord> {
  return request<CustomerRecord>("/api/v1/customers/merge", {
    method: "POST",
    body,
  });
}

export async function addCustomerPhone(
  customerId: string,
  body: { phone: string; primary?: boolean },
): Promise<CustomerRecord> {
  return request<CustomerRecord>(
    `/api/v1/customers/${encodeURIComponent(customerId)}/phones`,
    { method: "POST", body },
  );
}

export async function setPrimaryCustomerPhone(
  customerId: string,
  phoneId: string,
): Promise<CustomerRecord> {
  return request<CustomerRecord>(
    `/api/v1/customers/${encodeURIComponent(customerId)}/phones/${encodeURIComponent(phoneId)}/set-primary`,
    { method: "POST" },
  );
}

export type CustomerProductSegmentRow = {
  customerId: string;
  customerNo: number | null;
  name: string;
  primaryPhone: string | null;
  purchaseCount: number;
  spendOnItem: number | string;
  lastPurchaseAt: string;
};

export async function fetchCustomersByProduct(params: {
  itemId: string;
  from?: string;
  to?: string;
  branchId?: string;
  limit?: number;
}): Promise<CustomerProductSegmentRow[]> {
  const qs = new URLSearchParams({ itemId: params.itemId });
  if (params.from) qs.set("from", params.from);
  if (params.to) qs.set("to", params.to);
  if (params.branchId) qs.set("branchId", params.branchId);
  if (params.limit != null) qs.set("limit", String(params.limit));
  return request<CustomerProductSegmentRow[]>(
    `/api/v1/sales/intelligence/customers-by-product?${qs}`,
  );
}

export type CustomerItemRhythmRow = {
  itemId: string;
  itemName: string;
  itemSku: string | null;
  purchaseCount: number;
  medianGapDays: number | null;
  lastPurchaseAt: string | null;
  daysSinceLast: number;
  dueish: boolean;
  summary: string;
};

export type CustomerItemRhythmResponse = {
  customerId: string;
  linkedSaleCount: number;
  rows: CustomerItemRhythmRow[];
};

export async function fetchCustomerItemRhythm(
  customerId: string,
  itemId?: string,
): Promise<CustomerItemRhythmResponse> {
  const qs = new URLSearchParams({ customerId });
  if (itemId?.trim()) qs.set("itemId", itemId.trim());
  return request<CustomerItemRhythmResponse>(
    `/api/v1/sales/intelligence/customer-item-rhythm?${qs}`,
  );
}

export type ItemMonthBucket = {
  year: number;
  month: number;
  label: string;
  qty: number | string;
  peak: boolean;
};

export type CompanionSkuRow = {
  itemId: string;
  itemName: string;
  itemSku: string | null;
  togetherCount: number;
};

export type ItemSeasonalityResponse = {
  itemId: string;
  itemName: string;
  itemSku: string | null;
  view: "rolling12" | "thisYear" | "lastYear" | string;
  months: ItemMonthBucket[];
  peakMonths: number[];
  peakLabel: string | null;
  linkedSaleCount: number;
  companions: CompanionSkuRow[];
};

export async function fetchItemSeasonality(
  itemId: string,
  opts?: { branchId?: string; view?: "rolling12" | "thisYear" | "lastYear" },
): Promise<ItemSeasonalityResponse> {
  const qs = new URLSearchParams({ itemId });
  if (opts?.branchId?.trim()) qs.set("branchId", opts.branchId.trim());
  if (opts?.view) qs.set("view", opts.view);
  return request<ItemSeasonalityResponse>(
    `/api/v1/sales/intelligence/item-seasonality?${qs}`,
  );
}

export type SimilarBuyersResponse = {
  itemId: string;
  matchBasis: "category" | "aisle" | "brand" | "none" | string;
  matchLabel: string | null;
  hint: string | null;
  rows: CustomerProductSegmentRow[];
};

export async function fetchSimilarBuyers(params: {
  itemId: string;
  from?: string;
  to?: string;
  branchId?: string;
  limit?: number;
}): Promise<SimilarBuyersResponse> {
  const qs = new URLSearchParams({ itemId: params.itemId });
  if (params.from) qs.set("from", params.from);
  if (params.to) qs.set("to", params.to);
  if (params.branchId) qs.set("branchId", params.branchId);
  if (params.limit != null) qs.set("limit", String(params.limit));
  return request<SimilarBuyersResponse>(
    `/api/v1/sales/intelligence/similar-buyers?${qs}`,
  );
}

export async function bulkSendCustomerSms(body: {
  customerIds: string[];
  body: string;
}): Promise<{
  sent: number;
  skipped: number;
  failures: Array<{ customerId: string; customerName: string; reason: string }>;
}> {
  return request("/api/v1/customers/bulk-message", {
    method: "POST",
    body,
  });
}

export type CustomerEmailRecipientMethod =
  | "specific"
  | "filtered"
  | "all_eligible";

export type CustomerEmailFilterCondition = {
  field: string;
  op: string;
  value?: string | null;
  valueTo?: string | null;
  days?: number | null;
  itemId?: string | null;
};

export type CustomerEmailAudienceFilter = {
  matchMode?: "ALL" | "ANY";
  conditions?: CustomerEmailFilterCondition[];
};

export type CustomerEmailAudienceRecipient = {
  customerId: string;
  name: string;
  email: string | null;
  phone: string | null;
  skipReason: string | null;
};

export type CustomerEmailAudiencePreview = {
  matched: number;
  automaticallyExcluded: number;
  finalRecipients: number;
  sample: CustomerEmailAudienceRecipient[];
  excludedSample: CustomerEmailAudienceRecipient[];
  smsCustomerIds?: string[];
};

export type CustomerEmailCampaignSummary = {
  id: string;
  name: string;
  subject: string;
  recipientMethod: CustomerEmailRecipientMethod | string;
  status: string;
  recipientsTargeted: number;
  recipientsSent: number;
  recipientsFailed: number;
  recipientsSkipped: number;
  createdAt: string;
  completedAt: string | null;
};

export type CustomerEmailCampaignDetail = CustomerEmailCampaignSummary & {
  bodyHtml: string;
  filter: CustomerEmailAudienceFilter | null;
  updatedAt: string;
  startedAt: string | null;
  recipients: Array<{
    id: string;
    customerId: string;
    email: string;
    customerName: string | null;
    status: string;
    skipReason: string | null;
    error: string | null;
    sentAt: string | null;
  }>;
};

export type CustomerEmailPreview = {
  subject: string;
  html: string;
  sampleCustomerId: string;
  sampleCustomerName: string;
  sampleEmail: string | null;
  unknownVariables: string[];
  matched: number;
  automaticallyExcluded: number;
  finalRecipients: number;
};

export async function previewCustomerEmailAudience(body: {
  recipientMethod: CustomerEmailRecipientMethod;
  customerIds?: string[];
  filter?: CustomerEmailAudienceFilter;
}): Promise<CustomerEmailAudiencePreview> {
  return request("/api/v1/customer-email-campaigns/audience-preview", {
    method: "POST",
    body,
  });
}

export async function previewCustomerEmail(body: {
  subject: string;
  bodyHtml: string;
  recipientMethod: CustomerEmailRecipientMethod;
  customerIds?: string[];
  filter?: CustomerEmailAudienceFilter;
  customerId?: string;
}): Promise<CustomerEmailPreview> {
  return request("/api/v1/customer-email-campaigns/preview", {
    method: "POST",
    body,
  });
}

export async function fetchCustomerEmailCampaigns(opts?: {
  page?: number;
  size?: number;
}): Promise<{
  content: CustomerEmailCampaignSummary[];
  totalElements: number;
}> {
  const params = new URLSearchParams({
    page: String(opts?.page ?? 0),
    size: String(opts?.size ?? 50),
  });
  return request(`/api/v1/customer-email-campaigns?${params}`);
}

export async function createCustomerEmailCampaign(body: {
  name: string;
  subject: string;
  bodyHtml: string;
  recipientMethod: CustomerEmailRecipientMethod;
  customerIds?: string[];
  filter?: CustomerEmailAudienceFilter;
}): Promise<CustomerEmailCampaignDetail> {
  return request("/api/v1/customer-email-campaigns", {
    method: "POST",
    body,
  });
}

export async function fetchCustomerEmailCampaign(
  id: string,
): Promise<CustomerEmailCampaignDetail> {
  return request(
    `/api/v1/customer-email-campaigns/${encodeURIComponent(id)}`,
  );
}

export async function updateCustomerEmailCampaign(
  id: string,
  body: {
    name?: string;
    subject?: string;
    bodyHtml?: string;
    recipientMethod?: CustomerEmailRecipientMethod;
    customerIds?: string[];
    filter?: CustomerEmailAudienceFilter;
  },
): Promise<CustomerEmailCampaignDetail> {
  return request(
    `/api/v1/customer-email-campaigns/${encodeURIComponent(id)}`,
    { method: "PUT", body },
  );
}

export async function sendCustomerEmailCampaign(
  id: string,
  body?: { confirmPhrase?: string },
): Promise<CustomerEmailCampaignDetail> {
  return request(
    `/api/v1/customer-email-campaigns/${encodeURIComponent(id)}/send`,
    { method: "POST", body: body ?? {} },
  );
}

export type CreditSaleReminderSettingsRecord = {
  enabled: boolean;
  paymentAccountUrl: string;
  suggestedPaymentAccountUrl: string;
  whatsappMetaPhoneNumberId: string | null;
  whatsappMetaDisplayNumber: string | null;
  whatsappMetaGraphVersion: string;
  smsProvider: string;
  smsAfricasTalkingUsername: string | null;
  smsSozuriProject: string | null;
  smsSozuriFrom: string | null;
  smsSozuriType: string | null;
  smsSozuriApiUrl: string | null;
  smsTextsmsPartnerId: string | null;
  smsTextsmsShortcode: string | null;
  smsTextsmsApiUrl: string | null;
  smsPingAfricaBaseUrl: string | null;
  smsPingAfricaSenderId: string | null;
  hasRapidApiKey: boolean;
  rapidApiHost: string;
  rapidApiLookupUrl: string;
  rapidApiPhoneField: string;
  rapidApiPhoneDigitsOnly: boolean;
  hasWhatsappMetaAccessToken: boolean;
  hasWhatsappMetaAppSecret: boolean;
  hasWhatsappMetaWebhookVerifyToken: boolean;
  hasSmsAfricasTalkingApiKey: boolean;
  hasSmsSozuriApiKey: boolean;
  hasSmsTextsmsApiKey: boolean;
  hasSmsPingAfricaApiKey: boolean;
  secretsReadable: boolean;
  secretsReadError: string | null;
  /** Default true: remote invoice STK success auto-pays. */
  remoteInvoiceStkAutoSettle?: boolean;
};

export type UpdateCreditSaleReminderSettingsPayload = {
  enabled: boolean;
  paymentAccountUrl: string;
  rapidApiKey?: string | null;
  rapidApiHost?: string | null;
  rapidApiLookupUrl?: string | null;
  rapidApiPhoneField?: string | null;
  rapidApiPhoneDigitsOnly?: boolean | null;
  whatsappMetaPhoneNumberId?: string | null;
  whatsappMetaDisplayNumber?: string | null;
  whatsappMetaAccessToken?: string | null;
  whatsappMetaGraphVersion?: string | null;
  whatsappMetaAppSecret?: string | null;
  whatsappMetaWebhookVerifyToken?: string | null;
  smsProvider?: string;
  smsAfricasTalkingUsername?: string | null;
  smsAfricasTalkingApiKey?: string | null;
  smsSozuriProject?: string | null;
  smsSozuriApiKey?: string | null;
  smsSozuriFrom?: string | null;
  smsSozuriType?: string | null;
  smsSozuriApiUrl?: string | null;
  smsTextsmsPartnerId?: string | null;
  smsTextsmsApiKey?: string | null;
  smsTextsmsShortcode?: string | null;
  smsTextsmsApiUrl?: string | null;
  smsPingAfricaApiKey?: string | null;
  smsPingAfricaBaseUrl?: string | null;
  smsPingAfricaSenderId?: string | null;
  remoteInvoiceStkAutoSettle?: boolean | null;
};

export async function fetchCreditSaleReminderSettings(): Promise<CreditSaleReminderSettingsRecord> {
  return request<CreditSaleReminderSettingsRecord>(
    "/api/v1/credits/sale-reminder-settings",
  );
}

export async function updateCreditSaleReminderSettings(
  body: UpdateCreditSaleReminderSettingsPayload,
): Promise<CreditSaleReminderSettingsRecord> {
  return request<CreditSaleReminderSettingsRecord>(
    "/api/v1/credits/sale-reminder-settings",
    { method: "PUT", body },
  );
}

export type CreditSaleReminderTestResult = {
  remindersEnabled: boolean;
  rapidApiConfigured: boolean;
  metaWhatsAppConfigured: boolean;
  smsConfigured: boolean;
  whatsAppLookupSkipped: boolean;
  onWhatsApp: boolean;
  lookupDetail: string;
  channel: string;
  outcome: string;
  detail: string;
  messagePreview: string;
};

export async function testCreditSaleReminderSend(
  phone: string,
): Promise<CreditSaleReminderTestResult> {
  return request<CreditSaleReminderTestResult>(
    "/api/v1/credits/sale-reminder-settings/test",
    { method: "POST", body: { phone } },
  );
}

export async function testWhatsAppMessage(
  phone: string,
  message?: string,
): Promise<CreditSaleReminderTestResult> {
  return request<CreditSaleReminderTestResult>(
    "/api/v1/credits/sale-reminder-settings/test-whatsapp",
    {
      method: "POST",
      body: { phone, message: message?.trim() || null },
    },
  );
}

export type WhatsAppTemplateStatus = {
  name: string;
  language: string | null;
  status: string | null;
  category: string | null;
  rejectedReason: string | null;
  qualityScore: string | null;
};

export type WhatsAppDiagnosticsResult = {
  metaWhatsAppConfigured: boolean;
  phoneNumberId: string | null;
  graphVersion: string | null;
  tokenSource: string | null;
  tokenFingerprint: string | null;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  qualityRating: string | null;
  messagingLimitTier: string | null;
  nameStatus: string | null;
  phoneError: string | null;
  wabaId: string | null;
  wabaError: string | null;
  templates: WhatsAppTemplateStatus[];
  templatesError: string | null;
  coldSendReady: boolean;
  findings: string[];
};

/** Reads template + account health from Meta to explain cold-send failures. */
export async function fetchWhatsAppDiagnostics(
  wabaId?: string,
): Promise<WhatsAppDiagnosticsResult> {
  const query = wabaId?.trim()
    ? `?wabaId=${encodeURIComponent(wabaId.trim())}`
    : "";
  return request<WhatsAppDiagnosticsResult>(
    `/api/v1/credits/sale-reminder-settings/whatsapp-diagnostics${query}`,
  );
}

export async function testSmsMessage(
  phone: string,
  message?: string,
): Promise<CreditSaleReminderTestResult> {
  return request<CreditSaleReminderTestResult>(
    "/api/v1/credits/sale-reminder-settings/test-sms",
    {
      method: "POST",
      body: { phone, message: message?.trim() || null },
    },
  );
}

// ─── Tenant WhatsApp ops alerts (owner phone) ─────────────────────────────

export type OpsAlertSettingsRecord = {
  enabled: boolean;
  phone: string | null;
  phoneMasked: string | null;
  phoneVerified: boolean;
  phoneVerifiedAt: string | null;
  alertWebOrder: boolean;
  alertShift: boolean;
  alertSupply: boolean;
  alertCreditPayment: boolean;
  alertRestockDigest: boolean;
  messagingReady: boolean;
};

export type UpdateOpsAlertSettingsPayload = {
  enabled: boolean;
  alertWebOrder: boolean;
  alertShift: boolean;
  alertSupply: boolean;
  alertCreditPayment: boolean;
  alertRestockDigest: boolean;
};

export async function fetchOpsAlertSettings(
  options?: { toast?: boolean },
): Promise<OpsAlertSettingsRecord> {
  return request<OpsAlertSettingsRecord>("/api/v1/ops-alerts/settings", {
    toast: options?.toast,
  });
}

export async function updateOpsAlertSettings(
  body: UpdateOpsAlertSettingsPayload,
): Promise<OpsAlertSettingsRecord> {
  return request<OpsAlertSettingsRecord>("/api/v1/ops-alerts/settings", {
    method: "PUT",
    body,
  });
}

export async function clearOpsAlertPhone(): Promise<OpsAlertSettingsRecord> {
  return request<OpsAlertSettingsRecord>("/api/v1/ops-alerts/settings/phone", {
    method: "DELETE",
  });
}

export type SendOpsAlertPhoneVerificationResult = {
  phone: string;
  expiresAt: string;
  channel: string;
  phoneMasked: string;
};

export async function sendOpsAlertPhoneVerification(
  phone: string,
): Promise<SendOpsAlertPhoneVerificationResult> {
  return request<SendOpsAlertPhoneVerificationResult>(
    "/api/v1/ops-alerts/phone-verifications",
    {
      method: "POST",
      body: { phone },
      // Inline UI shows the operator-facing error; avoid shopper OTP toast mask.
      toast: false,
    },
  );
}

export type VerifyOpsAlertPhoneResult = {
  phone: string;
  phoneMasked: string;
  phoneVerifiedAt: string;
};

export async function verifyOpsAlertPhone(
  phone: string,
  code: string,
): Promise<VerifyOpsAlertPhoneResult> {
  return request<VerifyOpsAlertPhoneResult>(
    "/api/v1/ops-alerts/phone-verifications/verify",
    {
      method: "POST",
      body: { phone, code },
      toast: false,
    },
  );
}

export type OpsAlertTestSendResult = {
  channel: string;
  outcome: string;
  detail: string;
  phoneMasked: string;
};

export async function testOpsAlertSend(opts?: {
  phone?: string;
  message?: string;
}): Promise<OpsAlertTestSendResult> {
  return request<OpsAlertTestSendResult>("/api/v1/ops-alerts/test", {
    method: "POST",
    body: {
      phone: opts?.phone?.trim() || null,
      message: opts?.message?.trim() || null,
    },
  });
}

export type OnboardingSequenceStatusRecord = {
  enrolled: boolean;
  muted: boolean;
};

export async function fetchOnboardingSequenceStatus(): Promise<OnboardingSequenceStatusRecord> {
  return request<OnboardingSequenceStatusRecord>("/api/v1/me/onboarding-sequence", {
    toast: false,
  });
}

export async function muteOnboardingSequenceTips(): Promise<OnboardingSequenceStatusRecord> {
  return request<OnboardingSequenceStatusRecord>("/api/v1/me/onboarding-sequence/mute", {
    method: "POST",
  });
}

export type SetupProgressSubMilestoneRecord = {
  key: string;
  label: string;
  points: number;
  completed: boolean;
};

export type SetupProgressStepRecord = {
  key: string;
  label: string;
  status: "completed" | "current" | "pending";
  required: boolean;
  earnedPoints: number;
  maxPoints: number;
  actionUrl: string | null;
  recommendedSubKey: string | null;
  subMilestones: SetupProgressSubMilestoneRecord[];
};

export type SetupProgressRecord = {
  visible: boolean;
  percentComplete: number;
  earnedPoints: number;
  maxPoints: number;
  shopReady: boolean;
  currentStepKey: string | null;
  snoozedUntil: string | null;
  steps: SetupProgressStepRecord[];
  reward: SetupProgressRewardRecord | null;
};

export type SetupProgressRewardRecord = {
  smsCredits: number;
  grantedAt: string | null;
  justGranted: boolean;
};

export async function fetchSetupProgress(): Promise<SetupProgressRecord> {
  return request<SetupProgressRecord>("/api/v1/me/setup-progress", {
    toast: false,
  });
}

export async function snoozeSetupProgress(hours = 24): Promise<SetupProgressRecord> {
  return request<SetupProgressRecord>("/api/v1/me/setup-progress/snooze", {
    method: "POST",
    body: { hours },
  });
}

export async function dismissSetupProgress(): Promise<SetupProgressRecord> {
  return request<SetupProgressRecord>("/api/v1/me/setup-progress/dismiss", {
    method: "POST",
  });
}

// ─── Phase 9 Sync Conflicts ─────────────────────────────────────────────

export type SyncConflictRecord = {
  id: string;
  entityType: string;
  entityId: string;
  localVersion: string | null;
  serverVersion: string | null;
  resolution: string;
  notes: string | null;
  localSnapshot: string | null;
  serverSnapshot: string | null;
  createdBy: string | null;
  createdAt: string | null;
  resolvedAt: string | null;
  resolvedBy: string | null;
};

export async function fetchSyncConflicts(): Promise<SyncConflictRecord[]> {
  const payload = await request<unknown>("/api/v1/admin/sync/conflicts");
  return extractPageContent<SyncConflictRecord>(payload);
}

export async function fetchSyncConflictCount(): Promise<number> {
  const payload = await request<{ pending: number }>(
    "/api/v1/admin/sync/conflicts/count",
  );
  return payload.pending ?? 0;
}

export async function resolveSyncConflictServerWins(
  conflictId: string,
): Promise<void> {
  await request(
    `/api/v1/admin/sync/conflicts/${encodeURIComponent(conflictId)}/resolve/server-wins`,
    { method: "POST" },
  );
}

export async function resolveSyncConflictLocalWins(
  conflictId: string,
  resolvedSnapshot: string,
): Promise<void> {
  await request(
    `/api/v1/admin/sync/conflicts/${encodeURIComponent(conflictId)}/resolve/local-wins`,
    { method: "POST", body: { resolvedSnapshot } },
  );
}

// ─── Payment Gateway Integration ──────────────────────────────────────

export type AvailableGatewayRecord = {
  gatewayType: string;
  displayName: string;
  description: string | null;
  logoUrl: string | null;
  sortOrder: number;
  configured: boolean;
  configId: string | null;
  status: string | null;
};

export type GatewayConfigRecord = {
  id: string;
  businessId: string;
  gatewayType: string;
  label: string;
  status: string;
  isDefault: boolean;
  lastTestedAt: string | null;
  createdAt: string;
  updatedAt: string;
  displayInstructionsJson?: string | null;
  /** For CUSTODY_MPESA: the platform rail that collects and settles (KOPOKOPO | DARAJA | OFF). */
  custodyProvider?: string | null;
  /** Last failed connection/rail test as JSON: { code, message, timestamp }. */
  testErrorJson?: string | null;
  /**
   * Daraja on the public shop: OFF, PENDING, APPROVED, or REJECTED.
   * The till does not use this — an active method is available there immediately.
   */
  storefrontApproval?: string | null;
};

export type TestConnectionResult = {
  success: boolean;
  newStatus: string;
  errorCode: string | null;
  errorMessage: string | null;
};

export type DisplayInstructionRecord = {
  configId: string;
  type: string | null;
  label: string | null;
  instructions: string | null;
  tillNumber: string | null;
  businessNumber: string | null;
  accountNumber: string | null;
  bankName: string | null;
  branchName: string | null;
  accountName: string | null;
  swiftCode: string | null;
};

export type CreateGatewayConfigPayload = {
  gatewayType: string;
  label: string;
  isDefault: boolean;
  credentialsJson?: string;
  displayInstructionsJson?: string;
};

/** Credential fields returned for gateway edit forms (includes decrypted secrets). */
export type GatewayCredentialSettingsRecord = {
  environment: string;
  tillNumber: string | null;
  webhookTillNumbers?: string | null;
  shortcode: string | null;
  shortcodeType: string | null;
  hasClientId: boolean;
  hasClientSecret: boolean;
  hasApiKey: boolean;
  hasSecretKey: boolean;
  hasPublicKey: boolean;
  hasConsumerKey: boolean;
  hasConsumerSecret: boolean;
  hasPasskey: boolean;
  clientId?: string | null;
  clientSecret?: string | null;
  apiKey?: string | null;
  secretKey?: string | null;
  publicKey?: string | null;
  consumerKey?: string | null;
  consumerSecret?: string | null;
  passkey?: string | null;
  credentialsReadable: boolean;
  readError: string | null;
};

// ── Tenant ──

export async function fetchAvailableGateways(): Promise<
  AvailableGatewayRecord[]
> {
  return request<AvailableGatewayRecord[]>(API_ROUTES.paymentGatewaysAvailable);
}

/** Whether till/paybill-only (Lipa Na M-Pesa, no keys) can be added right now, and on which rail. */
export type MpesaCustodyAvailabilityRecord = {
  available: boolean;
  provider: string;
  message: string | null;
};

export async function fetchMpesaCustodyAvailability(): Promise<MpesaCustodyAvailabilityRecord> {
  return shareInflight("payments/gateways:mpesa-custody", () =>
    request<MpesaCustodyAvailabilityRecord>(
      API_ROUTES.paymentGatewaysMpesaCustody,
    ),
  );
}

export type CustodyReceiveTestRequest = {
  type: "till" | "paybill";
  tillNumber?: string;
  businessNumber?: string;
  accountNumber?: string;
  label?: string;
  phoneNumber: string;
  amount?: number;
};

export type CustodyReceiveTestRecord = {
  accepted: boolean;
  configId: string;
  checkoutRequestId: string | null;
  message: string;
  amount: number | string;
  phoneNumber: string;
  destinationSummary: string;
};

/** Save till/paybill destination and send a receive-test STK (KES 1 unless an amount is given). */
export async function runCustodyReceiveTest(
  body: CustodyReceiveTestRequest,
): Promise<CustodyReceiveTestRecord> {
  return request<CustodyReceiveTestRecord>(
    `${API_ROUTES.paymentGateways}/custody/receive-test`,
    {
      method: "POST",
      body,
      timeoutMs: 70_000,
    },
  );
}

export async function fetchGatewayConfigs(): Promise<GatewayConfigRecord[]> {
  // Hub renders the M-Pesa card in more than one responsive slot.
  return shareInflight("payments/gateways:list", () =>
    request<GatewayConfigRecord[]>(API_ROUTES.paymentGateways),
  );
}

export async function fetchGatewayConfig(
  id: string,
): Promise<GatewayConfigRecord> {
  return request<GatewayConfigRecord>(
    `${API_ROUTES.paymentGateways}/${encodeURIComponent(id)}`,
  );
}

export async function fetchGatewayCredentialSettings(
  id: string,
): Promise<GatewayCredentialSettingsRecord> {
  return request<GatewayCredentialSettingsRecord>(
    `${API_ROUTES.paymentGateways}/${encodeURIComponent(id)}/credential-settings`,
  );
}

/** Admin-facing hosted-checkout attempt (Paystack) for one gateway config. */
export type GatewayCheckoutRecord = {
  id: string;
  gatewayType: string;
  reference: string;
  contextType: string;
  contextId: string | null;
  amount: number | null;
  currency: string | null;
  customerEmail: string | null;
  status: string;
  providerTransactionId: string | null;
  failureReason: string | null;
  createdAt: string;
  confirmedAt: string | null;
};

export async function fetchGatewayCheckouts(
  id: string,
  limit = 10,
): Promise<GatewayCheckoutRecord[]> {
  return request<GatewayCheckoutRecord[]>(
    `${API_ROUTES.paymentGateways}/${encodeURIComponent(id)}/checkouts?limit=${limit}`,
  );
}

export async function createGatewayConfig(
  body: CreateGatewayConfigPayload,
): Promise<GatewayConfigRecord> {
  return request<GatewayConfigRecord>(API_ROUTES.paymentGateways, {
    method: "POST",
    body,
  });
}

export async function updateGatewayConfig(
  id: string,
  body: CreateGatewayConfigPayload,
): Promise<GatewayConfigRecord> {
  return request<GatewayConfigRecord>(
    `${API_ROUTES.paymentGateways}/${encodeURIComponent(id)}`,
    { method: "PATCH", body },
  );
}

export async function deleteGatewayConfig(id: string): Promise<void> {
  await request(`${API_ROUTES.paymentGateways}/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function testGatewayConnection(
  id: string,
): Promise<TestConnectionResult> {
  return request<TestConnectionResult>(
    `${API_ROUTES.paymentGateways}/${encodeURIComponent(id)}/test`,
    { method: "POST" },
  );
}

export async function activateGateway(
  id: string,
): Promise<GatewayConfigRecord> {
  return request<GatewayConfigRecord>(
    `${API_ROUTES.paymentGateways}/${encodeURIComponent(id)}/activate`,
    { method: "POST" },
  );
}

export async function deactivateGateway(
  id: string,
): Promise<GatewayConfigRecord> {
  return request<GatewayConfigRecord>(
    `${API_ROUTES.paymentGateways}/${encodeURIComponent(id)}/deactivate`,
    { method: "POST" },
  );
}

/** Ask to show Daraja on the public shop, or pull it off. On waits for approval. */
export async function setGatewayStorefront(
  id: string,
  enabled: boolean,
): Promise<GatewayConfigRecord> {
  return request<GatewayConfigRecord>(
    `${API_ROUTES.paymentGateways}/${encodeURIComponent(id)}/storefront`,
    { method: "POST", body: { enabled } },
  );
}

export type WebhookSubscriptionItemRecord = {
  tillNumber: string;
  success: boolean;
  locationUrl: string | null;
  errorMessage: string | null;
};

export type SubscribeWebhookTillsResult = {
  webhookUrl: string;
  eventType: string;
  subscriptions: WebhookSubscriptionItemRecord[];
};

/** Register KopoKopo buygoods webhook subscriptions for the given tills. */
export async function subscribeGatewayWebhookTills(
  id: string,
  tillNumbers?: string[],
): Promise<SubscribeWebhookTillsResult> {
  return request<SubscribeWebhookTillsResult>(
    `${API_ROUTES.paymentGateways}/${encodeURIComponent(id)}/webhook-subscriptions`,
    {
      method: "POST",
      body: tillNumbers?.length ? { tillNumbers } : {},
    },
  );
}

export async function fetchDisplayInstructions(): Promise<
  DisplayInstructionRecord[]
> {
  return request<DisplayInstructionRecord[]>(
    API_ROUTES.paymentDisplayInstructions,
  );
}

// ── Kiosk Pay (platform custody) ───────────────────────────────────

export type KioskPayAccountRecord = {
  id: string | null;
  businessId: string;
  status: string;
  payoutPhone: string | null;
  availableBalance: number;
  pendingBalance: number;
  lifetimeIn: number;
  lifetimeOut: number;
  feePercent: number;
  platformFeePercent: number;
  storefrontEnabled: boolean;
  platformEnabled: boolean;
  minWithdrawAmount: number;
  dailyWithdrawLimit: number;
  updatedAt: string | null;
};

export type KioskPayLedgerEntryRecord = {
  id: string;
  entryType: string;
  direction: string;
  amount: number;
  currency: string;
  availableDelta: number;
  pendingDelta: number;
  balanceAfterAvailable: number;
  reference: string | null;
  contextType: string | null;
  contextId: string | null;
  note: string | null;
  createdAt: string;
};

export type KioskPayWithdrawalRecord = {
  businessId?: string;
  id: string;
  amount: number;
  currency: string;
  phoneNumber: string;
  status: string;
  failureReason: string | null;
  requestedAt: string;
  completedAt: string | null;
};

export type SubscriptionBillingStatusValue = "ACTIVE" | "GRACE" | "SUSPENDED";

export type SubscriptionPlanFitRecord = {
  productCount: number;
  userCount: number;
  productLimit: number | null;
  userLimit: number | null;
  dailyRevenueKes: number;
  dailyRevenueLimit: number | null;
  overProductLimit: boolean;
  overUserLimit: boolean;
  overDailyRevenueLimit: boolean;
  needsUpgrade: boolean;
  negotiable: boolean;
  talkToUs: boolean;
  recommendedTier: string | null;
  recommendedDisplayName: string | null;
  recommendedPriceKes: number | null;
  reasons: string[];
};

export type SubscriptionBillingStatusRecord = {
  status: SubscriptionBillingStatusValue;
  tier: string;
  tierDisplayName: string;
  amountDueKes: number;
  currency: string;
  currentPeriodEnd: string | null;
  graceStartedAt: string | null;
  graceEndsAt: string | null;
  daysSinceExpiry: number;
  daysRemainingInGrace: number;
  renewalUrl: string;
  billingEnabled: boolean;
  autoBlockEnabled: boolean;
  /** Effective access decision from the server's central policy. */
  accessBlocked: boolean;
  /** Latest renewal attempt status, or null when there has never been one. */
  lastRenewalStatus: string | null;
  lastRenewalAt: string | null;
  planFit?: SubscriptionPlanFitRecord | null;
};

export type SubscriptionPlanRecord = {
  tierCode: string;
  displayName: string;
  monthlyPriceKes: number;
  annualPriceKes?: number | null;
  graceDays: number;
  productLimit: number | null;
  cashierLimit: number | null;
  dailyRevenueLimitKes: number | null;
  active: boolean;
  sortOrder: number;
};

export async function fetchSubscriptionPlans(): Promise<SubscriptionPlanRecord[]> {
  const row = await request<{ plans: SubscriptionPlanRecord[] }>(
    API_ROUTES.subscriptionPlans,
  );
  return Array.isArray(row.plans) ? row.plans : [];
}

export async function fetchSubscriptionBillingStatus(): Promise<SubscriptionBillingStatusRecord> {
  return request<SubscriptionBillingStatusRecord>(
    API_ROUTES.subscriptionBillingStatus,
    { toast: false },
  );
}

export type SubscriptionRenewalQuoteRecord = {
  tier: string;
  tierDisplayName: string;
  periodMonths: number;
  amountKes: number;
  listPriceKes?: number | null;
  savingsKes?: number | null;
  currency: string;
  currentPeriodEnd: string | null;
  graceEndsAt: string | null;
};

export async function fetchSubscriptionRenewalQuote(
  periodMonths = 1,
  tier?: string,
): Promise<SubscriptionRenewalQuoteRecord> {
  const params = new URLSearchParams({ periodMonths: String(periodMonths) });
  if (tier?.trim()) {
    params.set("tier", tier.trim());
  }
  return request<SubscriptionRenewalQuoteRecord>(
    `${API_ROUTES.subscriptionRenewalQuote}?${params}`,
  );
}

export async function initiateSubscriptionRenewal(body: {
  phone: string;
  periodMonths?: number;
  tier?: string;
}): Promise<{
  orderId: string;
  status: string;
  amountKes: number;
  phoneNumber: string;
  message: string;
}> {
  return request(API_ROUTES.subscriptionRenew, {
    method: "POST",
    body,
  });
}

export async function fetchSubscriptionRenewalOrderStatus(orderId: string): Promise<{
  orderId: string;
  status: string;
  amountKes: number;
  mpesaReceipt: string | null;
  paidAt: string | null;
  needsRetry: boolean;
}> {
  return request(API_ROUTES.subscriptionRenewalOrder(orderId));
}

export async function fetchKioskPayAccount(): Promise<KioskPayAccountRecord> {
  // The desktop header, tablet header and more-sheet wallet each mount a chip;
  // one shared request serves all of the copies.
  return shareInflight("payments/kiosk-pay:account", () =>
    request<KioskPayAccountRecord>(API_ROUTES.paymentKioskPay),
  );
}

export async function updateKioskPayAccount(body: {
  activate?: boolean;
  payoutPhone?: string | null;
  storefrontEnabled?: boolean;
}): Promise<KioskPayAccountRecord> {
  return request<KioskPayAccountRecord>(API_ROUTES.paymentKioskPay, {
    method: "PATCH",
    body,
  });
}

export async function fetchKioskPayLedger(
  limit = 20,
): Promise<KioskPayLedgerEntryRecord[]> {
  return request<KioskPayLedgerEntryRecord[]>(
    `${API_ROUTES.paymentKioskPay}/ledger?limit=${limit}`,
  );
}

export async function fetchKioskPayWithdrawals(
  limit = 20,
): Promise<KioskPayWithdrawalRecord[]> {
  return request<KioskPayWithdrawalRecord[]>(
    `${API_ROUTES.paymentKioskPay}/withdrawals?limit=${limit}`,
  );
}

export async function requestKioskPayWithdraw(body: {
  amount: number;
  phoneNumber?: string;
  idempotencyKey?: string;
}): Promise<KioskPayWithdrawalRecord> {
  return request<KioskPayWithdrawalRecord>(
    `${API_ROUTES.paymentKioskPay}/withdrawals`,
    { method: "POST", body },
  );
}

// ── SMS credits & quotas ────────────────────────────────────────────────────

export type SmsCreditBalanceRecord = {
  available: number;
  includedRemaining: number;
  includedAllowance: number;
  purchasedBalance: number;
  cycleEndsAt: string | null;
  unitPriceKes: number;
  lowBalance: boolean;
  meteringEnabled: boolean;
  minPurchaseCredits: number;
  maxPurchaseCredits: number;
};

export type SmsCreditLedgerRow = {
  id: string;
  delta: number;
  balanceAfter: number;
  kind: string;
  reason: string | null;
  referenceId: string | null;
  createdAt: string;
  createdByUserId: string | null;
};

export type SmsCreditPurchaseRecord = {
  id: string;
  credits: number;
  amountKes: number;
  status: "PENDING" | "PAID" | "FAILED" | "EXPIRED";
  phoneNumber: string | null;
  message: string | null;
};

export type SmsCreditPurchaseStatusRecord = {
  id: string;
  status: "PENDING" | "PAID" | "FAILED" | "EXPIRED";
  amountKes: number;
  mpesaReceipt: string | null;
  paidAt: string | null;
  needsRetry: boolean;
};

export async function fetchSmsCreditBalance(): Promise<SmsCreditBalanceRecord> {
  // Several header chips (desktop, tablet, more sheet, depleted banners) can be
  // mounted at once; collapse their mount/visibility refreshes into one GET.
  return shareInflight("sms-credits/balance", () =>
    request<SmsCreditBalanceRecord>(API_ROUTES.smsCreditsBalance),
  );
}

export async function fetchSmsCreditLedger(
  limit = 50,
): Promise<SmsCreditLedgerRow[]> {
  const res = await request<{ rows: SmsCreditLedgerRow[] }>(
    `${API_ROUTES.smsCreditsLedger}?limit=${limit}`,
  );
  return res.rows ?? [];
}

export async function purchaseSmsCredits(body: {
  credits: number;
  phone?: string;
}): Promise<SmsCreditPurchaseRecord> {
  return request<SmsCreditPurchaseRecord>(API_ROUTES.smsCreditsPurchase, {
    method: "POST",
    body,
  });
}

export async function fetchSmsCreditPurchaseStatus(
  purchaseId: string,
): Promise<SmsCreditPurchaseStatusRecord> {
  return request<SmsCreditPurchaseStatusRecord>(
    API_ROUTES.smsCreditsPurchaseStatus(purchaseId),
  );
}

export type KioskPayPosAvailabilityRecord = {
  available: boolean;
  platformEnabled?: boolean;
  accountActive?: boolean;
  stkConfigured?: boolean;
  currency: string;
  reason?: string | null;
};

/** Cashier: whether to show the Kiosk Pay tender. */
export async function fetchKioskPayPosAvailability(): Promise<KioskPayPosAvailabilityRecord> {
  return shareInflight("payments/kiosk-pay/pos", () =>
    request<KioskPayPosAvailabilityRecord>(
      `${API_ROUTES.paymentKioskPay}/pos`,
      { toast: false },
    ),
  );
}

/** Cashier POS STK via platform Kiosk Pay (credits merchant wallet on confirm). */
export async function initiateKioskPayPosStkPush(
  body: { phoneNumber: string; amount: number | string; description?: string },
  idempotencyKey: string,
): Promise<PosStkPushResponseRecord> {
  return request<PosStkPushResponseRecord>(
    `${API_ROUTES.paymentKioskPay}/stk/push`,
    {
      method: "POST",
      body,
      idempotencyKey,
      timeoutMs: 70_000,
    },
  );
}

/** Merchant funds their own wallet by M-Pesa — float for selling airtime. */
export async function requestKioskPayTopUp(
  body: { amount: number; phoneNumber?: string },
  idempotencyKey: string,
): Promise<PosStkPushResponseRecord> {
  return request<PosStkPushResponseRecord>(
    `${API_ROUTES.paymentKioskPay}/top-ups`,
    {
      method: "POST",
      body,
      idempotencyKey,
      timeoutMs: 70_000,
    },
  );
}

// ── Airtime resale ──────────────────────────────────────────────────

export type AirtimeAvailabilityRecord = {
  available: boolean;
  platformEnabled: boolean;
  businessEnabled: boolean;
  credentialsConfigured: boolean;
  walletActive: boolean;
  walletBalance: number;
  minAmount: number;
  maxAmount: number;
  /** Lowest of the configured max, the wallet balance, and today's remaining limit. */
  maxSellableNow: number;
  commissionPercent: number;
  dailyLimit: number;
  dailyUsed: number;
  dailyRemaining: number;
  commissionEarnedToday: number;
  currency: string;
  quickAmounts: number[];
  reason: string | null;
};

export type AirtimeQuoteRecord = {
  sellable: boolean;
  phoneNumber: string | null;
  network: string | null;
  amount: number | null;
  cost: number | null;
  commission: number | null;
  walletBalanceAfter: number | null;
  currency: string;
  reason: string | null;
};

export type AirtimeOrderRecord = {
  id: string;
  businessId: string;
  channel: string;
  tender?: string | null;
  phoneNumber: string;
  payerPhone?: string | null;
  network: string | null;
  amount: number;
  cost: number;
  commission: number;
  currency: string;
  status: string;
  reference: string;
  providerTransactionId: string | null;
  providerStatus: string | null;
  receipt: string | null;
  failureReason: string | null;
  walletBalanceAfter: number | null;
  requestedAt: string;
  completedAt: string | null;
};

export type AirtimeStorefrontSummaryRecord = {
  currency: string;
  commissionPercent: number;
  successCount: number;
  successAmount: number;
  commissionEarned: number;
  todaySuccessCount: number;
  todaySuccessAmount: number;
  todayCommission: number;
  awaitingPaymentCount: number;
  inFlightCount: number;
  failedCount: number;
};

export type AirtimeSettingsRecord = {
  enabled: boolean;
  posEnabled: boolean;
  storefrontEnabled: boolean;
  maxSingleAmount: number | null;
  platformEnabled: boolean;
  platformPosEnabled: boolean;
  platformStorefrontEnabled: boolean;
  platformCredentialsConfigured: boolean;
  commissionPercent: number;
  minAmount: number;
  maxAmount: number;
  dailyLimit: number;
  currency: string;
  walletActive: boolean;
  walletBalance: number;
  blockedReason: string | null;
  /** True after the one-time Airtime Float starter was credited. */
  starterSeedGranted?: boolean;
  /** Face value of the starter seed (KES 10). */
  starterSeedAmount?: number;
};

/** Cashier: whether to offer the Airtime action, and within what bounds. */
export async function fetchAirtimeAvailability(
  storefront = false,
): Promise<AirtimeAvailabilityRecord> {
  return shareInflight(`airtime/availability:${storefront}`, () =>
    request<AirtimeAvailabilityRecord>(
      `${API_ROUTES.airtime}/availability?storefront=${storefront}`,
      { toast: false },
    ),
  );
}

export async function fetchAirtimeQuote(
  phoneNumber: string,
  amount: number,
): Promise<AirtimeQuoteRecord> {
  const params = new URLSearchParams({
    phoneNumber,
    amount: String(amount),
  });
  return request<AirtimeQuoteRecord>(
    `${API_ROUTES.airtime}/quote?${params}`,
    { toast: false },
  );
}

export async function sellAirtime(
  body: {
    phoneNumber: string;
    amount: number;
    channel?: string;
    tender?: "CASH" | "MPESA" | "TAB";
    payerPhone?: string;
    customerId?: string;
    saleId?: string;
  },
  idempotencyKey: string,
): Promise<AirtimeOrderRecord> {
  return request<AirtimeOrderRecord>(`${API_ROUTES.airtime}/orders`, {
    method: "POST",
    body,
    idempotencyKey,
    timeoutMs: 60_000,
  });
}

export async function fetchAirtimeOrders(
  limit = 20,
  channel?: string,
): Promise<AirtimeOrderRecord[]> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (channel?.trim()) params.set("channel", channel.trim());
  return shareInflight(`airtime/orders:${limit}:${channel?.trim() ?? ""}`, () =>
    request<AirtimeOrderRecord[]>(`${API_ROUTES.airtime}/orders?${params}`),
  );
}

export async function fetchAirtimeStorefrontSummary(): Promise<AirtimeStorefrontSummaryRecord> {
  return request<AirtimeStorefrontSummaryRecord>(
    `${API_ROUTES.airtime}/storefront/summary`,
  );
}

export async function fetchAirtimeOrder(
  orderId: string,
): Promise<AirtimeOrderRecord> {
  return request<AirtimeOrderRecord>(
    `${API_ROUTES.airtime}/orders/${encodeURIComponent(orderId)}`,
    { toast: false },
  );
}

export async function fetchAirtimeSettings(): Promise<AirtimeSettingsRecord> {
  return shareInflight("airtime/settings", () =>
    request<AirtimeSettingsRecord>(`${API_ROUTES.airtime}/settings`),
  );
}

export async function updateAirtimeSettings(body: {
  enabled?: boolean;
  posEnabled?: boolean;
  storefrontEnabled?: boolean;
  maxSingleAmount?: number | null;
}): Promise<AirtimeSettingsRecord> {
  return request<AirtimeSettingsRecord>(`${API_ROUTES.airtime}/settings`, {
    method: "PATCH",
    body,
  });
}

export type {
  ContactMessageDetail,
  ContactMessageListItem,
  ContactMessageReply,
  ContactReplyChannel,
} from "@/lib/contact-messages";

export async function fetchContactMessageUnreadCount(): Promise<number> {
  const payload = await request<{ count?: number }>(
    "/api/v1/contact-messages/unread-count",
  );
  return typeof payload?.count === "number" ? payload.count : 0;
}

export async function fetchContactMessages(opts?: {
  status?: "UNREAD" | "READ";
  page?: number;
  size?: number;
}): Promise<{
  content: import("@/lib/contact-messages").ContactMessageListItem[];
  totalElements: number;
}> {
  const params = new URLSearchParams({
    page: String(opts?.page ?? 0),
    size: String(opts?.size ?? 50),
  });
  if (opts?.status) params.set("status", opts.status);
  const payload = await request<unknown>(`/api/v1/contact-messages?${params}`);
  const content =
    extractPageContent<import("@/lib/contact-messages").ContactMessageListItem>(
      payload,
    );
  const meta = extractSpringPageMeta(payload);
  return {
    content,
    totalElements: meta?.totalElements ?? content.length,
  };
}

export async function fetchContactMessage(
  id: string,
): Promise<import("@/lib/contact-messages").ContactMessageDetail> {
  return request(`/api/v1/contact-messages/${encodeURIComponent(id)}`);
}

export async function replyToContactMessage(
  id: string,
  body: {
    channel: import("@/lib/contact-messages").ContactReplyChannel;
    body: string;
  },
): Promise<import("@/lib/contact-messages").ContactMessageReply> {
  return request(`/api/v1/contact-messages/${encodeURIComponent(id)}/replies`, {
    method: "POST",
    body,
  });
}

// ─── Staff profiles + monthly payroll ───────────────────────────────────────

/** How the join month is paid once salaries unlock on the 25th. */
export type JoinPayMode = "full" | "half" | "prorate" | "deferred";

export type StaffProfilePublicFields = {
  displayName: string | null;
  title: string | null;
  photoUrl: string | null;
  startDate: string | null;
  employmentStatus: string;
  includeInPayroll: boolean;
  /** When false, mid-month joins get full monthly pay. Default true. Legacy. */
  prorateJoinMonth?: boolean;
  /** full | half | prorate | deferred — how the join month is paid after unlock on the 25th. */
  joinPayMode: JoinPayMode;
};

export type StaffProfilePrivateFields = {
  phone: string | null;
  address: string | null;
  nationalId: string | null;
  employeeCode: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  bankDetails: Record<string, unknown> | null;
  notes: string | null;
};

export type StaffProfileRecord = {
  id: string | null;
  /** Null for staff who have no login (for example a barber); address those by `id`. */
  userId: string | null;
  branchId: string | null;
  branchName: string | null;
  loginName: string | null;
  roleName: string | null;
  publicFields: StaffProfilePublicFields;
  privateFields: StaffProfilePrivateFields | null;
  createdAt: string | null;
  updatedAt: string | null;
};

export type SalaryRecord = {
  id: string;
  staffProfileId: string;
  userId: string;
  amount: number;
  effectiveFrom: string;
  createdBy: string;
  createdAt: string;
};

export type SalaryAdvanceRecord = {
  id: string;
  staffProfileId: string;
  userId: string;
  amount: number;
  amountRepaid: number;
  balanceOutstanding: number;
  advancedOn: string;
  note: string | null;
  status: string;
  repaidInPayslipId: string | null;
  repaymentMode: string;
  repaymentValue: number | null;
  scheduledDeductionThisRun: number;
  createdAt: string;
};

export type PayslipRecord = {
  id: string;
  /** Human-friendly reference, e.g. PAL-2026-09-0042 (null for pre-numbering payslips). */
  payslipNumber: string | null;
  staffProfileId: string;
  userId: string;
  displayName: string;
  periodYear: number;
  periodMonth: number;
  baseSalary: number;
  advancesDeducted: number;
  otherDeductions: number;
  payeDeducted: number;
  nssfDeducted: number;
  shifDeducted: number;
  housingLevyDeducted: number;
  netPaid: number;
  paidAt: string;
  note: string | null;
  expenseId: string | null;
  paymentMethod: string | null;
};

export type PayrollArrearPeriod = {
  year: number;
  month: number;
  baseSalary: number;
  statutoryTotal: number;
  payeSuggested: number;
  nssfSuggested: number;
  shifSuggested: number;
  housingLevySuggested: number;
  netBeforeAdvances: number;
  payableDays?: number;
  daysInMonth?: number;
};

export type PayrollRunRow = {
  userId: string;
  staffProfileId: string;
  displayName: string;
  title: string | null;
  employmentStatus: string;
  branchName: string | null;
  branchId: string | null;
  /** Payable base for the period (prorated when mid-month join). */
  baseSalary: number;
  /** Full contractual monthly amount before proration. */
  monthlySalary: number;
  /** payableDays/daysInMonth when prorated; 0.5 when half; null when full or locked. */
  prorationFactor: number | null;
  /** full | half | prorate | deferred */
  joinPayMode: JoinPayMode;
  /** True once the labeled month reaches its scheduled pay day (25th). */
  salaryReleased: boolean;
  /** Employment start / join date, if set (YYYY-MM-DD). */
  startDate: string | null;
  /** Effective-from of the salary row used for monthlySalary, if any (YYYY-MM-DD). */
  salaryEffectiveFrom: string | null;
  arrearsBaseTotal: number;
  arrearPeriods: PayrollArrearPeriod[];
  advancesOutstanding: number;
  statutoryTotal: number;
  payeSuggested: number;
  nssfSuggested: number;
  shifSuggested: number;
  housingLevySuggested: number;
  arrearsStatutoryTotal: number;
  advancesScheduledThisRun: number;
  suggestedNet: number;
  alreadyPaid: boolean;
  payslipId: string | null;
  paidAt: string | null;
  /** Local 07… M-Pesa number used for the payment schedule. */
  phone?: string | null;
  /** Finance expense linked to this period's payslip, when already paid. */
  expenseId?: string | null;
  paymentMethod?: string | null;
};

export type PayrollSummaryIssueSeverity = "blocker" | "warning" | "info";

export type PayrollSummaryStaffRef = {
  userId: string | null;
  displayName: string;
};

export type PayrollSummaryIssue = {
  code: string;
  label: string;
  detail: string;
  severity: PayrollSummaryIssueSeverity;
  count: number;
  staff: PayrollSummaryStaffRef[];
};

export type PayrollSummaryBranch = {
  branchId: string | null;
  branchName: string;
  headcount: number;
  paidCount: number;
  pendingCount: number;
  gross: number;
  netPayable: number;
};

export type PayrollSummary = {
  year: number;
  month: number;
  salaryReleased: boolean;
  unlockDate: string;
  headcount: number;
  paidCount: number;
  pendingCount: number;
  onLeaveCount: number;
  missingSalaryCount: number;
  currentGross: number;
  arrearsGross: number;
  gross: number;
  statutory: number;
  advancesScheduled: number;
  netPayable: number;
  paidNet: number;
  cashRequired: number;
  previous: {
    year: number;
    month: number;
    gross: number;
    paidNet: number;
    headcount: number;
    grossDeltaPct: number | null;
  };
  finance: {
    postedCount: number;
    unpostedCount: number;
    postedAmount: number;
    unpostedNet: number;
  };
  issues: PayrollSummaryIssue[];
  branches: PayrollSummaryBranch[];
};

export type PayrollCalendarStatus =
  | "future"
  | "empty"
  | "missing_salary"
  | "pending"
  | "paid";

export type PayrollCalendarMonth = {
  month: number;
  status: PayrollCalendarStatus;
  headcount: number;
  paidCount: number;
  pendingCount: number;
  missingSalaryCount: number;
  onLeaveCount: number;
  totalNetPaid: number;
};

export type PayrollCalendar = {
  year: number;
  months: PayrollCalendarMonth[];
};

export type StaffPaySelfAdvance = {
  id: string;
  amount: number;
  amountRepaid: number;
  balanceOutstanding: number;
  advancedOn: string;
  status: string;
  note: string | null;
  repaymentMode: string;
  repaymentValue: number | null;
};

export type StaffPaySelfPayslip = {
  id: string;
  payslipNumber: string | null;
  periodYear: number;
  periodMonth: number;
  baseSalary: number;
  advancesDeducted: number;
  otherDeductions: number;
  payeDeducted: number;
  nssfDeducted: number;
  shifDeducted: number;
  housingLevyDeducted: number;
  netPaid: number;
  paidAt: string;
  note: string | null;
  paymentMethod: string | null;
};

export type StaffPaySelfPortal = {
  displayName: string;
  title: string | null;
  employmentStatus: string;
  startDate: string | null;
  phone: string | null;
  shopName: string;
  currentSalary: number;
  advancesOutstanding: number;
  advances: StaffPaySelfAdvance[];
  payslips: StaffPaySelfPayslip[];
  sharePath: string | null;
  /** Own-data fields for the printable payslip — account arrives masked. */
  employeeCode: string | null;
  bankName: string | null;
  bankAccountMasked: string | null;
};

export type PayrollAdvanceLedgerRow = {
  id: string;
  staffProfileId: string;
  userId: string;
  displayName: string;
  branchName: string | null;
  amount: number;
  amountRepaid: number;
  balanceOutstanding: number;
  advancedOn: string;
  note: string | null;
  status: string;
  repaidInPayslipId: string | null;
  repaymentMode: string;
  repaymentValue: number | null;
  createdAt: string;
};

export type PayAllRunResult = {
  paidCount: number;
  skippedCount: number;
  failures: Array<{
    userId: string;
    displayName: string;
    reason: string;
  }>;
};

export type UpdateStaffProfilePayload = {
  /** Can be chosen for a service at the till and booked (service shops). */
  bookable?: boolean;
  displayName?: string | null;
  title?: string | null;
  photoUrl?: string | null;
  startDate?: string | null;
  employmentStatus?: string;
  includeInPayroll?: boolean;
  prorateJoinMonth?: boolean;
  joinPayMode?: JoinPayMode;
  phone?: string | null;
  address?: string | null;
  nationalId?: string | null;
  employeeCode?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  bankDetails?: Record<string, unknown> | null;
  notes?: string | null;
};

export async function fetchStaffProfiles(): Promise<StaffProfileRecord[]> {
  return request<StaffProfileRecord[]>(`${API_ROUTES.staff}/profiles`);
}

export async function fetchStaffProfile(
  userId: string,
): Promise<StaffProfileRecord> {
  return request<StaffProfileRecord>(
    `${API_ROUTES.staff}/${encodeURIComponent(userId)}/profile`,
  );
}

export async function updateStaffProfile(
  userId: string,
  body: UpdateStaffProfilePayload,
): Promise<StaffProfileRecord> {
  return request<StaffProfileRecord>(
    `${API_ROUTES.staff}/${encodeURIComponent(userId)}/profile`,
    { method: "PATCH", body },
  );
}

export async function fetchStaffSalaries(
  userId: string,
): Promise<SalaryRecord[]> {
  return request<SalaryRecord[]>(
    `${API_ROUTES.staff}/${encodeURIComponent(userId)}/salaries`,
  );
}

export async function createStaffSalary(
  userId: string,
  body: { amount: number; effectiveFrom: string },
): Promise<SalaryRecord> {
  return request<SalaryRecord>(
    `${API_ROUTES.staff}/${encodeURIComponent(userId)}/salaries`,
    { method: "POST", body },
  );
}

export async function fetchStaffAdvances(
  userId: string,
): Promise<SalaryAdvanceRecord[]> {
  return request<SalaryAdvanceRecord[]>(
    `${API_ROUTES.staff}/${encodeURIComponent(userId)}/advances`,
  );
}

export async function createStaffAdvance(
  userId: string,
  body: {
    amount: number;
    advancedOn: string;
    note?: string;
    amountRepaid?: number;
    repaymentMode?: string;
    repaymentValue?: number;
  },
): Promise<SalaryAdvanceRecord> {
  return request<SalaryAdvanceRecord>(
    `${API_ROUTES.staff}/${encodeURIComponent(userId)}/advances`,
    { method: "POST", body },
  );
}

export async function patchStaffAdvance(
  userId: string,
  advanceId: string,
  body: {
    repaymentMode?: string;
    repaymentValue?: number;
    note?: string;
  },
): Promise<SalaryAdvanceRecord> {
  return request<SalaryAdvanceRecord>(
    `${API_ROUTES.staff}/${encodeURIComponent(userId)}/advances/${encodeURIComponent(advanceId)}`,
    { method: "PATCH", body },
  );
}

export async function fetchStaffPayslips(
  userId: string,
): Promise<PayslipRecord[]> {
  return request<PayslipRecord[]>(
    `${API_ROUTES.staff}/${encodeURIComponent(userId)}/payslips`,
  );
}

export async function fetchPayrollRun(
  year: number,
  month: number,
  options?: { branchId?: string; statutory?: boolean },
): Promise<PayrollRunRow[]> {
  const params = new URLSearchParams({
    year: String(year),
    month: String(month),
  });
  if (options?.branchId) params.set("branchId", options.branchId);
  if (options?.statutory) params.set("statutory", "true");
  return request<PayrollRunRow[]>(`${API_ROUTES.payroll}/runs?${params}`);
}

export async function fetchPayrollSummary(
  year: number,
  month: number,
  options?: { branchId?: string; statutory?: boolean },
): Promise<PayrollSummary> {
  const params = new URLSearchParams({
    year: String(year),
    month: String(month),
  });
  if (options?.branchId) params.set("branchId", options.branchId);
  if (options?.statutory) params.set("statutory", "true");
  return request<PayrollSummary>(`${API_ROUTES.payroll}/summary?${params}`);
}

export async function payStaffPayroll(
  userId: string,
  body: {
    year: number;
    month: number;
    otherDeductions?: number;
    note?: string;
    applyStatutory?: boolean;
    postExpense?: boolean;
    paymentMethod?: string;
    branchId?: string;
    advancesToDeduct?: number;
    includeArrears?: boolean;
    /** One-off: pay full monthly amount even if join-month proration would apply. */
    skipProration?: boolean;
  },
): Promise<PayslipRecord> {
  return request<PayslipRecord>(
    `${API_ROUTES.payroll}/runs/${encodeURIComponent(userId)}/pay`,
    { method: "POST", body },
  );
}

export async function payAllStaffPayroll(
  body: {
    year: number;
    month: number;
    applyStatutory?: boolean;
    postExpense?: boolean;
    paymentMethod?: string;
    branchId?: string;
  },
): Promise<PayAllRunResult> {
  return request<PayAllRunResult>(`${API_ROUTES.payroll}/runs/pay-all`, {
    method: "POST",
    body,
  });
}

export async function fetchPayrollAdvances(
  status?: "outstanding" | "repaid",
): Promise<PayrollAdvanceLedgerRow[]> {
  const params = status ? new URLSearchParams({ status }) : "";
  const suffix = params ? `?${params}` : "";
  return request<PayrollAdvanceLedgerRow[]>(
    `${API_ROUTES.payroll}/advances${suffix}`,
  );
}

export async function fetchPayrollPeriodPayslips(
  year: number,
  month: number,
): Promise<PayslipRecord[]> {
  const params = new URLSearchParams({
    year: String(year),
    month: String(month),
  });
  return request<PayslipRecord[]>(`${API_ROUTES.payroll}/payslips?${params}`);
}

export async function fetchPayrollCalendar(
  year: number,
  options?: { branchId?: string },
): Promise<PayrollCalendar> {
  const params = new URLSearchParams({ year: String(year) });
  if (options?.branchId) params.set("branchId", options.branchId);
  return request<PayrollCalendar>(`${API_ROUTES.payroll}/calendar?${params}`);
}

export type PayrollAutomationSettings = {
  enabled: boolean;
  automationMode: "auto_pay" | "remind";
  payDayOfMonth: number;
  autoPayTimes: string[];
  applyStatutory: boolean;
  postExpense: boolean;
  paymentMethod: string;
  branchId: string | null;
  autoPayLastRunSlot: string | null;
};

export async function fetchPayrollAutomation(): Promise<PayrollAutomationSettings> {
  // The theatre mounts the automation panel in the desktop dossier and again in
  // the mobile run block; both mount on first paint.
  return shareInflight("payroll/automation", () =>
    request<PayrollAutomationSettings>(`${API_ROUTES.payroll}/automation`),
  );
}

export async function updatePayrollAutomation(
  body: Partial<{
    enabled: boolean;
    automationMode: "auto_pay" | "remind";
    payDayOfMonth: number;
    autoPayTimes: string[];
    applyStatutory: boolean;
    postExpense: boolean;
    paymentMethod: string;
    branchId: string | null;
  }>,
): Promise<PayrollAutomationSettings> {
  return request<PayrollAutomationSettings>(`${API_ROUTES.payroll}/automation`, {
    method: "PUT",
    body,
  });
}

export type StaffSmsTemplate = {
  key: string;
  label: string;
  description: string;
  defaultBody: string;
  placeholders: string[];
};

export async function fetchStaffSmsTemplates(): Promise<StaffSmsTemplate[]> {
  return request<StaffSmsTemplate[]>(`${API_ROUTES.payroll}/staff-messages/templates`);
}

export async function previewStaffSms(
  userId: string,
  body: { templateKey: string; bodyOverride?: string },
): Promise<{
  templateKey: string;
  renderedBody: string;
  phone: string;
  phoneAvailable: boolean;
  staffName: string;
}> {
  return request(
    `${API_ROUTES.payroll}/staff-messages/${encodeURIComponent(userId)}/preview`,
    { method: "POST", body },
  );
}

export async function sendStaffSms(
  userId: string,
  body: { templateKey: string; bodyOverride?: string },
): Promise<{
  sent: boolean;
  phone: string;
  renderedBody: string;
  providerStatus: string;
  staffName: string;
}> {
  return request(
    `${API_ROUTES.payroll}/staff-messages/${encodeURIComponent(userId)}/send`,
    { method: "POST", body },
  );
}

export async function bulkSendStaffSms(body: {
  userIds: string[];
  templateKey: string;
  bodyOverride?: string;
}): Promise<{
  sent: number;
  skipped: number;
  failures: Array<{ userId: string; displayName: string; reason: string }>;
}> {
  return request(`${API_ROUTES.payroll}/staff-messages/bulk-send`, {
    method: "POST",
    body,
  });
}

export async function fetchStaffPaySelf(): Promise<StaffPaySelfPortal> {
  return request<StaffPaySelfPortal>(`${API_ROUTES.payroll}/me`);
}

// ---------------------------------------------------------------- nightly restock digest

export type RestockSuggestionStatus =
  | "pending"
  | "accepted"
  | "snoozed"
  | "dismissed";

export type RestockSuggestionRecord = {
  id: string;
  runId: string;
  itemId: string;
  itemName: string;
  variantName: string | null;
  itemSku: string | null;
  thumbnailUrl?: string | null;
  itemTypeId: string | null;
  itemTypeName: string | null;
  aisleId: string | null;
  aisleCode: string | null;
  aisleName: string | null;
  supplierId: string | null;
  supplierName: string | null;
  target: "po" | "pad";
  onHand: number | string;
  inbound: number | string;
  reorderLevel: number | string | null;
  par: number | string;
  suggestedQty: number | string;
  acceptedQty: number | string | null;
  unitCost: number | string | null;
  packSize: number | string | null;
  leadTimeDays: number | null;
  reasonCode: string;
  evidence: string;
  confidence: "high" | "medium" | "low";
  status: RestockSuggestionStatus;
  snoozeUntil: string | null;
  purchaseOrderId: string | null;
  orderPadItemId: string | null;
  createdAt: string;
  identifiedDueQty?: number | string | null;
  identifiedExplain?: string | null;
};

export type RestockRunStatus =
  | "generated"
  | "notified"
  | "partially_accepted"
  | "accepted"
  | "expired";

export type RestockRunRecord = {
  id: string;
  businessId: string;
  branchId: string;
  branchName: string;
  runDate: string;
  generatedAt: string;
  status: RestockRunStatus;
  lineCount: number;
  poLineCount: number;
  padLineCount: number;
  estTotal: number | string;
  currency: string;
  trigger: string;
  errorNote: string | null;
  suggestions: RestockSuggestionRecord[];
};

export type RestockCreatedPoRecord = {
  purchaseOrderId: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  lineCount: number;
};

export type RestockSkippedLineRecord = {
  suggestionId: string;
  itemId: string;
  itemName: string;
  reason: string;
};

export type RestockAcceptResponse = {
  run: RestockRunRecord;
  purchaseOrders: RestockCreatedPoRecord[];
  padLinesCreated: number;
  skippedLines: RestockSkippedLineRecord[];
};

export type RestockAcceptPayload = {
  lineIds?: string[];
  qtyOverrides?: Record<string, number | string>;
  mode?: "po" | "pad" | "all";
};

export async function fetchRestockRun(
  runId: string,
): Promise<RestockRunRecord> {
  return request<RestockRunRecord>(
    `/api/v1/inventory/restock/runs/${encodeURIComponent(runId)}`,
  );
}

export async function fetchRestockRunGroupPdf(
  runId: string,
  opts?: {
    departmentId?: string | null;
    supplierId?: string | null;
    aisleId?: string | null;
    pad?: boolean;
  },
): Promise<Blob> {
  const params = new URLSearchParams();
  if (opts?.departmentId?.trim()) params.set("departmentId", opts.departmentId.trim());
  if (opts?.supplierId?.trim()) params.set("supplierId", opts.supplierId.trim());
  if (opts?.aisleId?.trim()) params.set("aisleId", opts.aisleId.trim());
  if (opts?.pad) params.set("pad", "true");
  const suffix = params.toString();
  return requestBinary(
    `/api/v1/inventory/restock/runs/${encodeURIComponent(runId.trim())}/pdf${suffix ? `?${suffix}` : ""}`,
  );
}

export type RestockPrepItemRecord = {
  itemId: string;
  itemName: string;
  variantName: string | null;
  itemSku: string | null;
  itemTypeId: string | null;
  itemTypeName: string | null;
  aisleId: string | null;
  aisleCode: string | null;
  aisleName: string | null;
  target: "po" | "pad";
  onHand: number | string;
  par: number | string;
  suggestedQty: number | string;
  reasonCode: string;
  evidence: string;
  confidence: "high" | "medium" | "low";
  identifiedDueQty?: number | string | null;
  identifiedExplain?: string | null;
};

export type RestockPrepRecord = {
  runId: string;
  branchName: string;
  runDate: string;
  status: RestockRunStatus;
  lineCount: number;
  estTotal: number | string;
  currency: string;
  items: RestockPrepItemRecord[];
};

export async function fetchRestockPrep(runId: string): Promise<RestockPrepRecord> {
  return request<RestockPrepRecord>(
    `/api/v1/inventory/restock/runs/${encodeURIComponent(runId)}/prep`,
  );
}

export type RestockActiveRunRecord = {
  runId: string | null;
  runDate: string | null;
  status: RestockRunStatus | null;
  lineCount: number;
};

export async function fetchRestockActiveRun(
  branchId: string,
): Promise<RestockActiveRunRecord> {
  const params = new URLSearchParams({ branchId: branchId.trim() });
  return request<RestockActiveRunRecord>(
    `/api/v1/inventory/restock/runs/active?${params}`,
  );
}

/**
 * Latest nightly run for a branch, including one already fully accepted.
 * A 404 is expected before a shop has ever had a run; pass `toast: false` so
 * the caller can turn that into a calm empty state.
 */
export async function fetchRestockLatestRun(
  branchId: string,
): Promise<RestockRunRecord> {
  const params = new URLSearchParams({ branchId: branchId.trim() });
  return request<RestockRunRecord>(
    `/api/v1/inventory/restock/runs/latest?${params}`,
    { toast: false },
  );
}

/**
 * Build today's restock list for a branch. The backend returns the existing
 * run when one has already been generated for the date, so this is safe after
 * a refresh or a double tap. Needs purchasing.path_a.write.
 */
export async function postRestockGenerateRun(
  branchId: string,
  runDate?: string,
): Promise<RestockRunRecord> {
  const params = new URLSearchParams({ branchId: branchId.trim() });
  if (runDate?.trim()) params.set("runDate", runDate.trim());
  return request<RestockRunRecord>(
    `/api/v1/inventory/restock/runs/generate?${params}`,
    { method: "POST" },
  );
}

export async function postRestockRunAccept(
  runId: string,
  body: RestockAcceptPayload,
): Promise<RestockAcceptResponse> {
  return request<RestockAcceptResponse>(
    `/api/v1/inventory/restock/runs/${encodeURIComponent(runId)}/accept`,
    { method: "POST", body },
  );
}

export async function postRestockSuggestionDismiss(
  suggestionId: string,
): Promise<RestockRunRecord> {
  return request<RestockRunRecord>(
    `/api/v1/inventory/restock/suggestions/${encodeURIComponent(suggestionId)}/dismiss`,
    { method: "POST" },
  );
}

export async function postRestockSuggestionSnooze(
  suggestionId: string,
  days: number,
): Promise<RestockRunRecord> {
  return request<RestockRunRecord>(
    `/api/v1/inventory/restock/suggestions/${encodeURIComponent(suggestionId)}/snooze`,
    { method: "POST", body: { days } },
  );
}

/** The shop picked "Supplier" at sign-up: the platform makes its marketplace page and marks the shop. */
export async function becomeSupplier(): Promise<{ supplier: boolean; marketplaceSupplierId: string }> {
  return request<{ supplier: boolean; marketplaceSupplierId: string }>("/api/v1/supplier-signup", {
    method: "POST",
  });
}

/** A supplier shop's marketplace page, managed from inside the shop. */
export type ShopSupplierPage = {
  profile: {
    marketplaceSupplierId: string;
    name: string;
    username: string | null;
    description: string | null;
    contactEmail: string | null;
    contactPhone: string | null;
    altContactPhone: string | null;
    contactLocation: string | null;
    status: string;
    deliveryRegions: string[];
    categoryTags: string[];
    publicHubPath: string | null;
  };
  listed: boolean;
  hidePrices: boolean;
  hideContacts: boolean;
};

export async function fetchShopSupplierPage(): Promise<ShopSupplierPage> {
  return request<ShopSupplierPage>("/api/v1/supplier-page");
}

export async function updateShopSupplierPage(patch: {
  description?: string;
  contactEmail?: string;
  contactPhone?: string;
  contactLocation?: string;
  deliveryRegions?: string[];
}): Promise<ShopSupplierPage> {
  return request<ShopSupplierPage>("/api/v1/supplier-page", { method: "PATCH", body: patch });
}

export async function updateShopSupplierPageVisibility(patch: {
  hidePrices?: boolean;
  hideContacts?: boolean;
}): Promise<ShopSupplierPage> {
  return request<ShopSupplierPage>("/api/v1/supplier-page/visibility", { method: "PATCH", body: patch });
}

export async function claimShopSupplierPageUsername(username: string): Promise<ShopSupplierPage> {
  return request<ShopSupplierPage>("/api/v1/supplier-page/username", { method: "POST", body: { username } });
}

export async function listShopSupplierPage(): Promise<ShopSupplierPage> {
  return request<ShopSupplierPage>("/api/v1/supplier-page/list", { method: "POST" });
}

/** How a supplier is paid, managed from inside its shop. */
export type ShopSupplierPayout = {
  paybill: string | null;
  tillNumber: string | null;
  mobileMoney: string | null;
  bankName: string | null;
  bankBranch: string | null;
  bankAccountNumber: string | null;
  bankAccountName: string | null;
  /** False when the platform has switched payout edits off. */
  editable: boolean;
};

export async function fetchShopSupplierPayout(): Promise<ShopSupplierPayout> {
  return request<ShopSupplierPayout>("/api/v1/supplier-page/payout");
}

export async function updateShopSupplierPayout(
  patch: Partial<Omit<ShopSupplierPayout, "editable">>,
): Promise<ShopSupplierPayout> {
  return request<ShopSupplierPayout>("/api/v1/supplier-page/payout", { method: "PATCH", body: patch });
}

export type ShopTeamInviteRow = {
  name: string;
  email: string | null;
  outcome: "invited" | "already_in_shop" | "no_email" | "failed";
  reason: string | null;
};

/** Invites the supplier's portal team into the shop. Each person gets the normal staff invitation. */
export async function inviteSupplierPortalTeam(): Promise<{ rows: ShopTeamInviteRow[] }> {
  return request<{ rows: ShopTeamInviteRow[] }>("/api/v1/supplier-page/team/invite-portal-team", {
    method: "POST",
  });
}

/** A supplier's overview on the trade desk. A part that is switched off is null or empty. */
export type SupplierOverview = {
  enabled: boolean;
  nextThing: { text: string; url: string } | null;
  waitingToAnswer: number;
  oldestWaitingSince: string | null;
  steps: { key: string; label: string; done: boolean; actionUrl: string }[];
  products: {
    total: number;
    orderable: number;
    notOrderable: number;
    orderableWithoutPhoto: number;
    /** Packs with no pack size: a hint, like the photo. */
    packsWithoutSize: number;
    /** Medicines that may only be sold at the counter. Left out of `total`; never a failure. */
    soldAtCounterOnly: number;
    /** `missing`: "price", "online", "stock". */
    close: { itemId: string; name: string; missing: string[] }[];
  } | null;
  /** `seen` is false until the note is dismissed: it is shown once. */
  milestones: { key: string; label: string; achievedAt: string; seen: boolean }[];
  repeatBuyers: number | null;
  /** The signed-in person's own work; never a total across people. */
  contribution: { ordersAnsweredWithinAWorkingDay: number; productsMadeOrderable: number } | null;
  /** Only when a measure dipped: a sentence with both numbers. */
  recoveryGoals: string[];
};

/** The supplier dismissed the milestone notes; each is shown once. */
export async function markSupplierMilestonesSeen(): Promise<void> {
  await request<void>(`${API_ROUTES.salesOrders}/milestones/seen`, { method: "POST" });
}

export async function fetchSupplierOverview(): Promise<SupplierOverview> {
  return request<SupplierOverview>(`${API_ROUTES.salesOrders}/overview`);
}

/**
 * Opens the supplier portal for the signed-in shop user. Returns a portal session to keep for the portal's pages,
 * so they work from the shop without a second sign-in.
 */
export async function openSupplierPortalSession(): Promise<{ accessToken: string; sessionId: string | null }> {
  return request<{ accessToken: string; sessionId: string | null }>("/api/v1/supplier-page/portal-session", {
    method: "POST",
  });
}

// ── Shops a supplier supplies, read from inside the supplier's own shop ──────────────────────────
// The same answers the supplier portal gives, asked with the shop's session.

export type SupplyRestockBoard = import("@/lib/marketplace-api").SupplierPortalRestockBoard;
export type SupplyMessage = import("@/lib/marketplace-api").SupplierPortalMessageRow;
export type SupplyMessageShop = import("@/lib/marketplace-api").SupplierPortalMessageShopOption;

export async function fetchSupplyRestockBoard(window: "day" | "week" | "month"): Promise<SupplyRestockBoard> {
  return request<SupplyRestockBoard>(`/api/v1/supplier-page/supply/restock-board?window=${window}`);
}

export async function fetchSupplyMessages(): Promise<SupplyMessage[]> {
  return request<SupplyMessage[]>("/api/v1/supplier-page/supply/messages");
}

export async function fetchSupplyMessageShops(): Promise<SupplyMessageShop[]> {
  return request<SupplyMessageShop[]>("/api/v1/supplier-page/supply/messages/shops");
}

export async function sendSupplyMessage(localSupplierId: string, body: string): Promise<SupplyMessage> {
  return request<SupplyMessage>("/api/v1/supplier-page/supply/messages", {
    method: "POST",
    body: { localSupplierId, body },
  });
}

export async function markSupplyMessageRead(messageId: string): Promise<void> {
  await request<unknown>(`/api/v1/supplier-page/supply/messages/${encodeURIComponent(messageId)}/read`, {
    method: "POST",
  });
}

// ── Customer balances: shop PC and online (ADR 0078 §3) ────────────────────
// Owner only, online only. Not in the generated types yet: the endpoints are in
// docs/openapi/phase-1.yaml but codegen waits for other unfinished work there.

export type CustomerBalanceTotals = {
  owed: number | string | null;
  wallet: number | string | null;
  points: number | null;
  changedAt: string | null;
};

export type CustomerBalanceSyncLine = {
  customerId: string;
  customerName: string | null;
  till: CustomerBalanceTotals;
  online: CustomerBalanceTotals;
  /** The side changed most recently. */
  suggestedSide: "till" | "cloud";
  chosenSide: "till" | "cloud" | null;
};

export type CustomerBalanceSyncFlagged = {
  customerId: string;
  customerName: string | null;
  owed: number | string;
  creditLimit: number | string | null;
  wallet: number | string;
  points: number;
};

export type CustomerBalanceSyncState = {
  status: "none" | "requested" | "compared" | "resolved" | "active";
  requestedAt: string | null;
  comparedAt: string | null;
  resolvedAt: string | null;
  activatedAt: string | null;
  lines: CustomerBalanceSyncLine[];
  flagged: CustomerBalanceSyncFlagged[];
};

export async function getCustomerBalanceSync(): Promise<CustomerBalanceSyncState> {
  return request<CustomerBalanceSyncState>("/api/v1/credits/movement-sync");
}

export async function startCustomerBalanceComparison(): Promise<CustomerBalanceSyncState> {
  return request<CustomerBalanceSyncState>("/api/v1/credits/movement-sync/start", {
    method: "POST",
  });
}

export async function resolveCustomerBalanceComparison(
  choices: { customerId: string; side: "till" | "cloud" }[],
): Promise<CustomerBalanceSyncState> {
  return request<CustomerBalanceSyncState>("/api/v1/credits/movement-sync/resolve", {
    method: "POST",
    body: { choices },
  });
}
