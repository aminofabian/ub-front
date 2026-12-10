"use client";

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  LayoutGrid,
  Loader2,
  Monitor,
  Smartphone,
  Tablet,
  type LucideIcon,
} from "lucide-react";

import { FormDrawer } from "@/components/form-drawer";
import type { StorefrontTemplateMeta } from "@/lib/storefront-templates";
import { cn } from "@/lib/utils";

type DeviceId = "phone" | "tablet" | "desktop";

type Device = {
  id: DeviceId;
  label: string;
  icon: LucideIcon;
  /** Viewport the shop is rendered at — the real page, not a drawing. */
  width: number;
  height: number;
  /** Bezel / window chrome around the viewport, in the same px space. */
  chrome: { top: number; side: number; bottom: number };
};

const DEVICES: readonly Device[] = [
  {
    id: "phone",
    label: "Phone",
    icon: Smartphone,
    width: 390,
    height: 844,
    chrome: { top: 14, side: 14, bottom: 14 },
  },
  {
    id: "tablet",
    label: "Tablet",
    icon: Tablet,
    width: 820,
    height: 1180,
    chrome: { top: 22, side: 22, bottom: 22 },
  },
  {
    id: "desktop",
    label: "Desktop",
    icon: Monitor,
    width: 1440,
    height: 900,
    chrome: { top: 44, side: 1, bottom: 1 },
  },
];

/** Breathing room between a device and the stage edge. */
const STAGE_PAD_X = 32;
const STAGE_PAD_TOP = 20;
const STAGE_PAD_BOTTOM = 36;

