/**
 * PostCSS plugin: legacy fallbacks for `color-mix()` over CSS variables.
 *
 * Browsers older than Chrome 111 / Safari 16.2 (the last Chrome on Windows 7/8
 * is 109) cannot parse `color-mix()`. `@csstools/postcss-color-mix-function`
 * covers mixes of literal colours, but it cannot resolve `var()` at build
 * time, and almost every tint in this app is a mix over a theme token:
 *
 *   - Tailwind `/opacity` utilities on tokens (`bg-primary/10`,
 *     `border-border/60`) fall back to the SOLID token colour.
 *   - Hand-written `color-mix(in srgb, var(--x) 12%, transparent)` has no
 *     fallback at all, so the declaration is dropped (no background, borders
 *     drawn in the text colour).
 *
 * This plugin does three things, after Tailwind and the csstools plugins:
 *
 *   1. For every custom property holding a colour it emits channel companions
 *      (`--x-rgb: r, g, b` and `--x-a: alpha`), following `var()` aliases.
 *   2. In front of every declaration using `color-mix()` over a variable it
 *      writes a fallback older browsers can parse:
 *        var N% + transparent  ->  rgba(var(--x-rgb), calc(var(--x-a, 1) * N))
 *        var N% + other colour ->  whichever side has the larger share
 *      Modern browsers still take the original `color-mix()`.
 *   3. At OnceExit — after the csstools Declaration visitors — it moves the
 *      modern value of any `fallback; color-mix()` pair behind `@supports`.
 *      Next's Lightning CSS minifier prunes the fallback otherwise, because
 *      browserslist claims color-mix() support. Keyframe steps are skipped:
 *      a step cannot be wrapped in `@supports`.
 *
 * Tokens set only from JavaScript (inline `style`: tenant brand, storefront
 * theme) have no channel companions. When such a token is read as
 * `var(--x, #fallback)` the authored fallback's channels are used instead —
 * the best a legacy browser can do, since it cannot read the JS value inside a
 * mix. A token with no fallback at all keeps Tailwind's solid fallback when
 * guarded, and degrades to solid (text, or >= 50%) or transparent otherwise.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const PLUGIN = "postcss-legacy-color-mix";
const GUARD = "(color: color-mix(in lab, red, red))";
const NAMED = {
  white: [255, 255, 255, 1],
  black: [0, 0, 0, 1],
  transparent: [0, 0, 0, 0],
};
/** Properties where an invisible fallback is worse than a solid one. */
const INK_PROPS = /^(color|fill|stroke|caret-color|-webkit-text-fill-color|text-decoration(-color)?)$/;
const SCAN_DIRS = ["app", "components"];
const SCAN_TTL_MS = 2000;

/* ── small parsers ─────────────────────────────────────────────────────── */

/** Split on top-level occurrences of `sep` (ignores nested parentheses). */
function splitTop(input, sep) {
  const out = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (depth === 0 && c === sep) {
      out.push(input.slice(start, i));
      start = i + 1;
    }
  }
  out.push(input.slice(start));
  return out.map((s) => s.trim());
}

/** Split on top-level whitespace. */
function splitSpace(input) {
  const out = [];
  let depth = 0;
  let cur = "";
  for (const c of input.trim()) {
    if (c === "(") depth++;
    else if (c === ")") depth--;
    if (depth === 0 && /\s/.test(c)) {
      if (cur) out.push(cur);
      cur = "";
    } else cur += c;
  }
  if (cur) out.push(cur);
  return out;
}

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

function num(n) {
  return String(Math.round(n * 1000) / 1000);
}

