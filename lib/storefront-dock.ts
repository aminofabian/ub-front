import { useEffect, useSyncExternalStore } from "react";

/**
 * The storefront dock: one small button in the corner of a shop page that
 * holds everything which used to float on its own (the shop chat, the
 * "deals on WhatsApp" invitation). Features that want a place in it register
 * an offer here; the dock lists them beside the chat.
 *
 * A module-level store, because the dock and the features that feed it are
 * mounted in different parts of the page tree.
 */
export type StorefrontDockOffer = {
  id: string;
  /** Menu row, e.g. "Deals on WhatsApp". */
  label: string;
  /** Shown once beside the dock when the offer first appears. */
  hint?: string;
  open: () => void;
};

type DockState = {
  offers: readonly StorefrontDockOffer[];
  /** A floating cart already sits bottom-right on phones; the dock goes left. */
  phoneCornerTaken: boolean;
};

let state: DockState = { offers: [], phoneCornerTaken: false };
let cornerClaims = 0;
const listeners = new Set<() => void>();
const SERVER_STATE: DockState = { offers: [], phoneCornerTaken: false };

function emit(next: DockState) {
  state = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useStorefrontDock(): DockState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => SERVER_STATE,
  );
}

/** List `offer` in the dock while `active`; `open` may change between renders. */
export function useStorefrontDockOffer(
  offer: StorefrontDockOffer,
  active: boolean,
) {
  const { id, label, hint, open } = offer;
  useEffect(() => {
    if (!active) return undefined;
    const entry: StorefrontDockOffer = { id, label, hint, open };
    emit({
      ...state,
      offers: [...state.offers.filter((o) => o.id !== id), entry],
    });
    return () => {
      emit({ ...state, offers: state.offers.filter((o) => o !== entry) });
    };
  }, [active, id, label, hint, open]);
}

/** Tell the dock a floating cart owns the bottom-right corner on phones. */
export function useStorefrontDockPhoneCornerTaken() {
  useEffect(() => {
    cornerClaims += 1;
    if (!state.phoneCornerTaken) emit({ ...state, phoneCornerTaken: true });
    return () => {
      cornerClaims -= 1;
      if (cornerClaims === 0) emit({ ...state, phoneCornerTaken: false });
    };
  }, []);
}
