import { cn } from "@/lib/utils";

import styles from "./cashier-shelf-skeleton.module.css";

const SHELL = cn(
  "relative flex h-full flex-col overflow-hidden border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_8%,transparent)] bg-card",
  "dark:border-border/40",
);

/** Widths differ so the shelf is not a rubber stamp. */
const NAME_WIDTHS = ["72%", "88%", "60%", "80%", "68%", "84%", "56%", "76%"] as const;

type CashierShelfSkeletonProps = {
  /** Announced to assistive tech. The bays themselves are decorative. */
  label: string;
  className?: string;
  /** How many bays to draw. Capped at the prepared set. */
  count?: number;
  compact?: boolean;
  phone?: boolean;
};

/** Quiet stand-in for a product tile: photo field, name, price. */
export function CashierShelfSkeleton({
  label,
  className,
  count = 8,
  compact = false,
  phone = false,
}: CashierShelfSkeletonProps) {
  const widths = NAME_WIDTHS.slice(0, Math.min(count, NAME_WIDTHS.length));
  const media = compact
    ? phone
      ? "aspect-[5/4]"
      : "aspect-square"
    : "aspect-[4/3]";

  return (
    <div role="status" aria-live="polite" className="relative">
      <span className="sr-only">{label}</span>
      <div className={className}>
        {widths.map((width, index) => (
          <div
            key={width}
            className={cn(SHELL, styles.bay)}
            style={{ animationDelay: `${index * 32}ms` }}
            aria-hidden
          >
            <div
              className={cn(
                "w-full shrink-0 bg-[color-mix(in_srgb,var(--pos-ink,#1c1915)_5%,var(--card))]",
                media,
              )}
            />
            <div
              className={cn(
                "flex flex-1 flex-col justify-center",
                compact
                  ? "min-h-[2.1rem] gap-1 px-1.5 py-1"
                  : "min-h-[3.25rem] gap-1.5 px-2 py-2",
              )}
            >
              <span className={styles.name} style={{ width }} />
              <span className={styles.price} />
            </div>
          </div>
        ))}
      </div>
      <div className={styles.sweep} aria-hidden />
    </div>
  );
}
