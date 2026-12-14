"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Eye, EyeOff, Info, Loader2, LogIn, ShieldCheck, Store } from "lucide-react";
import { toast } from "sonner";

import { useDashboard } from "@/components/dashboard-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiRequestError } from "@/lib/api";
import {
  fetchDesktopSetupStatus,
  fetchDesktopSyncSummary,
  reconnectDesktop,
  repairDesktopCloudSessionAuto,
  runDesktopSyncFlush,
  runDesktopSyncFull,
  type DesktopSetupStatus,
} from "@/lib/desktop-api";
import { IS_DESKTOP } from "@/lib/runtime";

/** Where the repair dialog lives so the banner and the cashier pill share it. */
export const DESKTOP_SESSION_REPAIR_EVENT = "kiosk:desktop-session-repair";

const POLL_MS = 20_000;
const POST_REPAIR_QUIET_MS = 45_000;

type DesktopSessionRepairContextValue = {
  expired: boolean;
  checking: boolean;
  openRepair: (message?: string) => void;
};

const FALLBACK_REPAIR: DesktopSessionRepairContextValue = {
  expired: false,
  checking: false,
  openRepair: (message) => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(
      new CustomEvent<{ message?: string }>(DESKTOP_SESSION_REPAIR_EVENT, {
        detail: { message },
      }),
    );
  },
};

const DesktopSessionRepairContext =
  createContext<DesktopSessionRepairContextValue | null>(null);

/**
 * Desktop only. The sync bar and the cashier pill use this to open the same
 * online-shop sign-in dialog instead of sending a cashier to Settings.
 */
export function useDesktopSessionRepair(): DesktopSessionRepairContextValue {
  return useContext(DesktopSessionRepairContext) ?? FALLBACK_REPAIR;
}

type CurrentUser = {
  name: string;
  email: string;
  ownerOrAdmin: boolean;
};

/**
 * Desktop only. Watches the till's sync health, lets a signed-in owner/admin
 * repair silently from the local sign-in the backend remembers, and otherwise
 * opens the shop sign-in dialog. Mount inside DashboardProvider; it also
 * exposes the dialog to the banner and cashier pill.
 */
export function DesktopSessionRepairProvider({ children }: { children: ReactNode }) {
  const { me } = useDashboard();
  const [expired, setExpired] = useState(false);
  const [checking, setChecking] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMessage, setDialogMessage] = useState<string | undefined>(undefined);

  const expiredRef = useRef(false);
  const autoDoneRef = useRef(false);
  const autoInFlightRef = useRef(false);
  const suppressUntilRef = useRef(0);
  const currentUserIdRef = useRef<string | null>(null);
  const lastUserIdRef = useRef<string | null>(null);

  const roleKey = me?.role?.key?.trim().toLowerCase() ?? "";
  const currentUser: CurrentUser | null = me
    ? {
        name: me.name,
        email: me.email,
        ownerOrAdmin: roleKey === "owner" || roleKey === "admin",
      }
    : null;

  const handleRepaired = useCallback(() => {
    autoDoneRef.current = true;
    suppressUntilRef.current = Date.now() + POST_REPAIR_QUIET_MS;
    expiredRef.current = false;
    setExpired(false);
    setDialogOpen(false);
    setDialogMessage(undefined);
  }, []);

  const openRepair = useCallback((message?: string) => {
    autoDoneRef.current = true;
    setDialogMessage(message);
    setDialogOpen(true);
  }, []);

  const handleDialogOpenChange = useCallback((open: boolean) => {
    setDialogOpen(open);
    if (!open) {
      // A dismissal is a decision: keep the bar, but do not reopen the dialog
      // on the next poll for the same expiry.
      autoDoneRef.current = true;
    }
  }, []);

  const attemptAutoRepair = useCallback(async () => {
    if (
      !IS_DESKTOP ||
      autoInFlightRef.current ||
      autoDoneRef.current ||
      !currentUserIdRef.current
    ) {
      return;
    }
    const userId = currentUserIdRef.current;
    autoInFlightRef.current = true;
    setChecking(true);
    try {
      const result = await repairDesktopCloudSessionAuto();
      if (currentUserIdRef.current !== userId) return;
      if (result.status === "REPAIRED") {
        handleRepaired();
        toast.success("Online shop reconnected. Uploads are back on.");
      } else if (result.status === "NEEDS_LOGIN" || result.status === "FAILED") {
        if (!autoDoneRef.current) {
          autoDoneRef.current = true;
          setDialogMessage(result.message ?? undefined);
          setDialogOpen(true);
        }
      } else if (result.status === "NOT_CONNECTED") {
        autoDoneRef.current = true;
      }
      // UNREACHABLE: leave autoDone false so the next poll/online event retries.
    } catch {
      // Network or backend busy: the bar stays, and the next poll retries.
    } finally {
      autoInFlightRef.current = false;
      setChecking(false);
    }
  }, [handleRepaired]);

  useEffect(() => {
    currentUserIdRef.current = me?.id ?? null;
    if (!me?.id) return;
    if (lastUserIdRef.current === me.id) return;
    lastUserIdRef.current = me.id;
    autoDoneRef.current = false;
    expiredRef.current = false;
    setExpired(false);
    setChecking(false);
    setDialogOpen(false);
    setDialogMessage(undefined);
  }, [me?.id]);

  useEffect(() => {
    if (!IS_DESKTOP || !me?.id) return;
    let cancelled = false;

    const load = async () => {
      if (document.hidden) return;
      try {
        const summary = await fetchDesktopSyncSummary();
        if (cancelled) return;
        const nowExpired = Boolean(summary.connected && summary.sessionExpired);

        if (!nowExpired) {
          if (expiredRef.current) {
            expiredRef.current = false;
            setExpired(false);
            setDialogOpen(false);
            setDialogMessage(undefined);
            autoDoneRef.current = false;
          }
          return;
        }

        if (Date.now() < suppressUntilRef.current) return;

        if (!expiredRef.current) {
          expiredRef.current = true;
          setExpired(true);
          autoDoneRef.current = false;
        }
        if (!autoDoneRef.current) {
          void attemptAutoRepair();
        }
      } catch {
        // Backend restarting — keep the last known state.
      }
    };

    void load();
    const id = window.setInterval(() => {
      void load();
    }, POLL_MS);
    const onWake = () => {
      void load();
    };
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("online", onWake);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("online", onWake);
    };
  }, [attemptAutoRepair, me?.id]);

  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      openRepair(detail?.message);
    };
    window.addEventListener(DESKTOP_SESSION_REPAIR_EVENT, onOpen);
    return () => {
      window.removeEventListener(DESKTOP_SESSION_REPAIR_EVENT, onOpen);
    };
  }, [openRepair]);

  const value = useMemo<DesktopSessionRepairContextValue>(
    () => ({ expired, checking, openRepair }),
    [checking, expired, openRepair],
  );

  return (
    <DesktopSessionRepairContext.Provider value={value}>
      {children}
      {IS_DESKTOP ? (
        <DesktopSessionRepairDialog
          open={dialogOpen}
          onOpenChange={handleDialogOpenChange}
          onRepaired={handleRepaired}
          hint={dialogMessage}
          currentUser={currentUser}
        />
      ) : null}
    </DesktopSessionRepairContext.Provider>
  );
}

