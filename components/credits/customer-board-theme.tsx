import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export const crmPanelClass =
  "overflow-hidden rounded-none border border-[color-mix(in_srgb,var(--op-ink)_12%,transparent)] bg-[var(--op-surface)] shadow-none";

/** @deprecated Use DirectoryPanel from directory-workspace-ui */
export function WhiteCard({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cn(crmPanelClass, className)}>{children}</div>;
}

export function CrmBar({
  pct,
  className,
  warn,
}: {
  pct: number;
  className?: string;
  warn?: boolean;
}) {
  return (
    <div className={cn("h-1 w-full bg-[color-mix(in_srgb,var(--op-ink)_10%,transparent)]", className)}>
      <div
        className={cn(
          "h-full origin-left",
          warn
            ? "bg-[var(--op-highlight)]"
            : "bg-[var(--op-accent)]",
        )}
        style={{
          width: "100%",
          transform: `scaleX(${Math.min(100, Math.max(0, pct)) / 100})`,
        }}
      />
    </div>
  );
}

export function BoardFilterButton({
  selected,
  children,
  onClick,
  compact,
  "aria-pressed": ariaPressed,
}: {
  selected: boolean;
  children: ReactNode;
  onClick: () => void;
  compact?: boolean;
  "aria-pressed"?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ariaPressed ?? selected}
      className={cn(
        "max-sm:min-h-11 rounded-[2px] font-semibold tracking-[-0.02em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--op-accent)]",
        compact ? "h-7 px-2 text-[11px]" : "h-8 px-2.5 text-xs",
        selected
          ? "bg-[var(--op-accent)] text-white"
          : "text-[var(--op-muted)] hover:bg-[color-mix(in_srgb,var(--op-ink)_4%,var(--op-surface))] hover:text-[var(--op-ink)]",
      )}
    >
      {children}
    </button>
  );
}

export function NavySidebarSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-1">
      <p className="px-0.5 text-[10px] font-semibold tracking-[-0.02em] text-[var(--op-muted)]">
        {title}
      </p>
      <div className="flex max-h-40 flex-col gap-0.5 overflow-y-auto rounded-none border border-[color-mix(in_srgb,var(--op-ink)_12%,transparent)] bg-[color-mix(in_srgb,var(--op-ink)_2%,#faf8f4)] p-1">
        {children}
      </div>
    </section>
  );
}

export function NavyRadioOption({
  name,
  checked,
  onChange,
  label,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <label className="block">
      <input
        type="radio"
        name={name}
        className="peer sr-only"
        checked={checked}
        onChange={onChange}
      />
      <span
        className={cn(
          "flex h-8 cursor-pointer items-center rounded-none px-2 text-xs font-medium transition-colors",
          "peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--op-accent)] peer-focus-visible:ring-offset-1",
          checked
            ? "bg-[color-mix(in_srgb,var(--op-accent)_8%,var(--op-surface))] text-[var(--op-accent)]"
            : "text-[var(--op-muted)] hover:bg-[color-mix(in_srgb,var(--op-ink)_3%,var(--op-surface))] hover:text-[var(--op-ink)]",
        )}
      >
        {label}
      </span>
    </label>
  );
}

export function boardMoney(
  n: number | string | null | undefined,
  currency = "KES",
): string {
  const val = Number(n ?? 0);
  if (!Number.isFinite(val)) return currency === "KES" ? "KSh 0" : "0";
  const abs = Math.abs(val);
  const sign = val < 0 ? "−" : "";
  let body: string;
  if (abs >= 1_000_000) {
    body = `${(abs / 1_000_000).toFixed(2).replace(/\.00$/, "")}M`;
  } else if (abs >= 10_000) {
    body = `${(abs / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  } else {
    body = abs.toLocaleString("en-KE", { maximumFractionDigits: 0 });
  }
  const prefix = currency === "KES" ? "KSh " : `${currency.trim()} `;
  return `${sign}${prefix}${body}`;
}
