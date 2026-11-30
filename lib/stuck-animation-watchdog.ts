/**
 * Finishes animations that a browser queued but never started.
 *
 * Seen in Firefox 115 (the last Firefox for Windows 7): animations stay "pending" with no
 * start time forever, even though the page keeps drawing frames. Every fade-in on the till
 * starts at opacity 0, so the till looked half loaded: best sellers, and nothing else.
 * Content must never depend on an animation running, so anything still pending after
 * `graceMs` is jumped to its end state. Endless animations cannot be finished and are left
 * alone. Costs one `getAnimations()` call every `everyMs` and does nothing where animations
 * start normally.
 *
 * Returns a function that stops the watchdog.
 */
export function startStuckAnimationWatchdog(opts?: {
  graceMs?: number;
  everyMs?: number;
}): () => void {
  if (typeof document === "undefined" || typeof document.getAnimations !== "function") {
    return () => {};
  }
  const graceMs = opts?.graceMs ?? 1_200;
  const everyMs = opts?.everyMs ?? 1_000;
  const firstSeenPending = new WeakMap<Animation, number>();

  const sweep = () => {
    const now = performance.now();
    let animations: Animation[];
    try {
      animations = document.getAnimations();
    } catch {
      return;
    }
    for (const animation of animations) {
      if (!animation.pending || animation.startTime !== null) {
        continue;
      }
      const seen = firstSeenPending.get(animation);
      if (seen === undefined) {
        firstSeenPending.set(animation, now);
        continue;
      }
      if (now - seen < graceMs) {
        continue;
      }
      const iterations = animation.effect?.getTiming().iterations;
      if (iterations === Infinity) {
        continue;
      }
      try {
        animation.finish();
      } catch {
        // An effect that cannot be finished: leave it.
      }
    }
  };

  const id = window.setInterval(sweep, everyMs);
  return () => window.clearInterval(id);
}
