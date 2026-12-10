"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  CloudDownload,
  Loader2,
  RotateCcw,
  Search,
  Store,
} from "lucide-react";

import { DesktopBootShell } from "@/components/desktop/desktop-boot-shell";
import { DesktopResetOwnerDialog } from "@/components/desktop/desktop-reset-owner-dialog";
import {
  fetchDesktopMediaStatus,
  type DesktopMediaStatus,
} from "@/lib/desktop-api";
import {
  findDesktopShopByQuery,
  findDesktopShopsByEmail,
  type DesktopFoundShop,
} from "@/lib/desktop-shop-lookup";
import { REMOTE_API_ORIGIN } from "@/lib/config";
import {
  WORLD_COUNTRY_DEFAULTS,
  WORLD_REGION_DEFAULTS,
} from "@/lib/world-region-defaults";
import { cn } from "@/lib/utils";

type Path = "choose" | "connect" | "create";
type ConnectStep = "find" | "pick" | "unlock" | "progress";
type FindTab = "email" | "shop";

type SubmitState =
  | { kind: "idle" }
  | { kind: "submitting" }
  | { kind: "error"; message: string }
  | { kind: "success" };

const CURRENCIES = Array.from(
  new Set(WORLD_REGION_DEFAULTS.map((r) => r.currency)),
).sort();

const TIMEZONES = Array.from(
  new Set(["UTC", ...WORLD_REGION_DEFAULTS.map((r) => r.timezone)]),
).sort();

const COUNTRIES = WORLD_REGION_DEFAULTS.map((r) => ({
  code: r.countryCode,
  label: r.label,
}));

const COUNTRY_DEFAULTS = WORLD_COUNTRY_DEFAULTS;
const CLOUD_API = REMOTE_API_ORIGIN.replace(/\/$/, "");

/**
 * Formats offered when a shop starts fresh on this PC. Only goods formats: the desktop SKU
 * shows the full retail till, and the food, service, lodging and clinic workspaces are off
 * there. A chemist still gets the dispensary till and the counter book from `pharmacy`.
 */
const SHOP_TYPES: readonly { value: string; label: string; hint: string }[] = [
  {
    value: "mini-mart",
    label: "Mini mart / shop",
    hint: "Everyday goods, drinks and snacks.",
  },
  { value: "mixed-shop", label: "Mixed shop", hint: "A bit of everything." },
  { value: "full-grocery", label: "Full grocery", hint: "Aisles, produce and dry goods." },
  { value: "fresh-market", label: "Fresh market", hint: "Produce, meat and dairy." },
  { value: "butchery", label: "Butchery", hint: "Meat, cut and weighed at the counter." },
  {
    value: "pharmacy",
    label: "Pharmacy / chemist",
    hint: "The dispensary till, patients and the counter book.",
  },
  { value: "cosmetics", label: "Cosmetics", hint: "Beauty and personal care." },
  {
    value: "wines-spirits",
    label: "Wines & spirits",
    hint: "Bottles and cans, with age checks.",
  },
  { value: "other", label: "Other", hint: "A general shop." },
];

const inputClass =
  "h-11 w-full rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] px-3 text-[13.5px] text-[var(--op-ink)] outline-none transition placeholder:text-[var(--op-faint)] focus:border-[var(--op-accent)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--op-accent)_16%,transparent)]";

/**
 * Turn a raw connect failure into something a shopkeeper can act on. The
 * backend's seed can fail mid-copy (e.g. a leftover product from a previous
 * setup); we must never show the raw SQL error. `offersReset` is true when
 * resetting this PC and retrying is the right recovery.
 */
