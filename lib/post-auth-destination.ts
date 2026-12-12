import { APP_ROUTES } from "@/lib/config";
import {
  buyerHomePath,
  customerTabPathFromPhone,
  isBuyerAccount,
  isCustomerTabPath,
} from "@/lib/buyer-role";
import type { BusinessRecord } from "@/lib/api";
import { onboardingAnswersAreDraft } from "@/lib/onboarding-draft";
import { IS_DESKTOP } from "@/lib/runtime";
import {
  isButcheryOnlyBusiness,
  isFoodOnlyBusiness,
  isGroceryOperationsBusiness,
  isClinicBusiness,
  isPharmacyBusiness,
  isTableServiceBusiness,
  type StoreTypeId,
  getBusinessStoreTypes,
  isWholesaleOnlyBusiness,
} from "@/lib/business-store-type";

export type PostAuthMe = {
  role?: { key?: string | null } | null;
  /** Public tab path (`/07XXXXXXXX`) when this shopper is a credit customer. */
  tabPath?: string | null;
};

export type ShopperTabHint = {
  tabPhone?: string | null;
  linkedStorefrontProfile?: boolean;
  balances?: { balanceOwed?: number | string | null };
};

function isSafeAppPath(path: string): boolean {
  return path.startsWith("/") && !path.startsWith("//");
}

function roleKeyOf(me: PostAuthMe | null | undefined): string {
  return me?.role?.key?.trim().toLowerCase() ?? "";
}

export function isOwnerOrAdminRole(me: PostAuthMe | null | undefined): boolean {
  const roleKey = roleKeyOf(me);
  return roleKey === "owner" || roleKey === "admin";
}

export type ResolvePostAuthOptions = {
  /** Office / owner console login — do not land on the storefront. */
  office?: boolean;
};

/**
 * Storefront destinations from `?next=` — password login should honor these.
 *
 * Accepts the storefront root `/` (host-mapped homepage, D3) plus `/shop` and
 * `/shop/*`, including query strings (e.g. `/?edit=1`, `/shop/account?x=1`).
 * `/` is only ever *produced* by tenant-host components (the account
 * links never render on the apex), so the apex console stays unreachable via
 * this allowlist; Phase 4 adds the apex's own host-scoped forward building.
 */
