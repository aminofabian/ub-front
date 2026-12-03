import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Suppliers · Buying · Kiosk",
  description: "The people and companies you buy stock from: contacts, products, bills and what you owe.",
};

/** Metadata only: the page itself is a client component. */
export default function SuppliersLayout({ children }: { children: ReactNode }) {
  return children;
}
