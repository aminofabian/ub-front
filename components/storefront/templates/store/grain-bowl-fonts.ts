import localFont from "next/font/local";

/**
 * Grain bowl: Plus Jakarta for the sheet, Fraunces for the numbers a shopper
 * reads first (price, weight, counts). Local files — no runtime font calls.
 */
export const grainBowlBody = localFont({
  src: [
    {
      path: "../../../../app/fonts/plus-jakarta/plus-jakarta-sans-latin-400-normal.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../../../app/fonts/plus-jakarta/plus-jakarta-sans-latin-500-normal.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../../../../app/fonts/plus-jakarta/plus-jakarta-sans-latin-600-normal.woff2",
      weight: "600",
      style: "normal",
    },
    {
      path: "../../../../app/fonts/plus-jakarta/plus-jakarta-sans-latin-700-normal.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--font-gb-body",
  display: "swap",
  fallback: ["system-ui", "Segoe UI", "sans-serif"],
});

export const grainBowlDisplay = localFont({
  src: [
    {
      path: "../../../../app/fonts/fraunces/fraunces-latin-500-normal.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../../../../app/fonts/fraunces/fraunces-latin-600-normal.woff2",
      weight: "600",
      style: "normal",
    },
  ],
  variable: "--font-gb-display",
  display: "swap",
  fallback: ["Georgia", "Times New Roman", "serif"],
});

export const grainBowlFontVariables = [
  grainBowlBody.variable,
  grainBowlDisplay.variable,
].join(" ");
