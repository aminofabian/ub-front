"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronDown,
  ChevronRight,
  MapPin,
  Plus,
  Search,
} from "lucide-react";

import { AddBranchDrawer } from "@/components/branches/add-branch-drawer";
import type { BranchRecord } from "@/lib/api";
import { APP_ROUTES } from "@/lib/config";
import { OPERATOR_STACK } from "@/lib/operator-surface";
import { cn } from "@/lib/utils";

type BranchSwitcherProps = {
  branches: readonly BranchRecord[];
  branchId: string;
  onChange: (branchId: string) => void;
  loading?: boolean;
  /**
   * `header` is the compact chip + floating menu used in the desktop app bar.
   * `masthead` is the same control inside the tablet/phone header; on phones
   * its menu drops below the header as a full-width panel.
   * `inline` expands inside its parent (the tablet More sheet).
   */
  variant?: "header" | "masthead" | "inline";
  /** Owners/admins may create a branch from inside the menu. */
  canManage?: boolean;
  /** Refresh the list and make the new branch current. */
  onCreated?: (branch: BranchRecord) => void | Promise<void>;
  className?: string;
};

const SEARCH_THRESHOLD = 5;
const RULE = "var(--op-rule,rgba(18,26,22,0.1))";
const RULE_SOFT = "var(--op-rule-soft,rgba(18,26,22,0.06))";
const INK = "var(--op-ink,#121a16)";
const MUTED = "var(--op-muted,#556159)";
const ACCENT = "var(--op-accent,#1d4b3b)";
const SURFACE = "var(--op-surface,#fcfaf5)";
const PAPER = "var(--op-bg,#f4f1ea)";

function branchMatches(branch: BranchRecord, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    branch.name.toLowerCase().includes(q) ||
    (branch.address ?? "").toLowerCase().includes(q)
  );
}

/**
 * Branch switcher with the "add a new branch" action living exactly where
 * people expect it: inside the branch menu itself.
 */
