import { IS_DESKTOP } from "@/lib/runtime";

/**
 * Is the till computer still answering? Only for LAN tills.
 *
 * The desktop build is served by the shop computer's local backend. In the
 * desktop window itself (127.0.0.1) the API is up whenever the page is, so the
 * rest of the app treats the desktop build as always reachable. But tablets
 * and other PCs open the same build over the shop network
 * (`http://192.168.x.x:5050`), and for them the computer can sleep, reboot or
 * drop off Wi-Fi. Without a real check they never noticed: no warning, every
 * sale sat through the full retry budget, and queued sales waited for the next
 * sale to send.
 *
 * So on a LAN till we ping the backend's public health endpoint: every
 * {@link HEALTHY_INTERVAL_MS} while it answers, every {@link DOWN_INTERVAL_MS}
 * after a miss, and at once when the API layer sees a failed request or the
 * tab comes back to the front. Two misses in a row mark the host unreachable
 * (one dropped request is normal); one answer marks it reachable again.
 */

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/** Open without a token on desktop and cloud (`SecurityConfig`). */
export const HOST_PROBE_PATH = "/actuator/health";
const PROBE_TIMEOUT_MS = 4_000;
const HEALTHY_INTERVAL_MS = 15_000;
const DOWN_INTERVAL_MS = 4_000;
const MISSES_BEFORE_DOWN = 2;

type Probe = () => Promise<boolean>;

let reachable = true;
let misses = 0;
let inflight: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let probe: Probe = fetchHealth;
let detachWindow: (() => void) | null = null;
const listeners = new Set<(reachable: boolean) => void>();
let forceRemoteForTests = false;

/** True on a LAN till: the desktop build opened from another device. */
export function isRemoteDesktopClient(): boolean {
  if (forceRemoteForTests) {
    return true;
  }
  if (!IS_DESKTOP || typeof window === "undefined") {
    return false;
  }
  return !LOOPBACK_HOSTS.has(window.location.hostname.toLowerCase());
}

/** Last known state. Always `true` outside a LAN till. */
export function isHostReachable(): boolean {
  return reachable;
}

/**
 * Watch the host. Probing runs only while someone is subscribed, and only on a
 * LAN till; elsewhere this is a no-op.
 */
export function subscribeHostReachability(
  listener: (reachable: boolean) => void,
): () => void {
  if (!isRemoteDesktopClient()) {
    return () => undefined;
  }
  listeners.add(listener);
  if (listeners.size === 1) {
    start();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stop();
    }
  };
}

/** A request failed: check now instead of waiting for the next tick. */
export function requestHostProbe(): Promise<void> {
  if (!isRemoteDesktopClient()) {
    return Promise.resolve();
  }
  return runProbe();
}

/**
 * A request to the host got no answer at all. Count it as a miss and probe
 * now, so a failed sale plus one failed probe is enough to call the host down
 * (instead of waiting for two more probe intervals). Resolves to the state
 * after the probe.
 */
export async function reportHostMiss(): Promise<boolean> {
  if (!isRemoteDesktopClient()) {
    return true;
  }
  misses += 1;
  if (misses >= MISSES_BEFORE_DOWN) {
    setReachable(false);
  }
  await runProbe();
  return reachable;
}

/**
 * A request succeeded, so the host is there; no probe needed. Applies even
 * with no subscribers, so callers that only read `isHostReachable()` never
 * see a stale "down".
 */
export function markHostAnswered(): void {
  if (!isRemoteDesktopClient()) {
    return;
  }
  misses = 0;
  setReachable(true);
  schedule();
}

async function fetchHealth(): Promise<boolean> {
  // AbortController rather than AbortSignal.timeout: Safari 15 lacks the latter.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const response = await fetch(`${HOST_PROBE_PATH}?t=${Date.now()}`, {
      cache: "no-store",
      credentials: "omit",
      signal: controller.signal,
    });
    // 503 means the JVM is up but unhealthy (e.g. database down): a sale
    // would fail there too, so count it as a miss.
    return response.status < 500;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

function runProbe(): Promise<void> {
  if (inflight) {
    return inflight;
  }
  inflight = probe()
    .catch(() => false)
    .then((ok) => {
      if (ok) {
        misses = 0;
        setReachable(true);
      } else {
        misses += 1;
        if (misses >= MISSES_BEFORE_DOWN) {
          setReachable(false);
        }
      }
    })
    .finally(() => {
      inflight = null;
      schedule();
    });
  return inflight;
}

function schedule(): void {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (listeners.size === 0) {
    return;
  }
  const wait = reachable && misses === 0 ? HEALTHY_INTERVAL_MS : DOWN_INTERVAL_MS;
  timer = setTimeout(() => {
    timer = null;
    void runProbe();
  }, wait);
}

function setReachable(next: boolean): void {
  if (reachable === next) {
    return;
  }
  reachable = next;
  for (const listener of listeners) {
    try {
      listener(next);
    } catch {
      /* a broken subscriber must not break the others */
    }
  }
}

function start(): void {
  // Feature-check each target: some embedded browsers (and test stubs) expose
  // a partial window/document.
  const canListen =
    typeof window !== "undefined" &&
    typeof window.addEventListener === "function" &&
    typeof document !== "undefined" &&
    typeof document.addEventListener === "function";
  if (canListen) {
    const probeNow = () => void runProbe();
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        probeNow();
      }
    };
    window.addEventListener("online", probeNow);
    window.addEventListener("pageshow", probeNow);
    document.addEventListener("visibilitychange", onVisible);
    detachWindow = () => {
      window.removeEventListener("online", probeNow);
      window.removeEventListener("pageshow", probeNow);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }
  void runProbe();
}

function stop(): void {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  detachWindow?.();
  detachWindow = null;
}

/** Test helper — swap the network probe, optionally act as a LAN till, and reset state. */
export function __resetHostReachabilityForTests(
  testProbe?: Probe,
  options: { remote?: boolean } = {},
): void {
  stop();
  forceRemoteForTests = options.remote ?? false;
  listeners.clear();
  reachable = true;
  misses = 0;
  inflight = null;
  probe = testProbe ?? fetchHealth;
}

/** Test helper — run one probe and wait for it. */
export function __probeHostForTests(): Promise<void> {
  return runProbe();
}