/** Parse a literal sRGB colour to [r, g, b, a], or null. */
function parseStatic(raw) {
  const v = raw.trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(NAMED, v)) return NAMED[v];
  let m = /^#([0-9a-f]{3,8})$/.exec(v);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.replace(/./g, "$&$&");
    if (h.length !== 6 && h.length !== 8) return null;
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16),
      a,
    ];
  }
  m = /^rgba?\(([^()]*)\)$/.exec(v);
  if (m) {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean);
    if (parts.length !== 3 && parts.length !== 4) return null;
    const ch = [];
    for (let i = 0; i < 3; i++) {
      const p = parts[i];
      const n = p.endsWith("%") ? (parseFloat(p) / 100) * 255 : parseFloat(p);
      if (!Number.isFinite(n) || !/^[\d.+-]+%?$/.test(p)) return null;
      ch.push(clamp(Math.round(n), 0, 255));
    }
    let a = 1;
    if (parts.length === 4) {
      const p = parts[3];
      if (!/^[\d.+-]+%?$/.test(p)) return null;
      a = p.endsWith("%") ? parseFloat(p) / 100 : parseFloat(p);
      if (!Number.isFinite(a)) return null;
    }
    return [ch[0], ch[1], ch[2], clamp(a, 0, 1)];
  }
  m = /^hsla?\(([^()]*)\)$/.exec(v);
  if (m) {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean);
    if (parts.length !== 3 && parts.length !== 4) return null;
    if (!/^[\d.+-]+(deg)?$/.test(parts[0]) || !/^[\d.]+%$/.test(parts[1]) || !/^[\d.]+%$/.test(parts[2])) return null;
    const h = (((parseFloat(parts[0]) % 360) + 360) % 360) / 30;
    const s = clamp(parseFloat(parts[1]) / 100, 0, 1);
    const l = clamp(parseFloat(parts[2]) / 100, 0, 1);
    const k = s * Math.min(l, 1 - l);
    const f = (n) => {
      const t = (n + h) % 12;
      return Math.round(255 * (l - k * Math.max(-1, Math.min(t - 3, 9 - t, 1))));
    };
    let a = 1;
    if (parts.length === 4) {
      if (!/^[\d.]+%?$/.test(parts[3])) return null;
      a = parts[3].endsWith("%") ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
    }
    return [f(0), f(8), f(4), clamp(a, 0, 1)];
  }
  return null;
}

/** Parse `var(--name)` / `var(--name, fallback)` covering the whole string. */
function parseVar(raw) {
  const v = raw.trim();
  if (!v.startsWith("var(") || !v.endsWith(")")) return null;
  const inner = v.slice(4, -1);
  // The closing paren must belong to this var().
  let depth = 0;
  for (const c of inner) {
    if (c === "(") depth++;
    else if (c === ")" && --depth < 0) return null;
  }
  const comma = inner.indexOf(",");
  const name = (comma < 0 ? inner : inner.slice(0, comma)).trim();
  if (!/^--[\w-]+$/.test(name)) return null;
  const fallback = comma < 0 ? null : inner.slice(comma + 1).trim();
  return { name, fallback: fallback || null };
}

/* ── colour model ──────────────────────────────────────────────────────── */
/*
 * A resolved fallback colour is one of:
 *   { rgb: "r, g, b" expr, a: alpha expr, css }   channel form (alpha-able)
 *   { css }                                       opaque string (not alpha-able)
 */

function fromStatic(c) {
  const rgb = `${c[0]}, ${c[1]}, ${c[2]}`;
  return { rgb, a: num(c[3]), css: c[3] === 1 ? `rgb(${rgb})` : `rgba(${rgb}, ${num(c[3])})` };
}

/** Channel expressions for a colour value, or null when it has none. */
function channelsOf(raw, known) {
  const st = parseStatic(raw);
  if (st) return fromStatic(st);
  const v = parseVar(raw);
  if (v) {
    const fb = v.fallback ? channelsOf(v.fallback, known) : null;
    if (known.has(v.name)) {
      return {
        rgb: fb ? `var(${v.name}-rgb, ${fb.rgb})` : `var(${v.name}-rgb)`,
        a: `var(${v.name}-a, ${fb ? fb.a : "1"})`,
        css: raw.trim(),
      };
    }
    // Authored fallback for a variable we cannot see a declaration for — it is
    // set from JavaScript (tenant brand, storefront theme) or by another
    // stylesheet. A legacy browser can only honour the literal fallback, so
    // use its channels instead of emitting a companion nobody defines.
    if (fb) return { rgb: fb.rgb, a: fb.a, css: raw.trim() };
  }
  // Our own alpha output: rgba(<rgb expr>, calc(<a expr> * p))
  const m = /^rgba\((var\(--[\w-]+-rgb(?:, [^()]*(?:\([^()]*\))?[^()]*)?\)|\d+, \d+, \d+), (.+)\)$/.exec(raw.trim());
  if (m) return { rgb: m[1], a: m[2], css: raw.trim() };
  return null;
}

