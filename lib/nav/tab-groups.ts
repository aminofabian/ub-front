/**
 * Families of pages that are one job: the sidebar shows each family as a single entry, and the
 * pages themselves share a tab strip (components/shell/nav-tab-strip.tsx). Every page keeps its own
 * address; only the menu folds. A page belongs to a family through NavItem.tabs.
 */

export type TabGroupId = "counts" | "restock" | "grouping";

export const TAB_GROUPS: Readonly<Record<TabGroupId, { label: string }>> = {
  counts: { label: "Counts" },
  restock: { label: "Restock" },
  grouping: { label: "How it's grouped" },
};

type ItemLike = { href: string; label: string; group?: string; tabs?: TabGroupId };

export type FoldedItem<I extends ItemLike> = I & {
  /** Set on a family's entry: every member page this person can open, entry first. */
  memberHrefs?: readonly string[];
};

/**
 * Folds each family into one entry, placed where its first visible member sits and pointing at that
 * member, so someone who cannot open the family's usual first page still gets an entry. Items must
 * already be filtered to what this person can open. Pages outside a family pass through unchanged.
 */
export function foldTabbedItems<I extends ItemLike>(items: readonly I[]): FoldedItem<I>[] {
  const out: FoldedItem<I>[] = [];
  const entryIndex = new Map<TabGroupId, number>();
  for (const item of items) {
    if (!item.tabs) {
      out.push(item);
      continue;
    }
    const at = entryIndex.get(item.tabs);
    if (at === undefined) {
      entryIndex.set(item.tabs, out.length);
      out.push({ ...item, label: TAB_GROUPS[item.tabs].label, memberHrefs: [item.href] });
    } else {
      const entry = out[at]!;
      out[at] = { ...entry, memberHrefs: [...(entry.memberHrefs ?? []), item.href] };
    }
  }
  return out;
}

/** The members of a family that this person can open, in menu order, with their own names. */
export function tabGroupMembers<I extends ItemLike>(
  items: readonly I[],
  group: TabGroupId,
): I[] {
  return items.filter((item) => item.tabs === group);
}

/** Sections whose pages share a tab strip: rarely visited settings, one switch away from each other. */
export const STRIP_SECTION_IDS: readonly string[] = ["org", "online"];

type SectionLike<I extends ItemLike> = { id: string; title: string; items: readonly I[] };

/**
 * The tab strip for the page now open (exact page only, not its sub-pages): its family's pages
 * (Counts, Restock, How it's grouped), or for Setup and Online shop pages that section's pages, so
 * moving between rarely used settings doesn't mean going back to the menu each time. Sections must
 * already be filtered to what this person can open.
 */
export function resolveStripTabs<I extends ItemLike>(
  sections: readonly SectionLike<I>[],
  pathname: string,
  isActive: (path: string, href: string) => boolean,
  stripSectionIds: readonly string[] = STRIP_SECTION_IDS,
): { label: string; activeHref: string; tabs: readonly I[] } | null {
  const path = pathname.split("?")[0] ?? pathname;
  const pathOf = (href: string) => href.split(/[?#]/)[0] ?? href;
  for (const section of sections) {
    const current = section.items.find((item) => item.tabs && item.href === path);
    if (current?.tabs) {
      return {
        label: TAB_GROUPS[current.tabs].label,
        activeHref: current.href,
        tabs: tabGroupMembers(section.items, current.tabs),
      };
    }
  }
  const stripSections = sections.filter((section) => stripSectionIds.includes(section.id));
  // A link that carries a query (the storefront form, ?section=storefront) wins on its own address
  // over the plain page it shares a path with (Profile & plan).
  for (const section of stripSections) {
    const current = section.items.find(
      (item) => item.href.includes("?") && pathOf(item.href) === path && isActive(pathname, item.href),
    );
    if (current) return { label: section.title, activeHref: current.href, tabs: section.items };
  }
  for (const section of stripSections) {
    const current = section.items.find((item) => item.href === path);
    if (current) return { label: section.title, activeHref: current.href, tabs: section.items };
  }
  return null;
}
