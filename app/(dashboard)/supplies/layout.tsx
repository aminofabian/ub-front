import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Deliveries & bills · Buying · Kiosk",
  description: "Every delivery you received, and what you still owe suppliers.",
};

/** Metadata only: the page itself is a client component. */
export default function DeliveriesLayout({ children }: { children: ReactNode }) {
  return children;
}
