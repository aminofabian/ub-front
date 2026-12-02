"use client";

import { Eye, EyeOff, Store } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";

import { AuthAlert } from "@/components/auth/auth-alert";
import {
  GoogleAuthButton,
} from "@/components/auth/google-auth-button";
import { AuthPageHeader } from "@/components/auth/auth-page-header";
import {
  authInputClassName,
  AuthSplitShell,
} from "@/components/auth/auth-split-shell";
import { useOptionalTenant } from "@/components/providers/tenant-provider";
import { Button } from "@/components/ui/button";
import {
  clearSessionTenantId,
  getSessionTenantId,
  hasAccessSession,
  hasSessionPresenceCookie,
  persistSessionTenantHost,
  setSessionTenantId,
} from "@/lib/auth";
import {
  AUTH_TENANT_RESOLVE_ERROR,
  useTenantIdPrefill,
} from "@/lib/auth-tenant-prefill";
import { registerAccount, onboardBusiness } from "@/lib/api";
import {
  ShopAddressField,
  useShopAddress,
} from "@/components/onboarding/shop-address-field";
import { SelfServeCountrySelect } from "@/components/onboarding/selfserve-country-select";
import { useSelfServeCountries } from "@/hooks/use-selfserve-countries";
import { DEFAULT_SELFSERVE_COUNTRY_CODE } from "@/lib/selfserve-countries";
import { shopAddressToSubmit } from "@/lib/shop-lookup";
import { APP_ROUTES, slugDerivedShopUrl } from "@/lib/config";
import {
  markOnboardingQuestionnairePending,
  prepareOnboardingForGoogleSignup,
} from "@/lib/onboarding-questionnaire";
import { completeAuthAndNavigate } from "@/lib/post-auth-navigation";
import {
  handleRegistrationResult,
  resolveDestinationAfterAuth,
} from "@/lib/post-registration-auth";
import {
  clearPendingOnboardDraft,
  ownerClaimTokenFor,
  readPendingOnboardDraft,
  savePendingOnboardDraft,
  takeOwnerClaimFromLocation,
  withOwnerClaimFragment,
  type PendingOnboardDraft,
} from "@/lib/pending-onboard-draft";
import { isAccountExistsError } from "@/lib/problem";
import { cn } from "@/lib/utils";

const primaryCtaClass =
  "inline-flex h-12 w-full items-center justify-center rounded-2xl bg-[var(--auth-accent)] text-[var(--auth-accent-ink)] text-[15px] font-semibold shadow-md transition hover:bg-[var(--auth-primary-hover)] active:scale-[0.99] disabled:pointer-events-none disabled:opacity-50";