function friendlyConnectError(
  status: number,
  detail: string,
): { message: string; offersReset: boolean } {
  const d = (detail || "").toLowerCase();
  // 409: the local business row already exists (an earlier Create/Connect on
  // this PC, or a half-finished one). The only way forward is a reset.
  if (status === 409 || d.includes("already set up")) {
    return {
      message:
        "This PC is already linked to a shop. Reset this PC, then connect again \u2014 your online shop is untouched.",
      offersReset: true,
    };
  }
  if (d.includes("uq_items_business_sku") || d.includes("duplicate entry")) {
    return {
      message:
        "This PC already has shop data saved from a previous setup, so the copy clashed. Reset this PC and connect again \u2014 your online shop is untouched.",
      offersReset: true,
    };
  }
  if (d.includes("could not copy shop data")) {
    // Any other seed failure (missing reference, bad row in the snapshot).
    // Show the real reason — on a fresh PC "already has data" would be wrong.
    const reason = detail.replace(/^could not copy shop data onto this pc:\s*/i, "").trim();
    return {
      message:
        "Could not copy the shop onto this PC" +
        (reason ? `: ${reason}` : ".") +
        " Try again; if it keeps failing, send the logs from Settings \u2192 Desktop.",
      offersReset: true,
    };
  }
  if (status === 401) {
    return {
      message:
        detail ||
        "That email or password didn\u2019t match. Check them and try again.",
      offersReset: false,
    };
  }
  if (
    status === 502 ||
    status === 504 ||
    d.includes("could not download") ||
    d.includes("empty snapshot")
  ) {
    return {
      message:
        "We couldn\u2019t reach kiosk.ke to download your shop. Check the internet, then try again.",
      offersReset: false,
    };
  }
  if (status >= 500) {
    return {
      message:
        "Something went wrong while copying your shop. Try again \u2014 if it keeps happening, contact support.",
      offersReset: true,
    };
  }
  return { message: detail || `Could not connect (${status})`, offersReset: false };
}

