"use client";

import Link from "next/link";
import { AlertTriangle, Check, Copy, KeyRound } from "lucide-react";
import { useState } from "react";

import { useDashboard } from "@/components/dashboard-provider";
import { Button } from "@/components/ui/button";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";
import { IS_DESKTOP } from "@/lib/runtime";
import { cn } from "@/lib/utils";

import { DesktopLicensePurchaseDialog } from "./desktop-license-purchase-dialog";
import { useDesktopLicense } from "./desktop-license-provider";

/** First 16 hex characters in groups of four, e.g. "A1B2-C3D4-E5F6-7890". */
function shortMachineId(id: string): string {
  const head = id.replace(/[^0-9a-f]/gi, "").slice(0, 16).toUpperCase();
  return head.match(/.{1,4}/g)?.join("-") ?? head;
}

/**
 * Sticky license / trial banner for the desktop SKU (DESKTOP_INSTALLATION.md §10).
 * Shows this computer's machine id and lets the owner buy a licence in place
 * (ADR 0073).
 */
export function DesktopLicenseBanner() {
  const { status, loading, refresh } = useDesktopLicense();
  const { me } = useDashboard();
  const [buyOpen, setBuyOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!IS_DESKTOP || loading || !status) return null;

  const showBanner =
    status.readOnly ||
    status.state === "trial" ||
    status.state === "expired" ||
    status.state === "trial_expired" ||
    status.state === "invalid";

  if (!showBanner && !buyOpen) return null;

  const isError =
    status.readOnly ||
    status.state === "expired" ||
    status.state === "trial_expired" ||
    status.state === "invalid";

  const canBuy = hasPermission(me?.permissions, Permission.BusinessManageSettings);
  const machineId = status.machineId ?? "";

  async function copyMachineId() {
    if (!machineId) return;
    try {
      await navigator.clipboard.writeText(machineId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the id stays visible to read out.
    }
  }

  return (
    <>
      {showBanner ? (
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2.5 text-sm sm:px-6",
            isError
              ? "border-destructive/30 bg-destructive/10 text-destructive"
              : "border-amber-500/30 bg-amber-500/10 text-amber-950 dark:text-amber-100",
          )}
          role="status"
        >
          <div className="flex min-w-0 items-start gap-2">
            {isError ? (
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            ) : (
              <KeyRound className="mt-0.5 size-4 shrink-0" aria-hidden />
            )}
            <div className="min-w-0">
              <p className="leading-snug">{status.message}</p>
              {machineId ? (
                <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs opacity-80">
                  <span>Machine ID</span>
                  <span className="font-mono" title={machineId}>
                    {shortMachineId(machineId)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyMachineId()}
                    className="inline-flex items-center gap-1 rounded px-1 underline-offset-2 hover:underline"
                    aria-label="Copy the full machine ID"
                  >
                    {copied ? <Check className="size-3" aria-hidden /> : <Copy className="size-3" aria-hidden />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </p>
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canBuy ? (
              <Button
                type="button"
                size="sm"
                variant={isError ? "destructive" : "default"}
                onClick={() => setBuyOpen(true)}
              >
                Get a licence
              </Button>
            ) : null}
            <Button asChild size="sm" variant={canBuy ? "ghost" : isError ? "destructive" : "secondary"}>
              <Link href={APP_ROUTES.desktopSettings}>
                {canBuy ? "I have a key" : status.readOnly ? "Renew license" : "License settings"}
              </Link>
            </Button>
          </div>
        </div>
      ) : null}
      {canBuy ? (
        <DesktopLicensePurchaseDialog
          open={buyOpen}
          onOpenChange={setBuyOpen}
          onInstalled={() => void refresh()}
        />
      ) : null}
    </>
  );
}
