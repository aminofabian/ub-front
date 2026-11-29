"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Lock } from "lucide-react";

import { APP_ROUTES } from "@/lib/config";
import { openingSignName } from "@/lib/opening-loader-settings";
import { cn } from "@/lib/utils";

type SignChoice = "kiosk" | "shop" | "skip";

function choiceOf(loader: boolean, named: boolean): SignChoice {
  if (!loader) return "skip";
  if (named) return "shop";
  return "kiosk";
}

/**
 * The opening screen, as three signs. A paying shop can keep the Kiosk board,
 * paint its own name on it, or skip the screen. An unpaid shop keeps Kiosk.
 */
export function OpeningSignControl({
  shopName,
  loader,
  named,
  allowed,
  onChange,
}: {
  shopName: string;
  loader: boolean;
  named: boolean;
  allowed: boolean;
  onChange: (next: { loader: boolean; named: boolean }) => void;
}) {
  const selected = allowed ? choiceOf(loader, named) : "kiosk";
  const painted = openingSignName(shopName) ?? "Your shop";

  function choose(choice: SignChoice) {
    if (!allowed) return;
    if (choice === "skip") onChange({ loader: false, named: false });
    else if (choice === "shop") onChange({ loader: true, named: true });
    else onChange({ loader: true, named: false });
  }

  return (
    <fieldset className="space-y-2 rounded-lg border border-border/55 bg-muted/20 px-3 py-2.5">
      <legend className="text-xs font-medium text-foreground">
        Opening screen
      </legend>
      <p className="text-[11px] leading-snug text-muted-foreground">
        {allowed
          ? "What people see for a moment while a page opens. Your shop uses the business name above."
          : "A paid plan can put your shop's name on this sign, or skip the screen."}{" "}
        <Link
          href={APP_ROUTES.billingRenew}
          className="font-medium text-foreground underline-offset-2 hover:underline"
        >
          {allowed ? "Plans" : "Choose a package"}
        </Link>
      </p>
      <div
        className="grid grid-cols-3 gap-2"
        role="radiogroup"
        aria-label="Opening screen"
      >
        <SignOption
          label="Kiosk"
          hint="The Kiosk sign"
          selected={selected === "kiosk"}
          onChoose={() => choose("kiosk")}
        >
          <MiniFascia mark="K" word="Kiosk" />
        </SignOption>
        <SignOption
          label="Your shop"
          hint="Your name on the board"
          selected={selected === "shop"}
          locked={!allowed}
          onChoose={() => choose("shop")}
        >
          <MiniFascia word={painted} branded />
        </SignOption>
        <SignOption
          label="Skip it"
          hint="No opening screen"
          selected={selected === "skip"}
          locked={!allowed}
          onChoose={() => choose("skip")}
        >
          <span className="flex h-11 items-end justify-center pb-1">
            <span className="h-px w-10 bg-foreground/25" />
          </span>
        </SignOption>
      </div>
    </fieldset>
  );
}

function SignOption({
  label,
  hint,
  selected,
  locked,
  onChoose,
  children,
}: {
  label: string;
  hint: string;
  selected: boolean;
  locked?: boolean;
  onChoose: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-disabled={locked || undefined}
      disabled={locked}
      onClick={onChoose}
      className={cn(
        "flex min-w-0 flex-col gap-1.5 rounded-md border px-1.5 py-2 text-left transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        selected
          ? "border-primary bg-background"
          : "border-border/70 bg-background/40",
        locked && "cursor-not-allowed opacity-60",
      )}
    >
      {children}
      <span className="flex items-center gap-1 px-0.5">
        <span className="truncate text-[12px] font-medium leading-none text-foreground">
          {label}
        </span>
        {locked ? (
          <Lock className="size-2.5 shrink-0 text-muted-foreground" aria-hidden />
        ) : null}
      </span>
      <span className="px-0.5 text-[10px] leading-snug text-muted-foreground">
        {hint}
      </span>
    </button>
  );
}

function MiniFascia({
  word,
  mark,
  branded,
}: {
  word: string;
  mark?: string;
  branded?: boolean;
}) {
  return (
    <span
      className="flex h-11 items-center justify-center gap-1 overflow-hidden rounded-[3px] border border-foreground/10 px-1.5"
      style={{ background: branded ? "#1d4b3b" : "#fbf6e9" }}
      aria-hidden
    >
      {mark ? (
        <span className="grid size-4 shrink-0 place-items-center rounded-[3px] bg-[#1d4b3b] text-[9px] font-semibold text-[#fbf6e9]">
          {mark}
        </span>
      ) : null}
      <span
        className="truncate font-serif text-[15px] leading-none"
        style={{ color: branded ? "#fbf6e9" : "#121a16" }}
      >
        {word}
      </span>
    </span>
  );
}
