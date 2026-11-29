import type { NextConfig } from "next";

/**
 * Gap G3 CSP: as strict as Next.js allows without per-request nonces.
 * `unsafe-inline` / `unsafe-eval` remain for the App Router runtime; JWT theft
 * is mitigated by httpOnly cookies, not by blocking all inline scripts.
 */
// Dev-only allowance so impeccable live mode can load. Guarded by NODE_ENV.
const __impeccableLiveDev =
  process.env.NODE_ENV === "development" ? " http://localhost:8400" : "";

/**
 * Who may frame a shop page that was opened as a merchant look preview
 * (`?previewTheme=` / `?previewLanding=`): the Kiosk app itself, so the themes
 * studio can show the real page at phone, tablet and desktop widths. Every
 * other URL keeps `frame-ancestors 'none'`.
 */
const previewFrameAncestors = `frame-ancestors 'self' https://kiosk.ke https://*.kiosk.ke${
  process.env.NODE_ENV === "development"
    ? " http://localhost:* http://*.localhost:*"
    : ""
}`;

const contentSecurityPolicyDirectives = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com https://*.googletagmanager.com${__impeccableLiveDev}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://res.cloudinary.com https://*.r2.dev https://images.unsplash.com https://*.google-analytics.com https://*.googletagmanager.com",
  "font-src 'self' data:",
  // Till Print Bridge runs on the cashier PC (HTTP loopback). Cloud cashier
  // must be allowed to fetch it; upgrade-insecure-requests exempts loopback.
  // CSP host-source grammar has no IPv6 literals, so [::1] is omitted — browsers
  // reject the whole source and warn.
  `connect-src 'self' https: wss: ws: http://127.0.0.1:19500 http://localhost:19500${__impeccableLiveDev}`,
  // The themes studio embeds the merchant's own shop ({slug}.kiosk.ke) as a
  // live look preview.
  `frame-src 'self' https://kiosk.ke https://*.kiosk.ke${
    process.env.NODE_ENV === "development"
      ? " http://localhost:* http://*.localhost:*"
      : ""
  }`,
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  "upgrade-insecure-requests",
];

const contentSecurityPolicy = [
  ...contentSecurityPolicyDirectives,
  "frame-ancestors 'none'",
].join("; ");

const previewContentSecurityPolicy = [
  ...contentSecurityPolicyDirectives,
  previewFrameAncestors,
].join("; ");

const baseSecurityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  ...baseSecurityHeaders,
];

/**
 * Look previews: no `X-Frame-Options` (it cannot name an allowed parent on
 * another origin); `frame-ancestors` alone decides who may frame the page.
 */
const previewSecurityHeaders = [
  { key: "Content-Security-Policy", value: previewContentSecurityPolicy },
  ...baseSecurityHeaders,
];

/** Query params that mark a look preview; keep in sync with `lib/storefront-preview.ts`. */
const PREVIEW_QUERY_KEYS = ["previewTheme", "previewLanding"] as const;
/**
 * Only customer shop pages can be framed as a preview. Any other path keeps
 * the strict headers even when a preview param is tacked onto its URL.
 * Keep in sync with `components/storefront/storefront-preview-frame-links.tsx`.
 */
const PREVIEW_FRAMEABLE_SOURCES = ["/", "/shop/:path*", "/products/:path*"];
const NOT_PREVIEW_FRAMEABLE_SOURCE =
  "/:path((?!shop(?:/|$)|products(?:/|$)).+)";

const overviewRedirect = {
  source: "/overview",
  destination: "/business",
  permanent: true,
} as const;

const overviewRedirectTrailing = {
  source: "/overview/",
  destination: "/business/",
  permanent: true,
} as const;

/**
 * Desktop / on-premise SKU.
 *
 * When `NEXT_PUBLIC_RUNTIME=desktop`, the Next.js app is built as a fully
 * static site (`output: 'export'`) that the Spring Boot fat JAR serves from
 * its classpath at `http://127.0.0.1:5050`. Browser → API traffic is
 * same-origin against Spring, so the BFF rewrites and the WebSocket origin
 * override are unused and must be omitted.
 *
 * See DESKTOP_INSTALLATION.md §6.1 for the full rationale.
 */
const IS_DESKTOP = process.env.NEXT_PUBLIC_RUNTIME === "desktop";

/**
 * Backend origin the Next.js BFF proxies REST + webhook calls to.
 *
 * Keeping all browser → API traffic same-origin (via these rewrites) eliminates
 * an entire class of production failures: a backend 502/503 no longer surfaces
 * in the browser as a CORS error (because no preflight is performed), and
 * CORS allow-list misconfiguration cannot break the storefront.
 *
 * WebSockets are NOT proxied here — the browser opens them directly on the Java
 * API origin (`NEXT_PUBLIC_API_BASE_URL` / `NEXT_PUBLIC_REALTIME_WS_ORIGIN`;
 * see `resolveRealtimeWebSocketBaseUrl` in `lib/config.ts`). The backend
 * WebSocket handler allows all origins, so this is safe.
 */
const BACKEND_ORIGIN = (
  process.env.BACKEND_ORIGIN?.trim() ||
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim() ||
  "https://kiosk.zelisline.com"
).replace(/\/+$/, "");

/**
 * Baked into the client bundle so WebSockets hit the Java API directly.
 * MUST be the Java API origin — Next.js rewrites cannot proxy WebSocket
 * upgrades. If this equals the Next.js frontend host, the browser will fail
 * to connect with code 1006 and fall back to REST polling.
 */
