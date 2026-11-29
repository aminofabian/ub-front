"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type MouseEvent, type ReactNode } from "react";

import styles from "@/components/storefront/storefront-account-link.module.css";
import { useStorefrontSignIn, buildStorefrontSignInHref, type StorefrontSignInPhase } from "@/components/storefront/storefront-sign-in-sheet";
import { useStorefrontStaffEditOptional } from "@/components/storefront/storefront-staff-edit";
import {
  useClientHasSession,
  useClientSessionReady,
} from "@/hooks/use-client-session";
import { APP_ROUTES } from "@/lib/config";
import { isShopNextPath } from "@/lib/post-auth-destination";
import { useSessionRestoreFailed } from "@/lib/session-restore-status";

export const STOREFRONT_LOGIN_HREF = buildStorefrontSignInHref({
  next: APP_ROUTES.shopAccount,
});
export const STOREFRONT_SIGNUP_HREF = buildStorefrontSignInHref({
  next: APP_ROUTES.shopAccount,
  signup: true,
});

const SIGN_IN_CUE_KEY = "kiosk.signin.cue";
/** One decision per page load, shared by every header that renders the door. */
let signInCueDecision: boolean | null = null;

function shouldPlaySignInCue(): boolean {
  if (signInCueDecision !== null) {
    return signInCueDecision;
  }
  try {
    signInCueDecision =
      window.sessionStorage.getItem(SIGN_IN_CUE_KEY) !== "1";
    window.sessionStorage.setItem(SIGN_IN_CUE_KEY, "1");
  } catch {
    signInCueDecision = false;
  }
  return signInCueDecision;
}

/**
 * Class for the one-time cue on the sign-in door. Empty until the session is
 * known to be signed out, and empty on every later page in the same tab.
 */
export function useSignInCueClass(signedOut: boolean): string {
  const ready = useClientSessionReady();
  const [play, setPlay] = useState(false);

  useEffect(() => {
    if (ready && signedOut && shouldPlaySignInCue()) {
      setPlay(true);
    }
  }, [ready, signedOut]);

  return play && signedOut ? styles.cue : "";
}

/**
 * Account entry point for storefront theme headers: signed-in shoppers go to
 * their account, everyone else is sent to sign in (which links on to sign up).
 *
 * Phase 2 (D3): the login/signup `next` becomes the *current* path (allowlisted,
 * including the host root `/`) so signing in returns the shopper to the page
 * they were reading; the account page is the fallback. When the sign-in sheet
 * provider is mounted and hydrated, clicks are intercepted and the sheet opens
 * in place instead of navigating.
 *
 * Staff editing the shop (Edit shop chrome) jump straight to the workspace with
 * a hard navigation — soft-routing through `/shop/account` throws removeChild
 * when tearing down StorefrontShell.
 */
export function useStorefrontAccountLink(): {
  signedIn: boolean;
  href: string;
  label: string;
  signUpHref: string;
  /**
   * Click handler for the account link. Prevents navigation and opens the sheet
   * when it is available; a no-op otherwise so the `<a href>` fallback wins.
   */
  onActivate: (event: MouseEvent<HTMLAnchorElement>) => void;
  /**
   * Click handler for the sign-up link. Same contract, but opens the sheet on
   * the create-account form — the two doors used to be the same URL, so a
   * shopper who tapped "Sign up" got a sign-in form.
   */
  onSignUpActivate: (event: MouseEvent<HTMLAnchorElement>) => void;
} {
  const ready = useClientSessionReady();
  const hasSession = useClientHasSession();
  const restoreFailed = useSessionRestoreFailed();
  const pathname = usePathname();
  const { available, open, hasPresence } = useStorefrontSignIn();
  const staffEdit = useStorefrontStaffEditOptional();

  // D8 (§10): the server-rendered presence hint keeps the signed-in label
  // through hydration; a failed cookie-only restore downgrades it to
  // "Sign in" once the client knows the hint is stale.
  const clientSignedIn = ready && hasSession;
  const signedIn = clientSignedIn || (hasPresence && !restoreFailed);
  // The staff-edit provider wraps every storefront visitor, so its presence
  // says nothing about who is signed in. Only staff who may edit the shop get
  // the workspace door; shoppers keep "Account", and other staff reach their
  // role home through `/shop/account`, which forwards them.
  const staffOnFloor = Boolean(staffEdit?.canEdit && signedIn);

  const next = isShopNextPath(pathname) ? pathname : APP_ROUTES.shopAccount;

  const openFor = (
    event: MouseEvent<HTMLAnchorElement>,
    phase: StorefrontSignInPhase,
  ) => {
    if (staffOnFloor) {
      event.preventDefault();
      window.location.assign(APP_ROUTES.business);
      return;
    }
    // Signed-in shoppers go straight to the account page — no sheet. The
    // optimistic presence hint is not enough: clicks during the restore window
    // open the sheet, which is the right door for a possibly-stale hint.
    if (clientSignedIn) {
      return;
    }
    if (!available) {
      return;
    }
    event.preventDefault();
    open({ reason: "header", next, initialPhase: phase });
  };

  return {
    signedIn,
    href: staffOnFloor
      ? APP_ROUTES.business
      : signedIn
        ? APP_ROUTES.shopAccount
        : buildStorefrontSignInHref({ path: next, next }),
    label: staffOnFloor ? "Workspace" : signedIn ? "Account" : "Sign in",
    signUpHref: buildStorefrontSignInHref({ path: next, next, signup: true }),
    onActivate: (event) => openFor(event, "credentials"),
    onSignUpActivate: (event) => openFor(event, "signup"),
  };
}

