import { cn } from "@/lib/utils";

import { COUNT_TONE } from "./count-tone";

/** Product photo so counters can match the shelf by eye; initial when there's none. */
export function ProductThumb({
  name,
  imageUrl,
  className,
}: {
  name: string;
  imageUrl: string | null;
  className?: string;
}) {
  const frame = className ?? "size-12 shrink-0 rounded-[2px]";
  if (imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- static export, remote catalog photos
      <img
        src={imageUrl}
        alt=""
        loading="lazy"
        className={cn(
          "block bg-[var(--op-surface,#fcfaf5)] object-contain ring-1 ring-[var(--op-rule,rgba(18,26,22,0.1))]",
          frame,
        )}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "flex items-center justify-center bg-[color-mix(in_srgb,var(--op-ink,#121a16)_5%,var(--op-surface,#fcfaf5))] text-[18px] font-semibold uppercase",
        COUNT_TONE.mute,
        COUNT_TONE.display,
        frame,
      )}
    >
      {name.trim().charAt(0) || "?"}
    </span>
  );
}
