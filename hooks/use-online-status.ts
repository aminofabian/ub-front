"use client";

import { useSyncExternalStore } from "react";

import { isApiReachable, subscribeOnlineStatus } from "@/lib/browser-network";

/**
 * Can this till reach its API? The browser's network state on the web; always
 * true in the desktop window; a live health probe of the shop computer on a
 * LAN till. See `isApiReachable` for why.
 */
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribe, isApiReachable, serverSnapshot);
}

// Module-level so React doesn't unsubscribe and resubscribe on every render
// (on a LAN till each fresh subscription can start a probe).
function subscribe(onStoreChange: () => void): () => void {
  return subscribeOnlineStatus(() => onStoreChange());
}

function serverSnapshot(): boolean {
  return true;
}