function fitScale(device: Device, stage: { w: number; h: number }): number {
  if (stage.w <= 0 || stage.h <= 0) return 0.1;
  const totalW = device.width + device.chrome.side * 2;
  const totalH = device.height + device.chrome.top + device.chrome.bottom;
  return Math.max(
    0.1,
    Math.min(
      1,
      (stage.w - STAGE_PAD_X) / totalW,
      (stage.h - STAGE_PAD_TOP - STAGE_PAD_BOTTOM) / totalH,
    ),
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function DeviceShell({
  device,
  url,
  title,
  mounted,
  active,
  scale,
}: {
  device: Device;
  url: string;
  title: string;
  /** The page is only requested once its device has been shown. */
  mounted: boolean;
  active: boolean;
  scale: number;
}) {
  const [loaded, setLoaded] = useState(false);
  const totalW = device.width + device.chrome.side * 2;
  const totalH = device.height + device.chrome.top + device.chrome.bottom;
  const isDesktop = device.id === "desktop";

  return (
    <div
      className={cn(
        "relative shrink-0 transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
        active ? "scale-100 opacity-100" : "scale-[0.9] opacity-0",
      )}
      style={{ width: totalW * scale, height: totalH * scale }}
    >
      <div
        className="absolute -bottom-4 left-1/2 h-5 w-[78%] -translate-x-1/2 rounded-[50%] bg-black/45 blur-lg"
        aria-hidden
      />
      <div
        className={cn(
          "absolute left-0 top-0 origin-top-left overflow-hidden bg-[#15161a] shadow-[0_40px_90px_-36px_rgba(0,0,0,0.95)]",
          device.id === "phone" && "rounded-[54px]",
          device.id === "tablet" && "rounded-[36px]",
          isDesktop && "rounded-[12px] bg-[#e9e5dc]",
        )}
        style={{
          width: totalW,
          height: totalH,
          transform: `scale(${scale})`,
        }}
      >
        {isDesktop ? (
          <div
            className="flex items-center gap-3 px-4"
            style={{ height: device.chrome.top }}
            aria-hidden
          >
            <span className="flex gap-1.5">
              <span className="size-3 rounded-full bg-[#15231f]/20" />
              <span className="size-3 rounded-full bg-[#15231f]/20" />
              <span className="size-3 rounded-full bg-[#15231f]/20" />
            </span>
            <span className="mx-auto flex h-7 w-[min(34rem,60%)] items-center justify-center truncate rounded-full bg-white/80 px-4 font-mono text-[12px] text-[#15231f]/65">
              {hostOf(url)}
            </span>
            <span className="w-[3.4rem]" />
          </div>
        ) : null}

        <div
          className={cn(
            "absolute overflow-hidden bg-white",
            device.id === "phone" && "rounded-[42px]",
            device.id === "tablet" && "rounded-[18px]",
          )}
          style={{
            top: device.chrome.top,
            left: device.chrome.side,
            width: device.width,
            height: device.height,
          }}
        >
          {mounted ? (
            <iframe
              src={url}
              title={`${title} on ${device.label.toLowerCase()}`}
              width={device.width}
              height={device.height}
              // No top-navigation: the shop cannot take over the studio tab.
              sandbox="allow-scripts allow-same-origin allow-forms"
              referrerPolicy="strict-origin-when-cross-origin"
              className="block border-0"
              tabIndex={active ? 0 : -1}
              onLoad={() => setLoaded(true)}
            />
          ) : null}
          <div
            className={cn(
              "pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#f6f3ec] text-[#15231f]/60 transition-opacity duration-300 motion-reduce:transition-none",
              loaded ? "opacity-0" : "opacity-100",
            )}
            aria-hidden={loaded}
          >
            <Loader2
              className="animate-spin motion-reduce:animate-none"
              style={{ width: 28 / scale, height: 28 / scale }}
              aria-hidden
            />
            <span style={{ fontSize: 13 / scale }}>Opening your shop…</span>
          </div>
        </div>

      </div>
    </div>
  );
}

/**
 * The real shop, wearing the look being tried, at phone / tablet / desktop
 * widths. Each device is a framed copy of the live page (`?previewTheme=`),
 * laid on one track that slides when the merchant switches device. A device's
 * page is requested the first time it is shown and then kept, so sliding back
 * is instant and keeps its scroll position.
 */
export function ThemeLivePreviewDrawer({
  open,
  onOpenChange,
  lookName,
  contextLabel,
  status,
  url,
  footer,
  looks,
  selectedId,
  liveId,
  liveLabel = "Live",
  onSelectLook,
  renderLookThumb,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lookName: string;
  contextLabel: string;
  /** e.g. "Live for customers" / "Trying on — not saved yet". */
  status: string;
  /** Shop preview URL; `null` when the business has no shop address yet. */
  url: string | null;
  /** Save / cancel actions from the studio. */
  footer?: ReactNode;
  /** The looks the merchant can flip through without leaving the preview. */
  looks?: readonly StorefrontTemplateMeta[];
  selectedId?: string;
  liveId?: string;
  liveLabel?: string;
  onSelectLook?: (id: string) => void;
  /** Thumbnail for a look card — the studio owns the branding. */
  renderLookThumb?: (look: StorefrontTemplateMeta) => ReactNode;
}) {
  const [device, setDevice] = useState<DeviceId>("phone");
  const [visited, setVisited] = useState<ReadonlySet<DeviceId>>(
    () => new Set<DeviceId>(["phone"]),
  );
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [stageEl, setStageEl] = useState<HTMLDivElement | null>(null);
  const tabRefs = useRef<Partial<Record<DeviceId, HTMLButtonElement | null>>>(
    {},
  );
  const [trayOpen, setTrayOpen] = useState(false);
  const trayRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Partial<Record<string, HTMLButtonElement | null>>>({});

  const canSwitch = Boolean(
    url && looks && looks.length > 1 && onSelectLook && renderLookThumb,
  );
  const lookIndex = looks?.findIndex((look) => look.id === selectedId) ?? -1;

  const neighbourId = (delta: number): string | null => {
    if (!looks?.length) return null;
    const count = looks.length;
    const from = lookIndex >= 0 ? lookIndex : 0;
    return looks[(from + delta + count) % count]?.id ?? null;
  };

  const goTo = (id: string | null) => {
    if (id && onSelectLook) onSelectLook(id);
  };

  // Keep the chosen look centred in the strip as it changes.
  useEffect(() => {
    if (!trayOpen || !selectedId) return;
    const tray = trayRef.current;
    const card = cardRefs.current[selectedId];
    if (!tray || !card) return;
    const target = card.offsetLeft - (tray.clientWidth - card.clientWidth) / 2;
    tray.scrollTo({ left: Math.max(0, target), behavior: "smooth" });
  }, [trayOpen, selectedId]);

  const onTrayKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!canSwitch) return;
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const id = neighbourId(event.key === "ArrowRight" ? 1 : -1);
    goTo(id);
    if (id) {
      requestAnimationFrame(() => cardRefs.current[id]?.focus());
    }
  };

  const show = (next: DeviceId) => {
    setDevice(next);
    setVisited((prev) => (prev.has(next) ? prev : new Set(prev).add(next)));
  };

  // A different look is a different page: start again from the phone it opens on.
  useEffect(() => {
    if (!open) return;
    setVisited(new Set<DeviceId>([device]));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset on look change only
  }, [url, open]);

  useEffect(() => {
    if (!stageEl) return undefined;
    const measure = () =>
      setStage({ w: stageEl.clientWidth, h: stageEl.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(stageEl);
    return () => observer.disconnect();
  }, [stageEl]);

  const index = DEVICES.findIndex((d) => d.id === device);
  const current = DEVICES[index]!;
  const currentScale = fitScale(current, stage);

  const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    let next = index;
    if (event.key === "ArrowRight") next = Math.min(DEVICES.length - 1, index + 1);
    else if (event.key === "ArrowLeft") next = Math.max(0, index - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = DEVICES.length - 1;
    else return;
    event.preventDefault();
    const id = DEVICES[next]!.id;
    show(id);
    tabRefs.current[id]?.focus();
  };

  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      contextLabel={contextLabel}
      title={lookName}
      description={status}
      headerDensity="compact"
      bodyLayout="fill"
      appearance="sharp"
      width="extraWide"
      footer={footer}
    >
      <div className="flex h-[min(70dvh,42rem)] flex-col overflow-hidden bg-[#1a211d] sm:h-full">
        <div className="relative z-[2] shrink-0 border-b border-white/10">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
            <div
              role="tablist"
              aria-label="Preview size"
              className="relative grid grid-cols-3 border border-white/15 bg-white/[0.04] p-0.5"
              onKeyDown={onTabKeyDown}
            >
              <span
                className="pointer-events-none absolute inset-y-0.5 left-0.5 w-[calc((100%-0.25rem)/3)] bg-[#f1ece2] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
                style={{ transform: `translateX(${index * 100}%)` }}
                aria-hidden
              />
              {DEVICES.map((d) => {
                const Icon = d.icon;
                const selected = d.id === device;
                return (
                  <button
                    key={d.id}
                    ref={(node) => {
                      tabRefs.current[d.id] = node;
                    }}
                    type="button"
                    role="tab"
                    id={`look-preview-tab-${d.id}`}
                    aria-selected={selected}
                    aria-controls={`look-preview-pane-${d.id}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => show(d.id)}
                    className={cn(
                      "relative z-[1] inline-flex h-10 min-w-[5.75rem] items-center justify-center gap-1.5 px-3 text-[12px] font-semibold transition-colors duration-200",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5eead4]",
                      selected
                        ? "text-[#15231f]"
                        : "text-white/65 hover:text-white",
                    )}
                  >
                    <Icon className="size-4" aria-hidden />
                    {d.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-3">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/55 tabular-nums">
                {current.width} × {current.height}
                {stage.w > 0 && currentScale < 1 ? (
                  <span className="ml-2 text-white/35">
                    {Math.round(currentScale * 100)}%
                  </span>
                ) : null}
              </p>
              {url ? (
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center gap-1.5 border border-white/15 px-3 text-[12px] font-semibold text-white/80 transition-colors hover:border-white/35 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5eead4]"
                >
                  <ExternalLink className="size-3.5" aria-hidden />
                  New tab
                </a>
              ) : null}
            </div>
          </div>

          {canSwitch ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 px-3 py-1.5">
              <button
                type="button"
                aria-expanded={trayOpen}
                aria-controls="look-preview-tray"
                onClick={() => setTrayOpen((next) => !next)}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 border px-2.5 text-[11.5px] font-semibold transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5eead4]",
                  trayOpen
                    ? "border-[#5eead4]/60 bg-[#5eead4]/10 text-[#5eead4]"
                    : "border-white/30 bg-white/[0.07] text-white hover:border-white/50 hover:bg-white/[0.12]",
                )}
              >
                <LayoutGrid className="size-3.5" aria-hidden />
                {trayOpen ? "Hide looks" : "Choose a look"}
                <ChevronRight
                  className={cn(
                    "size-3.5 transition-transform",
                    trayOpen && "rotate-90",
                  )}
                  aria-hidden
                />
              </button>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Previous look"
                  onClick={() => goTo(neighbourId(-1))}
                  className="inline-flex size-9 items-center justify-center border border-white/20 text-white/70 transition-colors hover:border-white/45 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5eead4]"
                >
                  <ChevronLeft className="size-4" aria-hidden />
                </button>
                <p className="min-w-[4.5rem] text-center font-mono text-[10px] uppercase tracking-[0.12em] text-white/55 tabular-nums">
                  {lookIndex >= 0
                    ? String(lookIndex + 1).padStart(2, "0")
                    : "—"}{" "}
                  <span className="text-white/30">/ {looks!.length}</span>
                </p>
                <button
                  type="button"
                  aria-label="Next look"
                  onClick={() => goTo(neighbourId(1))}
                  className="inline-flex size-9 items-center justify-center border border-white/20 text-white/70 transition-colors hover:border-white/45 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5eead4]"
                >
                  <ChevronRight className="size-4" aria-hidden />
                </button>
              </div>
            </div>
          ) : null}

          {canSwitch && trayOpen ? (
            <div
              ref={trayRef}
              id="look-preview-tray"
              role="group"
              aria-label="Choose a look"
              onKeyDown={onTrayKeyDown}
              className="flex snap-x gap-2 overflow-x-auto border-t border-white/10 px-3 py-2 [scrollbar-color:rgba(255,255,255,0.25)_transparent] [scrollbar-width:thin]"
            >
              {looks!.map((look) => {
                const selected = look.id === selectedId;
                const live = look.id === liveId;
                return (
                  <button
                    key={look.id}
                    ref={(node) => {
                      cardRefs.current[look.id] = node;
                    }}
                    type="button"
                    aria-pressed={selected}
                    aria-label={`Preview ${look.name}${live ? ` (${liveLabel.toLowerCase()})` : ""}`}
                    onClick={() => goTo(look.id)}
                    className={cn(
                      "group flex w-[5.75rem] shrink-0 snap-start flex-col gap-1 border p-1 text-left transition-colors",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5eead4]",
                      selected
                        ? "border-[#5eead4] bg-white/[0.08]"
                        : "border-white/12 hover:border-white/35 hover:bg-white/[0.04]",
                    )}
                  >
                    <span className="block overflow-hidden border border-black/25">
                      {renderLookThumb!(look)}
                    </span>
                    <span className="flex items-center gap-1 px-0.5">
                      <span
                        className={cn(
                          "min-w-0 flex-1 truncate text-[10.5px] font-semibold",
                          selected ? "text-white" : "text-white/65",
                        )}
                      >
                        {look.name}
                      </span>
                      {live ? (
                        <span
                          className="size-1 shrink-0 bg-[#5eead4]"
                          aria-hidden
                        />
                      ) : selected ? (
                        <Check
                          className="size-3 shrink-0 text-[#5eead4]"
                          aria-hidden
                        />
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        <div ref={setStageEl} className="relative min-h-0 flex-1 overflow-hidden">
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                "linear-gradient(to right, rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.045) 1px, transparent 1px)",
              backgroundSize: "22px 22px",
            }}
            aria-hidden
          />
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(ellipse 56% 60% at 50% 46%, rgba(255,246,228,0.16) 0%, rgba(255,246,228,0.04) 54%, transparent 74%)",
            }}
            aria-hidden
          />

          {url ? (
            <div
              className="relative flex h-full transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
              style={{ transform: `translate3d(${-index * 100}%, 0, 0)` }}
            >
              {DEVICES.map((d) => {
                const active = d.id === device;
                return (
                  <div
                    key={d.id}
                    role="tabpanel"
                    id={`look-preview-pane-${d.id}`}
                    aria-labelledby={`look-preview-tab-${d.id}`}
                    aria-hidden={!active}
                    inert={!active}
                    className="flex h-full w-full shrink-0 items-start justify-center"
                    style={{ paddingTop: STAGE_PAD_TOP }}
                  >
                    {stage.w > 0 ? (
                      <DeviceShell
                        key={url}
                        device={d}
                        url={url}
                        title={lookName}
                        mounted={visited.has(d.id)}
                        active={active}
                        scale={fitScale(d, stage)}
                      />
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="relative flex h-full items-center justify-center px-6 text-center text-[13px] leading-relaxed text-white/70">
              Your shop needs a web address before it can be previewed. Set one
              in Shop settings, then come back.
            </p>
          )}
        </div>
      </div>
    </FormDrawer>
  );
}
