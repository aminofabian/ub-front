"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";

import styles from "./sign-in-motion.module.css";

/**
 * The hop from "signed in" to the dashboard or till.
 *
 * {@link SignInHandoff} covers the sign-in page the moment the credentials are
 * accepted: receipt paper feeds up the screen and is stamped. It never delays
 * the redirect; it plays over the wait that is already there (role lookup,
 * cookie mint, the next document loading) and ends on the ivory ground the next
 * page opens on.
 *
 * {@link SignInArrival} is the other half. The first staff screen after a
 * sign-in lifts that paper off the work, once.
 */

const ARRIVAL_KEY = "kiosk.signin.arrival";
/** A sign-in older than this is not "just now"; skip the reveal. */
const ARRIVAL_MAX_AGE_MS = 20_000;
/** Lift is 60ms + 520ms. Remove the sheet even if `animationend` never fires. */
const ARRIVAL_REMOVE_MS = 900;

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

function markSignInArrival(): void {
  try {
    window.sessionStorage.setItem(ARRIVAL_KEY, String(Date.now()));
  } catch {
    // Private mode: the dashboard simply appears without the reveal.
  }
}

function takeSignInArrival(): boolean {
  try {
    const raw = window.sessionStorage.getItem(ARRIVAL_KEY);
    if (!raw) return false;
    window.sessionStorage.removeItem(ARRIVAL_KEY);
    const at = Number(raw);
    return Number.isFinite(at) && Date.now() - at < ARRIVAL_MAX_AGE_MS;
  } catch {
    return false;
  }
}

function clockNow(): string {
  try {
    return new Intl.DateTimeFormat("en-KE", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date());
  } catch {
    return "";
  }
}

type SignInHandoffProps = {
  /** True from the moment the credentials are accepted. */
  active: boolean;
  /** Shop on the slip. Falls back to "Kiosk". */
  shopName?: string | null;
  /** Which door they came through; only changes the slip's first line. */
  door?: "staff" | "office";
};

export function SignInHandoff({
  active,
  shopName,
  door = "staff",
}: SignInHandoffProps) {
  const [time, setTime] = useState("");

  useIsomorphicLayoutEffect(() => {
    if (!active) return;
    setTime(clockNow());
    markSignInArrival();
  }, [active]);

  if (!active || typeof document === "undefined") {
    return null;
  }

  const name = shopName?.split("|")[0]?.trim() || "Kiosk";
  const status = "Opening your workspace";

  return createPortal(
    <div className={styles.handoff} role="status" aria-live="polite">
      <span className="sr-only">Signed in. {status}.</span>
      <div className={styles.paper} aria-hidden="true">
        <div className={styles.slip}>
          <span className={styles.stamp}>Signed in</span>
          <p className={styles.slipName}>{name}</p>
          <div className={styles.slipRule} />
          <p className={styles.slipRow} style={{ ["--i" as string]: 0 }}>
            <span>{door === "office" ? "Office sign-in" : "Staff sign-in"}</span>
            <strong>{time}</strong>
          </p>
          <p className={styles.slipRow} style={{ ["--i" as string]: 1 }}>
            <span>Session</span>
            <strong>Started</strong>
          </p>
          <div className={styles.slipFoot}>
            <p className={styles.slipStatus}>{status}</p>
            <span className={styles.slipBar} />
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Mount beside the first signed-in screen. Renders nothing most of the time. */
export function SignInArrival() {
  const [show, setShow] = useState(false);

  useIsomorphicLayoutEffect(() => {
    if (takeSignInArrival()) setShow(true);
  }, []);

  useEffect(() => {
    if (!show) return;
    const timer = window.setTimeout(() => setShow(false), ARRIVAL_REMOVE_MS);
    return () => window.clearTimeout(timer);
  }, [show]);

  if (!show) {
    return null;
  }

  return (
    <div
      className={styles.arrival}
      aria-hidden="true"
      onAnimationEnd={() => setShow(false)}
    />
  );
}
