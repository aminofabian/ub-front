/** Tenant feature flag for the Kiosk "Opening the shop" screen. */
export const OPENING_LOADER_FLAG = "ui.opening_loader";

/** Paint the shop's own name on that screen. Paying shops only. */
export const OPENING_LOADER_NAMED_FLAG = "ui.opening_loader_named";

/** On unless the tenant turned it off. An absent flag keeps the screen. */
export function isOpeningLoaderEnabled(
  featureFlags: Record<string, boolean> | null | undefined,
): boolean {
  return featureFlags?.[OPENING_LOADER_FLAG] !== false;
}

/** The sign carries the shop's name only when the shop asked for that. */
export function isOpeningLoaderNamed(
  featureFlags: Record<string, boolean> | null | undefined,
): boolean {
  return featureFlags?.[OPENING_LOADER_NAMED_FLAG] === true;
}

export type OpeningSignBilling = {
  status: "ACTIVE" | "GRACE" | "SUSPENDED" | string;
  tier: string;
  currentPeriodEnd: string | null;
  amountDueKes: number;
  billingEnabled: boolean;
};

/**
 * A shop may hide the opening screen, or put its name on the sign, once it
 * is on a priced plan with a paid period (or the grace that follows one).
 * While the platform is not billing anyone, the sign is theirs.
 */
export function shopMayBrandOpeningLoader(
  billing: OpeningSignBilling | null | undefined,
): boolean {
  if (!billing) return false;
  if (!billing.billingEnabled) return true;
  if (billing.status === "SUSPENDED") return false;
  const tier = billing.tier.trim().toLowerCase();
  if (!tier || tier === "free" || tier.startsWith("demo")) return false;
  if (!(billing.amountDueKes > 0)) return false;
  if (billing.status === "GRACE") return true;
  return Boolean(billing.currentPeriodEnd);
}

/** One line for the fascia. Blank becomes null so the Kiosk sign stays. */
export function openingSignName(raw: string | null | undefined): string | null {
  const name = (raw ?? "").replace(/\s+/g, " ").trim();
  return name.length > 0 ? name : null;
}

/**
 * The line under the shop. A long name stays on the sign and this line keeps
 * the short sentence, so the tracked capitals do not run off the screen.
 */
export function openingStatusLine(sign: string | null): string {
  if (!sign || sign.length > 18) return "Opening the shop";
  return `Opening ${sign}`;
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Brand green for the awning, or null when the value is not a plain hex. */
export function openingAwningColor(raw: string | null | undefined): string | null {
  const color = (raw ?? "").trim();
  return HEX.test(color) ? color : null;
}

/** A darker edge for the awning rail and the window frame. */
export function deepenHex(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const channel = (shift: number) =>
    Math.round(((n >> shift) & 255) * 0.55)
      .toString(16)
      .padStart(2, "0");
  return `#${channel(16)}${channel(8)}${channel(0)}`;
}