function desktopCloudOrigin(status: DesktopSetupStatus): string {
  const stored = status.cloudOrigin?.trim();
  if (stored) return stored;
  const host = status.shopHost?.trim();
  if (!host) return "";
  return host.includes("://") ? host : `https://${host}`;
}

function repairErrorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) {
    if (error.status === 401 || error.status === 403) {
      return "That sign-in did not open the online shop. Use the shop owner or admin account and try again.";
    }
    if (error.status === 409) {
      return "This PC is already connected. Close this and press Sync now once.";
    }
    if (error.status >= 500) {
      return "The online shop could not finish the sign-in. Try again in a moment.";
    }
    if (error.message) return error.message;
  }
  if (error instanceof TypeError) {
    return "Could not reach the online shop. Check this PC's internet connection, then try again.";
  }
  if (error instanceof Error && error.message) return error.message;
  return "Could not reconnect. Check this PC's internet connection, then try again.";
}

function DesktopSessionRepairDialog({
  open,
  onOpenChange,
  onRepaired,
  hint,
  currentUser,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRepaired: () => void;
  hint?: string;
  currentUser: CurrentUser | null;
}) {
  const [shop, setShop] = useState<DesktopSetupStatus | null>(null);
  const [origin, setOrigin] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const suggestedEmailRef = useRef(currentUser?.ownerOrAdmin ? currentUser.email : "");

  suggestedEmailRef.current = currentUser?.ownerOrAdmin ? currentUser.email : "";

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError(null);
    setPassword("");
    setShowPassword(false);
    setEmail(suggestedEmailRef.current);
    fetchDesktopSetupStatus()
      .then((status) => {
        if (cancelled) return;
        setShop(status);
        setOrigin(desktopCloudOrigin(status));
      })
      .catch(() => {
        if (!cancelled) {
          setShop(null);
          setOrigin("");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const ownerOrAdmin = currentUser?.ownerOrAdmin ?? false;
  const showHint = Boolean(hint) && (currentUser ? ownerOrAdmin : true);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const cleanEmail = email.trim();
    const cleanOrigin = (origin || (shop ? desktopCloudOrigin(shop) : "")).trim();
    if (!cleanEmail) {
      setError("Enter the online shop owner email.");
      return;
    }
    if (!password) {
      setError("Enter the online shop password.");
      return;
    }
    if (!cleanOrigin) {
      setError(
        "This PC has no online-shop address yet. Open Settings → Desktop and connect it there first.",
      );
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const result = await reconnectDesktop(cleanOrigin, cleanEmail, password);
      toast.success(result.message || "Online shop reconnected.");
      setPassword("");
      void runDesktopSyncFull().catch(() => {});
      void runDesktopSyncFlush().catch(() => {});
      onRepaired();
    } catch (caught) {
      setError(repairErrorMessage(caught));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="p-5 sm:p-6">
        <DialogHeader>
          <div className="flex items-start gap-3">
            <span
              aria-hidden
              className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-[2px] border border-[var(--op-rule,var(--border))] bg-[var(--op-bg,var(--background))] text-[var(--op-accent,#1D4B3B)]"
            >
              <Store className="size-4" />
            </span>
            <DialogTitle>Reconnect your online shop</DialogTitle>
          </div>
          <DialogDescription>
            {shop?.shopName
              ? `${shop.shopName} is not receiving uploads right now. `
              : ""}
            Sign in with the shop owner account to start them again.
          </DialogDescription>
        </DialogHeader>

        {currentUser && !currentUser.ownerOrAdmin ? (
          <p className="flex items-start gap-2 text-[12.5px] leading-relaxed text-[var(--op-muted,var(--muted-foreground))]">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              You&apos;re signed in as {currentUser.name}. Use the shop owner or
              admin online-shop sign-in here.
            </span>
          </p>
        ) : null}

        <div className="flex items-start gap-2 text-[12.5px] leading-relaxed text-[var(--op-muted,var(--muted-foreground))]">
          <ShieldCheck
            className="mt-0.5 size-4 shrink-0 text-[var(--op-accent,#1D4B3B)]"
            aria-hidden
          />
          <span>Sales stay safe on this PC. Signing in only restarts the upload.</span>
        </div>

        {showHint && !error ? (
          <p className="flex items-start gap-2 text-[12.5px] leading-relaxed text-[var(--op-muted,var(--muted-foreground))]">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{hint}</span>
          </p>
        ) : null}

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="desktop-repair-email" className="text-[13px] font-medium">
              Online shop email
            </Label>
            <Input
              id="desktop-repair-email"
              type="email"
              inputMode="email"
              autoComplete="username"
              spellCheck={false}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="owner@yourshop.co.ke"
              disabled={submitting}
              className="h-10 rounded-[2px] border-[var(--op-rule,var(--border))] bg-[var(--op-bg,var(--background))] text-[13px] shadow-none"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="desktop-repair-password" className="text-[13px] font-medium">
              Password
            </Label>
            <div className="relative">
              <Input
                id="desktop-repair-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Your online shop password"
                disabled={submitting}
                className="h-10 rounded-[2px] border-[var(--op-rule,var(--border))] bg-[var(--op-bg,var(--background))] pr-10 text-[13px] shadow-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                disabled={submitting}
                className="absolute inset-y-0 right-0 inline-flex w-10 items-center justify-center rounded-r-[2px] text-[var(--op-muted,var(--muted-foreground))] transition-colors hover:text-[var(--op-accent,#1D4B3B)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent,#1D4B3B)]/30 disabled:opacity-50"
              >
                {showPassword ? (
                  <EyeOff className="size-4" aria-hidden />
                ) : (
                  <Eye className="size-4" aria-hidden />
                )}
              </button>
            </div>
          </div>

          {error ? (
            <p
              id="desktop-repair-error"
              role="alert"
              className="flex items-start gap-2 text-[12.5px] leading-relaxed text-[var(--kiosk-highlight,#A55237)]"
            >
              <span
                aria-hidden
                className="mt-1.5 size-1.5 shrink-0 rounded-full bg-current"
              />
              <span>{error}</span>
            </p>
          ) : null}

          <DialogFooter className="items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
              className="inline-flex h-10 items-center justify-center rounded-[2px] px-2 text-[13px] font-medium text-[var(--op-muted,var(--muted-foreground))] underline-offset-4 transition-colors hover:text-[var(--op-ink,var(--foreground))] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent,#1D4B3B)]/30 disabled:opacity-50"
            >
              Keep selling
            </button>
            <Button
              type="submit"
              disabled={submitting}
              className="h-10 rounded-[2px] bg-[var(--op-accent,#1D4B3B)] px-4 text-[13px] text-[#F7F3E8] hover:bg-[#163B2E]"
            >
              {submitting ? (
                <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />
              ) : (
                <LogIn className="size-4" aria-hidden />
              )}
              {submitting ? "Reconnecting…" : "Sign in and reconnect"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
