import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Supply spend · Buying · Kiosk",
  description: "What you spent on stock, by period and supplier.",
};

/** Metadata only: the page itself is a client component. */
export default function SupplySpendLayout({ children }: { children: ReactNode }) {
  return children;
}