export function DesktopSetupWizard() {
  const router = useRouter();
  const [path, setPath] = useState<Path>("choose");
  const [connectStep, setConnectStep] = useState<ConnectStep>("find");
  const [findTab, setFindTab] = useState<FindTab>("email");
  const [submitState, setSubmitState] = useState<SubmitState>({ kind: "idle" });

  const [businessName, setBusinessName] = useState("");
  const [storeType, setStoreType] = useState("mini-mart");
  const [currency, setCurrency] = useState("KES");
  const [countryCode, setCountryCode] = useState("KE");
  const [timezone, setTimezone] = useState("Africa/Nairobi");
  const [ownerName, setOwnerName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerPassword, setOwnerPassword] = useState("");

  const [lookupEmail, setLookupEmail] = useState("");
  const [lookupShop, setLookupShop] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [foundShops, setFoundShops] = useState<DesktopFoundShop[]>([]);
  const [selectedShop, setSelectedShop] = useState<DesktopFoundShop | null>(null);
  const [cloudPassword, setCloudPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [unlockEmail, setUnlockEmail] = useState("");
  const [needsReset, setNeedsReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  // The details typed for connecting may belong to a different shop than the
  // one still on this PC; then reset asks for that shop's owner instead.
  const [resetOwnerOpen, setResetOwnerOpen] = useState(false);
  const [resetOwnerError, setResetOwnerError] = useState("");

  const [mediaStatus, setMediaStatus] = useState<DesktopMediaStatus | null>(null);

  const submitting = submitState.kind === "submitting";

  function goChoose() {
    setPath("choose");
    setConnectStep("find");
    setSubmitState({ kind: "idle" });
    setFoundShops([]);
    setSelectedShop(null);
    setCloudPassword("");
  }

  async function onFindByEmail(e: React.FormEvent) {
    e.preventDefault();
    setLookingUp(true);
    setSubmitState({ kind: "idle" });
    try {
      const shops = await findDesktopShopsByEmail(lookupEmail);
      if (shops.length === 0) {
        setSubmitState({
          kind: "error",
          message:
            "No shop found for that email. Check the spelling, or try searching by shop name.",
        });
        setFoundShops([]);
        return;
      }
      setFoundShops(shops);
      setUnlockEmail(lookupEmail.trim().toLowerCase());
      if (shops.length === 1) {
        setSelectedShop(shops[0]!);
        setConnectStep("unlock");
      } else {
        setConnectStep("pick");
      }
    } finally {
      setLookingUp(false);
    }
  }

  async function onFindByShop(e: React.FormEvent) {
    e.preventDefault();
    setLookingUp(true);
    setSubmitState({ kind: "idle" });
    try {
      const shop = await findDesktopShopByQuery(lookupShop);
      if (!shop) {
        setSubmitState({
          kind: "error",
          message:
            "We could not find that shop. Try the name on your till receipt, or your shop.kiosk.ke address.",
        });
        setFoundShops([]);
        return;
      }
      setFoundShops([shop]);
      setSelectedShop(shop);
      setConnectStep("unlock");
    } finally {
      setLookingUp(false);
    }
  }

  async function pollConnectMedia() {
    try {
      const s = await fetchDesktopMediaStatus();
      setMediaStatus(s);
      if (s.downloading) {
        window.setTimeout(() => void pollConnectMedia(), 1500);
        return;
      }
    } catch {
      /* proceed */
    }
    window.setTimeout(() => router.replace("/login/staff"), 400);
  }

  async function onConnect(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedShop) return;
    const emailForConnect = (unlockEmail || lookupEmail).trim().toLowerCase();
    if (!emailForConnect) {
      setSubmitState({
        kind: "error",
        message: "Enter the email you use to sign in to this shop.",
      });
      return;
    }
    await runConnect(emailForConnect);
  }

  async function runConnect(emailForConnect: string) {
    setNeedsReset(false);
    setSubmitState({ kind: "submitting" });
    try {
      const res = await fetch("/api/v1/desktop/connect", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          origin: selectedShop?.apiOrigin || CLOUD_API,
          email: emailForConnect,
          password: cloudPassword,
        }),
        cache: "no-store",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as
          | { detail?: string; title?: string; message?: string }
          | null;
        const detail = body?.detail || body?.message || body?.title || "";
        const friendly = friendlyConnectError(res.status, detail);
        setNeedsReset(friendly.offersReset);
        setSubmitState({ kind: "error", message: friendly.message });
        return;
      }
      setSubmitState({ kind: "success" });
      setConnectStep("progress");
      void pollConnectMedia();
    } catch (err) {
      setSubmitState({
        kind: "error",
        message:
          err instanceof Error ? err.message : "Could not reach the backend",
      });
    }
  }

  // Recovery for a wedged install: wipe this PC's local copy and connect once
  // more. The online shop is never touched.
  async function onResetThisPc(owner?: { email: string; password: string }) {
    const emailForConnect = (unlockEmail || lookupEmail).trim().toLowerCase();
    setResetting(true);
    setSubmitState({ kind: "idle" });
    setResetOwnerError("");
    try {
      // Reset wipes this PC, so the backend asks for the shop owner's sign-in.
      const res = await fetch("/api/v1/desktop/setup/reset", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(
          owner ?? { email: emailForConnect, password: cloudPassword },
        ),
        cache: "no-store",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as
          | { detail?: string; title?: string; message?: string }
          | null;
        if (res.status === 403 || res.status === 429 || owner) {
          setResetOwnerError(
            owner || res.status === 429
              ? body?.detail || "Could not clear this PC. Try again."
              : "The shop still on this PC belongs to someone else. Enter that shop’s owner email and password to clear it.",
          );
          setResetOwnerOpen(true);
          return;
        }
        setSubmitState({
          kind: "error",
          message:
            body?.detail ||
            body?.message ||
            body?.title ||
            `Could not reset this PC (${res.status})`,
        });
        return;
      }
      setResetOwnerOpen(false);
      if (res.headers.get("X-Kiosk-Restarting") === "true") {
        // The app restarts to clear the old shop off this PC; connecting now
        // would copy the new shop into a database that is about to be emptied.
        setNeedsReset(false);
        setSubmitState({
          kind: "error",
          message:
            "This PC was backed up and is being cleared. Kiosk will restart in a few seconds \u2014 then connect your shop again.",
        });
        return;
      }
      await runConnect(emailForConnect);
    } catch (err) {
      setSubmitState({
        kind: "error",
        message:
          err instanceof Error ? err.message : "Could not reset this PC",
      });
    } finally {
      setResetting(false);
    }
  }

  async function onSubmitCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitState({ kind: "submitting" });
    try {
      const res = await fetch("/api/v1/desktop/setup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          businessName: businessName.trim(),
          storeTypes: [storeType],
          currency,
          countryCode,
          timezone,
          ownerName: ownerName.trim(),
          ownerEmail: ownerEmail.trim(),
          ownerPassword,
        }),
        cache: "no-store",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as
          | { detail?: string; title?: string; message?: string }
          | null;
        setSubmitState({
          kind: "error",
          message:
            body?.detail ||
            body?.message ||
            body?.title ||
            `Setup failed (${res.status})`,
        });
        return;
      }
      setSubmitState({ kind: "success" });
      setTimeout(() => router.replace("/login/staff"), 600);
    } catch (err) {
      setSubmitState({
        kind: "error",
        message:
          err instanceof Error ? err.message : "Could not reach the backend",
      });
    }
  }

  const shellTitle =
    path === "choose"
      ? "Set up this till"
      : path === "connect"
        ? connectStep === "progress"
          ? "Almost ready"
          : connectStep === "unlock"
            ? "Confirm it\u2019s you"
            : connectStep === "pick"
              ? "Which shop?"
              : "Find your shop"
        : "New shop on this PC";

  const shellMessage =
    path === "choose"
      ? "Most shops already sell on kiosk.ke \u2014 find yours and we\u2019ll copy it onto this computer."
      : path === "connect"
        ? connectStep === "progress"
          ? "Downloading your products so the counter works offline."
          : connectStep === "unlock"
            ? selectedShop
              ? `Sign in to ${selectedShop.name} with the same password you use online.`
              : "Enter your online password."
            : connectStep === "pick"
              ? "Pick the shop you want on this till."
              : "Use the email you sign in with on kiosk.ke, or search by shop name."
        : "Creates a shop that lives only on this PC \u2014 nothing is uploaded.";

  const shellStatus =
    submitState.kind === "submitting" || connectStep === "progress"
      ? "loading"
      : submitState.kind === "success" && path === "create"
        ? "success"
        : "idle";

  return (
    <DesktopBootShell
      wide
      title={shellTitle}
      message={shellMessage}
      status={shellStatus}
    >
      {/* Re-keyed per step so each screen eases in instead of snapping (first-run flow, seen once). */}
      <div key={`${path}:${connectStep}`} className="desktop-step-in w-full text-left">
        {path === "choose" ? (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => {
                setPath("connect");
                setConnectStep("find");
                setSubmitState({ kind: "idle" });
              }}
              className={cn(
                "group flex w-full items-start gap-4 rounded-[2px] border border-[color-mix(in_srgb,var(--op-accent)_25%,transparent)] bg-[var(--op-surface)] p-5 text-left shadow-[0_8px_30px_-18px_rgba(18,26,22,0.28)]",
                "transition-[transform,box-shadow,border-color] duration-200 ease-out",
                "hover:-translate-y-0.5 hover:border-[color-mix(in_srgb,var(--op-accent)_50%,transparent)]",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--op-accent)_35%,transparent)]",
              )}
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-[2px] bg-[color-mix(in_srgb,var(--op-accent)_7%,var(--op-surface))] text-[var(--op-accent)]">
                <CloudDownload className="size-5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className="block text-base font-semibold tracking-tight text-[var(--op-ink)]"
                  style={{ fontFamily: 'var(--font-cormorant), Georgia, "Times New Roman", serif' }}
                >
                  I already have a shop on kiosk.ke
                </span>
                <span className="mt-1 block text-sm leading-snug text-[var(--op-muted)]">
                  Find it by email or shop name, then copy products and staff onto
                  this till.
                </span>
                <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-[var(--op-accent)]">
                  Find my shop
                  <ArrowRight
                    className="size-3.5 transition-transform group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPath("create");
                setSubmitState({ kind: "idle" });
              }}
              className={cn(
                "group flex w-full items-start gap-4 rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] p-5 text-left",
                "transition hover:border-[color-mix(in_srgb,var(--op-ink)_18%,transparent)] hover:bg-[var(--op-surface)]",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--op-accent)_25%,transparent)]",
              )}
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-[2px] bg-[color-mix(in_srgb,var(--op-ink)_4%,var(--op-surface))] text-[var(--op-muted)]">
                <Building2 className="size-5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-[var(--op-ink)]">
                  Start a new shop on this PC only
                </span>
                <span className="mt-1 block text-sm leading-snug text-[var(--op-muted)]">
                  Offline-first. You can connect an online shop later from Settings.
                </span>
              </span>
            </button>
          </div>
        ) : null}

        {path === "connect" && connectStep === "find" ? (
          <Panel>
            <BackLink onClick={goChoose} label="All options" />
            <div
              role="tablist"
              aria-label="How to find your shop"
              className="grid grid-cols-2 gap-1 rounded-[2px] bg-[color-mix(in_srgb,var(--op-accent)_7%,var(--op-surface))] p-1"
            >
              {(
                [
                  { id: "email" as const, label: "My email" },
                  { id: "shop" as const, label: "Shop name" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={findTab === tab.id}
                  className={cn(
                    "rounded-lg px-3 py-2 text-sm font-medium transition",
                    findTab === tab.id
                      ? "bg-[var(--op-surface)] text-[var(--op-ink)] shadow-sm"
                      : "text-[var(--op-muted)] hover:text-[var(--op-ink)]",
                  )}
                  onClick={() => {
                    setFindTab(tab.id);
                    setSubmitState({ kind: "idle" });
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {findTab === "email" ? (
              <form className="space-y-3" onSubmit={onFindByEmail}>
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium text-[var(--op-ink)]">
                    Email you use on kiosk.ke
                  </span>
                  <input
                    className={inputClass}
                    type="email"
                    autoFocus
                    autoComplete="email"
                    placeholder="you@shop.com"
                    value={lookupEmail}
                    onChange={(e) => setLookupEmail(e.target.value)}
                    required
                  />
                </label>
                <ErrorBox
                  message={
                    submitState.kind === "error" ? submitState.message : null
                  }
                />
                <PrimaryButton disabled={lookingUp} busy={lookingUp}>
                  {lookingUp ? "Looking\u2026" : "Find my shops"}
                </PrimaryButton>
              </form>
            ) : (
              <form className="space-y-3" onSubmit={onFindByShop}>
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium text-[var(--op-ink)]">
                    Shop name or address
                  </span>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--op-muted)]"
                      aria-hidden
                    />
                    <input
                      className={cn(inputClass, "pl-9")}
                      autoFocus
                      placeholder="Palmart or palmart.kiosk.ke"
                      value={lookupShop}
                      onChange={(e) => setLookupShop(e.target.value)}
                      required
                    />
                  </div>
                  <span className="block text-xs text-[var(--op-muted)]">
                    Same name customers see on your online shop.
                  </span>
                </label>
                <ErrorBox
                  message={
                    submitState.kind === "error" ? submitState.message : null
                  }
                />
                <PrimaryButton disabled={lookingUp} busy={lookingUp}>
                  {lookingUp ? "Looking\u2026" : "Find this shop"}
                </PrimaryButton>
              </form>
            )}
          </Panel>
        ) : null}

        {path === "connect" && connectStep === "pick" ? (
          <Panel>
            <BackLink
              onClick={() => {
                setConnectStep("find");
                setSubmitState({ kind: "idle" });
              }}
              label="Change search"
            />
            <p className="text-sm text-[var(--op-muted)]">
              <span className="font-medium text-[var(--op-ink)]">{lookupEmail}</span>{" "}
              is linked to {foundShops.length} shops. Pick the one for this till.
            </p>
            <ul className="max-h-[min(50dvh,280px)] space-y-2 overflow-y-auto">
              {foundShops.map((shop) => (
                <li key={shop.slug}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedShop(shop);
                      setConnectStep("unlock");
                      setSubmitState({ kind: "idle" });
                    }}
                    className={cn(
                      "group flex w-full items-center gap-3 rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] px-3.5 py-3 text-left",
                      "transition hover:border-[color-mix(in_srgb,var(--op-accent)_40%,transparent)] hover:bg-[color-mix(in_srgb,var(--op-accent)_5%,var(--op-surface))]",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--op-accent)_30%,transparent)]",
                    )}
                  >
                    <ShopAvatar shop={shop} />
                    <span className="min-w-0 flex-1">
                      <span
                        className="block truncate font-semibold text-[var(--op-ink)]"
                        style={{
                          fontFamily: 'var(--font-cormorant), Georgia, "Times New Roman", serif',
                        }}
                      >
                        {shop.name}
                      </span>
                      <span className="block truncate text-xs text-[var(--op-muted)]">
                        {shop.host}
                      </span>
                    </span>
                    <ArrowRight
                      className="size-4 shrink-0 text-[var(--op-accent)] opacity-70 transition group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}

        {path === "connect" && connectStep === "unlock" && selectedShop ? (
          <Panel>
            <BackLink
              onClick={() => {
                setConnectStep(foundShops.length > 1 ? "pick" : "find");
                setSubmitState({ kind: "idle" });
              }}
              label="Different shop"
            />
            <div className="flex items-center gap-3 rounded-[2px] border border-[color-mix(in_srgb,var(--op-accent)_20%,transparent)] bg-[color-mix(in_srgb,var(--op-accent)_5%,var(--op-surface))] px-3.5 py-3">
              <ShopAvatar shop={selectedShop} />
              <div className="min-w-0 flex-1">
                <p
                  className="truncate font-semibold text-[var(--op-ink)]"
                  style={{ fontFamily: 'var(--font-cormorant), Georgia, "Times New Roman", serif' }}
                >
                  {selectedShop.name}
                </p>
                <p className="truncate text-xs text-[var(--op-muted)]">
                  {selectedShop.host}
                </p>
              </div>
              <CheckCircle2
                className="size-5 shrink-0 text-[var(--op-accent)]"
                aria-hidden
              />
            </div>

            <form className="space-y-3" onSubmit={onConnect}>
              <label className="block space-y-1.5">
                <span className="text-sm font-medium text-[var(--op-ink)]">
                  Owner or staff email
                </span>
                <input
                  className={inputClass}
                  type="email"
                  autoComplete="email"
                  placeholder="you@shop.com"
                  value={unlockEmail}
                  onChange={(e) => setUnlockEmail(e.target.value)}
                  required
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-sm font-medium text-[var(--op-ink)]">
                  Online password
                </span>
                <div className="relative">
                  <input
                    className={cn(inputClass, "pr-16")}
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={cloudPassword}
                    onChange={(e) => setCloudPassword(e.target.value)}
                    required
                    autoFocus
                  />
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 px-2 text-xs font-medium text-[var(--op-accent)]"
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </label>
              <ErrorBox
                message={
                  submitState.kind === "error" ? submitState.message : null
                }
              />
              {needsReset ? (
                <button
                  type="button"
                  onClick={() => void onResetThisPc()}
                  disabled={resetting || submitting}
                  className={cn(
                    "flex w-full items-center justify-center gap-2 rounded-[2px] border border-[color-mix(in_srgb,var(--op-accent)_30%,transparent)] bg-[var(--op-surface)] px-4 py-3 text-sm font-semibold text-[var(--op-accent)]",
                    "transition hover:bg-[color-mix(in_srgb,var(--op-accent)_7%,var(--op-surface))]/60",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--op-accent)_30%,transparent)]",
                    "disabled:cursor-not-allowed disabled:opacity-60",
                  )}
                >
                  {resetting ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <RotateCcw className="size-4" aria-hidden />
                  )}
                  {resetting
                    ? "Backing up and clearing this PC\u2026"
                    : "Back up, clear this PC and try again"}
                </button>
              ) : null}
              <PrimaryButton disabled={submitting} busy={submitting}>
                {submitting ? "Copying your shop\u2026" : "Connect this shop"}
              </PrimaryButton>
              {submitting ? (
                <p className="text-center text-xs leading-relaxed text-[var(--op-muted)]" aria-live="polite">
                  Signing in, then copying products and staff onto this PC. A large shop can take a minute; keep this window open.
                </p>
              ) : null}
            </form>
          </Panel>
        ) : null}

        {path === "connect" && connectStep === "progress" ? (
          <Panel>
            <div className="flex items-start gap-3">
              <Store
                className="mt-0.5 size-5 shrink-0 text-[var(--op-accent)]"
                aria-hidden
              />
              <div>
                <p className="font-semibold text-[var(--op-ink)]">
                  {selectedShop?.name ?? "Your shop"} is connected
                </p>
                <p className="mt-1 text-sm leading-relaxed text-[var(--op-muted)]">
                  Copying product photos onto this PC so the counter keeps
                  working offline. Keep this computer online until it finishes.
                </p>
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between text-xs font-medium text-[var(--op-ink)]">
                <span>
                  {mediaStatus
                    ? `${mediaStatus.done} of ${mediaStatus.total} photos`
                    : "Starting\u2026"}
                </span>
                <span>
                  {mediaStatus && mediaStatus.total > 0
                    ? Math.round((mediaStatus.done / mediaStatus.total) * 100)
                    : 0}
                  %
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--op-accent)_7%,var(--op-surface))]">
                <div
                  className="desktop-progress-fill h-full w-full origin-left rounded-full bg-[var(--op-accent)]"
                  style={{
                    transform: `scaleX(${
                      mediaStatus && mediaStatus.total > 0
                        ? Math.min(1, mediaStatus.done / mediaStatus.total)
                        : 0
                    })`,
                  }}
                />
              </div>
            </div>
            <button
              type="button"
              className="h-10 w-full rounded-[2px] text-sm font-medium text-[var(--op-muted)] transition hover:text-[var(--op-ink)]"
              onClick={() => router.replace("/login/staff")}
            >
              {"Skip photos \u2014 sign in now"}
            </button>
          </Panel>
        ) : null}

        {path === "create" ? (
          <form
            className="space-y-4 rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] p-5 shadow-[0_10px_40px_-18px_rgba(15,20,16,0.35)]"
            onSubmit={onSubmitCreate}
          >
            <BackLink onClick={goChoose} label="All options" />
            <fieldset className="space-y-3" disabled={submitting}>
              <legend className="text-xs font-semibold uppercase tracking-wide text-[var(--op-muted)]">
                Your shop
              </legend>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Business name</span>
                <input
                  className={inputClass}
                  placeholder="Acme Mini Mart"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  autoComplete="organization"
                  required
                  maxLength={191}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium">What kind of shop?</span>
                <select
                  className={inputClass}
                  value={storeType}
                  onChange={(e) => setStoreType(e.target.value)}
                >
                  {SHOP_TYPES.map((shop) => (
                    <option key={shop.value} value={shop.value}>
                      {shop.label}
                    </option>
                  ))}
                </select>
                <span className="block text-[12px] text-[var(--op-faint)]">
                  {SHOP_TYPES.find((shop) => shop.value === storeType)?.hint}
                </span>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-sm font-medium">Country</span>
                  <select
                    className={inputClass}
                    value={countryCode}
                    onChange={(e) => {
                      const next = e.target.value;
                      setCountryCode(next);
                      const defaults = COUNTRY_DEFAULTS[next];
                      if (defaults) {
                        setCurrency(defaults.currency);
                        setTimezone(defaults.timezone);
                      }
                    }}
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-medium">Currency</span>
                  <select
                    className={inputClass}
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                  >
                    {CURRENCIES.map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Timezone</span>
                <select
                  className={inputClass}
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                >
                  {TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </label>
            </fieldset>
            <fieldset className="space-y-3" disabled={submitting}>
              <legend className="text-xs font-semibold uppercase tracking-wide text-[var(--op-muted)]">
                Owner account
              </legend>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Name</span>
                <input
                  className={inputClass}
                  placeholder="Jane Doe"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  autoComplete="name"
                  required
                  maxLength={191}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Email</span>
                <input
                  className={inputClass}
                  type="email"
                  placeholder="you@shop.com"
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  autoComplete="email"
                  required
                  maxLength={191}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Password</span>
                <input
                  className={inputClass}
                  type="password"
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={100}
                />
                <span className="text-xs text-[var(--op-muted)]">
                  At least 8 characters.
                </span>
              </label>
            </fieldset>
            <ErrorBox
              message={
                submitState.kind === "error" ? submitState.message : null
              }
            />
            <PrimaryButton
              disabled={submitting || submitState.kind === "success"}
              busy={submitting}
            >
              {submitting ? "Setting up\u2026" : "Create my shop"}
            </PrimaryButton>
          </form>
        ) : null}
      </div>
      <DesktopResetOwnerDialog
        open={resetOwnerOpen}
        onOpenChange={setResetOwnerOpen}
        busy={resetting}
        error={resetOwnerError}
        onConfirm={(o) => void onResetThisPc(o)}
      />
    </DesktopBootShell>
  );
}

