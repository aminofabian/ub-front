"use client";

import { useEffect, useState, type ReactNode } from "react";

/**
 * Renders its children only once `open` has been true.
 *
 * For dialogs and drawers loaded with `next/dynamic`: a dynamic component's code is
 * fetched the first time it renders, and these used to render (closed) on every page
 * load, so their code was always fetched up front. Behind this, the code is fetched when
 * the dialog is first opened. Afterwards the dialog stays mounted, so closing it still
 * animates and its state survives a reopen.
 */
export function WhenOpened({
  open,
  children,
}: {
  open: boolean;
  children: ReactNode;
}) {
  const [opened, setOpened] = useState(open);
  useEffect(() => {
    if (open) setOpened(true);
  }, [open]);
  return opened || open ? <>{children}</> : null;
}

/**
 * Fetch these chunks once the till has been idle for a while, so the first open of a
 * dialog is instant without slowing the first paint. Each loader is the same `import()`
 * the dialog's `dynamic()` uses, so the browser fetches every chunk once.
 */
export function preloadWhenIdle(
  loaders: readonly (() => Promise<unknown>)[],
  delayMs = 8_000,
): () => void {
  if (typeof window === "undefined") return () => {};
  let cancelled = false;
  const run = () => {
    if (cancelled) return;
    for (const load of loaders) {
      void load().catch(() => {
        // Offline or a new deploy: the dialog loads on open instead.
      });
    }
  };
  const timer = window.setTimeout(() => {
    const idle = (
      window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      }
    ).requestIdleCallback;
    if (idle) idle(run, { timeout: 10_000 });
    else run();
  }, delayMs);
  return () => {
    cancelled = true;
    window.clearTimeout(timer);
  };
}
