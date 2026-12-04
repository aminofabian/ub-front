import {
  isHostReachable,
  isRemoteDesktopClient,
  subscribeHostReachability,
} from "@/lib/host-reachability";
import { IS_DESKTOP } from "@/lib/runtime";

/**
 * Only `navigator.onLine === false` is a real offline signal. Non-browser
 * runtimes (SSR, tests, some WebViews) leave it undefined, and treating that
 * as offline would gate the whole app on a missing property.
 */
export function getBrowserOnline(): boolean {
  if (typeof navigator === "undefined") {
    return true;
  }
  return navigator.onLine !== false;
}

/**
 * True when the app's own API is reachable.
 *
 * Desktop SKU, in the desktop window (127.0.0.1): the page is served by the
 * local backend, so the API is reachable whenever the page is up.
 * `navigator.onLine` is the *internet* state and WebView2 can report false even
 * on a working LAN — gating the POS on it would block search, aisle browsing,
 * till unlock, and sale completion for no reason.
 *
 * Desktop SKU on a LAN till (another device on `http://<lan-ip>:5050`): the
 * shop computer can sleep or drop off the network, so we use a real health
 * probe (`lib/host-reachability.ts`).
 */
export function isApiReachable(): boolean {
  if (!IS_DESKTOP) {
    return getBrowserOnline();
  }
  return isRemoteDesktopClient() ? getBrowserOnline() && isHostReachable() : true;
}

/** What {@link subscribeOnlineStatus} reports: the browser's network state, plus the till computer on a LAN till. */
function getOnlineSignal(): boolean {
  return isRemoteDesktopClient()
    ? getBrowserOnline() && isHostReachable()
    : getBrowserOnline();
}

/** Subscribe to `online` / `offline` events; invokes `cb` immediately with current state. */
export function subscribeOnlineStatus(cb: (online: boolean) => void): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }
  const sync = () => cb(getOnlineSignal());
  window.addEventListener("online", sync);
  window.addEventListener("offline", sync);
  const unsubscribeHost = subscribeHostReachability(sync);
  sync();
  return () => {
    window.removeEventListener("online", sync);
    window.removeEventListener("offline", sync);
    unsubscribeHost();
  };
}
