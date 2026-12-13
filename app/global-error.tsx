"use client";

import { useEffect, useState, useSyncExternalStore, type CSSProperties } from "react";

import { isStaleAssetError, reloadStaleClientOnce } from "@/lib/stale-client";

const PAGE_TITLE = "The counter is offline.";
const PAGE_COPY =
  "Something interrupted this page. Reload to reopen the shop, or go back one step.";
const REFRESH_TITLE = "A newer shelf is ready.";
const REFRESH_SECONDS = 20;

const COUNT_MS = 180;

export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const stale = isStaleAssetError(error);

  if (stale) {
    return (
      <html lang="en-KE">
        <body style={shell}>
          <ShelfRefreshScreen />
        </body>
      </html>
    );
  }

  return (
    <html lang="en-KE">
      <body style={shell}>
        <div style={frame}>
          <span style={wordmark}>Kiosk</span>
          <span style={rule} aria-hidden />
          <p style={eyebrow}>Something went wrong</p>
          <h1 style={heading}>{PAGE_TITLE}</h1>
          <p style={message}>{PAGE_COPY}</p>
          <div style={actions}>
              <button
                type="button"
                style={primary}
                onClick={() => window.location.reload()}
              >
                Reload the page
              </button>
              <button
                type="button"
                style={secondary}
                onClick={() => window.history.back()}
              >
                Go back
              </button>
            </div>
        </div>
      </body>
    </html>
  );
}

function ShelfRefreshScreen({ reload = true }: { reload?: boolean }) {
  const { left, running } = useRefreshCountdown(reload);
  const calm = usePrefersReducedMotion();
  const copy =
    left === 0
      ? "A fresh version just went live. Refreshing this page now."
      : "A fresh version just went live. This page reloads at zero.";

  return (
    <>
      <style>{refreshMotionCss}</style>
      <div style={frame}>
        <span style={wordmark}>Kiosk</span>
        <span style={rule} aria-hidden />
        <p style={eyebrow}>Updating</p>
        <h1 style={heading}>{REFRESH_TITLE}</h1>
        <RefreshCountdown left={left} running={running} calm={calm} />
        <p style={message}>{copy}</p>
      </div>
    </>
  );
}

function RefreshCountdown({
  left,
  running,
  calm,
}: {
  left: number;
  running: boolean;
  calm: boolean;
}) {
  const filled = (REFRESH_SECONDS - left) / REFRESH_SECONDS;
  const unit = left === 1 ? "second" : "seconds";
  const animateBar = running && !calm;

  return (
    <div style={meter}>
      <div style={countRow}>
        <ReverseCount value={left} calm={calm} />
        <span style={countUnit}>{unit} left</span>
      </div>
      <div
        role="progressbar"
        aria-label="Refresh countdown"
        aria-valuemin={0}
        aria-valuemax={REFRESH_SECONDS}
        aria-valuenow={REFRESH_SECONDS - left}
        aria-valuetext={
          left === 0 ? "Refreshing now" : `${left} ${unit} until refresh`
        }
        style={track}
      >
        <span
          className={animateBar ? "kiosk-refresh-fill" : undefined}
          style={{
            ...fill,
            transform: animateBar ? undefined : `scaleX(${filled})`,
          }}
        />
      </div>
    </div>
  );
}

function ReverseCount({ value, calm }: { value: number; calm: boolean }) {
  const [current, setCurrent] = useState(value);
  const [outgoing, setOutgoing] = useState<number | null>(null);

  if (value !== current) {
    setOutgoing(calm ? null : current);
    setCurrent(value);
  }

  useEffect(() => {
    if (outgoing == null) return;
    const id = window.setTimeout(() => setOutgoing(null), COUNT_MS);
    return () => window.clearTimeout(id);
  }, [outgoing]);

  return (
    <span style={countStack} aria-hidden>
      {outgoing != null ? (
        <span key={`out-${outgoing}`} className="kiosk-count-out" style={countNum}>
          {outgoing}
        </span>
      ) : null}
      <span
        key={current}
        className={calm ? undefined : "kiosk-count-in"}
        style={countNum}
      >
        {current}
      </span>
    </span>
  );
}

function useRefreshCountdown(reload: boolean): { left: number; running: boolean } {
  const [left, setLeft] = useState(REFRESH_SECONDS);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    const started = Date.now();
    setRunning(true);
    let fired = false;
    const id = window.setInterval(() => {
      const remaining = Math.max(
        0,
        Math.ceil(REFRESH_SECONDS - (Date.now() - started) / 1000),
      );
      setLeft((prev) => (prev === remaining ? prev : remaining));
      if (remaining === 0 && !fired) {
        fired = true;
        window.clearInterval(id);
        if (reload) reloadStaleClientOnce();
      }
    }, 200);
    return () => window.clearInterval(id);
  }, [reload]);

  return { left, running };
}

