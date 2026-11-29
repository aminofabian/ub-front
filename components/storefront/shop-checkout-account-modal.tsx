"use client";

import { useEffect, useState } from "react";

import {
  UnifiedSignInForm,
  grainSheetLead,
  grainSheetTitle,
} from "@/components/storefront/storefront-sign-in-sheet";
import { grainBowlFontVariables } from "@/components/storefront/templates/store/grain-bowl-fonts";
import styles from "@/components/storefront/templates/store/grain-bowl.module.css";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { APP_ROUTES } from "@/lib/config";
import type { StorefrontSignInPhase } from "@/lib/storefront-sign-in-href";
import { isGrainBowlStoreTheme } from "@/lib/storefront-theme-detect";
import { cn } from "@/lib/utils";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialPhone?: string;
  onSignedIn?: () => void;
  onContinueAsGuest?: () => void;
};

/**
 * Checkout account door. It renders the storefront's single sign-in component
 * (`UnifiedSignInForm`) — the same one the header sheet and the account page use —
 * so phone/email/PIN behaves identically wherever a shopper signs in.
 */
export function ShopCheckoutAccountModal({
  open,
  onOpenChange,
  initialPhone,
  onSignedIn,
  onContinueAsGuest,
}: Props) {
  const grain = isGrainBowlStoreTheme();
  const [phase, setPhase] = useState<StorefrontSignInPhase>("credentials");
  useEffect(() => {
    if (!open) setPhase("credentials");
  }, [open]);
  const title =
    grain && phase !== "credentials" ? grainSheetTitle(phase, "shopper") : null;
  const lead =
    grain && phase !== "credentials" ? grainSheetLead(phase, "shopper", "") : null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "z-[90] max-w-md gap-0 overflow-hidden p-0 sm:max-w-lg",
          grain && cn(styles.signInSheet, grainBowlFontVariables),
        )}
        overlayClassName="z-[89]"
      >
        <div
          className={
            grain
              ? styles.signInHead
              : "border-b border-border/60 px-5 pb-4 pt-5 sm:px-6"
          }
        >
          <DialogHeader className="space-y-1.5 text-left">
            <DialogTitle className={grain ? styles.signInTitle : "text-xl tracking-tight"}>
              {grain ? (title ?? "Keep this order") : "Sign in or create an account"}
            </DialogTitle>
            <DialogDescription className={grain ? styles.signInLead : "text-[14px] leading-relaxed"}>
              {grain
                ? (lead ??
                  "Phone or email, then your PIN. Or continue as a guest and we'll still pack it.")
                : "Use your phone or email. We'll save your details and keep this order on your account — or continue as a guest."}
            </DialogDescription>
          </DialogHeader>
        </div>
        <div className={grain ? styles.signInBody : "px-5 py-5 sm:px-6"}>
          <UnifiedSignInForm
            key={`${open}-${initialPhone ?? ""}`}
            initialPhone={initialPhone}
            nextPath={APP_ROUTES.shopCheckout}
            onSignedIn={() => {
              onOpenChange(false);
              onSignedIn?.();
            }}
            onPhaseChange={grain ? setPhase : undefined}
          />
          {!grain && onContinueAsGuest ? (
            <button
              type="button"
              className="mt-4 w-full text-center text-[13px] font-medium text-muted-foreground underline-offset-2 hover:underline"
              onClick={() => {
                onOpenChange(false);
                onContinueAsGuest();
              }}
            >
              Continue as guest
            </button>
          ) : null}
        </div>
        {grain && onContinueAsGuest ? (
          <div className={styles.signInFoot}>
            <button
              type="button"
              className={styles.signInGuest}
              onClick={() => {
                onOpenChange(false);
                onContinueAsGuest();
              }}
            >
              Continue as guest
            </button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