function withAlpha(ch, p) {
  if (p >= 1) return ch.css;
  if (/^[\d.]+$/.test(ch.a)) return `rgba(${ch.rgb}, ${num(parseFloat(ch.a) * p)})`;
  return `rgba(${ch.rgb}, calc(${ch.a} * ${num(p)}))`;
}

/** Parse one `color-mix()` component: a colour plus an optional percentage. */
function parseComponent(raw) {
  const tokens = splitSpace(raw);
  let pct = null;
  const rest = [];
  for (const t of tokens) {
    if (/^[\d.]+%$/.test(t) && pct === null) pct = parseFloat(t);
    // Tailwind's shadow alpha multiplier; 100% unless a shadow-opacity is set.
    else if (/^var\(--tw-(drop-)?shadow-alpha\)$/.test(t) && pct === null) pct = 100;
    else rest.push(t);
  }
  if (rest.length !== 1) return null; // e.g. a calc()/var() percentage
  return { colour: rest[0], pct };
}

/**
 * Fallback for a single `color-mix(...)` expression.
 * Returns a CSS string, or null when no safe fallback exists.
 */
function mixFallback(expr, ctx) {
  const args = splitTop(expr.slice("color-mix(".length, -1), ",");
  if (args.length !== 3 || !/^in\s/.test(args[0])) return null;
  const a = parseComponent(args[1]);
  const b = parseComponent(args[2]);
  if (!a || !b) return null;
  for (const c of [a, b]) {
    if (!c.colour.includes("color-mix(")) continue;
    const inner = valueFallback(c.colour, ctx);
    if (inner === null) return null;
    c.colour = inner;
  }

  let pa = a.pct;
  let pb = b.pct;
  if (pa === null && pb === null) pa = pb = 50;
  else if (pa === null) pa = 100 - pb;
  else if (pb === null) pb = 100 - pa;
  const sum = pa + pb;
  if (!(sum > 0)) return null;
  pa /= sum;
  pb /= sum;

  const isClear = (c) => c.toLowerCase() === "transparent";
  if (isClear(a.colour) && isClear(b.colour)) return "transparent";

  if (isClear(a.colour) || isClear(b.colour)) {
    const tint = isClear(b.colour) ? a.colour : b.colour;
    const p = isClear(b.colour) ? pa : pb;
    const ch = channelsOf(tint, ctx.known);
    if (ch) return withAlpha(ch, p);
    // `rgb(var(--x))` where --x already holds space-separated channels.
    const m = /^rgb\(\s*(var\(--[\w-]+\))\s*\)$/.exec(tint);
    if (m) return `rgb(${m[1]} / ${num(p)})`;
    if (/^currentcolor$/i.test(tint)) return null;
    // Unknown variable (set from JS, or not a colour we can read).
    if (!parseVar(tint)) return null;
    if (ctx.guarded) return null; // keep Tailwind's own solid fallback
    return p >= 0.5 || INK_PROPS.test(ctx.prop) ? tint : "transparent";
  }

  // Two real colours: take the larger share.
  return pa >= pb ? a.colour : b.colour;
}

/** Replace every `color-mix()` in a value. Null when any one cannot be handled. */
function valueFallback(value, ctx) {
  let out = "";
  let i = 0;
  let changed = false;
  while (i < value.length) {
    const at = value.indexOf("color-mix(", i);
    if (at < 0) {
      out += value.slice(i);
      break;
    }
    out += value.slice(i, at);
    let depth = 0;
    let j = at;
    for (; j < value.length; j++) {
      if (value[j] === "(") depth++;
      else if (value[j] === ")" && --depth === 0) break;
    }
    if (j >= value.length) return null;
    const expr = value.slice(at, j + 1);
    const fb = mixFallback(expr, ctx);
    if (fb === null) return null;
    out += fb;
    changed = true;
    i = j + 1;
  }
  return changed ? out : null;
}