const REALTIME_WS_ORIGIN = (
  process.env.NEXT_PUBLIC_REALTIME_WS_ORIGIN?.trim() || BACKEND_ORIGIN
).replace(/\/+$/, "");

/** Baked into the client so tills can detect a newer cloud deploy and force reload. */
const CLIENT_BUILD_ID =
  process.env.VERCEL_DEPLOYMENT_ID?.trim() ||
  process.env.VERCEL_GIT_COMMIT_SHA?.trim() ||
  process.env.GITHUB_SHA?.trim() ||
  "dev";

const cloudOnlyConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_REALTIME_WS_ORIGIN: REALTIME_WS_ORIGIN,
    NEXT_PUBLIC_CLIENT_BUILD_ID: CLIENT_BUILD_ID,
  },
  images: {
    qualities: [75, 95],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "*.r2.dev",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        pathname: "/**",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        missing: PREVIEW_QUERY_KEYS.map((key) => ({
          type: "query" as const,
          key,
        })),
        headers: securityHeaders,
      },
      ...PREVIEW_QUERY_KEYS.flatMap((key) => [
        ...PREVIEW_FRAMEABLE_SOURCES.map((source) => ({
          source,
          has: [{ type: "query" as const, key }],
          headers: previewSecurityHeaders,
        })),
        {
          source: NOT_PREVIEW_FRAMEABLE_SOURCE,
          has: [{ type: "query" as const, key }],
          headers: securityHeaders,
        },
      ]),
    ];
  },
  async redirects() {
    return [
      overviewRedirect,
      // A supplier's pages moved to short addresses. Old links, bookmarks and notices still open;
      // the query (?view=orders) is carried over.
      { source: "/storefront/trade-orders", destination: "/trade", permanent: false },
      { source: "/storefront/supplier-page", destination: "/trade/your-page", permanent: false },
      // Till Print Bridge downloads were renamed from palmart-* to kiosk-*
      // (Kiosk is the platform). Keep old links, open cashier tabs and help
      // bookmarks working.
      {
        source: "/downloads/Install-Palmart-Print-Bridge.cmd",
        destination: "/downloads/Install-Kiosk-Print-Bridge.cmd",
        permanent: false,
      },
      ...["macos", "windows", "windows7", "linux"].map((platform) => ({
        source: `/downloads/palmart-till-print-bridge-${platform}.zip`,
        destination: `/downloads/kiosk-till-print-bridge-${platform}.zip`,
        permanent: false,
      })),
      {
        source: "/grocery",
        destination: "/clerk",
        permanent: true,
      },
      {
        source: "/grocery/invoices",
        destination: "/clerk/invoices",
        permanent: true,
      },
      {
        source: "/grocery/:path*",
        destination: "/clerk/:path*",
        permanent: true,
      },
    ];
  },
  async rewrites() {
    // Do NOT rewrite /api/v1/* here — app/api/v1/[[...path]]/route.ts must handle
    // it so Gap G can set httpOnly ub.access and redact JWTs from JSON. A
    // next.config rewrite bypasses that route handler and breaks store-session.
    //
    // The Google OAuth callback (/api/v1/auth/oauth/google/callback) is
    // special-cased inside that handler: it exchanges the code server-side and
    // mints ub.access/ub.refresh on this host (lib/google-oauth-callback.server.ts),
    // so it does not depend on a proxied 302's Set-Cookie surviving the hop. If
    // /api/v1/* is ever fronted by a rewrite, the backend's own 302 + cookie
    // callback still completes sign-in — but whatever fetches it must NOT follow
    // the redirect (see redirect:"manual" in lib/backend-proxy.ts).
    return [
      {
        source: "/webhooks/:path*",
        destination: `${BACKEND_ORIGIN}/webhooks/:path*`,
      },
      {
        source: "/actuator/:path*",
        destination: `${BACKEND_ORIGIN}/actuator/:path*`,
      },
    ];
  },
};

/**
 * Static-export configuration for the desktop SKU. No rewrites (Spring serves
 * `/api/*`, `/webhooks/*`, `/actuator/*` directly on the same origin), no
 * `headers()` (the Tauri webview / Spring static handler control headers), and
 * no `next/image` loader (Next disallows the default loader in `export`).
 *
 * `trailingSlash: true` makes each route emit `<route>/index.html`, which keeps
 * the Spring `ResourceHandler` mapping simple — no extension-less HTML files.
 */
const desktopConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: {
    unoptimized: true,
    qualities: [75, 95],
  },
  env: {
    NEXT_PUBLIC_REALTIME_WS_ORIGIN: "",
    NEXT_PUBLIC_CLIENT_BUILD_ID: CLIENT_BUILD_ID,
  },
  async redirects() {
    return [
      overviewRedirectTrailing,
      {
        source: "/grocery",
        destination: "/clerk/",
        permanent: true,
      },
      {
        source: "/grocery/",
        destination: "/clerk/",
        permanent: true,
      },
      {
        source: "/grocery/invoices",
        destination: "/clerk/invoices/",
        permanent: true,
      },
      {
        source: "/grocery/invoices/",
        destination: "/clerk/invoices/",
        permanent: true,
      },
    ];
  },
};

const nextConfig: NextConfig = IS_DESKTOP ? desktopConfig : cloudOnlyConfig;

export default nextConfig;
