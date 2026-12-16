"use client";

import { useCallback, useRef } from "react";

export type CountRowFocus = {
  register: (lineId: string) => (input: HTMLInputElement | null) => void;
  focusAfter: (lineId: string, orderedLineIds: string[]) => void;
};

/** Lets Enter on one count jump straight to the next product's box. */
export function useCountRowFocus(): CountRowFocus {
  const inputs = useRef(new Map<string, HTMLInputElement>());

  const register = useCallback(
    (lineId: string) => (input: HTMLInputElement | null) => {
      if (input) inputs.current.set(lineId, input);
      else inputs.current.delete(lineId);
    },
    [],
  );

  const focusAfter = useCallback((lineId: string, orderedLineIds: string[]) => {
    const nextId = orderedLineIds[orderedLineIds.indexOf(lineId) + 1];
    const next = nextId ? inputs.current.get(nextId) : undefined;
    if (!next) {
      inputs.current.get(lineId)?.blur();
      return;
    }
    next.focus({ preventScroll: true });
    scrollInputIntoList(next);
  }, []);

  return { register, focusAfter };
}

/**
 * The product list is its own scroller, nested in the dashboard scroller.
 * scrollIntoView follows the outer one, so Enter leaves the next box off screen.
 */
function scrollInputIntoList(input: HTMLInputElement) {
  const scroller = input.closest("[data-count-list]");
  if (!(scroller instanceof HTMLElement)) {
    input.scrollIntoView({ block: "center" });
    return;
  }
  const inputRect = input.getBoundingClientRect();
  const rootRect = scroller.getBoundingClientRect();
  const top =
    scroller.scrollTop +
    (inputRect.top - rootRect.top) -
    (rootRect.height - inputRect.height) / 2;
  scroller.scrollTo({ top: Math.max(0, top) });
}
