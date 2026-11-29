import path from "node:path";

// Tailwind v4 emits modern CSS colour functions (`oklch()` and
// `color-mix()`) for every theme token and `/opacity` utility. Browsers older
// than Chrome 111 / Safari 16.2 (notably the last Chrome on Windows 7/8,
// Chrome 109) cannot parse them, so the declaration is dropped or, worse,
// Tailwind's own solid-token fallback wins (`bg-primary/10` paints a full
// primary fill, `border-border/60` a hard black rule).
//
// These plugins run AFTER Tailwind and add an `rgb()`/`rgba()` fallback in
// front of each modern declaration, keeping the original behind an `@supports`
// guard for capable browsers. This makes the whole UI render on legacy OSes
// without having to hand-edit individual components.
//
// The csstools plugins only resolve mixes of literal colours. Almost every
// tint in the cashier drawers and modal chrome is a mix over a theme token
// (`var(--pos-ink)`, `var(--border)`), which they leave untouched — hence
// `postcss-legacy-color-mix.cjs`, which emits channel companions for those
// tokens and rewrites Tailwind's solid fallback into an alpha-correct one.
//
// `scripts/verify-legacy-color-mix.mjs` runs after `next build` and fails it if
// a color-mix() ever ships without a fallback again.
// Absolute, because Turbopack (`next dev`) requires plugins from its own
// build chunks, where a relative "./scripts/…" does not resolve. Webpack
// (`next build --webpack`) accepts either form.
const legacyColorMix = path.join(
  process.cwd(),
  "scripts/postcss-legacy-color-mix.cjs",
);

const config = {
  plugins: {
    "@tailwindcss/postcss": {},
    "@csstools/postcss-oklab-function": { preserve: true },
    "@csstools/postcss-color-mix-function": { preserve: true },
    // Finds app/ and components/ from the stylesheet being processed, so no
    // options (or cwd assumptions) are needed here.
    [legacyColorMix]: {},
  },
};

export default config;