/* ── project scan: which custom properties hold colours ────────────────── */

let scanCache = { at: 0, root: "", defs: new Map(), used: new Set() };

/** Collect every `--name` referenced inside a `color-mix()` in `text`. */
function collectMixVars(text, into) {
  let i = 0;
  for (;;) {
    const at = text.indexOf("color-mix(", i);
    if (at < 0) return;
    let depth = 0;
    let j = at;
    for (; j < text.length; j++) {
      if (text[j] === "(") depth++;
      else if (text[j] === ")" && --depth === 0) break;
    }
    const re = /var\(\s*(--[\w-]+)/g;
    const expr = text.slice(at, j + 1);
    let m;
    while ((m = re.exec(expr))) into.add(m[1]);
    i = at + 10;
  }
}

function walkCss(dir, out) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (e.name === "node_modules" || e.name.startsWith(".")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkCss(p, out);
    else if (e.name.endsWith(".css")) out.push(p);
  }
}

function addDef(defs, name, value) {
  if (/-(rgb|a)$/.test(name)) return;
  const list = defs.get(name);
  if (list) list.push(value);
  else defs.set(name, [value]);
}

/**
 * The app root: nearest ancestor of the stylesheet being processed that holds
 * both `app/` and `components/`. Beats `process.cwd()`, which is wrong when a
 * loader runs the build from another directory.
 */
