import { cn } from "@/lib/utils";

/** Outer workspace frame — full-height column grid on large screens */
export const CRM_WORKSPACE_SHELL = cn(
  "relative flex min-h-0 w-full min-w-0 flex-col",
  "lg:h-[calc(100dvh-7.5rem)] lg:min-h-[32rem] lg:overflow-hidden",
);

export const CRM_GRID = cn(
  "grid min-h-0 flex-1 gap-0",
  "lg:grid-cols-[minmax(16rem,18rem)_minmax(0,1fr)_minmax(17rem,20rem)]",
  "lg:items-stretch lg:overflow-hidden",
);

export const CRM_RAIL = cn(
  "flex min-h-0 min-w-0 flex-col",
  "border-b border-[color-mix(in_srgb,var(--op-ink)_12%,transparent)] bg-[var(--op-surface)]",
  "lg:border-b-0 lg:border-r lg:overflow-y-auto",
);

export const CRM_MAIN = cn(
  "flex min-h-0 min-w-0 flex-col",
  "max-h-[min(72dvh,40rem)] overflow-hidden sm:max-h-[min(76dvh,44rem)]",
  "lg:max-h-none lg:flex-1",
);

export const CRM_INSPECTOR = cn(
  "flex min-h-0 min-w-0 flex-col",
  "border-t border-[color-mix(in_srgb,var(--op-ink)_12%,transparent)] bg-[var(--op-surface)]",
  "lg:border-l lg:border-t-0 lg:overflow-y-auto",
);

export const CRM_PANEL = cn(
  "overflow-hidden rounded-none border border-[color-mix(in_srgb,var(--op-ink)_12%,transparent)] bg-[var(--op-surface)] shadow-none",
);

export const CRM_PILL_ACTIVE =
  "border border-[var(--op-accent)] bg-[var(--op-accent)] text-white shadow-none";

export const CRM_PILL_IDLE =
  "border border-[color-mix(in_srgb,var(--op-ink)_12%,transparent)] bg-[var(--op-surface)] text-[color-mix(in_srgb,var(--op-ink)_58%,transparent)] hover:text-[var(--op-ink)]";

export function customerTableCheckboxClass(className?: string) {
  // A credit checkbox decides what gets actioned in bulk — it must be a real
  // thumb target. The glyph stays compact (`size-4`) but the box carries a
  // 44px hit area on coarse pointers via padding + background-clip, so a
  // caller can shrink the visual without shrinking the tap zone.
  return cn(
    "size-4 shrink-0 cursor-pointer rounded-[2px] border-[var(--op-rule)] accent-[var(--op-accent)]",
    "[@media(pointer:coarse)]:size-5",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent)] focus-visible:ring-offset-1",
    className,
  );
}

/**
 * Wrap a checkbox (or any small control) in a ≥44px coarse-pointer hit area
 * without enlarging the visible glyph. Put it on the control's label/container.
 */
export const CRM_TOUCH_HIT =
  "relative flex items-center justify-center [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11";

export function customerTableRowClass(selected?: boolean, focused?: boolean) {
  return cn(
    "border-b border-[color-mix(in_srgb,var(--op-ink)_12%,transparent)] transition-colors last:border-0",
    selected && "bg-[color-mix(in_srgb,var(--op-accent)_8%,var(--op-surface))] text-[var(--op-accent)]",
    !selected && focused && "bg-[color-mix(in_srgb,var(--op-accent)_6%,var(--op-surface))]",
    !selected && !focused && "hover:bg-[color-mix(in_srgb,var(--op-ink)_4%,transparent)]",
  );
}

export function customerInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}
