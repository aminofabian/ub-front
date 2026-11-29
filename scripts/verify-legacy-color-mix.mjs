// Fails the build when a stylesheet ships `color-mix()` in a form that legacy
// browsers (Chrome < 111 / Safari < 16.2 — the last Chrome on Windows 7/8)
// would silently drop or paint at full strength.
//
// `postcss-legacy-color-mix.cjs` (postcss.config.mjs) is what makes this pass.
// It rewrites Tailwind's solid `var(--token)` fallback into an alpha-correct
// `rgba(var(--token-rgb), …)` and guards the modern value behind `@supports`.
// This script is the tripwire for the next arbitrary colour tint that slips in
// without a fallback, or a Tailwind upgrade changing the emitted shape.
// (Keep class-like text out of comments: Tailwind scans this file for
// candidates and would emit a rule for it.)
//
// The rules enforced, per declaration:
//   1. A plain property whose value contains `color-mix()` must either sit in
//      a positive `@supports (color: color-mix(…))` block, or have an earlier
//      declaration of the same property, in the same rule, without it.
//   2. A custom property (`--x`) whose value contains `color-mix()` must be
//      inside that same `@supports` block. A custom property accepts any token
//      stream, so an unguarded modern value wins and breaks every use on the
//      legacy browser.
//
// Usage: node scripts/verify-legacy-color-mix.mjs [dir]
//   dir defaults to `.next/static/css`; pass a directory of processed CSS.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const TARGET = process.argv[2] || join(process.cwd(), ".next", "static", "css");
const MIX_GUARD = "color-mix(";

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (entry.endsWith(".css")) out.push(full);
  }
  return out;
}

/** True for `@supports (color: color-mix(…))`; false for `not (…)` forms. */
function isMixGuard(block) {
  return (
    block.kind === "at" &&
    block.name === "supports" &&
    block.params.includes(MIX_GUARD) &&
    !/\bnot\b/.test(block.params)
  );
}

/**
 * Split one declaration block chunk into `[prop, value]`, or null when the
 * chunk is not a declaration (a stray at-rule prelude, a malformed tail).
 */
function splitDeclaration(chunk) {
  const text = chunk.trim();
  if (!text || text.startsWith("@")) return null;
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (c === ":" && depth === 0) {
      const prop = text.slice(0, i).trim();
      const value = text.slice(i + 1);
      if (!/^-{0,2}[-a-zA-Z0-9_]+$/.test(prop)) return null;
      return [prop, value];
    }
  }
  return null;
}

/**
 * Walk brace blocks and collect declarations that legacy browsers cannot use.
 */