export function BranchSwitcher({
  branches,
  branchId,
  onChange,
  loading = false,
  variant = "header",
  canManage = false,
  onCreated,
  className,
}: BranchSwitcherProps) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const hasFocusedMenuRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [menuPosition, setMenuPosition] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);

  const current = branches.find((branch) => branch.id === branchId) ?? null;
  const inline = variant === "inline";
  const masthead = variant === "masthead";
  const showSearch = branches.length > SEARCH_THRESHOLD;

  const visibleBranches = useMemo(
    () => branches.filter((branch) => branchMatches(branch, query)),
    [branches, query],
  );

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        rootRef.current?.contains(target) ||
        panelRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Floating menus are portalled to the body: the desktop header scrolls its
  // tools horizontally, and an absolutely positioned menu inside that strip
  // would be clipped by the strip's overflow. Fixed positioning also keeps
  // the phone panel clear of the app bar's own overflow.
  useEffect(() => {
    if (!open || inline) {
      setMenuPosition(null);
      return;
    }
    const place = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(320, window.innerWidth - 24);
      const preferredLeft = masthead ? rect.left : rect.right - width;
      const left = Math.min(
        Math.max(preferredLeft, 12),
        Math.max(12, window.innerWidth - width - 12),
      );
      const top = rect.bottom + 6;
      setMenuPosition((previous) =>
        previous &&
        previous.top === top &&
        previous.left === left &&
        previous.width === width
          ? previous
          : { top, left, width },
      );
    };
    place();
    window.addEventListener("resize", place);
    // The header's tools scroll horizontally; keep the menu anchored if they do.
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [inline, masthead, open]);

  // The floating panel lives in a body portal, away from the trigger in DOM
  // order. Move focus into it once so keyboard users can reach its controls.
  useEffect(() => {
    if (!open) {
      hasFocusedMenuRef.current = false;
      return;
    }
    if (inline || !menuPosition || hasFocusedMenuRef.current) {
      return;
    }
    hasFocusedMenuRef.current = true;
    panelRef.current?.focus();
  }, [inline, menuPosition, open]);

  const pick = (id: string) => {
    onChange(id);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const startAdd = () => {
    setOpen(false);
    setAddOpen(true);
  };

  const triggerLabel = current?.name
    ? current.name
    : loading
      ? "Loading…"
      : branches.length === 0
        ? canManage
          ? "Add branch"
          : "No branch"
        : "Select branch";

  const panel = open ? (
    <div
      ref={panelRef}
      id={listId}
      role="group"
      aria-label="Branches"
      tabIndex={-1}
      className={cn(
        "overflow-hidden rounded-[2px] border bg-[var(--op-surface,#fcfaf5)] focus:outline-none",
        "border-[var(--op-rule,rgba(18,26,22,0.1))]",
        inline ? "mt-1" : "fixed z-[70]",
      )}
      style={
        inline
          ? undefined
          : {
              top: menuPosition?.top,
              left: menuPosition?.left,
              width: menuPosition?.width,
              // The portal lives outside the shell root, so carry the
              // operator face across with it.
              fontFamily: OPERATOR_STACK,
            }
      }
    >
      <div
        className="flex items-center justify-between gap-2 border-b px-3 py-2"
        style={{
          borderColor: RULE_SOFT,
          background: `color-mix(in srgb, ${INK} 3%, ${PAPER})`,
        }}
      >
        <p
          className="text-[9.5px] font-bold uppercase tracking-[0.15em]"
          style={{ color: MUTED }}
        >
          Switch branch
        </p>
        <span
          className="shrink-0 text-[10px] font-medium tabular-nums"
          style={{ color: MUTED }}
        >
          {branches.length} {branches.length === 1 ? "location" : "locations"}
        </span>
      </div>

      {showSearch ? (
        <div
          className="border-b p-2"
          style={{ borderColor: RULE_SOFT }}
        >
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2"
              style={{ color: MUTED }}
              aria-hidden
            />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Find a branch…"
              aria-label="Find a branch"
              className={cn(
                "h-8 w-full rounded-[2px] border bg-[var(--op-surface,#fcfaf5)] pl-7 pr-2 text-[12px] tracking-[-0.01em]",
                "placeholder:text-[color-mix(in_srgb,var(--op-muted,#556159)_70%,transparent)]",
                "focus-visible:border-[var(--op-accent,#1d4b3b)] focus-visible:outline-none",
              )}
              style={{ borderColor: RULE }}
              autoFocus
            />
          </div>
        </div>
      ) : null}

      <div
        className={cn(
          "overflow-y-auto p-1",
          inline
            ? "max-h-[min(13rem,34dvh)]"
            : "max-h-[min(18rem,50dvh)]",
        )}
      >
        {visibleBranches.length > 0 ? (
          visibleBranches.map((branch) => {
            const active = branch.id === branchId;
            return (
              <button
                key={branch.id}
                type="button"
                aria-current={active ? "true" : undefined}
                onClick={() => pick(branch.id)}
                className={cn(
                  "flex min-h-11 w-full items-center gap-2.5 rounded-[2px] px-2 py-1.5 text-left transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent,#1d4b3b)]/30",
                  active
                    ? "bg-[var(--op-accent-soft,#eceee8)]"
                    : "hover:bg-[color-mix(in_srgb,var(--op-ink,#121a16)_4%,transparent)]",
                )}
              >
                <span
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-[2px] border",
                    active
                      ? "border-[var(--op-accent,#1d4b3b)]/25 bg-[var(--op-surface,#fcfaf5)] text-[var(--op-accent,#1d4b3b)]"
                      : "border-[var(--op-rule-soft,rgba(18,26,22,0.06))] bg-[color-mix(in_srgb,var(--op-ink,#121a16)_3%,var(--op-surface,#fcfaf5))] text-[var(--op-muted,#556159)]",
                  )}
                  aria-hidden
                >
                  <MapPin className="size-3.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      "block truncate text-[12.5px] tracking-[-0.015em]",
                      active ? "font-semibold" : "font-medium",
                    )}
                    style={{ color: INK }}
                  >
                    {branch.name}
                  </span>
                  {branch.address?.trim() ? (
                    <span
                      className="mt-0.5 block truncate text-[10.5px]"
                      style={{ color: MUTED }}
                    >
                      {branch.address}
                    </span>
                  ) : (
                    <span
                      className="mt-0.5 block text-[10.5px]"
                      style={{ color: MUTED }}
                    >
                      {active ? "You are here" : "Branch"}
                    </span>
                  )}
                </span>
                {active ? (
                  <Check
                    className="size-4 shrink-0"
                    style={{ color: ACCENT }}
                    strokeWidth={2.5}
                    aria-hidden
                  />
                ) : (
                  <span className="size-4 shrink-0" aria-hidden />
                )}
              </button>
            );
          })
        ) : (
          <div className="px-3 py-5 text-center">
            <p className="text-[12px] font-medium" style={{ color: INK }}>
              {query.trim()
                ? "No branch matches that search"
                : loading
                  ? "Loading branches…"
                  : "No branches yet"}
            </p>
            <p
              className="mt-1 text-[10.5px] leading-snug"
              style={{ color: MUTED }}
            >
              {query.trim()
                ? "Try a different name or clear the search."
                : canManage
                  ? "Add the first place you sell from to get started."
                  : "Ask an owner to add one."}
            </p>
          </div>
        )}
      </div>

      {canManage ? (
        <button
          type="button"
          onClick={startAdd}
          className={cn(
            "flex w-full items-center gap-2.5 border-t px-3 py-2.5 text-left transition-colors",
            "bg-[var(--op-accent-soft,#eceee8)]",
            "hover:bg-[color-mix(in_srgb,var(--op-accent,#1d4b3b)_11%,var(--op-surface,#fcfaf5))]",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--op-accent,#1d4b3b)]/30",
          )}
          style={{ borderColor: RULE_SOFT }}
        >
          <span
            className="flex size-7 shrink-0 items-center justify-center rounded-[2px] bg-[var(--op-accent,#1d4b3b)] text-white"
            aria-hidden
          >
            <Plus className="size-4" strokeWidth={2.5} />
          </span>
          <span className="min-w-0 flex-1">
            <span
              className="block text-[12.5px] font-semibold tracking-[-0.015em]"
              style={{ color: INK }}
            >
              Add a new branch
            </span>
            <span
              className="mt-0.5 block text-[10.5px]"
              style={{ color: MUTED }}
            >
              Open another shop, counter, or stall
            </span>
          </span>
          <ChevronRight
            className="size-3.5 shrink-0"
            style={{ color: MUTED }}
            aria-hidden
          />
        </button>
      ) : null}

      <div
        className="border-t px-3 py-1.5"
        style={{
          borderColor: RULE_SOFT,
          background: `color-mix(in srgb, ${INK} 2%, ${SURFACE})`,
        }}
      >
        <Link
          href={APP_ROUTES.branches}
          onClick={() => setOpen(false)}
          className="inline-flex items-center gap-1 text-[10.5px] font-semibold transition-colors hover:text-[var(--op-accent,#1d4b3b)]"
          style={{ color: MUTED }}
        >
          Manage branches
          <ChevronRight className="size-3" aria-hidden />
        </Link>
      </div>
    </div>
  ) : null;

  return (
    <div
      ref={rootRef}
      className={cn(
        inline ? "w-full min-w-0" : "relative min-w-0",
        masthead && "max-w-full",
        className,
      )}
    >
      <button
        ref={triggerRef}
        type="button"
        data-shell-branch-select=""
        onClick={() => setOpen((value) => !value)}
        disabled={loading && branches.length === 0}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label="Select branch"
        title="Switch or add a branch"
        className={cn(
          inline
            ? cn(
                "flex w-full items-center justify-between gap-2 py-2.5 text-left",
                "text-[13px] font-medium tracking-[-0.01em]",
                "focus-visible:outline-none disabled:opacity-50",
              )
            : cn(
                "inline-flex h-8 items-center gap-1.5 rounded-[2px] border px-2",
                "text-xs font-medium transition-colors",
                "hover:bg-[var(--op-surface,#fcfaf5)]",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent,#1d4b3b)]/30",
                "disabled:cursor-wait disabled:opacity-50",
                masthead ? "max-w-[13rem]" : "max-w-[11rem]",
                "border-[var(--op-rule,rgba(18,26,22,0.1))]",
                masthead
                  ? "bg-transparent text-[var(--op-muted,#556159)]"
                  : "bg-transparent text-[var(--op-ink,#121a16)]",
                open &&
                  "border-[var(--op-accent,#1d4b3b)]/50 bg-[var(--op-surface,#fcfaf5)]",
              ),
        )}
        style={inline ? { color: INK } : undefined}
      >
        {current ? (
          <MapPin
            className="size-3.5 shrink-0"
            style={{ color: ACCENT }}
            aria-hidden
          />
        ) : (
          <Plus
            className="size-3.5 shrink-0"
            style={{ color: ACCENT }}
            aria-hidden
          />
        )}
        <span className={cn("min-w-0 truncate", inline && "flex-1")}>
          {triggerLabel}
        </span>
        <ChevronDown
          className={cn(
            "size-3 shrink-0 transition-transform duration-150",
            open && "rotate-180",
          )}
          style={{ color: MUTED }}
          aria-hidden
        />
      </button>

      {panel && !inline
        ? menuPosition && typeof document !== "undefined"
          ? createPortal(panel, document.body)
          : null
        : panel}

      <AddBranchDrawer
        open={addOpen}
        onOpenChange={setAddOpen}
        existingBranches={branches}
        onCreated={onCreated}
      />
    </div>
  );
}
