"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CornerDownLeft, Search } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { searchFindEntries, type FindEntry } from "@/lib/nav/find";
import { cn } from "@/lib/utils";

/**
 * Find a page: type a few letters, go anywhere this person can open. Opened by ⌘K / Ctrl K or "/"
 * (wired in app-shell) and by the header's Find button. With nothing typed it shows the pages
 * visited last, then the everyday actions.
 */
export function FindAPage({
  open,
  onOpenChange,
  entries,
  recentHrefs,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entries: readonly FindEntry[];
  recentHrefs: readonly string[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement | null>(null);

  const rows = useMemo((): { heading?: string; entry: FindEntry }[] => {
    if (query.trim()) {
      return searchFindEntries(entries, query).map((entry) => ({ entry }));
    }
    const byHref = new Map(entries.map((entry) => [entry.href, entry]));
    const recent = recentHrefs
      .map((href) => byHref.get(href))
      .filter((entry): entry is FindEntry => Boolean(entry));
    const actions = entries.filter((entry) => entry.kind === "action").slice(0, 6);
    return [
      ...recent.map((entry, index) => ({ heading: index === 0 ? "Recent" : undefined, entry })),
      ...actions.map((entry, index) => ({ heading: index === 0 ? "Do" : undefined, entry })),
    ];
  }, [entries, query, recentHrefs]);

  // A fresh start each time it opens.
  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
    }
  }, [open]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    const node = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    node?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const go = (entry: FindEntry | undefined) => {
    if (!entry) return;
    onOpenChange(false);
    router.push(entry.href);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => (rows.length === 0 ? 0 : (index + 1) % rows.length));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => (rows.length === 0 ? 0 : (index - 1 + rows.length) % rows.length));
    } else if (event.key === "Enter") {
      event.preventDefault();
      go(rows[active]?.entry);
    }
  };

  const activeId = rows[active] ? `find-a-page-option-${active}` : undefined;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[12vh] max-h-[72vh] w-[min(36rem,calc(100vw-2rem))] max-w-none translate-y-0 gap-0 overflow-hidden rounded-[2px] border border-[var(--op-rule,var(--border))] bg-[var(--op-surface,var(--background))] p-0"
      >
        <DialogTitle className="sr-only">Find a page</DialogTitle>
        <DialogDescription className="sr-only">
          Type a page name. Arrow keys move, Enter opens, Escape closes.
        </DialogDescription>
        {/* The field's focus shows as a forest rule under it, not a box inside the box. */}
        <div className="flex items-center gap-2.5 border-b border-[var(--op-rule,var(--border))] px-4 transition-colors duration-150 focus-within:border-[var(--op-accent,#1D4B3B)]">
          <Search className="size-4 shrink-0 text-[var(--op-muted,var(--muted-foreground))]" aria-hidden />
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Find a page — takings, staff, restock…"
            aria-label="Find a page"
            role="combobox"
            aria-expanded="true"
            aria-controls="find-a-page-list"
            aria-activedescendant={activeId}
            autoComplete="off"
            spellCheck={false}
            style={{ outline: "none" }}
            className="h-12 min-w-0 flex-1 bg-transparent text-[15px] text-[var(--op-ink,var(--foreground))] outline-none placeholder:text-[var(--op-muted,var(--muted-foreground))]"
          />
          <kbd className="hidden shrink-0 rounded-[2px] border border-[var(--op-rule,var(--border))] px-1.5 py-0.5 font-mono text-[10px] text-[var(--op-muted,var(--muted-foreground))] sm:inline">
            Esc
          </kbd>
        </div>

        {rows.length === 0 ? (
          <p className="px-4 py-6 text-[13px] text-[var(--op-muted,var(--muted-foreground))]">
            {query.trim()
              ? `Nothing called “${query.trim()}”. Try another word — “bills”, “mpesa”, “count”.`
              : "Pages you open show here, so the next visit is one key away."}
          </p>
        ) : (
          <ul
            ref={listRef}
            id="find-a-page-list"
            role="listbox"
            aria-label="Pages"
            className="m-0 max-h-[56vh] list-none overflow-y-auto p-1.5"
          >
            {rows.map(({ heading, entry }, index) => (
              <li key={`${entry.kind}:${entry.href}`} role="presentation">
                {heading ? (
                  <p className="px-2.5 pb-1 pt-2 text-[11px] font-medium text-[var(--op-muted,var(--muted-foreground))]">
                    {heading}
                  </p>
                ) : null}
                <button
                  type="button"
                  id={`find-a-page-option-${index}`}
                  role="option"
                  aria-selected={index === active}
                  data-index={index}
                  onMouseMove={() => setActive(index)}
                  onClick={() => go(entry)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-[2px] px-2.5 py-2 text-left transition-colors duration-150",
                    index === active
                      ? "bg-[rgba(29,75,59,0.08)]"
                      : "bg-transparent",
                  )}
                >
                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate text-[14px]",
                      index === active
                        ? "text-[var(--op-accent,#1D4B3B)]"
                        : "text-[var(--op-ink,var(--foreground))]",
                    )}
                  >
                    {entry.label}
                  </span>
                  <span className="shrink-0 text-[12px] text-[var(--op-muted,var(--muted-foreground))]">
                    {entry.section}
                  </span>
                  <CornerDownLeft
                    className={cn(
                      "size-3.5 shrink-0 text-[var(--op-accent,#1D4B3B)] transition-opacity duration-150",
                      index === active ? "opacity-100" : "opacity-0",
                    )}
                    aria-hidden
                  />
                </button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
