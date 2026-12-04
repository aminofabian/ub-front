import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";

import { BUSINESS_PROFILE_NAV } from "@/components/business/business-settings-nav";
import { APP_ROUTES } from "@/lib/config";

import { MANAGE_TILLS_HREF, NAV_SECTIONS, STOREFRONT_SETTINGS_HREF } from "./sections";

/** Every route the app serves, from its page files: `app/(group)/a/[id]/page.tsx` → `/a/[id]`. */
function appRoutes(): string[] {
  const appDir = join(import.meta.dir, "..", "..", "app");
  return (readdirSync(appDir, { recursive: true }) as string[])
    .filter((file) => /(^|[\\/])page\.tsx$/.test(file))
    .map((file) => {
      const parts = file.split(/[\\/]/).slice(0, -1).filter((part) => !/^\(.*\)$/.test(part));
      return `/${parts.join("/")}`;
    });
}

function routeExists(routes: readonly string[], href: string): boolean {
  const path = href.split(/[?#]/)[0]!;
  return routes.some((route) => {
    const pattern = new RegExp(`^${route.replace(/\[[^\]]+\]/g, "[^/]+")}$`);
    return pattern.test(path);
  });
}

const allItems = NAV_SECTIONS.flatMap((section) =>
  section.items.map((item) => ({ section: section.id, ...item })),
);

describe("NAV_SECTIONS", () => {
  test("every link opens a page that exists", () => {
    const routes = appRoutes();
    const missing = allItems.filter((item) => !routeExists(routes, item.href));
    expect(missing.map((item) => `${item.section}: ${item.href}`)).toEqual([]);
  });

  test("a page lives in one section only", () => {
    const seen = new Map<string, string>();
    const twice: string[] = [];
    for (const item of allItems) {
      const first = seen.get(item.href);
      if (first) twice.push(`${item.href} in ${first} and ${item.section}`);
      else seen.set(item.href, item.section);
    }
    expect(twice).toEqual([]);
  });

  test("section ids are unique and every entry page is one of the section's links", () => {
    const ids = NAV_SECTIONS.map((section) => section.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const section of NAV_SECTIONS) {
      expect(section.items.map((item) => item.href)).toContain(section.entryHref);
    }
  });

  test("no two links in a section share a name", () => {
    for (const section of NAV_SECTIONS) {
      const labels = section.items.map((item) => item.label);
      expect(new Set(labels).size).toBe(labels.length);
    }
  });

  test("sections stay a size a person can scan", () => {
    // Stock carries the count and restock pages until they merge into tabbed entries (scope P5).
    const tooBig = NAV_SECTIONS.filter((section) => section.items.length > 16).map((s) => s.id);
    expect(tooBig).toEqual([]);
  });

  test("the Today hub is its own section and the first one", () => {
    expect(NAV_SECTIONS[0]!.id).toBe("overview");
    expect(NAV_SECTIONS[0]!.items.map((item) => item.href)).toEqual([APP_ROUTES.business]);
  });

  test("the storefront and tills links point at targets their pages understand", () => {
    const section = new URLSearchParams(STOREFRONT_SETTINGS_HREF.split("?")[1]).get("section");
    const storefrontId = `settings-${section}`;
    expect(BUSINESS_PROFILE_NAV.map((item) => item.id)).toContain(storefrontId);
    expect(MANAGE_TILLS_HREF).toBe(`${APP_ROUTES.business}?manageTills=1`);
  });
});

describe("page families", () => {
  test("each family is a run of pages in one section, with names of their own", () => {
    for (const section of NAV_SECTIONS) {
      const families = section.items.map((item) => item.tabs).filter(Boolean);
      for (const family of new Set(families)) {
        const indexes = section.items
          .map((item, index) => (item.tabs === family ? index : -1))
          .filter((index) => index >= 0);
        expect(indexes[indexes.length - 1]! - indexes[0]! + 1).toBe(indexes.length);
      }
    }
    const familySections = new Map<string, string>();
    for (const section of NAV_SECTIONS) {
      for (const item of section.items) {
        if (!item.tabs) continue;
        const seen = familySections.get(item.tabs);
        if (seen) expect(seen).toBe(section.id);
        else familySections.set(item.tabs, section.id);
      }
    }
  });
});
