"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bandage,
  BookUser,
  Bug,
  Check,
  Flower2,
  Pill,
  ShieldCheck,
  ShieldPlus,
  Soup,
  Sun,
  Thermometer,
  UserRound,
  Wind,
  RotateCcw,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

export type DispensaryDocketPatient = {
  name: string;
  phone?: string | null;
  allergies?: string | null;
};

type DispensaryDocketProps = {
  patient: DispensaryDocketPatient | null;
  rx: number;
  otc: number;
  needs: number;
  blocked: number;
  mayDispense: boolean;
  online: boolean;
  onOpenDesk?: () => void;
  compact?: boolean;
};

const FIELD_LABEL =
  "whitespace-nowrap font-mono text-[9px] font-semibold uppercase tracking-[0.17em] text-[#F4F1EA]/75";

/** A hand-cut Rx monogram, boxed like the mark a chemist stamps on a counter ticket. */
function RxStamp({ compact = false }: { compact?: boolean }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className={cn(
        "dispensary-rx-stamp shrink-0 text-[#F4F1EA]",
        compact ? "size-7" : "size-10",
      )}
    >
      <rect x="1" y="1" width="38" height="38" stroke="currentColor" strokeOpacity=".42" />
      <rect
        x="4.5"
        y="4.5"
        width="31"
        height="31"
        stroke="currentColor"
        strokeOpacity=".18"
      />
      <path
        d="M10 10h8.1c5.1 0 8.4 2.7 8.4 6.8 0 4-3.3 7-8.4 7H10V10Z"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      <path
        d="M10 10v20M21.8 23.8 31 32"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * The chemist's counter ticket. It replaces the light status strip at desk width with
 * the four things the person behind the counter checks: what is on the ticket, who it
 * is for, what payment will ask, and the counter book.
 */
export function DispensaryDocket({
  patient,
  rx,
  otc,
  needs,
  blocked,
  mayDispense,
  online,
  onOpenDesk,
  compact = false,
}: DispensaryDocketProps) {
  const [dateLabel, setDateLabel] = useState("");

  useEffect(() => {
    setDateLabel(
      new Intl.DateTimeFormat("en-KE", {
        weekday: "short",
        day: "2-digit",
        month: "short",
      }).format(new Date()),
    );
  }, []);

  const total = rx + otc;
  const payment =
    blocked > 0
      ? blocked === 1
        ? "One medicine cannot be sold"
        : `${blocked} medicines cannot be sold`
      : needs > 0
        ? mayDispense
          ? "Record dispensing"
          : "Pharmacist approval"
        : total > 0
          ? rx > 0
            ? "Prescription sale"
            : "Front shop sale"
          : "Awaiting a medicine";

  return (
    <section
      role="group"
      aria-label="Dispensary status"
      className="dispensary-docket relative border-b"
    >
      <div className="relative flex flex-wrap items-stretch">
        <div
          className={cn(
            "flex shrink-0 items-center gap-2 px-3 sm:pr-4",
            compact ? "py-1.5 pr-3" : "py-2.5",
          )}
        >
          <RxStamp compact={compact} />
          <div className="min-w-0">
            <p
              className={cn(
                "dispensary-serif leading-[0.92] tracking-[-0.01em] text-[#F4F1EA]",
                compact ? "text-[1.2rem]" : "text-[1.62rem]",
              )}
            >
              Counter ticket
            </p>
            <p
              className={cn(
                "flex flex-wrap items-center gap-x-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-[#F4F1EA]/75",
                compact ? "mt-0.5" : "mt-1",
              )}
            >
              <span>{dateLabel || "Dispensary"}</span>
              <span aria-hidden>·</span>
              <span>
                {rx > 0 ? "Prescription" : otc > 0 ? "Front shop" : "Open counter"}
              </span>
            </p>
          </div>
        </div>

        <div className={cn("grid flex-1 grid-cols-1 border-t border-[#F4F1EA]/15 sm:grid-cols-[0.8fr_1.35fr_1.05fr] sm:divide-x sm:divide-[#F4F1EA]/15", compact ? "min-w-0" : "min-w-[21rem]")}>
          <div className={cn("min-w-0 px-3", compact ? "py-1" : "py-2")}>
            <p className={FIELD_LABEL}>{compact ? "On ticket" : "On this ticket"}</p>
            {total > 0 ? (
              <p className={cn("flex flex-wrap items-baseline gap-y-0.5 text-[#F4F1EA]/80", compact ? "mt-1 gap-x-1 xl:gap-x-2.5" : "mt-1 gap-x-3")}>
                {rx > 0 ? (
                  <span className="inline-flex items-baseline gap-1">
                    <span
                      className={cn(
                        "dispensary-serif tabular-nums leading-none text-[#F4F1EA]",
                        compact ? "text-[1.05rem] xl:text-[1.3rem]" : "text-[1.45rem]",
                      )}
                    >
                      {rx}
                    </span>
                    <span className="font-mono text-[9.5px] uppercase tracking-[0.1em]">
                      Rx
                    </span>
                  </span>
                ) : null}
                {otc > 0 ? (
                  <span className="inline-flex items-baseline gap-1">
                    <span
                      className={cn(
                        "dispensary-serif tabular-nums leading-none text-[#F4F1EA]",
                        compact ? "text-[1.05rem] xl:text-[1.3rem]" : "text-[1.45rem]",
                      )}
                    >
                      {otc}
                    </span>
                    <span className="font-mono text-[9.5px] uppercase tracking-[0.1em]">
                      OTC
                    </span>
                  </span>
                ) : null}
              </p>
            ) : (
              <p className="mt-1 text-[11.5px] text-[#F4F1EA]/75">No medicine yet</p>
            )}
          </div>

          <div className={cn("min-w-0 px-3", compact ? "py-1" : "py-2")}>
            <p className={FIELD_LABEL}>Patient</p>
            {patient ? (
              <>
                <p className="mt-1 flex min-w-0 items-center gap-1.5 text-[12px] font-semibold text-[#F4F1EA]">
                  <UserRound className="size-3.5 shrink-0 text-[#F4F1EA]/75" strokeWidth={1.7} aria-hidden />
                  <span className="truncate" title={[patient.name, patient.phone].filter(Boolean).join(" · ")}>
                    {patient.name}
                  </span>
                  {compact && patient.phone ? (
                    <span
                      className="max-xl:hidden truncate font-normal text-[#F4F1EA]/75"
                      title={patient.phone}
                    >
                      · {patient.phone}
                    </span>
                  ) : null}
                </p>
                {!compact && patient.phone ? (
                  <p className="mt-0.5 truncate pl-5 text-[10.5px] leading-snug text-[#F4F1EA]/75">
                    {patient.phone}
                  </p>
                ) : null}
                {patient.allergies?.trim() ? (
                  <p
                    role="alert"
                    className="mt-0.5 flex items-start gap-1 pl-5 text-[10.5px] font-semibold leading-snug text-[#F6C79B]"
                    title={`Allergy on record: ${patient.allergies.trim()}`}
                  >
                    <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden />
                    <span>Allergy: {patient.allergies.trim()}</span>
                  </p>
                ) : null}
              </>
            ) : (
              <p className="mt-1 text-[11.5px] text-[#F4F1EA]/75">No patient yet</p>
            )}
          </div>

          <div className={cn("min-w-0 px-3", compact ? "py-1" : "py-2")}>
            <p className={FIELD_LABEL}>At payment</p>
            <p
              aria-live="polite"
              className={cn(
                "mt-1 flex items-start gap-1 text-[11.5px] leading-snug",
                blocked > 0
                  ? "font-semibold text-[#F6C79B]"
                  : "text-[#F4F1EA]/85",
              )}
            >
              {needs > 0 && blocked === 0 ? (
                <ShieldCheck
                  className="mt-0.5 size-3.5 shrink-0 text-[#F4F1EA]/75"
                  strokeWidth={1.7}
                  aria-hidden
                />
              ) : null}
              <span>{payment}</span>
            </p>
          </div>
        </div>

        {onOpenDesk ? (
          <div
            className={cn(
              "flex shrink-0 items-center border-t border-[#F4F1EA]/15 sm:border-l",
              compact ? "px-2 py-1.5" : "px-3 py-2",
            )}
          >
            <button
              type="button"
              onClick={onOpenDesk}
              disabled={!online}
              aria-label="Counter book"
              title={online ? "Open the counter book" : "Go online to open the counter book"}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 border border-[#F4F1EA]/35 px-2.5 font-semibold text-[#F4F1EA] transition-colors hover:border-[#F4F1EA]/70 hover:bg-[#F4F1EA]/10 disabled:opacity-40 disabled:hover:border-[#F4F1EA]/35 disabled:hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4F1EA]/50",
                compact ? "h-7 gap-1 px-2 text-[10.5px]" : "h-9 text-[11px]",
              )}
            >
              <BookUser className="size-3.5 shrink-0" strokeWidth={1.7} aria-hidden />
              <span className="hidden xl:inline">Counter book</span>
            </button>
          </div>
        ) : null}
      </div>
      <span className="dispensary-docket-tear" aria-hidden />
    </section>
  );
}

