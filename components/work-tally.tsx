"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { CountUpMoney, formatMoneyAmount } from "@/components/cashier/count-up-money";
import { hapticTap } from "@/lib/haptics";
import {
  WORK_TALLY_EVENT,
  formatDuration,
  ordinal,
  readWorkTally,
  type WorkDesk,
  type WorkTally,
  type WorkTallyEventDetail,
} from "@/lib/work-tally";
import { cn } from "@/lib/utils";

/** How long a note stays up; a milestone stays a little longer. */
const NOTE_MS = 2600;
const MILESTONE_MS = 4200;

type Note = { key: number; title: string; detail: string | null; milestone: boolean };
type DeskEvent = NonNullable<WorkTallyEventDetail["event"]>;

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

function money(currency: string, amount: number, whole = false): string {
  const shown = formatMoneyAmount(amount);
  return `${currency} ${whole ? shown.replace(/\.00$/, "") : shown}`;
}

/**
 * The words for each desk. A till rings up sales, a clerk builds invoices, the floor sends rounds and the kitchen
 * makes things ready; each says so in its own terms.
 */
function noteFor(desk: WorkDesk, currency: string, e: DeskEvent, key: number, sendTo: string): Note {
  const m = e.moment;
  const took = e.durationMs != null ? formatDuration(e.durationMs) : null;
  const items = `${e.amount} ${plural(e.amount, "item", "items")}`;
  const milestone = (title: string, detail: string | null): Note => ({ key, title, detail, milestone: true });
  const plain = (title: string, detail: string | null): Note => ({ key, title, detail, milestone: false });

  switch (desk) {
    case "till":
      if (m?.kind === "count") return milestone(`${ordinal(m.count)} sale today`, took ? `Served in ${took}` : money(currency, e.amount));
      if (m?.kind === "amount") return milestone(`Past ${money(currency, m.amount, true)} today`, `Sale ${e.number}`);
      if (m?.kind === "biggest") return milestone("Biggest sale today", money(currency, m.amount));
      if (m?.kind === "quickest") return milestone("Quickest serve today", formatDuration(m.ms));
      return plain(`Sale ${e.number}`, took ? `Served in ${took}` : money(currency, e.amount));
    case "clerk": {
      const name = e.label ? `Invoice ${e.label}` : `Invoice ${e.number}`;
      if (m?.kind === "count") return milestone(`${ordinal(m.count)} invoice today`, took ? `Built in ${took}` : money(currency, e.amount));
      if (m?.kind === "amount") return milestone(`Past ${money(currency, m.amount, true)} invoiced today`, name);
      if (m?.kind === "biggest") return milestone("Biggest invoice today", money(currency, m.amount));
      if (m?.kind === "quickest") return milestone("Quickest invoice today", formatDuration(m.ms));
      return plain(name, took ? `Built in ${took} · ${money(currency, e.amount)}` : money(currency, e.amount));
    }
    case "floor": {
      const where = e.label ?? `Round ${e.number}`;
      if (m?.kind === "count") return milestone(`${ordinal(m.count)} round today`, `${where} · ${items}`);
      if (m?.kind === "biggest") return milestone("Biggest round today", `${where} · ${items}`);
      return plain(where, `${items} to the ${sendTo}`);
    }
    case "kitchen": {
      const what = e.label ?? `Item ${e.number}`;
      if (m?.kind === "count") return milestone(`${ordinal(m.count)} plate today`, what);
      if (m?.kind === "quickest") return milestone("Quickest plate today", `${what} · ${formatDuration(m.ms)}`);
      return plain(`${what} ready`, took ? `In ${took}` : null);
    }
  }
}