export function StorefrontAccountLink({
  className,
  signUpClassName,
  signUpLabel = "Sign up",
  showLabel = false,
  labelClassName,
  children,
}: {
  className?: string;
  /** Set to also render a sign-up link for signed-out shoppers. */
  signUpClassName?: string;
  signUpLabel?: string;
  /**
   * Render the theme label next to a custom glyph.
   *
   * Icon-only headers are the one place a shopper cannot tell an account
   * glyph from a wishlist, so the word stays visible: "Sign in" before a
   * session, "Account" after it. Every theme keeps its own styling.
   */
  showLabel?: boolean;
  /** Class for the visible label rendered by {@link showLabel}. */
  labelClassName?: string;
  /** Theme glyph rendered instead of the text label. */
  children?: ReactNode;
}) {
  const { href, label, signedIn, signUpHref, onActivate, onSignUpActivate } =
    useStorefrontAccountLink();
  const cueClass = useSignInCueClass(!signedIn);

  return (
    <>
      <Link
        href={href}
        className={cueClass ? `${className ?? ""} ${cueClass}` : className}
        aria-label={label}
        onClick={onActivate}
      >
        {children ? (
          <>
            {children}
            {showLabel ? (
              <span className={labelClassName}>{label}</span>
            ) : null}
          </>
        ) : (
          label
        )}
      </Link>
      {signUpClassName && !signedIn ? (
        <span className={styles.signUpWrap}>
          <Link
            href={signUpHref}
            className={signUpClassName}
            onClick={onSignUpActivate}
          >
            {signUpLabel}
          </Link>
        </span>
      ) : null}
    </>
  );
}

/**
 * Sign-up door for surfaces that render their own markup — the newsletter and
 * subscribe panels in the store themes.
 *
 * Same contract as {@link useStorefrontAccountLink}: the `<a href>` works without
 * JS, and the click opens the sheet on the create-account form when the provider
 * is mounted. `label`/`href` flip to the account page for a signed-in shopper, so
 * a panel never offers to create an account that already exists.
 *
 * These panels used to be forms that stored nothing, so a shopper could
 * "subscribe", see a confirmation, and never become a record (F8).
 */
export function useStorefrontSignUpDoor(): {
  href: string;
  label: string;
  onActivate: (event: MouseEvent<HTMLAnchorElement>) => void;
} {
  const ready = useClientSessionReady();
  const hasSession = useClientHasSession();
  const restoreFailed = useSessionRestoreFailed();
  const pathname = usePathname();
  const { available, open, hasPresence } = useStorefrontSignIn();

  const clientSignedIn = ready && hasSession;
  const signedIn = clientSignedIn || (hasPresence && !restoreFailed);
  const next = isShopNextPath(pathname) ? pathname : APP_ROUTES.shopAccount;

  return {
    href: signedIn
      ? APP_ROUTES.shopAccount
      : buildStorefrontSignInHref({ path: next, next, signup: true }),
    label: signedIn ? "Your account" : "Create an account",
    onActivate: (event) => {
      if (signedIn || !available) {
        return;
      }
      event.preventDefault();
      // "header" is the in-chrome bucket: not apex, not landing, so the sheet
      // keeps the shopper on the page they signed up from.
      open({ reason: "header", next, initialPhase: "signup" });
    },
  };
}
