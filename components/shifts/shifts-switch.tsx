"use client";

import { useEffect, useId, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

import css from "./shifts-switch.module.css";

/** How long the count sheet shows "Shifts off" before it closes, measured from the tap. */
export const SHIFTS_STAND_DOWN_MS = 720;

const ON_STATUS = "Cashiers count the drawer to open and to close.";
const OFF_STATUS = "Off. Tills sell straight away, with no count.";

/**
 * The "Use shifts" switch, as it appears beside the shift count and in Till settings.
 *
 * Presentational: the caller owns the value (see `useShiftsSwitch`). Off is one tap. With
 * `confirmOn`, turning shifts back on asks once first, because the server then clears the
 * unfinished carts saved on every till.
 */
export function ShiftsSwitchRow({
  on,
  saving = false,
  error = "",
  onChange,
  confirmOn = false,
  offStatus = OFF_STATUS,
  tone = "op",
  className,
}: {
  on: boolean;
  saving?: boolean;
  error?: string;
  onChange: (next: boolean) => void;
  confirmOn?: boolean;
  /** Status line while shifts are off; the close count says what happens to that count. */
  offStatus?: string;
  /** Which accent the switch takes: the operator forest, or the till's own colour. */
  tone?: "op" | "pos";
  className?: string;
}) {
  const titleId = useId();
  const statusId = useId();
  const [asking, setAsking] = useState(false);

  // Once shifts are on there is nothing left to ask.
  useEffect(() => {
    if (on) setAsking(false);
  }, [on]);

  const request = (next: boolean) => {
    if (saving || next === on) return;
    if (next && confirmOn) {
      setAsking(true);
      return;
    }
    onChange(next);
  };

  return (
    <div
      className={cn(css.row, tone === "pos" && css.pos, className)}
      data-on={on ? "true" : "false"}
    >
      <div
        className={css.main}
        data-saving={saving ? "true" : "false"}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('[data-slot="switch"]')) return;
          request(!on);
        }}
      >
        <TillGlyph />
        <div className={css.text}>
          <p id={titleId} className={css.title}>
            Use shifts
          </p>
          <p id={statusId} className={css.status} aria-live="polite">
            <span data-shown={on ? "true" : "false"} aria-hidden={!on}>
              {ON_STATUS}
            </span>
            <span data-shown={on ? "false" : "true"} aria-hidden={on}>
              {offStatus}
            </span>
          </p>
        </div>
        <Switch
          checked={on}
          onCheckedChange={request}
          aria-labelledby={titleId}
          aria-describedby={statusId}
          aria-busy={saving}
          className="data-checked:bg-[var(--sh-accent)]"
        />
      </div>
      {asking && !on ? (
        <div className={css.ask} role="group" aria-label="Turn shifts on">
          <p className={css.askBody}>
            Turning shifts on clears the unfinished carts saved on every till,
            this one included. Each till then asks for an opening count.
          </p>
          <div className={css.askActions}>
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={() => onChange(true)}
              className="rounded-[2px] border border-[var(--sh-accent)] bg-[var(--sh-accent)] text-[var(--sh-surface)] shadow-none hover:bg-[var(--sh-accent)] hover:opacity-90"
            >
              {saving ? "Turning on…" : "Clear carts and turn on"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={() => setAsking(false)}
              className="rounded-[2px] border-[var(--sh-rule)] bg-transparent text-[var(--sh-ink)] shadow-none"
            >
              Leave off
            </Button>
          </div>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className={css.error}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** A till seen from the front. The drawer slides out of the housing while shifts are on. */
function TillGlyph() {
  return (
    <svg
      className={css.glyph}
      viewBox="0 0 32 28"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden
    >
      <g className={css.tray}>
        <rect x="6.75" y="9.25" width="18.5" height="8.5" />
        <path d="M12.9 9.25v8.5M19.1 9.25v8.5" />
      </g>
      <rect className={css.housing} x="3.75" y="4.75" width="24.5" height="13.5" />
      <path d="M13 11.5h6" />
    </svg>
  );
}

/**
 * Wraps the count in a shift modal. When `off`, the count dims and a "Shifts off" stamp is
 * pressed over it: the sheet is visibly no longer needed before it closes.
 */
export function ShiftsStandDown({
  off,
  note,
  className,
  bodyClassName,
  children,
}: {
  off: boolean;
  /** Second line of the stamp. */
  note: string;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn(css.sheet, className)} data-off={off ? "true" : "false"}>
      <div className={cn(css.sheetBody, bodyClassName)}>{children}</div>
      <div className={css.stamp} aria-hidden>
        <span className={css.stampTitle}>Shifts off</span>
        <span className={css.stampNote}>{note}</span>
      </div>
    </div>
  );
}