type CabinetNode = { id: string; name: string };

/** The shelf's therapeutic categories share one icon language with the medicine cabinet. */
export function pharmacyTherapeuticIcon(name: string): LucideIcon {
  const key = name.toLowerCase();
  if (key.includes("pain") || key.includes("fever")) return Thermometer;
  if (key.includes("antibiotic")) return ShieldPlus;
  if (key.includes("malaria")) return Bug;
  if (key.includes("cough") || key.includes("cold")) return Wind;
  if (key.includes("allerg")) return Flower2;
  if (key.includes("gastro")) return Soup;
  if (key.includes("vitamin")) return Sun;
  if (key.includes("first aid")) return Bandage;
  return Pill;
}

/**
 * The therapeutic counters become real apothecary drawers instead of another row of
 * chips. The name stays the button label; the icon and tiny drawer number are only aids.
 */
export function DispensaryCabinet({
  nodes,
  online,
  onPick,
  activeId = null,
  activeLabel = null,
  onClear,
  compact = false,
}: {
  nodes: readonly CabinetNode[];
  online: boolean;
  onPick: (id: string, label: string) => void;
  activeId?: string | null;
  activeLabel?: string | null;
  onClear?: () => void;
  compact?: boolean;
}) {
  const activeIndex = nodes.findIndex((node) => node.id === activeId);
  const activeInCabinet = activeIndex >= 0;
  return (
    <section
      aria-label="Medicine cabinet"
      className={cn(
        "border-b border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_8%,transparent)] bg-[color-mix(in_srgb,var(--pos-paper,#f1ece3)_38%,transparent)] px-0.5 dark:border-border/40 dark:bg-background/50",
        compact ? "py-1" : "py-2",
      )}
    >
      <div className={cn("flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 px-1", compact ? "pb-1" : "pb-1.5")}>
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-[9px] font-semibold uppercase tracking-[0.17em] text-[#1D4B3B] dark:text-emerald-300">
            The medicine cabinet
          </span>
          {activeLabel ? (
            <span
              aria-live="polite"
              className="flex flex-wrap items-baseline gap-x-1.5 text-[12px] leading-none text-muted-foreground"
            >
              <span className="font-semibold text-foreground">{activeLabel}</span>
              {activeInCabinet ? (
                <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">
                  drawer {String(activeIndex + 1).padStart(2, "0")} /{" "}
                  {String(nodes.length).padStart(2, "0")}
                </span>
              ) : null}
              <span className="italic">
                · pick another drawer to switch{compact ? " · Esc" : ""}
              </span>
            </span>
          ) : (
            <span className="text-[11px] italic leading-none text-muted-foreground">
              Pick a drawer · by what it treats
            </span>
          )}
        </div>
        {activeLabel && onClear ? (
          <button
            type="button"
            onClick={onClear}
            className="-mx-1 -my-1 inline-flex items-center gap-1 px-1 py-1 text-[11.5px] font-semibold text-[#1D4B3B] underline decoration-[#1D4B3B]/35 underline-offset-4 hover:decoration-[#1D4B3B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4B3B] dark:text-emerald-300 dark:focus-visible:ring-emerald-300"
          >
            <RotateCcw className="size-3" strokeWidth={1.8} aria-hidden />
            All drawers
          </button>
        ) : (
          <span className="font-mono text-[9.5px] uppercase tracking-[0.11em] text-muted-foreground">
            {nodes.length} {nodes.length === 1 ? "drawer" : "drawers"}
            {compact ? " · 1–8" : ""}
          </span>
        )}
      </div>

      <div className={cn("pos-snap-row flex gap-1.5 overflow-x-auto px-1", compact ? "pb-0" : "pb-0.5")}>
        {nodes.map((node, index) => {
          const DrawerIcon = pharmacyTherapeuticIcon(node.name);
          const active = activeId === node.id;
          return (
            <button
              key={node.id}
              type="button"
              disabled={!online}
              aria-pressed={active}
              data-active={active ? "true" : undefined}
              onClick={() => onPick(node.id, node.name)}
              title={
                active
                  ? `Close the ${node.name} drawer`
                  : `Open the ${node.name} drawer`
              }
              className={cn(
                "dispensary-drawer group flex max-w-[11rem] shrink-0 flex-col justify-between border text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--pos-primary,#1d4b3b)] disabled:opacity-40 dark:focus-visible:ring-emerald-300",
                compact
                  ? "h-[2.95rem] min-w-[6.9rem] px-2 pb-0.5 pt-1"
                  : "h-[3.4rem] min-w-[7.15rem] px-2.5 pb-1 pt-1.5",
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <DrawerIcon
                  className="dispensary-drawer-icon size-3.5 text-[#1D4B3B]/75 dark:text-emerald-300/80"
                  strokeWidth={1.7}
                  aria-hidden
                />
                <span
                  className="dispensary-drawer-index font-mono text-[8.5px] tracking-[0.11em] text-muted-foreground"
                  aria-hidden
                >
                  {active ? <Check className="size-3" strokeWidth={2.2} /> : String(index + 1).padStart(2, "0")}
                </span>
              </span>
              <span
                className={cn(
                  "dispensary-drawer-name dispensary-serif truncate font-medium leading-none text-foreground",
                  compact ? "text-[0.95rem]" : "text-[1rem]",
                )}
              >
                {node.name}
              </span>
              <span className="dispensary-drawer-pull" aria-hidden />
            </button>
          );
        })}
      </div>
      {activeLabel && !activeInCabinet ? (
        <p className="px-1 pt-1.5 text-[10px] italic text-muted-foreground">
          This drawer is not one of the quick drawers. Pick one above to switch.
        </p>
      ) : null}
      {compact ? null : (
        <p className="hidden items-center gap-1.5 px-1 pt-1.5 font-mono text-[9.5px] uppercase tracking-[0.09em] text-muted-foreground sm:flex">
          <kbd className="border border-border px-1 py-px text-[8px] tracking-normal">
            1–8
          </kbd>
          pick a drawer
          {activeLabel ? (
            <>
              <span aria-hidden>·</span>
              <kbd className="border border-border px-1 py-px text-[8px] tracking-normal">
                Esc
              </kbd>
              close
            </>
          ) : null}
        </p>
      )}
    </section>
  );
}