function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false,
  );
}

function subscribeReducedMotion(onChange: () => void): () => void {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function getReducedMotionSnapshot(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const refreshMotionCss = `
.kiosk-count-in {
  animation: kiosk-count-in ${COUNT_MS}ms cubic-bezier(0.23, 1, 0.32, 1) both;
}
.kiosk-count-out {
  position: absolute;
  left: 0;
  top: 0;
  animation: kiosk-count-out ${COUNT_MS}ms cubic-bezier(0.23, 1, 0.32, 1) both;
}
.kiosk-refresh-fill {
  transform-origin: left center;
  animation: kiosk-refresh-fill ${REFRESH_SECONDS}s linear forwards;
}
@keyframes kiosk-count-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes kiosk-count-out {
  from { opacity: 1; }
  to { opacity: 0; }
}
@keyframes kiosk-refresh-fill {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}
@media (prefers-reduced-motion: reduce) {
  .kiosk-count-in,
  .kiosk-count-out,
  .kiosk-refresh-fill {
    animation: none;
  }
}
`;

const shell: CSSProperties = {
  margin: 0,
  minHeight: "100vh",
  display: "grid",
  placeItems: "center",
  padding: 24,
  background: "#F4F1EA",
  color: "#121A16",
  fontFamily:
    'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
  textAlign: "left",
};

const frame: CSSProperties = {
  width: "100%",
  maxWidth: 480,
  padding: "32px 0 0",
};

const wordmark: CSSProperties = {
  fontFamily: 'Georgia, "Times New Roman", serif',
  fontSize: 28,
  fontWeight: 400,
  letterSpacing: "-0.02em",
};

const rule: CSSProperties = {
  display: "block",
  width: "100%",
  height: 1,
  margin: "22px 0 26px",
  background: "rgba(18,26,22,0.12)",
};

const eyebrow: CSSProperties = {
  margin: 0,
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
  fontSize: 10,
  fontWeight: 500,
  letterSpacing: "0.18em",
  textTransform: "uppercase",
  color: "#A55237",
};

const heading: CSSProperties = {
  margin: "10px 0 0",
  fontFamily: 'Georgia, "Times New Roman", serif',
  fontSize: 40,
  lineHeight: 1.04,
  fontWeight: 400,
  letterSpacing: "-0.03em",
  color: "#121A16",
};

const meter: CSSProperties = {
  marginTop: 22,
};

const countRow: CSSProperties = {
  display: "flex",
  alignItems: "baseline",
  gap: 12,
};

const countStack: CSSProperties = {
  position: "relative",
  display: "inline-block",
  minWidth: "2ch",
};

const countNum: CSSProperties = {
  fontFamily:
    'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
  fontSize: 64,
  fontWeight: 600,
  lineHeight: 1,
  letterSpacing: "-0.04em",
  fontVariantNumeric: "tabular-nums",
  color: "#121A16",
};

const countUnit: CSSProperties = {
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
  fontSize: 11,
  fontWeight: 500,
  letterSpacing: "0.16em",
  textTransform: "uppercase",
  color: "#556159",
};

const track: CSSProperties = {
  height: 3,
  marginTop: 16,
  background: "rgba(18,26,22,0.12)",
  overflow: "hidden",
};

const fill: CSSProperties = {
  display: "block",
  width: "100%",
  height: "100%",
  background: "#1D4B3B",
  transformOrigin: "left center",
};

const message: CSSProperties = {
  margin: "16px 0 0",
  maxWidth: "44ch",
  fontSize: 15,
  lineHeight: 1.7,
  color: "#556159",
};

const actions: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  gap: 10,
  marginTop: 28,
};

const primary: CSSProperties = {
  appearance: "none",
  border: 0,
  borderRadius: 2,
  padding: "11px 18px",
  background: "#1D4B3B",
  color: "#FCFAF5",
  fontFamily: "inherit",
  fontSize: 13,
  fontWeight: 600,
  cursor: "pointer",
};

const secondary: CSSProperties = {
  appearance: "none",
  border: "1px solid rgba(18,26,22,0.16)",
  borderRadius: 2,
  padding: "11px 18px",
  background: "transparent",
  color: "#121A16",
  fontFamily: "inherit",
  fontSize: 13,
  fontWeight: 600,
  cursor: "pointer",
};