function pathnameOf(path: string): string {
  return path.split(/[?#]/, 1)[0] || "/";
}

export function isShopNextPath(path?: string | null): boolean {
  const next = path?.trim() ?? "";
  if (!isSafeAppPath(next)) {
    return false;
  }
  const pathname = pathnameOf(next);
  return (
    pathname === APP_ROUTES.shop ||
    pathname === "/" ||
    pathname.startsWith(`${APP_ROUTES.shop}/`)
  );
}

/** Storefront account hub — a sign-in door, not a staff landing page. */
export function isShopAccountPath(path?: string | null): boolean {
  const next = path?.trim() ?? "";
  if (!isSafeAppPath(next)) {
    return false;
  }
  return pathnameOf(next) === APP_ROUTES.shopAccount;
}

/**
 * After sign-in on `/shop/account`: shoppers to the shop floor, cashiers to
 * the till, owners/admins to the business hub. Other staff keep their role home.
 */
export function destinationForShopAccountSignIn(
  me: PostAuthMe | null | undefined,
  business?: BusinessRecord | null,
): string {
  if (isBuyerAccount(me)) {
    return "/";
  }
  if (isOwnerOrAdminRole(me)) {
    return APP_ROUTES.business;
  }
  return resolvePostAuthDestination(me, null, business);
}

/**
 * Whether a buyer who just signed in should remain on the page they came from
 * rather than follow {@link resolvePostAuthDestination}'s answer.
 *
 * `/shop/account` is a sign-in *door* there, so buyers are forwarded off it to
 * `/`. That is right for a door, but wrong once the shopper has arrived: the
 * account hub is where their orders, store credit, points and tab live. A
 * shopper standing on the hub — or whose `?next=` was the hub — must stay so
 * the hub can render instead of bouncing them back to the catalog.
 */
export function buyerStaysOnPage(params: {
  destination: string | null | undefined;
  pathname: string;
  /** The allowlisted `?next=` the shopper signed in from, if any. */
  requestedNext?: string | null;
}): boolean {
  const { destination, pathname, requestedNext } = params;
  if (
    !destination ||
    destination === pathname ||
    destination === APP_ROUTES.shop
  ) {
    return true;
  }
  // A credit-tab path is more specific than the hub — the shopper asked for
  // their tab, so let the destination win.
  if (isCustomerTabPath(destination)) {
    return false;
  }
  return (
    isShopAccountPath(requestedNext) && pathname === APP_ROUTES.shopAccount
  );
}

/**
 * Attach a credit-tab path when the shopper hub shows a directory customer
 * (or an open balance) with a usable Kenyan mobile.
 */
export function applyShopperTabHint<T extends PostAuthMe>(
  me: T,
  hint: ShopperTabHint | null | undefined,
): T {
  if (!hint || !isBuyerAccount(me)) {
    return me;
  }
  const tabPath = customerTabPathFromPhone(hint.tabPhone);
  if (!tabPath) {
    return me;
  }
  const owed = Number(hint.balances?.balanceOwed ?? 0);
  const isCreditor =
    hint.linkedStorefrontProfile === true ||
    (Number.isFinite(owed) && owed > 0);
  if (!isCreditor) {
    return me;
  }
  return { ...me, tabPath };
}

function dedicatedRoleHome(
  me: PostAuthMe | null | undefined,
  business?: BusinessRecord | null,
): string | null {
  const roleKey = roleKeyOf(me);

  if (roleKey === "grocery_clerk" || roleKey === "grocery_manager") {
    return APP_ROUTES.grocery;
  }
  if (roleKey === "butcher_cashier") {
    return APP_ROUTES.butcher;
  }
  if (roleKey === "service_staff") {
    // A barber or stylist signs in to see what they earned; they have no till.
    return APP_ROUTES.myEarnings;
  }
  if (roleKey === "waiter") {
    // A waiter signs in to the floor: their tables and what is ready to carry.
    return APP_ROUTES.restaurantFloor;
  }
  if (roleKey === "kitchen_staff") {
    // A cook signs in to see what to make; they have no till and see no money.
    return APP_ROUTES.restaurantKitchen;
  }
  if (roleKey === "cashier") {
    // Straight to the till; it asks to open a shift when one is needed.
    return APP_ROUTES.cashier;
  }
  if (roleKey === "stock_manager") {
    return `${APP_ROUTES.inventoryStock}?view=levels`;
  }
  if (
    (roleKey === "clinician" || roleKey === "nurse" || roleKey === "clinic_receptionist") &&
    isClinicBusiness(business)
  ) {
    // Clinic staff work from the Today list; a clinician or nurse has no till at all.
    return APP_ROUTES.clinic;
  }
  if (roleKey === "pharmacist" && isPharmacyBusiness(business)) {
    // A pharmacist signs in to what needs them: records to check, stock to deal with. The till
    // is one tap away, and they are not tied to one branch.
    return APP_ROUTES.pharmacy;
  }
  if (roleKey === "manager" && isGroceryOperationsBusiness(business)) {
    return APP_ROUTES.grocery;
  }
  if (roleKey === "owner" || roleKey === "admin") {
    return APP_ROUTES.overview;
  }
  return null;
}

function isStorefrontHome(path: string): boolean {
  return path === APP_ROUTES.shop || path === "/";
}

/**
 * True when the merchant still needs the business hub before day-to-day apps.
 * Pending/active are unfinished setup. Dismissed means they soft-left the
 * questionnaire — send them to the hub so Resume setup can pick them up again
 * instead of dropping them on /overview with an empty shop.
 *
 * Shops that already have store types / branding / answered questionnaire are
 * treated as finished even if status was wrongly reset to `pending`.
 */
export function isOnboardingIncomplete(
  business?: BusinessRecord | null,
): boolean {
  const status = business?.onboarding?.status?.trim().toLowerCase() ?? "";
  if (
    status !== "pending" &&
    status !== "active" &&
    status !== "dismissed"
  ) {
    return false;
  }
  // Half-answered questionnaire: the saved answers — and the shop type the API
  // copies onto the profile from them — are a draft, not a set-up shop.
  if (onboardingAnswersAreDraft(status, business?.onboarding?.step)) {
    return true;
  }
  const types =
    business?.profile?.storeTypes?.filter((t) => t.trim().length > 0) ?? [];
  if (types.length > 0 || Boolean(business?.profile?.storeType?.trim())) {
    return false;
  }
  const answers = business?.onboarding?.answers ?? null;
  if (answers && typeof answers === "object") {
    const answerTypes = (answers as { storeTypes?: unknown }).storeTypes;
    if (Array.isArray(answerTypes) && answerTypes.length > 0) {
      return false;
    }
    const storeType = (answers as { storeType?: unknown }).storeType;
    if (typeof storeType === "string" && storeType.trim()) {
      return false;
    }
    const displayName = (answers as { displayName?: unknown }).displayName;
    if (typeof displayName === "string" && displayName.trim()) {
      return false;
    }
  }
  return true;
}

/**
 * Where to send the user after sign-in.
 *
 * Buyers keep storefront `?next=` / credit-tab paths, except `/shop/account`
 * which is a sign-in door and sends them to the shop floor (`/`). Staff are
 * never pinned to `/shop/account`; they follow role homes. Owner/admin with an
 * unfinished business setup go straight to the business hub — `?next=` and role
 * homes cannot pull a brand-new owner onto the admin dashboard before their shop
 * is configured. A missing business payload (failed fetch) must not force the
 * hub: that traps completed owners in a false “start setup again” loop after a
 * flaky `/businesses/me`. Staff/POS roles keep their dedicated homes (cashiers on
 * /cashier, grocery clerks on /grocery…). Configured owners/admins land on the
 * admin dashboard (/overview). Office login (`options.office`) ignores leftover
 * storefront `?next=` so owners stay in the console. The onboarding gate is
 * cloud-only (`!IS_DESKTOP`): the desktop SKU uses its own `/setup` first-run
 * wizard and should keep its prior routing. Otherwise role homes beat generic
 * defaults; staff roles without a dedicated home land on the business hub, and
 * only an unknown account falls back to the storefront.
 */
export function resolvePostAuthDestination(
  me: PostAuthMe | null | undefined,
  requestedNext?: string | null,
  business?: BusinessRecord | null,
  options?: ResolvePostAuthOptions,
): string {
  const requested = requestedNext?.trim() ?? "";
  const office = options?.office === true;

  if (me && isBuyerAccount(me)) {
    if (isShopAccountPath(requested)) {
      return "/";
    }
    if (isShopNextPath(requested) || isCustomerTabPath(requested)) {
      return requested;
    }
    if (me.tabPath && isCustomerTabPath(me.tabPath)) {
      return me.tabPath;
    }
    return buyerHomePath();
  }

  const isOwnerAdmin = isOwnerOrAdminRole(me);
  if (!IS_DESKTOP && isOwnerAdmin && business && isOnboardingIncomplete(business)) {
    return APP_ROUTES.business;
  }

  const shopOrTabNext =
    isShopNextPath(requested) || isCustomerTabPath(requested);
  // `/shop/account` is a sign-in door. Staff must not be pinned there.
  const pinToStorefront =
    shopOrTabNext && !office && !isShopAccountPath(requested);
  // Office login is the console door. A leftover storefront `?next=` must not
  // pull an owner or cashier onto the shop after they signed in to operate.
  if (pinToStorefront) {
    return requested;
  }

  if (isSafeAppPath(requested) && isOwnerAdmin && !shopOrTabNext) {
    return requested;
  }

  const roleHome = dedicatedRoleHome(me, business);
  if (roleHome) {
    // An owner or admin of a food-only shop works from the counter — or from the floor when
    // the shop serves tables (a restaurant, a bar); the business hub stays in the nav. A cook, waiter or cashier keeps their own home (kitchen, floor, till). The
    // desktop app does not carry the restaurant screens, so it keeps the dashboard.
    if (
      !IS_DESKTOP &&
      isFoodOnlyBusiness(business) &&
      (roleKeyOf(me) === "owner" || roleKeyOf(me) === "admin")
    ) {
      return isTableServiceBusiness(business)
        ? APP_ROUTES.restaurantFloor
        : APP_ROUTES.restaurantCounter;
    }
    // An owner or admin of a wholesale-only shop works from the trade desk: what is waiting for an
    // answer, what to dispatch. The business hub stays in the menu.
    if (
      !IS_DESKTOP &&
      isWholesaleOnlyBusiness(business) &&
      (roleKeyOf(me) === "owner" || roleKeyOf(me) === "admin")
    ) {
      return APP_ROUTES.storefrontTradeOrders;
    }
    return roleHome;
  }

  // The desktop SKU has no storefront. Owner/admin (and any role without a
  // dedicated POS home) land on the dashboard overview instead of the cloud's
  // /shop default, otherwise they'd bounce straight back to the login screen.
  if (IS_DESKTOP) {
    return APP_ROUTES.overview;
  }

  if (isSafeAppPath(requested) && !isShopAccountPath(requested)) {
    return requested;
  }

  if (isButcheryOnlyBusiness(business)) {
    return APP_ROUTES.butcher;
  }

  // Signed-in staff whose role has no dedicated app (manager, viewer, custom
  // roles) still belong in the workstation. Sending them to the storefront
  // left them signed in with nowhere to work. Only an unknown account falls
  // back to the shop.
  if (roleKeyOf(me)) {
    return APP_ROUTES.business;
  }

  return APP_ROUTES.shop;
}

/** Admin landing pages that should redirect when the role has a dedicated app. */
export const ROLE_OVERRIDE_LANDING_PATHS = new Set<string>([
  APP_ROUTES.business,
  APP_ROUTES.overview,
]);

/** Returns a redirect target when the user landed on a generic page by mistake. */
export function roleLandingRedirect(
  me: PostAuthMe | null | undefined,
  pathname: string,
  business?: BusinessRecord | null,
): string | null {
  const home = resolvePostAuthDestination(me, null, business);
  if (home === pathname) {
    return null;
  }
  if (!ROLE_OVERRIDE_LANDING_PATHS.has(pathname)) {
    return null;
  }
  const roleKey = roleKeyOf(me);
  // Business hub is a valid admin destination — not a mistaken landing page.
  if (
    pathname === APP_ROUTES.business &&
    (roleKey === "owner" || roleKey === "admin")
  ) {
    return null;
  }
  // The overview is an admin destination too. A configured owner of a food-only shop signs in
  // to the counter, but opening Overview from the nav must not bounce them back out.
  if (
    pathname === APP_ROUTES.overview &&
    (roleKey === "owner" || roleKey === "admin") &&
    home !== APP_ROUTES.business
  ) {
    return null;
  }
  // Storefront is the fallback only when the account's role is unknown.
  if (isStorefrontHome(home) || isCustomerTabPath(home)) {
    return null;
  }
  return home;
}

export function formatBusinessStoreTypesLabel(
  business: BusinessRecord | null | undefined,
): string {
  const labels: Record<StoreTypeId, string> = {
    butchery: "Butchery",
    "mini-mart": "Mini mart",
    "full-grocery": "Full grocery",
    "fresh-market": "Fresh market",
    "mixed-shop": "Mixed shop",
    cosmetics: "Cosmetics",
    "wines-spirits": "Wines & spirits",
    pharmacy: "Pharmacy / chemist",
    other: "Other",
    barbershop: "Kinyozi / barbershop",
    salon: "Salon",
    spa: "Spa",
    "nail-studio": "Nail studio",
    "beauty-parlour": "Beauty parlour",
    restaurant: "Restaurant",
    cafe: "Café",
    "fast-food": "Fast food / takeaway",
    bar: "Bar",
    lodging: "Guest house",
    clinic: "Clinic",
    transport: "Transport",
  };
  const types = getBusinessStoreTypes(business);
  if (types.length === 0) {
    return "your shop";
  }
  const names = types.map((type) => labels[type]);
  if (names.length === 1) {
    return names[0]!;
  }
  if (names.length === 2) {
    return `${names[0]} and ${names[1]}`;
  }
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}