function pillWords(desk: WorkDesk, t: WorkTally): { count: string; rest: string | null; empty: string } {
  switch (desk) {
    case "till":
      return { count: plural(t.count, "sale today", "sales today"), rest: "money", empty: "No sales yet today" };
    case "clerk":
      return { count: plural(t.count, "invoice today", "invoices today"), rest: "money", empty: "No invoices yet today" };
    case "floor":
      return {
        count: plural(t.count, "round sent", "rounds sent"),
        rest: `${t.amount} ${plural(t.amount, "item", "items")}`,
        empty: "Nothing sent yet today",
      };
    case "kitchen":
      return { count: plural(t.count, "plate ready today", "plates ready today"), rest: null, empty: "No plates out yet today" };
  }
}

function reducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Where the note floats: just above the anchor (the till's basket) when it is on screen, else top centre. */
function anchorFor(selector: string | undefined): { left: number; top: number } {
  if (selector) {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.top >= 0 && r.top < window.innerHeight) {
        return {
          left: Math.min(Math.max(r.left + r.width / 2, 120), window.innerWidth - 120),
          top: Math.max(r.top - 12, 64),
        };
      }
    }
  }
  return { left: window.innerWidth / 2, top: 72 };
}

/** The note that rises after each finished thing. It sits for a moment and goes; it never takes focus or a tap. */
function WorkNote({ note, anchorSelector, onDone }: { note: Note; anchorSelector?: string; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [anchor] = useState(() => anchorFor(anchorSelector));

  useEffect(() => {
    const el = ref.current;
    const stay = note.milestone ? MILESTONE_MS : NOTE_MS;
    if (!el || typeof el.animate !== "function") {
      const t = window.setTimeout(onDone, stay);
      return () => window.clearTimeout(t);
    }
    const inFrac = 220 / stay;
    const outFrac = 1 - 320 / stay;
    const a = el.animate(
      reducedMotion()
        ? [{ opacity: 0 }, { opacity: 1, offset: inFrac }, { opacity: 1, offset: outFrac }, { opacity: 0 }]
        : [
            { opacity: 0, transform: "translate(-50%, calc(-100% + 10px)) scale(0.96)" },
            { opacity: 1, transform: "translate(-50%, -100%) scale(1)", offset: inFrac },
            { opacity: 1, transform: "translate(-50%, -100%) scale(1)", offset: outFrac },
            { opacity: 0, transform: "translate(-50%, calc(-100% - 6px)) scale(1)" },
          ],
      { duration: stay, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" },
    );
    // A hidden tab pauses animations; the note must still go.
    const fallback = window.setTimeout(onDone, stay + 600);
    a.onfinish = () => {
      window.clearTimeout(fallback);
      onDone();
    };
    return () => {
      window.clearTimeout(fallback);
      a.cancel();
    };
  }, [note, onDone]);

  return (
    <div
      ref={ref}
      aria-hidden
      className={cn(
        "pointer-events-none fixed z-[70] flex min-w-[9.5rem] max-w-[18rem] flex-col items-center gap-0.5 rounded-none border px-3.5 py-2 text-center shadow-[0_14px_32px_-14px_rgba(28,25,21,0.45)]",
        note.milestone
          ? "border-[var(--pos-primary,var(--primary,#1d4b3b))] bg-[var(--pos-primary,var(--primary,#1d4b3b))] text-[var(--pos-primary-ink,var(--primary-foreground,#fff))]"
          : "border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_14%,transparent)] bg-[var(--pos-paper,var(--background,#fcfaf5))] text-[var(--pos-ink,var(--foreground,#1c1915))]",
      )}
      style={{ left: anchor.left, top: anchor.top, opacity: 0, transform: "translate(-50%, -100%)" }}
    >
      <span className={cn("max-w-full truncate font-semibold leading-tight", note.milestone ? "text-[15px]" : "text-[13px]")}>
        {note.title}
      </span>
      {note.detail ? (
        <span
          className={cn(
            "max-w-full truncate text-[11.5px] font-medium tabular-nums leading-tight",
            note.milestone ? "opacity-85" : "opacity-65",
          )}
        >
          {note.detail}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Today at this desk: what it finished and, where it means something, what that came to. Counts up after each
 * one, with a short note when it is done and a longer one for a milestone. Data stays on the device.
 */
export function WorkTallyPill({
  desk,
  businessId,
  branchId,
  currency = "KES",
  anchorSelector,
  sendTo = "kitchen",
  milestonesOnly = false,
  className,
}: {
  desk: WorkDesk;
  businessId: string | null | undefined;
  branchId: string | null | undefined;
  currency?: string;
  /** Float notes above this element when it is on screen (the till's basket). */
  anchorSelector?: string;
  /** The floor's word for where rounds go: kitchen, bar. */
  sendTo?: string;
  /** The screen already confirms each one (a toast): only milestones get a note. */
  milestonesOnly?: boolean;
  className?: string;
}) {
  const biz = businessId?.trim() ?? "";
  const branch = branchId?.trim() ?? "";
  const [tally, setTally] = useState<WorkTally | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [bump, setBump] = useState(0);
  const noteKey = useRef(0);

  // Read on mount and branch change, and again each minute in case the day turned with the screen open.
  useEffect(() => {
    if (!biz || !branch) {
      setTally(null);
      return undefined;
    }
    const refresh = () => setTally(readWorkTally(desk, biz, branch));
    refresh();
    const t = window.setInterval(refresh, 60_000);
    return () => window.clearInterval(t);
  }, [desk, biz, branch]);

  useEffect(() => {
    const onTally = (ev: Event) => {
      const d = (ev as CustomEvent<WorkTallyEventDetail>).detail;
      if (!d || d.desk !== desk || d.businessId !== biz || d.branchId !== branch) return;
      setTally(d.tally);
      if (d.event) {
        noteKey.current += 1;
        const next = noteFor(desk, currency, d.event, noteKey.current, sendTo);
        setBump((n) => n + 1);
        if (!milestonesOnly || next.milestone) setNote(next);
        if (next.milestone) hapticTap([10, 40, 10]);
      }
    };
    window.addEventListener(WORK_TALLY_EVENT, onTally);
    return () => window.removeEventListener(WORK_TALLY_EVENT, onTally);
  }, [desk, biz, branch, currency, sendTo, milestonesOnly]);

  const clearNote = useCallback(() => setNote(null), []);

  if (!biz || !branch || !tally) return null;

  const words = pillWords(desk, tally);
  const records = [
    desk === "till" || desk === "clerk"
      ? tally.biggest > 0
        ? `Biggest ${desk === "till" ? "sale" : "invoice"} ${money(currency, tally.biggest)}`
        : null
      : desk === "floor" && tally.biggest > 0
        ? `Biggest round ${tally.biggest} ${plural(tally.biggest, "item", "items")}`
        : null,
    tally.quickestMs != null ? `Quickest ${formatDuration(tally.quickestMs)}` : null,
    "Counted on this device today",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <span
        className={cn(
          "inline-flex h-6 max-w-full shrink-0 items-center gap-1.5 rounded-none border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_12%,transparent)] px-2 text-[11px] font-medium opacity-90",
          className,
        )}
        title={records}
      >
        {tally.count === 0 ? (
          <span>{words.empty}</span>
        ) : (
          <>
            <span key={bump} className="font-bold tabular-nums animate-shop-qty-pop">
              {tally.count}
            </span>
            <span>{words.count}</span>
            {words.rest ? (
              <>
                <span aria-hidden className="opacity-40">
                  ·
                </span>
                <span className="tabular-nums">
                  {words.rest === "money" ? (
                    <>
                      {currency} <CountUpMoney value={tally.amount} duration={520} />
                    </>
                  ) : (
                    words.rest
                  )}
                </span>
              </>
            ) : null}
          </>
        )}
      </span>
      {/* Always mounted, so screen readers hear each note. */}
      <span className="sr-only" role="status" aria-live="polite">
        {note ? [note.title, note.detail].filter(Boolean).join(", ") : ""}
      </span>
      {note && typeof document !== "undefined"
        ? createPortal(
            <WorkNote key={note.key} note={note} anchorSelector={anchorSelector} onDone={clearNote} />,
            document.body,
          )
        : null}
    </>
  );
}