function scan(css) {
  const violations = [];
  const stack = [];
  let chunk = "";
  let quote = null;
  let parens = 0;

  const block = () => stack[stack.length - 1];
  const inMixGuard = () => stack.some(isMixGuard);
  // Keyframe steps cannot be wrapped in @supports, so the plugin leaves their
  // color-mix() declarations to drop on legacy browsers. A missing background
  // tint inside `@keyframes invite` is a fair trade for parsable CSS.
  const inKeyframes = () =>
    stack.some((b) => b.kind === "at" && /keyframes$/.test(b.name));

  /** Record a declaration; `seen` maps prop → already has a usable fallback. */
  function declaration(raw) {
    const parsed = splitDeclaration(raw);
    if (!parsed) return;
    const [prop, value] = parsed;
    const parent = block();
    if (!parent || parent.kind !== "rule") return;
    const hasMix = value.includes(MIX_GUARD) && !inKeyframes();
    // `currentColor` cannot be mixed without color-mix(); the plugin leaves
    // those tints to drop (a lost hairline/shadow, never a solid fill).
    const curr = /currentcolor/i.test(value);

    if (hasMix && !curr) {
      if (inMixGuard()) {
        // Modern-only; legacy skips the guard.
      } else if (prop.startsWith("--")) {
        violations.push({
          rule: parent.selector,
          prop,
          why: "custom property holds color-mix() with no @supports guard",
        });
      } else if (!parent.seen.get(prop)) {
        violations.push({
          rule: parent.selector,
          prop,
          why: "no plain fallback before the color-mix() value",
        });
      }
    }

    // A later plain declaration is not a fallback (cascade order), but an
    // earlier one is — only mark when the value itself is legacy-safe.
    if (!hasMix) parent.seen.set(prop, true);
    else if (!parent.seen.has(prop)) parent.seen.set(prop, false);
  }

  for (let i = 0; i < css.length; i++) {
    const c = css[i];

    if (quote) {
      chunk += c;
      if (c === quote && css[i - 1] !== "\\") quote = null;
      continue;
    }
    if (c === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      i = end < 0 ? css.length : end + 1;
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      chunk += c;
      continue;
    }
    if (c === "(") {
      parens++;
      chunk += c;
      continue;
    }
    if (c === ")") {
      parens = Math.max(0, parens - 1);
      chunk += c;
      continue;
    }
    if (parens > 0) {
      chunk += c;
      continue;
    }

    if (c === "{") {
      const prelude = chunk.trim();
      chunk = "";
      if (prelude.startsWith("@")) {
        const m = /^@([\w-]+)\s*([\s\S]*)$/.exec(prelude);
        stack.push({ kind: "at", name: m ? m[1] : "", params: m ? m[2].trim() : "" });
      } else {
        stack.push({ kind: "rule", selector: prelude, seen: new Map() });
      }
      continue;
    }
    if (c === ";") {
      declaration(chunk);
      chunk = "";
      continue;
    }
    if (c === "}") {
      declaration(chunk);
      chunk = "";
      stack.pop();
      continue;
    }
    chunk += c;
  }
  return violations;
}

let files;
try {
  files = walk(TARGET);
} catch (err) {
  console.error(`[verify-legacy-color-mix] cannot read ${TARGET}: ${err.message}`);
  process.exit(1);
}

const violations = [];
/** Every custom property declared anywhere in the emitted CSS. */
const declared = new Set();
/** `var(--token-rgb)` / `var(--token-a)` reads with no inline fallback. */
const companionRefs = [];

for (const file of files) {
  const label = file.replace(process.cwd() + "/", "");
  const css = readFileSync(file, "utf8");
  for (const v of scan(css)) violations.push(`${label}\n    ${v.rule}\n    ${v.prop}: ${v.why}`);

  let m;
  const declRe = /--[\w-]+\s*:/g;
  while ((m = declRe.exec(css))) declared.add(m[0].replace(/\s*:$/, ""));

  const refRe = /var\(\s*(--[\w-]+?-(?:rgb|a))(?=[\s,)])/g;
  while ((m = refRe.exec(css))) {
    if (css[m.index + m[0].length] === ",") continue;
    companionRefs.push({ file: label, name: m[1] });
  }
}

// A fallback that reads `var(--token-rgb)` where no stylesheet declares that
// companion is invalid at computed-value time on legacy: the border or fill
// silently disappears instead of rendering faint.
const seenMissing = new Set();
for (const ref of companionRefs) {
  if (declared.has(ref.name) || seenMissing.has(ref.name)) continue;
  seenMissing.add(ref.name);
  violations.push(`${ref.file}\n    ${ref.name}\n    fallback reads this channel companion, but nothing declares it`);
}

if (violations.length > 0) {
  console.error(
    "\n[verify-legacy-color-mix] FATAL: CSS that legacy browsers (Chrome < 111, " +
      "Safari < 16.2) cannot render correctly:\n",
  );
  for (const v of violations.slice(0, 40)) console.error("  - " + v + "\n");
  if (violations.length > 40) {
    console.error(`  …and ${violations.length - 40} more\n`);
  }
  console.error(
    "Fix: keep the `postcss-legacy-color-mix` plugin in postcss.config.mjs " +
      "AFTER @tailwindcss/postcss and the csstools plugins, and author tints " +
      "over tokens that have a literal fallback (var(--x, #hex)).\n",
  );
  process.exit(1);
}

console.log(
  `[verify-legacy-color-mix] OK — ${files.length} stylesheets free of unusable color-mix().`,
);
