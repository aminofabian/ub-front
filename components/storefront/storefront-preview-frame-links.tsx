"use client";

import { useEffect } from "react";

import {
  STOREFRONT_PREVIEW_LANDING_PARAM,
  STOREFRONT_PREVIEW_THEME_PARAM,
} from "@/lib/storefront-preview";

const PREVIEW_PARAMS = [
  STOREFRONT_PREVIEW_THEME_PARAM,
  STOREFRONT_PREVIEW_LANDING_PARAM,
] as const;

/** Paths that may be framed as a preview; mirrors `next.config.ts`. */
function isShopPath(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/shop" ||
    pathname.startsWith("/shop/") ||
    pathname.startsWith("/products/")
  );
}

/**
 * Keeps a look preview alive while a merchant clicks around inside the themes
 * studio frame. Only preview URLs may be framed, so a link that dropped the
 * preview param would load a page the browser refuses to show. Inside a frame
 * this carries the param onto shop links and search forms, and holds back
 * links that lead out of the shop. Does nothing in a normal tab.
 */
export function StorefrontPreviewFrameLinks() {
  useEffect(() => {
    if (window.self === window.top) return undefined;
    const here = new URL(window.location.href);
    const carried = PREVIEW_PARAMS.flatMap((key) => {
      const value = here.searchParams.get(key)?.trim();
      return value ? [[key, value] as const] : [];
    });
    if (carried.length === 0) return undefined;

    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      const raw = anchor.getAttribute("href") ?? "";
      if (raw.startsWith("#")) return;

      let url: URL;
      try {
        url = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin || !isShopPath(url.pathname)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (carried.every(([key]) => url.searchParams.has(key))) return;
      for (const [key, value] of carried) url.searchParams.set(key, value);
      event.preventDefault();
      event.stopPropagation();
      window.location.assign(url.toString());
    };

    const onSubmit = (event: SubmitEvent) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      if ((form.method || "get").toLowerCase() !== "get") return;
      for (const [key, value] of carried) {
        if (form.elements.namedItem(key)) continue;
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = key;
        input.value = value;
        form.appendChild(input);
      }
    };

    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
    };
  }, []);

  return null;
}
