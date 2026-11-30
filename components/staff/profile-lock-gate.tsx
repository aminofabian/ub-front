"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Clock, Loader2, Lock, Smartphone } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ApiRequestError } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  fetchProfileLockStatus,
  requestOwnPhone,
  sendProfileCode,
  unlockProfile,
  type ProfileLockStatus,
} from "@/lib/profile-lock-api";
import { cn } from "@/lib/utils";

const RESEND_SECONDS = 45;

function errorText(e: unknown, fallback: string): string {
  return e instanceof Error && e.message.trim() ? e.message : fallback;
}

/**
 * Keeps "My profile" and "My pay" closed until this sign-in enters the SMS code sent to the
 * staff member's approved phone (ADR 0061). Without an approved phone it asks for one; that
 * number waits for an admin. The children mount only once unlocked, so their data is never
 * fetched while locked (the API refuses it anyway).
 */
export function ProfileLockGate({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const [status, setStatus] = useState<ProfileLockStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setStatus(await fetchProfileLockStatus());
    } catch (e) {
      setLoadError(errorText(e, "Could not check your profile lock."));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (status?.unlocked) {
    return <>{children}</>;
  }

  return (
    <div className={cn("mx-auto flex w-full max-w-sm flex-col px-4 py-10", className)}>
      <div className="mb-6 flex flex-col items-center text-center">
        <span className="mb-3 flex size-12 items-center justify-center rounded-full bg-muted">
          <Lock className="size-5" aria-hidden />
        </span>
        <h1 className="text-lg font-semibold">Your profile is locked</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Your pay and details open with a code we text to your phone.
        </p>
      </div>

      {loadError ? (
        <div className="space-y-3 text-center">
          <p className="text-sm text-destructive">{loadError}</p>
          <Button variant="outline" onClick={() => void load()}>
            Try again
          </Button>
        </div>
      ) : !status ? (
        <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Checking…
        </div>
      ) : status.hasPhone ? (
        <CodeStep status={status} onUnlocked={() => void load()} />
      ) : status.pendingPhoneHint ? (
        <PendingStep status={status} onChanged={() => void load()} />
      ) : (
        <PhoneStep onDone={() => void load()} />
      )}
    </div>
  );
}

function CodeStep({
  status,
  onUnlocked,
}: {
  status: ProfileLockStatus;
  onUnlocked: () => void;
}) {
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(t);
  }, [wait]);

  const send = async () => {
    if (sending || wait > 0) return;
    setSending(true);
    setError(null);
    try {
      const res = await sendProfileCode();
      setSent(true);
      setDevCode(res.devCode ?? null);
      setWait(RESEND_SECONDS);
    } catch (e) {
      // A code sent moments ago (before a reload) is still good: let them type it.
      if (e instanceof ApiRequestError && e.status === 429) setSent(true);
      setError(errorText(e, "We couldn't send the code. Try again in a moment."));
    } finally {
      setSending(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const digits = code.replace(/\D/g, "");
    if (digits.length !== 6 || checking) return;
    setChecking(true);
    setError(null);
    try {
      await unlockProfile(digits);
      onUnlocked();
    } catch (err) {
      setCode("");
      setError(errorText(err, "Incorrect code"));
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="flex items-center justify-center gap-2 text-sm">
        <Smartphone className="size-4 text-muted-foreground" aria-hidden />
        {status.phoneHint ?? "Your phone"}
      </p>

      {sent ? (
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="profile-code">6-digit code</Label>
            <Input
              id="profile-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              className="text-center text-lg tracking-[0.4em]"
              autoFocus
            />
          </div>
          {devCode ? (
            <p className="text-xs text-muted-foreground">Test code (no SMS set up): {devCode}</p>
          ) : null}
          <Button type="submit" className="w-full" disabled={code.length !== 6 || checking}>
            {checking ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            Open my profile
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            disabled={sending || wait > 0}
            onClick={() => void send()}
          >
            {wait > 0 ? `Send again in ${wait}s` : "Send a new code"}
          </Button>
        </form>
      ) : (
        <Button className="w-full" onClick={() => void send()} disabled={sending}>
          {sending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          Text me a code
        </Button>
      )}

      {error ? <p className="text-center text-sm text-destructive">{error}</p> : null}

      {status.pendingPhoneHint ? (
        <p className="text-center text-xs text-muted-foreground">
          Your new number {status.pendingPhoneHint} is waiting for an admin. Codes still go to{" "}
          {status.phoneHint} until then.
        </p>
      ) : null}
    </div>
  );
}

function PendingStep({
  status,
  onChanged,
}: {
  status: ProfileLockStatus;
  onChanged: () => void;
}) {
  const [changing, setChanging] = useState(false);
  if (changing) {
    return <PhoneStep onDone={onChanged} onCancel={() => setChanging(false)} />;
  }
  return (
    <div className="space-y-4 text-center">
      <p className="flex items-center justify-center gap-2 text-sm">
        <Clock className="size-4 text-muted-foreground" aria-hidden />
        {status.pendingPhoneHint} is waiting for approval
      </p>
      <p className="text-sm text-muted-foreground">
        An owner or admin approves new numbers under Users. Once they do, come back here to get
        your code.
      </p>
      <div className="flex flex-col gap-2">
        <Button variant="outline" onClick={onChanged}>
          Check again
        </Button>
        <Button variant="ghost" onClick={() => setChanging(true)}>
          Use a different number
        </Button>
      </div>
    </div>
  );
}

function PhoneStep({ onDone, onCancel }: { onDone: () => void; onCancel?: () => void }) {
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!phone.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await requestOwnPhone(phone.trim());
      onDone();
    } catch (err) {
      setError(errorText(err, "Could not save your number."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Add your phone number. An owner or admin approves it before codes are sent to it.
      </p>
      <div className="space-y-1.5">
        <Label htmlFor="profile-phone">Phone number</Label>
        <Input
          id="profile-phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="0712 345 678"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          autoFocus
        />
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <Button type="submit" className="w-full" disabled={!phone.trim() || busy}>
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
        Send for approval
      </Button>
      {onCancel ? (
        <Button type="button" variant="ghost" className="w-full" onClick={onCancel}>
          Cancel
        </Button>
      ) : null}
    </form>
  );
}
