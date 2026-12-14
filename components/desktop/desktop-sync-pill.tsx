"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loader2, LogIn } from "lucide-react";

import { useDesktopSessionRepair } from "@/components/desktop/desktop-session-repair";
import { Button } from "@/components/ui/button";
import { fetchDesktopSyncSummary, type DesktopSyncSummary } from "@/lib/desktop-api";
import { IS_DESKTOP } from "@/lib/runtime";
import { cn } from "@/lib/utils";

const POLL_MS = 20_000;

type Tone = "ok" | "waiting" | "offline" | "attention";

function describe(
  s: DesktopSyncSummary,
  online: boolean,
): { tone: Tone; label: string; title: string } {
  const n = s.pendingSales;
  const waiting = n === 1 ? "1 sale waiting" : `${n} sales waiting`;
  if (s.sessionExpired) {
    return {
      tone: "attention",
      label: "Sign in needed",
      title:
        "The online shop sign-in has expired. Sales are safe on this PC. Sign in to reconnect.",
    };
  }
  if (!online) {
    return {
      tone: "offline",
      label: n > 0 ? `Offline · ${waiting}` : "Offline",
      title: "No internet. You can keep selling; sales upload when the connection is back.",
    };
  }
  if (s.problem) {
    // The online shop refused some records. The rest keep uploading, but
    // these will not go by themselves, so say so instead of "shortly".
    return {
      tone: "attention",
      label: n > 0 ? `Sync problem · ${waiting}` : "Sync problem",
      title: `${s.problem} Sales are safe on this PC.`,
    };
  }
  if (n > 0) {
    return {
      tone: "waiting",
      label: waiting,
      title: "These sales are saved on this PC and will upload shortly.",
    };
  }
  return { tone: "ok", label: "In sync", title: "Everything is uploaded to the online shop." };
}

const DOT: Record<Tone, string> = {
  ok: "bg-emerald-500",
  waiting: "bg-amber-500",
  offline: "bg-zinc-400",
  attention: "bg-red-500",
};

/**
 * Desktop only: one glance at whether this till is in step with the online
 * shop. Hidden on tills that are not connected to one. Seen all day, so the
 * only motion is a colour change on the dot when the state changes.
 */
export function DesktopSyncPill({ className }: { className?: string }) {
  const [summary, setSummary] = useState<DesktopSyncSummary | null>(null);
  const [online, setOnline] = useState(true);
  const { openRepair } = useDesktopSessionRepair();

  useEffect(() => {
    if (!IS_DESKTOP) return;
    let cancelled = false;
    const load = async () => {
      if (document.hidden) return;
      try {
        const s = await fetchDesktopSyncSummary();
        if (!cancelled) setSummary(s);
      } catch {
        // Backend restarting — keep the last known state.
      }
    };
    const onNet = () => {
      setOnline(navigator.onLine);
      void load();
    };
    setOnline(navigator.onLine);
    void load();
    const id = window.setInterval(() => void load(), POLL_MS);
    window.addEventListener("online", onNet);
    window.addEventListener("offline", onNet);
    document.addEventListener("visibilitychange", load);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      window.removeEventListener("online", onNet);
      window.removeEventListener("offline", onNet);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);

  if (!IS_DESKTOP || !summary?.connected) return null;
  const { tone, label, title } = describe(summary, online);
  const pillClass = cn(
    "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-border bg-background px-2.5 text-[11px] font-medium text-foreground",
    "transition-colors duration-150 hover:bg-muted",
    className,
  );
  const content = (
    <>
      <span
        aria-hidden
        className={cn("size-1.5 rounded-full transition-colors duration-200", DOT[tone])}
      />
      <span className="tabular-nums">{label}</span>
    </>
  );

  if (summary.sessionExpired) {
    return (
      <button
        type="button"
        onClick={() => openRepair()}
        title={title}
        aria-label={`Sync: ${label}. ${title}`}
        className={cn(pillClass, "cursor-pointer")}
      >
        {content}
      </button>
    );
  }

  return (
    <Link
      href="/settings/desktop"
      title={title}
      aria-label={`Sync: ${label}. ${title}`}
      className={pillClass}
    >
      {content}
    </Link>
  );
}

/**
 * Desktop only: a persistent bar when the online sign-in has expired — the
 * one sync state a shop must not miss, because nothing uploads until someone
 * reconnects.
 */
export function DesktopSyncExpiredBanner() {
  const { expired, checking, openRepair } = useDesktopSessionRepair();

  if (!IS_DESKTOP || !expired) return null;
  return (
    <div
      role="status"
      className="desktop-banner-in flex flex-wrap items-center justify-center gap-x-3 gap-y-2 border-b border-[var(--op-rule,var(--border))] bg-[var(--op-surface,var(--background))] px-4 py-2 text-center text-[13px] text-[var(--op-ink,var(--foreground))]"
    >
      <span className="inline-flex items-center gap-2">
        {checking ? (
          <Loader2 className="size-3.5 motion-safe:animate-spin" aria-hidden />
        ) : (
          <span
            aria-hidden
            className="size-1.5 rounded-full bg-[var(--kiosk-highlight,#A55237)]"
          />
        )}
        <span>
          The online shop sign-in has expired. Sales are safe on this PC but are not
          uploading.
        </span>
      </span>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => openRepair()}
        className="h-7 rounded-[2px] border-[var(--op-accent,#1D4B3B)] bg-transparent px-2.5 text-[12px] font-semibold text-[var(--op-accent,#1D4B3B)] hover:bg-[var(--op-accent-soft,rgba(29,75,59,0.07))] hover:text-[var(--op-accent,#1D4B3B)]"
      >
        <LogIn className="size-3.5" aria-hidden />
        Sign in to resume uploads
      </Button>
    </div>
  );
}