function locateProject(fromFile) {
  if (!fromFile) return null;
  let dir = path.dirname(fromFile);
  for (let i = 0; i < 12; i++) {
    try {
      if (
        fs.existsSync(path.join(dir, "app")) &&
        fs.existsSync(path.join(dir, "components"))
      ) {
        return dir;
      }
    } catch {
      return null;
    }
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return null;
}

/**
 * The app's own CSS: every custom property (name -> values) and every
 * variable some `color-mix()` reads.
 */
function scanProject(rootDir) {
  const now = Date.now();
  if (scanCache.root === rootDir && now - scanCache.at < SCAN_TTL_MS) return scanCache;
  const files = [];
  for (const d of SCAN_DIRS) walkCss(path.join(rootDir, d), files);
  const defs = new Map();
  const used = new Set();
  const re = /(--[\w-]+)\s*:\s*([^;{}]+)/g;
  for (const f of files) {
    let text;
    try {
      text = fs.readFileSync(f, "utf8");
    } catch {
      continue;
    }
    let m;
    while ((m = re.exec(text))) addDef(defs, m[1], m[2].replace(/\s*!important\s*$/i, "").trim());
    collectMixVars(text, used);
  }
  scanCache = { at: now, root: rootDir, defs, used };
  return scanCache;
}

/**
 * Names that need channel companions: read by a `color-mix()`, or reachable
 * from such a name through aliases (`--primary: var(--pos-primary)`).
 */
function resolveNeeded(used, defs) {
  const needed = new Set();
  const queue = [...used];
  while (queue.length) {
    const name = queue.pop();
    if (needed.has(name)) continue;
    needed.add(name);
    for (const value of defs.get(name) || []) {
      const re = /var\(\s*(--[\w-]+)/g;
      let m;
      while ((m = re.exec(value))) queue.push(m[1]);
    }
  }
  return needed;
}

/**
 * Names that will have channel companions: declared as a literal colour, as a
 * `color-mix()`, or as an alias of another such name (resolved to a fixpoint).
 */
function resolveKnown(defs) {
  const known = new Set();
  let grew = true;
  while (grew) {
    grew = false;
    for (const [name, values] of defs) {
      if (known.has(name)) continue;
      const hit = values.some((v) => {
        if (parseStatic(v) || /^color-mix\(/.test(v)) return true;
        const alias = parseVar(v);
        // `var(--theme-token, #15231f)`: the literal fallback is authorable,
        // even when the variable itself is only ever set from JavaScript.
        return Boolean(
          alias &&
            (known.has(alias.name) ||
              (alias.fallback && parseStatic(alias.fallback))),
        );
      });
      if (hit) {
        known.add(name);
        grew = true;
      }
    }
  }
  return known;
}

/* ── plugin ────────────────────────────────────────────────────────────── */

function isGuard(node) {
  return node.type === "atrule" && node.name === "supports" && /color-mix\(/.test(node.params) && !/\bnot\b/.test(node.params);
}

/**
 * True when `@csstools/postcss-color-mix-function` already replaced this
 * fallback with a literal colour that carries alpha — no need to re-derive it
 * (and no dependency on a channel companion for a literal mix such as
 * `bg-black/35`).
 */
function resolvedLiteralAlpha(value) {
  const st = parseStatic(value);
  return Boolean(st && st[3] < 1);
}

/**
 * True inside `@keyframes` (and vendor `@-webkit-keyframes`).
 *
 * A keyframe step is not a real rule: wrapping it in `@supports` is invalid,
 * and `@csstools/postcss-progressive-custom-properties` does exactly that at
 * OnceExit as soon as a declaration has both a fallback and a `var()` mix —
 * which is the pair this plugin writes. So inside keyframes we leave the
 * modern declaration alone (legacy drops it; the animation still runs) instead
 * of emitting a pair that would make the emitted CSS unparsable.
 */
function insideKeyframes(node) {
  for (let n = node.parent; n && n.type !== "root"; n = n.parent) {
    if (n.type === "atrule" && /keyframes$/.test(n.name)) return true;
  }
  return false;
}

function findGuard(decl) {
  for (let n = decl.parent; n && n.type !== "root"; n = n.parent) if (isGuard(n)) return n;
  return null;
}

const plugin = (opts = {}) => {
  return {
    postcssPlugin: PLUGIN,
    Once(root, { AtRule, result }) {
      const rootDir =
        opts.root || locateProject(result.opts.from) || process.cwd();
      const project = scanProject(rootDir);
      const defs = new Map();
      for (const [name, values] of project.defs) defs.set(name, values.slice());
      const used = new Set(project.used);
      const customDecls = [];
      const mixDecls = [];
      root.walkDecls((decl) => {
        const isCustom = decl.prop.startsWith("--");
        if (isCustom && !/-(rgb|a)$/.test(decl.prop)) {
          // Also colours declared in this file (Tailwind palette, shadcn, …).
          addDef(defs, decl.prop, decl.value.trim());
          if (!insideKeyframes(decl)) customDecls.push(decl);
        }
        if (decl.value.includes("color-mix(") && decl.value.includes("var(")) {
          collectMixVars(decl.value, used);
          if (!insideKeyframes(decl)) mixDecls.push(decl);
        }
      });
      const known = resolveKnown(defs);
      const needed = resolveNeeded(used, defs);

      /* 1. Fallbacks for color-mix() over variables. */
      const clones = new Map(); // guard at-rule -> Map(rule -> cloned rule)
      for (const decl of mixDecls) {
        const guard = findGuard(decl);
        const fb = valueFallback(decl.value, { known, guarded: Boolean(guard), prop: decl.prop });
        if (fb === null) continue;
        const fallbackDecl = () => decl.clone({ value: fb });

        if (guard) {
          // Tailwind already wrote a solid fallback next to the guard:
          //   flattened  `.x { prop: solid } @supports { .x { prop: mix } }`
          //   nested     `.x { prop: solid; @supports { prop: mix } }`
          // Upgrade that declaration in place; add one only if it is missing.
          const holder = decl.parent;
          const sameProp = (n) => n.type === "decl" && n.prop === decl.prop && !n.value.includes("color-mix(");
          if (holder === guard) {
            let solid = null;
            for (let n = guard.prev(); n && n.type === "decl"; n = n.prev()) {
              if (sameProp(n)) {
                solid = n;
                break;
              }
            }
            if (!solid) guard.before(fallbackDecl());
            else if (!resolvedLiteralAlpha(solid.value)) solid.value = fb;
            continue;
          }
          const before = guard.prev();
          if (
            holder.parent === guard &&
            holder.type === "rule" &&
            before &&
            before.type === "rule" &&
            before.selector === holder.selector
          ) {
            const solid = before.nodes.find(sameProp);
            if (solid) {
              if (!resolvedLiteralAlpha(solid.value)) solid.value = fb;
              continue;
            }
          }
          let perGuard = clones.get(guard);
          if (!perGuard) clones.set(guard, (perGuard = new Map()));
          let target = perGuard.get(holder);
          if (!target) {
            target = holder.clone();
            target.removeAll();
            // Rebuild anything sitting between the guard and the holder.
            let top = target;
            for (let n = holder.parent; n && n !== guard; n = n.parent) {
              const shell = n.clone();
              shell.removeAll();
              shell.append(top);
              top = shell;
            }
            guard.before(top);
            perGuard.set(holder, target);
          }
          target.append(fallbackDecl());
          continue;
        }

        if (!decl.prop.startsWith("--")) {
          // Plain property: an earlier declaration is a natural fallback.
          decl.before(fallbackDecl());
          continue;
        }

        // Custom property: any value parses, so the modern one must sit
        // behind @supports or it would always win and fail at use time.
        const rule = decl.parent;
        if (!rule || rule.type !== "rule") continue;
        const modern = decl.clone();
        const at = new AtRule({ name: "supports", params: GUARD });
        if (rule.parent && rule.parent.type === "rule") {
          at.append(modern);
          rule.append(at);
        } else {
          const shell = rule.clone();
          shell.removeAll();
          shell.append(modern);
          at.append(shell);
          rule.after(at);
        }
        decl.value = fb;
      }

      /* 2. Channel companions for colour-valued custom properties. */
      for (const decl of customDecls) {
        if (!decl.parent || !needed.has(decl.prop) || findGuard(decl)) continue;
        const ch = channelsOf(decl.value.trim(), known);
        if (!ch) continue;
        const siblings = decl.parent.nodes || [];
        if (siblings.some((n) => n.type === "decl" && n.prop === `${decl.prop}-rgb`)) continue;
        decl.after(decl.clone({ prop: `${decl.prop}-a`, value: ch.a }));
        decl.after(decl.clone({ prop: `${decl.prop}-rgb`, value: ch.rgb }));
      }
    },

    // Runs after @csstools' Declaration visitors, so their literal-mix
    // fallbacks are visible here.
    OnceExit(root, { AtRule }) {
      /* 3. Keep hand-written fallback pairs through CSS minification.
         `border-right: rgba(…); border-right: color-mix(…)` is valid, but
         Next's Lightning CSS minifier drops the first declaration when its
         browserslist already claims color-mix() support — which kills the
         fallback for literal mixes that @csstools resolved. Moving the modern
         value behind @supports leaves nothing to prune. */
      const pairs = new Map(); // rule -> [modern declarations]
      root.walkDecls((decl) => {
        if (decl.prop.startsWith("--") || !decl.value.includes("color-mix(")) return;
        const rule = decl.parent;
        if (!rule || rule.type !== "rule") return;
        if (findGuard(decl) || insideKeyframes(decl)) return;
        let fallback = false;
        for (let n = decl.prev(); n; n = n.prev()) {
          if (n.type === "decl" && n.prop === decl.prop) {
            fallback = !n.value.includes("color-mix(");
            break;
          }
        }
        if (!fallback) return;
        const list = pairs.get(rule);
        if (list) list.push(decl);
        else pairs.set(rule, [decl]);
      });
      for (const [rule, decls] of pairs) {
        const at = new AtRule({ name: "supports", params: GUARD });
        const shell = rule.clone();
        shell.removeAll();
        for (const decl of decls) shell.append(decl.clone());
        at.append(shell);
        rule.after(at);
        for (const decl of decls) decl.remove();
      }
    },
  };
};
plugin.postcss = true;

module.exports = plugin;
module.exports._internals = { parseStatic, parseVar, valueFallback, channelsOf, splitTop };