function SignupPageContent() {
  const tenant = useOptionalTenant();
  const searchParams = useSearchParams();
  const [, ensureTenantResolved] = useTenantIdPrefill();
  const [name, setName] = useState("");
  const [email, setEmail] = useState(searchParams.get("email")?.trim() ?? "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [verificationLink, setVerificationLink] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  /** Set when signup was refused because this shop already has that email. */
  const [recoveryEmail, setRecoveryEmail] = useState<string | null>(null);
  const [businessName, setBusinessName] = useState("");
  const { slugFor, editShopSlug } = useShopAddress();
  const shopSlug = slugFor(businessName);
  const [countryCode, setCountryCode] = useState(DEFAULT_SELFSERVE_COUNTRY_CODE);
  const [isOnboarding, setIsOnboarding] = useState(false);
  /** Resume copy when localStorage still has an unfinished create-business. */
  const [resumedDraft, setResumedDraft] = useState<PendingOnboardDraft | null>(
    null,
  );
  const { countries } = useSelfServeCountries();
  const router = useRouter();
  /**
   * One-time owner claim for a shop this browser just created (ADR 0069). The
   * first registration needs it. Arrives from onboard, the saved draft, or a
   * `#claim=` fragment when the apex hands over to the shop's own host.
   */
  const [ownerClaimToken, setOwnerClaimToken] = useState<string | undefined>(
    undefined,
  );
  const claimFromLinkRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (claimFromLinkRef.current === undefined) {
      // Read once: reading strips the fragment from the address bar.
      claimFromLinkRef.current = takeOwnerClaimFromLocation();
    }
    const fromLink = claimFromLinkRef.current;
    if (fromLink && tenant?.tenantId && tenant.slug) {
      savePendingOnboardDraft({
        tenantId: tenant.tenantId,
        slug: tenant.slug,
        name: tenant.tenantName ?? "",
        countryCode: tenant.countryCode ?? DEFAULT_SELFSERVE_COUNTRY_CODE,
        ownerClaimToken: fromLink,
      });
      setOwnerClaimToken(fromLink);
      return;
    }
    const draftClaim = ownerClaimTokenFor(
      tenant?.tenantId ?? readPendingOnboardDraft()?.tenantId,
    );
    setOwnerClaimToken(draftClaim ?? fromLink ?? undefined);
  }, [tenant]);

  useEffect(() => {
    if (tenant) {
      return;
    }
    const draft = readPendingOnboardDraft();
    if (!draft) {
      return;
    }
    setSessionTenantId(draft.tenantId);
    setBusinessName(draft.name);
    setCountryCode(draft.countryCode || DEFAULT_SELFSERVE_COUNTRY_CODE);
    setResumedDraft(draft);
    setShowOnboarding(false);
    const shopUrl = slugDerivedShopUrl(draft.slug);
    if (shopUrl) {
      try {
        persistSessionTenantHost(new URL(shopUrl).hostname);
      } catch {
        /* ignore */
      }
    }
  }, [tenant]);

  useEffect(() => {
    if (!hasAccessSession() && !hasSessionPresenceCookie()) {
      return;
    }
    // Already signed in (e.g. revisiting /signup mid-onboarding): send the user
    // to their post-auth destination, which respects business onboarding state.
    void (async () => {
      try {
        const { dest, slug } = await resolveDestinationAfterAuth();
        await completeAuthAndNavigate(dest, slug);
      } catch {
        router.replace(APP_ROUTES.shop);
      }
    })();
  }, [router]);

  const persistTenantId = (raw: string) => {
    const id = raw.trim();
    if (id.length > 0) {
      setSessionTenantId(id);
    } else {
      clearSessionTenantId();
    }
  };

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    setErrorMessage("");
    setSuccessMessage("");
    setVerificationLink(null);
    setRecoveryEmail(null);

    try {
      const id = await ensureTenantResolved();
      if (!id?.trim()) {
        setShowOnboarding(true);
        return;
      }
      persistTenantId(id);
      const result = await registerAccount(name.trim(), email.trim(), password, {
        ownerClaimToken: ownerClaimTokenFor(id) ?? ownerClaimToken,
      });
      markOnboardingQuestionnairePending();
      const flow = await handleRegistrationResult({
        result,
        email,
        password,
        tenantSlug: tenant?.slug,
      });
      if (flow === "signed_in" || flow === "verify_redirect") {
        clearPendingOnboardDraft();
        return;
      }
      clearPendingOnboardDraft();
      const link = result.verificationUrl?.trim();
      if (link) {
        setSuccessMessage(
          `Verify your email for ${result.email}. Use the link below (shown because the API is configured to return it when mail is unavailable).`,
        );
        setVerificationLink(link);
      } else {
        const base = `You're almost done. We sent a link and a 6-digit code to ${result.email}. Check inbox and spam, then open the link or enter the code. If you verify on another device, sign in here afterward.`;
        const localHint =
          process.env.NODE_ENV === "development"
            ? " Locally, if the API has no SMTP, the link is only in the backend terminal (yellow WARN + INFO with the verify URL), not in your inbox."
            : "";
        setSuccessMessage(base + localHint);
        setVerificationLink(null);
      }
    } catch (error) {
      // A duplicate signup is not a dead end: the account may simply never have
      // been verified, so offer the verification and sign-in doors instead of a
      // bare "already exists" with nothing to click.
      if (isAccountExistsError(error)) {
        setRecoveryEmail(email.trim().toLowerCase());
      }
      setErrorMessage(
        error instanceof Error ? error.message : "Sign up failed.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const onOnboardSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsOnboarding(true);
    setErrorMessage("");

    try {
      const urlQ = searchParams.get("url");
      const hostQ = searchParams.get("host");
      const queryCombined =
        [urlQ, hostQ].map((s) => s?.trim()).find((s) => s && s.length > 0) ??
        "";
      const fromQuery = queryCombined
        ? (() => {
            try {
              const withProtocol = queryCombined.includes("://")
                ? queryCombined
                : `https://${queryCombined}`;
              return new URL(withProtocol).hostname?.toLowerCase() ?? null;
            } catch {
              const first = queryCombined
                .split("/")[0]
                ?.split(":")[0]
                ?.trim()
                .toLowerCase();
              return first && first.length > 0 ? first : null;
            }
          })()
        : null;
      const host =
        fromQuery ??
        (typeof window !== "undefined"
          ? window.location.hostname.toLowerCase()
          : null);

      if (!host) {
        setErrorMessage(
          "Could not determine the domain. Please add ?url= with your shop URL.",
        );
        return;
      }

      const handle = shopAddressToSubmit(shopSlug, businessName);
      if (handle.length < 2) {
        setErrorMessage("Use at least two letters or numbers in the shop address.");
        return;
      }

      const result = await onboardBusiness(host, businessName, countryCode, handle);
      if (!result?.tenantId) {
        setErrorMessage(
          "Could not create business. Please try a different name.",
        );
        return;
      }

      setSessionTenantId(result.tenantId);
      // Tell the backend which host to use for verification links
      const shopUrl = slugDerivedShopUrl(result.slug);
      if (shopUrl) {
        try {
          persistSessionTenantHost(new URL(shopUrl).hostname);
        } catch {
          /* ignore */
        }
      }
      savePendingOnboardDraft({
        tenantId: result.tenantId,
        slug: result.slug,
        name: businessName.trim(),
        countryCode,
        ownerClaimToken: result.ownerClaimToken ?? undefined,
      });
      setOwnerClaimToken(result.ownerClaimToken ?? undefined);
      prepareOnboardingForGoogleSignup();

      // If the signup form fields are filled, proceed to register and redirect.
      // Otherwise just hide onboarding — the tenant is now in session, so the
      // user can fill in the form and submit signup normally.
      const hasSignupFields =
        name.trim().length > 0 &&
        email.trim().length > 0 &&
        password.length > 0;

      if (hasSignupFields) {
        const registerResult = await registerAccount(
          name.trim(),
          email.trim(),
          password,
          { ownerClaimToken: result.ownerClaimToken },
        );
        markOnboardingQuestionnairePending();
        const flow = await handleRegistrationResult({
          result: registerResult,
          email,
          password,
          tenantSlug: result.slug,
          shopUrl: shopUrl ?? undefined,
        });
        if (flow === "signed_in" || flow === "verify_redirect") {
          clearPendingOnboardDraft();
          return;
        }

        // Fallback: stay on page (localhost without suffix configured)
        setShowOnboarding(false);
        if (registerResult.status.toLowerCase() === "active") {
          setSuccessMessage(
            `Account ready for ${registerResult.email}. Opening your dashboard…`,
          );
        } else {
          const link = registerResult.verificationUrl?.trim();
          if (link) {
            setSuccessMessage(`Verify your email for ${registerResult.email}.`);
            setVerificationLink(link);
          } else {
            setSuccessMessage(
              `You're almost done. We sent a link and a 6-digit code to ${registerResult.email}. Open the link, or enter the code, to verify.`,
            );
          }
        }
      } else {
        // Fields not filled — user clicked the CTA before entering their
        // details. Redirect to the business subdomain's signup page so the
        // tenant resolves from the hostname (no cross-origin session issues).
        if (shopUrl) {
          const signupParams = new URLSearchParams();
          const qsEmail = searchParams.get("email")?.trim();
          if (qsEmail) signupParams.set("email", qsEmail);
          const qs = signupParams.toString();
          // The shop's host is another origin: carry the owner claim in the fragment.
          window.location.assign(
            withOwnerClaimFragment(
              `${shopUrl}/signup${qs ? `?${qs}` : ""}`,
              result.ownerClaimToken,
            ),
          );
          return;
        }
        // Fallback: stay on page (localhost without suffix configured)
        setShowOnboarding(false);
        setErrorMessage("");
        setResumedDraft({
          tenantId: result.tenantId,
          slug: result.slug,
          name: businessName.trim() || result.slug,
          countryCode,
          createdAt: new Date().toISOString(),
          ownerClaimToken: result.ownerClaimToken ?? undefined,
        });
        const qsEmail2 = searchParams.get("email")?.trim();
        if (qsEmail2) {
          setEmail(qsEmail2);
        }
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Could not create business. Please try again.",
      );
    } finally {
      setIsOnboarding(false);
    }
  };

  return (
    <AuthSplitShell tenant={tenant}>
      <AuthPageHeader
        title={showOnboarding ? "Create your shop" : "Create your account"}
        description={
          showOnboarding
            ? "Name it and pick its web address. You'll be the owner."
            : resumedDraft
              ? `Continue setting up ${resumedDraft.name || resumedDraft.slug}. Confirm your email, then we’ll take you to your dashboard.`
              : "Save carts and check out with your profile."
        }
      />

      {resumedDraft && !tenant ? (
        <div className="mt-4 rounded-2xl border border-[color-mix(in_srgb,var(--auth-accent)_28%,transparent)] bg-[color-mix(in_srgb,var(--auth-accent)_6%,white)] p-4 text-sm dark:bg-[color-mix(in_srgb,var(--auth-accent)_10%,#18181b)]">
          <p className="font-semibold text-foreground">
            Picking up where you left off
          </p>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Your shop{" "}
            <span className="font-medium text-foreground">
              {resumedDraft.name || resumedDraft.slug}
            </span>{" "}
            is already created. Finish your owner account below — no need to
            create another shop.
          </p>
          <button
            type="button"
            className="mt-3 text-xs font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
            onClick={() => {
              clearPendingOnboardDraft();
              clearSessionTenantId();
              setResumedDraft(null);
              setBusinessName("");
              setShowOnboarding(false);
            }}
          >
            Start over with a different shop name
          </button>
        </div>
      ) : null}

      {/* Onboarding CTA for the platform apex only.
          A mapped shop host always has a tenant, so pitching "create a business"
          there invites a shopper to spin up a second shop (F6). */}
      {!showOnboarding && !tenant && !resumedDraft ? (
        <div className="mt-6 rounded-2xl border border-dashed border-[color-mix(in_srgb,var(--auth-accent)_33%,transparent)] bg-[color-mix(in_srgb,var(--auth-accent)_4%,white)] p-4 dark:bg-[color-mix(in_srgb,var(--auth-accent)_7%,#18181b)]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <div
                className="flex size-10 shrink-0 items-center justify-center rounded-2xl"
                style={{
                  backgroundColor: "var(--auth-accent)",
                  color: "var(--auth-accent-ink)",
                }}
              >
                <Store className="size-5" aria-hidden />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">
                  Don&apos;t have a business yet?
                </p>
                <p className="text-[13px] text-muted-foreground">
                  Get your own web address and start selling.
                </p>
              </div>
            </div>
            <button
              type="button"
              className="h-11 w-full shrink-0 rounded-2xl border border-[color-mix(in_srgb,var(--auth-accent)_35%,transparent)] px-4 text-sm font-semibold text-[var(--auth-accent)] transition hover:bg-[color-mix(in_srgb,var(--auth-accent)_10%,transparent)] sm:h-10 sm:w-auto sm:rounded-xl sm:px-3 sm:text-xs"
              onClick={() => {
                setShowOnboarding(true);
                setErrorMessage("");
              }}
            >
              Create your shop
            </button>
          </div>
        </div>
      ) : null}

      {showOnboarding ? (
        <>
          <div className="mt-8 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-300">
            <form className="space-y-4" onSubmit={onOnboardSubmit}>
              <div>
                <label
                  className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted-foreground"
                  htmlFor="onboard-business-name"
                >
                  Business name
                </label>
                <input
                  id="onboard-business-name"
                  className={authInputClassName}
                  placeholder="Sunrise Bakery"
                  value={businessName}
                  onChange={(event) => setBusinessName(event.target.value)}
                  autoComplete="organization"
                  required
                />
              </div>
              <ShopAddressField
                id="onboard-shop-address"
                businessName={businessName}
                value={shopSlug}
                onChange={editShopSlug}
                inputClassName={authInputClassName}
                labelClassName="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted-foreground"
                disabled={isOnboarding}
              />
              <div>
                <label
                  className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted-foreground"
                  htmlFor="onboard-country"
                >
                  Where do you operate?
                </label>
                <SelfServeCountrySelect
                  id="onboard-country"
                  className={authInputClassName}
                  value={countryCode}
                  onChange={setCountryCode}
                  countries={countries}
                  disabled={isOnboarding}
                />
              </div>
              <button
                type="submit"
                className={primaryCtaClass}
                disabled={isOnboarding}
              >
                {isOnboarding
                  ? "Creating business…"
                  : "Create business & sign up"}
              </button>
            </form>
          </div>
          <button
            type="button"
            className="mt-3 w-full text-xs font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
            onClick={() => {
              setShowOnboarding(false);
              setErrorMessage(AUTH_TENANT_RESOLVE_ERROR);
            }}
          >
            Back to sign up
          </button>
        </>
      ) : (
        <>
          {(tenant || resumedDraft) ? (
            <div className="mt-8 space-y-4">
              <GoogleAuthButton
                intent="sign_up"
                businessId={
                  tenant?.tenantId ??
                  resumedDraft?.tenantId ??
                  getSessionTenantId()
                }
                next={APP_ROUTES.business}
                ownerClaimToken={ownerClaimToken ?? resumedDraft?.ownerClaimToken}
                requireTenantSso
                ssoProviders={tenant?.authConfig?.ssoProviders}
                withDivider
              />
            </div>
          ) : null}
        <form className={cn(tenant || resumedDraft ? "space-y-4" : "mt-8 space-y-4")} onSubmit={onSubmit}>
          <div>
            <label
              className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted-foreground"
              htmlFor="signup-name"
            >
              Full name
            </label>
            <input
              id="signup-name"
              className={authInputClassName}
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              required
            />
          </div>
          <div>
            <label
              className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted-foreground"
              htmlFor="signup-email"
            >
              Email
            </label>
            <input
              id="signup-email"
              className={authInputClassName}
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
            />
          </div>
          <div>
            <label
              className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted-foreground"
              htmlFor="signup-password"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="signup-password"
                className={cn(authInputClassName, "pr-12")}
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
              <button
                type="button"
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-muted-foreground transition hover:bg-black/[0.04] hover:text-foreground dark:hover:bg-white/10"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              At least 8 characters.
            </p>
          </div>
          <button
            type="submit"
            className={primaryCtaClass}
            disabled={isSubmitting}
          >
            {isSubmitting ? "Creating account…" : "Submit"}
          </button>
        </form>
        </>
      )}

      {successMessage ? (
        <div className="mt-6 space-y-3">
          <AuthAlert variant="success">{successMessage}</AuthAlert>
          {verificationLink ? (
            <div className="rounded-2xl border border-black/[0.06] bg-white/70 p-4 text-sm backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.04]">
              <p className="font-semibold text-foreground">Verification link</p>
              <a
                href={verificationLink}
                className="mt-2 block break-all font-medium text-[var(--auth-accent)] underline underline-offset-2 hover:opacity-90"
              >
                Open in this browser
              </a>
              <p className="mt-2 break-all font-mono text-xs text-muted-foreground">
                {verificationLink}
              </p>
            </div>
          ) : null}
          <Button
            variant="outline"
            className="h-12 w-full rounded-2xl border-2"
            asChild
          >
            <Link
              href={`${APP_ROUTES.verifyEmail}?email=${encodeURIComponent(email.trim())}`}
            >
              Open verification page
            </Link>
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            Already verified?{" "}
            <Link
              href={`${APP_ROUTES.staffLogin}?mode=office&email=${encodeURIComponent(email.trim())}&next=${encodeURIComponent(APP_ROUTES.business)}`}
              className="font-medium text-[var(--auth-accent)] underline-offset-2 hover:underline"
            >
              Continue to your account
            </Link>
          </p>
        </div>
      ) : null}

      {errorMessage ? (
        <div className="mt-5 space-y-3">
          <AuthAlert variant="error">{errorMessage}</AuthAlert>
          {recoveryEmail ? (
            <div className="space-y-3">
              <Button
                variant="outline"
                className="h-12 w-full rounded-2xl border-2"
                asChild
              >
                <Link
                  href={`${APP_ROUTES.verifyEmail}?email=${encodeURIComponent(recoveryEmail)}`}
                >
                  Open verification page
                </Link>
              </Button>
              <p className="text-center text-sm text-muted-foreground">
                Already verified?{" "}
                <Link
                  href={`${APP_ROUTES.staffLogin}?mode=office&email=${encodeURIComponent(recoveryEmail)}&next=${encodeURIComponent(APP_ROUTES.business)}`}
                  className="font-medium text-[var(--auth-accent)] underline-offset-2 hover:underline"
                >
                  Continue to your account
                </Link>
              </p>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="mt-10 flex items-center justify-between gap-4 border-t border-black/[0.06] pt-6 text-sm dark:border-white/10">
        <span className="text-muted-foreground">Already have an account?</span>
        <Link
          href={`${APP_ROUTES.staffLogin}?mode=office&next=${encodeURIComponent(APP_ROUTES.business)}`}
          className="font-semibold underline decoration-[var(--auth-accent)] decoration-2 underline-offset-4 hover:opacity-90"
        >
          Sign in
        </Link>
      </div>
    </AuthSplitShell>
  );
}

export default function SignupPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
          Loading…
        </div>
      }
    >
      <SignupPageContent />
    </Suspense>
  );
}