function Panel({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-4 rounded-[2px] border border-[var(--op-rule)] bg-[var(--op-surface)] p-5 shadow-[0_10px_40px_-18px_rgba(15,20,16,0.35)]">
      {children}
    </div>
  );
}

function ShopAvatar({ shop }: { shop: DesktopFoundShop }) {
  if (shop.logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={shop.logoUrl}
        alt=""
        className="size-11 shrink-0 rounded-[2px] object-cover"
      />
    );
  }
  const initial = shop.name.trim().charAt(0).toUpperCase() || "S";
  return (
    <span
      className="flex size-11 shrink-0 items-center justify-center rounded-[2px] bg-[var(--op-accent)] text-base font-semibold text-[var(--op-surface)]"
      style={{ fontFamily: 'var(--font-cormorant), Georgia, "Times New Roman", serif' }}
      aria-hidden
    >
      {initial}
    </span>
  );
}

function BackLink({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 text-xs font-medium text-[var(--op-muted)] transition hover:text-[var(--op-ink)]"
    >
      <ArrowLeft className="size-3.5" aria-hidden />
      {label}
    </button>
  );
}

function ErrorBox({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="rounded-[2px] border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-900"
    >
      {message}
    </div>
  );
}

function PrimaryButton({
  children,
  disabled,
  busy,
}: {
  children: React.ReactNode;
  disabled?: boolean;
  busy?: boolean;
}) {
  return (
    <button
      type="submit"
      disabled={disabled}
      className="flex h-11 w-full items-center justify-center gap-2 rounded-[2px] bg-[var(--op-accent)] text-sm font-semibold text-[var(--op-surface)] transition-[background-color,transform] duration-150 ease-out hover:bg-[color-mix(in_srgb,var(--op-accent)_84%,black)] active:scale-[0.98] disabled:opacity-60 disabled:active:scale-100 motion-reduce:active:scale-100"
    >
      {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}
