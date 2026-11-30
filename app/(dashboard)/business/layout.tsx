import type { ReactNode } from "react";

import {
  OPERATOR_SURFACE_CLASS,
  OPERATOR_SURFACE_STYLE,
} from "@/lib/operator-surface";

/**
 * Business hub + business admin pages share Oxanium for body and headings.
 */
export default function BusinessSectionLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    // `contents`: this wrapper only carries the font and colour variables down. As a box it
    // had no height, so a page asking for "as tall as the screen" (the themes studio) got
    // "as tall as my content" instead and its columns could never scroll.
    <div
      className={`${OPERATOR_SURFACE_CLASS} contents`}
      style={OPERATOR_SURFACE_STYLE}
    >
      {children}
    </div>
  );
}
