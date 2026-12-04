"use client";

import { useCallback, useEffect, useState } from "react";
import { Globe, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { DASHBOARD_SECTION_SURFACE } from "@/components/dashboard-page-ui";
import { showThemedConfirmToast } from "@/components/super-admin/themed-confirm-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiRequestError } from "@/lib/api";
import {
  allowPrintBridgeSite,
  dismissPrintBridgeSite,
  fetchPrintBridgeSites,
  normaliseSiteInput,
  removePrintBridgeSite,
  type PrintBridgeSites,
} from "@/lib/print-bridge-sites-api";
import { cn } from "@/lib/utils";

function formatWhen(ms: number): string {
  return new Date(ms).toLocaleString("en-KE", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Nairobi",
  });
}

/** The address without `https://`, as people read it. */
function siteLabel(origin: string): string {
  return origin.replace(/^https:\/\//, "");
}

/**
 * Settings → Desktop → "Printing from websites" (ADR 0075). The printer helper on
 * this PC serves kiosk.ke sites without asking; any other website — a shop's own
 * domain — needs an owner's yes here before it can print or open the drawer.
 * The shell keeps the list; this card shows it and relays the clicks.
 */
export function PrintBridgeSitesCard() {
  const [sites, setSites] = useState<PrintBridgeSites | null>(null);
  const [hidden, setHidden] = useState(false);
  const [acting, setActing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [draftError, setDraftError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setSites(await fetchPrintBridgeSites());
    } catch (e) {
      // No settings permission: the card is not for this person.
      if (e instanceof ApiRequestError && (e.status === 403 || e.status === 401)) {
        setHidden(true);
        return;
      }
      setSites({ approved: [], pending: [], unavailable: true });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function run(key: string, action: () => Promise<PrintBridgeSites>, done?: string) {
    setActing(key);
    try {
      const next = await action();
      if (next.rejected) {
        toast.message(next.rejected);
        return false;
      }
      setSites(next);
      if (done) toast.success(done);
      return true;
    } catch {
      toast.error("The desktop app did not answer. Try again in a moment.");
      return false;
    } finally {
      setActing(null);
    }
  }

  async function onAddDraft() {
    const parsed = normaliseSiteInput(draft);
    if ("error" in parsed) {
      setDraftError(parsed.error);
      return;
    }
    setDraftError(null);
    const ok = await run(
      "draft",
      () => allowPrintBridgeSite(parsed.origin),
      `${siteLabel(parsed.origin)} can now print on this PC.`,
    );
    if (ok) setDraft("");
  }

  function onRemove(origin: string) {
    showThemedConfirmToast({
      id: `print-bridge-remove-${origin}`,
      title: `Stop ${siteLabel(origin)} printing on this PC?`,
      description:
        "Tills open on that site will show receipts on screen only, and cannot open the cash drawer, until it is allowed again.",
      confirmLabel: "Remove",
      onConfirm: async () => {
        await run(origin, () => removePrintBridgeSite(origin), `${siteLabel(origin)} removed.`);
      },
    });
  }

  if (hidden || !sites) return null;

  return (
    <section className={cn(DASHBOARD_SECTION_SURFACE, "p-4")}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold">
              <Globe className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              Printing from websites
            </h2>
            <p className="mt-0.5 pl-6 text-xs text-muted-foreground">
              kiosk.ke sites can always use this PC&apos;s receipt printer and cash drawer. Any
              other website — such as your shop&apos;s own domain — needs your yes here first.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={acting !== null}
            onClick={() => void refresh()}
          >
            <RefreshCw className="size-3.5" />
            Refresh
          </Button>
        </div>

        {sites.unavailable ? (
          <p className="text-xs text-muted-foreground">
            The desktop app did not answer, so the list cannot be shown right now.
          </p>
        ) : (
          <>
            {sites.pending.length > 0 ? (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-foreground">Asking to print</p>
                <ul className="space-y-1.5">
                  {sites.pending.map((p) => (
                    <li
                      key={p.origin}
                      className="flex flex-wrap items-center justify-between gap-2 border border-border/60 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{siteLabel(p.origin)}</p>
                        <p className="text-xs text-muted-foreground">
                          Last tried {formatWhen(p.lastSeen)}
                          {p.requests > 1 ? ` · ${p.requests} times` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          disabled={acting !== null}
                          onClick={() =>
                            void run(
                              p.origin,
                              () => allowPrintBridgeSite(p.origin),
                              `${siteLabel(p.origin)} can now print on this PC.`,
                            )
                          }
                        >
                          {acting === p.origin ? (
                            <Loader2 className="size-3.5 animate-spin" aria-hidden />
                          ) : null}
                          Allow
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={acting !== null}
                          onClick={() => void run(p.origin, () => dismissPrintBridgeSite(p.origin))}
                        >
                          Don&apos;t allow
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted-foreground">
                  Only allow a site you recognise — an allowed site can print and open the cash drawer.
                </p>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <p className="text-xs font-medium text-foreground">Allowed on this PC</p>
              {sites.approved.length === 0 ? (
                <p className="text-xs text-muted-foreground">None yet.</p>
              ) : (
                <ul className="space-y-1.5">
                  {sites.approved.map((a) => (
                    <li
                      key={a.origin}
                      className="flex flex-wrap items-center justify-between gap-2 border border-border/60 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{siteLabel(a.origin)}</p>
                        <p className="text-xs text-muted-foreground">
                          Allowed {formatWhen(a.approvedAt)}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={acting !== null}
                        onClick={() => onRemove(a.origin)}
                      >
                        Remove
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <form
              className="space-y-1"
              onSubmit={(e) => {
                e.preventDefault();
                void onAddDraft();
              }}
            >
              <label htmlFor="print-bridge-site" className="text-xs font-medium text-foreground">
                Allow your shop&apos;s website
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <Input
                  id="print-bridge-site"
                  className="h-8 min-w-[14rem] flex-1 text-sm"
                  placeholder="shop.example.co.ke"
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={draft}
                  disabled={acting !== null}
                  aria-invalid={draftError ? true : undefined}
                  aria-describedby={draftError ? "print-bridge-site-error" : undefined}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    if (draftError) setDraftError(null);
                  }}
                />
                <Button type="submit" size="sm" disabled={acting !== null || !draft.trim()}>
                  {acting === "draft" ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
                  Allow
                </Button>
              </div>
              {draftError ? (
                <p id="print-bridge-site-error" role="alert" className="text-xs text-destructive">
                  {draftError}
                </p>
              ) : null}
            </form>
          </>
        )}
      </div>
    </section>
  );
}
