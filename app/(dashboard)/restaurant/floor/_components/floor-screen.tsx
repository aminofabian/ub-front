"use client";

import Image from "next/image";
import { Bike, BookPlus, CalendarClock, LayoutGrid, NotebookPen, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  DASHBOARD_MAX_WIDE,
  DASHBOARD_SECTION_SURFACE,
  DASHBOARD_TABLE_SURFACE,
  DashboardLoading,
  DashboardPageHero,
  dashboardHintClass,
  dashboardInputClass,
  dashboardLabelClass,
  dashboardSelectClass,
} from "@/components/dashboard-page-ui";
import { useDashboard } from "@/components/dashboard-provider";
import { Button } from "@/components/ui/button";
import { getBusinessStoreTypes } from "@/lib/business-store-type";
import { COUNTER_VOICES, foodTillKind } from "@/lib/food-till";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ApiRequestError } from "@/lib/api";
import { APP_ROUTES } from "@/lib/config";
import { nextIdempotencyKey } from "@/lib/idempotency-key";
import { formatMoney } from "@/lib/money";
import {
  createTable,
  fetchFloor,
  fetchServers,
  fetchTableTakings,
  openOrder,
  removeTablePicture,
  setTablePicture,
  setTableQr,
  takeBookingDeposit,
  updateTable,
  type FloorRecord,
  type OrderCardRecord,
  type RestaurantTableRecord,
  type TableTakingsReport,
} from "@/lib/restaurant-api";
import { toISODate } from "@/lib/analytics-date-range";
import { elapsedLabel } from "@/lib/restaurant-cart";
import { useRestaurantLive } from "@/lib/use-restaurant-live";
import { cn } from "@/lib/utils";

import { OrderSheet } from "./order-sheet";
import { TableSeats } from "./table-seats";
import { NoBranch } from "../../_components/no-branch";
import { OpenForTheDay } from "../../_components/open-for-the-day";
import { WorkTallyPill } from "@/components/work-tally";

const kes = (n: number) => formatMoney(n, "KES");

/**
 * A compact money read for a dense tile: 4,750 → "4.8k", 1,500 → "1.5k", under 1,000 stays whole.
 * The full figure lives on the order's own screen; the tile only needs the scale at a glance.
 */
function kesShort(n: number): string {
  if (n < 1000) return String(Math.round(n));
  const k = n / 1000;
  const label = k >= 100 ? Math.round(k).toString() : k.toFixed(1).replace(/\.0$/, "");
  return `${label}k`;
}

export type FloorRights = {
  canTakeOrders: boolean;
  canTakeMoney: boolean;
  canCancelSent: boolean;
  canComp: boolean;
  canManage: boolean;
  /** May see what each table has taken today. */
  canSeeTakings?: boolean;
};

function timeOfDay(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleString("en-KE", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" });
}

const FLOOR_TITLE = "font-serif text-[1.45rem] italic leading-none tracking-[-0.02em] text-[var(--op-ink,#121A16)]";
const FLOOR_RULE = "border-[color-mix(in_srgb,var(--order-ink,#121A16)_12%,transparent)]";

/** True when an order is waiting on a member of staff: the bill, food to carry, or lines to send. */
function needsSomeone(card: OrderCardRecord): boolean {
  if (card.booked || card.settled) return false;
  return Boolean(card.billRequestedAt) || card.ready > 0 || card.unsent > 0;
}

/**
 * A count in the floor's summary row that also filters the room to that state. A status chip is the
 * one place DESIGN.md sanctions a pill. Tone carries meaning in the system's own hues: forest for
 * seated, terracotta for attention, muted ink for free.
 */
function FloorChip({
  label,
  count,
  tone,
  active,
  onToggle,
}: {
  label: string;
  count: number;
  tone: "forest" | "terracotta" | "muted";
  active: boolean;
  onToggle: () => void;
}) {
  const dot =
    tone === "forest"
      ? "bg-[#1D4B3B]"
      : tone === "terracotta"
        ? "bg-[#8f3f2f]"
        : "bg-[color-mix(in_srgb,var(--op-ink,#121A16)_40%,transparent)]";
  const text =
    tone === "forest"
      ? "text-[#1D4B3B]"
      : tone === "terracotta"
        ? "text-[#8f3f2f]"
        : "text-[color-mix(in_srgb,var(--op-ink,#121A16)_62%,transparent)]";
  const activeRing =
    tone === "terracotta"
      ? "border-[#8f3f2f] bg-[color-mix(in_srgb,#8f3f2f_8%,var(--op-surface,#FCFAF5))]"
      : tone === "forest"
        ? "border-[#1D4B3B] bg-[color-mix(in_srgb,#1D4B3B_8%,var(--op-surface,#FCFAF5))]"
        : "border-[color-mix(in_srgb,var(--op-ink,#121A16)_32%,transparent)] bg-[color-mix(in_srgb,var(--op-ink,#121A16)_5%,var(--op-surface,#FCFAF5))]";
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onToggle}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 leading-none",
        "transition-[background-color,border-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4B3B] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--op-surface,#FCFAF5)]",
        active
          ? activeRing
          : "border-transparent hover:border-[color-mix(in_srgb,var(--op-ink,#121A16)_14%,transparent)]",
      )}
    >
      <span aria-hidden className={cn("size-1.5 rounded-full", dot)} />
      <span className={cn("font-mono tabular-nums font-semibold", text)}>{count}</span>
      <span className={text}>{label}</span>
    </button>
  );
}

type TableStatus = "seated" | "attention" | "booked" | "free";

/** The one state a table reads as on the floor, from its orders. Drives the counts and the filter. */
function tableStatus(orders: OrderCardRecord[]): TableStatus {
  const live = orders.filter((o) => !o.booked);
  if (live.length > 0) return live.some(needsSomeone) ? "attention" : "seated";
  if (orders.length > 0) return "booked";
  return "free";
}

/**
 * True when a live order was opened on an earlier business day (Africa/Nairobi) and is still here —
 * a table someone forgot to settle before closing up, now carried into today. A future booking does
 * not count. {@link toISODate} gives each date in the shop's own day, so this ignores clock offset.
 */
function openedBeforeToday(card: OrderCardRecord, now: number): boolean {
  if (card.booked || card.settled) return false;
  const opened = Date.parse(card.openedAt);
  if (!Number.isFinite(opened)) return false;
  return toISODate(new Date(opened)) < toISODate(new Date(now));
}

function cardState(card: OrderCardRecord): string {
  if (card.booked) return card.scheduledStart ? `Booked for ${timeOfDay(card.scheduledStart)}` : "Booked";
  // A delivery paid up front: nothing is owed, but it is not done until it reaches the customer.
  if (card.settled) {
    const left = card.dispatchedAt ? new Date(card.dispatchedAt) : null;
    return left && !Number.isNaN(left.getTime())
      ? `Paid · left at ${left.toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" })}`
      : "Paid · not sent out yet";
  }
  if (card.billRequestedAt) return "Wants the bill";
  // A table can need two things at once (food to carry and a customer's order to confirm),
  // so show every state that needs someone, not only the first.
  const parts: string[] = [];
  if (card.ready > 0) parts.push(`${card.ready} ready to carry`);
  if (card.unsent > 0) parts.push(`${card.unsent} not sent yet`);
  if (parts.length > 0) return parts.join(" · ");
  if (card.inKitchen > 0) return `${card.inKitchen} in the kitchen`;
  return "Eating";
}

/** A tab: a dine-in order run under a name with no table (a bar runs these). Not a booking. */
function isTab(card: OrderCardRecord): boolean {
  return card.channel === "DINE_IN" && !card.tableId && !card.booked;
}

/**
 * The restaurant floor: every table and what is happening at it, plus orders with no table
 * (tabs, takeaway, delivery). Tapping a free table seats it; tapping a busy one opens its order.
 * It polls, and says so when it cannot reach the server.
 */
export function FloorScreen(rights: FloorRights) {
  const { branchId, business } = useDashboard();
  // Wording follows the house (a bar pours; a kitchen cooks), picked by resolved kind, never by
  // branching on a store type by name.
  const voice = COUNTER_VOICES[foodTillKind(getBusinessStoreTypes(business))];
  const sendHint = `Nothing is ${voice.making} until you send it.`;
  const [floor, setFloor] = useState<FloorRecord | null>(null);
  const [stale, setStale] = useState(false);
  const [floorFilter, setFloorFilter] = useState<"all" | "mine" | "attention" | "seated" | "free">("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [seating, setSeating] = useState<RestaurantTableRecord | null>(null);
  const [starting, setStarting] = useState<"TAB" | "TAKEAWAY" | "DELIVERY" | "BOOKING" | null>(null);
  const [managing, setManaging] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    if (!branchId) return;
    try {
      setFloor(await fetchFloor(branchId));
      setStale(false);
    } catch {
      setStale(true);
      setFloor((current) => current ?? { branchId, asOf: "", tables: [], otherOrders: [] });
    }
    setNow(Date.now());
  }, [branchId]);

  useEffect(() => {
    void load();
  }, [load]);
  useRestaurantLive(() => void load(), 6000, Boolean(branchId) && openId == null);

  // What each table has taken today, for those who may see it. Read when the floor opens and
  // each time an order is closed again, not on every poll: it only moves when a bill is paid.
  const [takings, setTakings] = useState<TableTakingsReport | null>(null);
  const canSeeTakings = Boolean(rights.canSeeTakings);
  useEffect(() => {
    if (!canSeeTakings || !branchId || openId != null) return;
    let stale = false;
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi" }).format(new Date());
    fetchTableTakings(branchId, today, today)
      .then((report) => {
        if (!stale) setTakings(report);
      })
      .catch(() => {
        if (!stale) setTakings(null);
      });
    return () => {
      stale = true;
    };
  }, [canSeeTakings, branchId, openId]);
  const takenByTable = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of takings?.tables ?? []) {
      if (row.tableId) map.set(row.tableId, row.taken);
    }
    return map;
  }, [takings]);

  const areas = useMemo(() => {
    const groups = new Map<string, FloorRecord["tables"]>();
    for (const entry of floor?.tables ?? []) {
      const key = entry.table.area ?? "";
      groups.set(key, [...(groups.get(key) ?? []), entry]);
    }
    return Array.from(groups.entries());
  }, [floor]);

  /** The room at a glance: how many tables are seated, booked or free, and how many are waiting on staff. */
  const tally = useMemo(() => {
    let seated = 0;
    let booked = 0;
    let free = 0;
    let attention = 0;
    let mine = 0;
    const me = floor?.myStaffProfileId ?? null;
    for (const { table, orders } of floor?.tables ?? []) {
      const live = orders.filter((o) => !o.booked);
      if (live.length > 0) seated += 1;
      else if (orders.length > 0) booked += 1;
      else free += 1;
      if (live.some(needsSomeone)) attention += 1;
      if (me && (table.waiterStaffProfileId === me || live.some((o) => o.servedByStaffProfileId === me))) mine += 1;
    }
    attention += (floor?.otherOrders ?? []).filter(needsSomeone).length;
    return { seated, booked, free, attention, mine };
  }, [floor]);

  /** A table or an order is "mine" when I wait it or the order is served by me. */
  const isMine = useCallback(
    (table: RestaurantTableRecord | null, orders: OrderCardRecord[]) => {
      const me = floor?.myStaffProfileId ?? null;
      if (!me) return false;
      return table?.waiterStaffProfileId === me || orders.some((o) => !o.booked && o.servedByStaffProfileId === me);
    },
    [floor?.myStaffProfileId],
  );

  // Orders left open from an earlier day — the "why is table 4 still here from Tuesday?" case.
  const carriedOver = useMemo(() => {
    if (!floor) return [];
    const all = [...floor.tables.flatMap((t) => t.orders), ...floor.otherOrders];
    return all.filter((o) => openedBeforeToday(o, now));
  }, [floor, now]);
  // Dismissed for the current Nairobi day, so it does not nag all shift once acknowledged.
  const [carriedDismissed, setCarriedDismissed] = useState<string | null>(null);
  const showCarried = carriedOver.length > 0 && carriedDismissed !== toISODate(new Date(now));

  if (!branchId) {
    return (
      <div className={DASHBOARD_MAX_WIDE}>
        <NoBranch message="Choose a branch at the top of the page to see its floor." />
      </div>
    );
  }

  if (openId) {
    return (
      <OrderSheet
        orderId={openId}
        rights={rights}
        tables={(floor?.tables ?? []).map((t) => t.table).filter((t) => t.active)}
        onBack={() => {
          setOpenId(null);
          void load();
        }}
      />
    );
  }

  return (
    <div className={DASHBOARD_MAX_WIDE}>
      <DashboardPageHero icon={LayoutGrid} title="Floor" description="Tap a table to seat it or to open its order.">
        {rights.canTakeOrders ? (
          <span className="flex flex-wrap gap-2 lg:hidden">
            <Button variant="outline" size="sm" onClick={() => setStarting("TAB")}>
              Tab
            </Button>
            <Button variant="outline" size="sm" onClick={() => setStarting("TAKEAWAY")}>
              Takeaway
            </Button>
            <Button variant="outline" size="sm" onClick={() => setStarting("DELIVERY")}>
              Delivery
            </Button>
            <Button variant="outline" size="sm" onClick={() => setStarting("BOOKING")}>
              Book a table
            </Button>
          </span>
        ) : null}
        {rights.canManage ? (
          <Button variant="outline" size="sm" onClick={() => setManaging(true)}>
            Tables
          </Button>
        ) : null}
        {rights.canManage ? (
          <Button asChild variant="outline" size="sm">
            <Link href={APP_ROUTES.restaurantMenu}>
              <BookPlus className="size-4" aria-hidden /> Add to menu
            </Link>
          </Button>
        ) : null}
      </DashboardPageHero>

      {rights.canTakeOrders ? <OpenForTheDay branchId={branchId} className="mb-2" /> : null}
      {rights.canTakeOrders ? (
        <div className="mb-2 flex">
          <WorkTallyPill
            desk="floor"
            businessId={business?.id}
            branchId={branchId}
            sendTo={voice.making === "pouring" ? "bar" : "kitchen"}
          />
        </div>
      ) : null}

      {showCarried ? (
        <section
          role="status"
          aria-label="Orders from an earlier day"
          className={cn(
            "mb-2 flex flex-col gap-2 rounded-[2px] border px-4 py-3 sm:flex-row sm:items-center sm:gap-4",
            "border-[color-mix(in_srgb,var(--kiosk-highlight,#A55237)_45%,transparent)]",
            "bg-[color-mix(in_srgb,var(--kiosk-highlight,#A55237)_7%,var(--op-surface,#FCFAF5))]",
          )}
        >
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[var(--order-ink,#121A16)]">
              {carriedOver.length === 1
                ? "1 order is still open from an earlier day"
                : `${carriedOver.length} orders are still open from an earlier day`}
            </p>
            <p className="mt-0.5 text-[13px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_74%,transparent)]">
              Settle or close them if yesterday is done, or leave them if the table is genuinely still
              running. They keep counting against the day they were opened.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="shrink-0"
            onClick={() => setCarriedDismissed(toISODate(new Date(now)))}
          >
            Got it
          </Button>
        </section>
      ) : null}

      {stale ? (
        <p role="alert" className={cn(DASHBOARD_SECTION_SURFACE, "mb-2 text-sm font-semibold text-red-700")}>
          Not connected — the floor may be out of date.
        </p>
      ) : null}

      {floor == null ? (
        <DashboardLoading label="Loading the floor…" />
      ) : stale && floor.asOf === "" ? (
        // Nothing has loaded yet: say nothing about tables rather than claim there are none.
        <p className={DASHBOARD_SECTION_SURFACE}>The floor will appear when the connection is back.</p>
      ) : floor.tables.length === 0 && floor.otherOrders.length === 0 ? (
        <div className={DASHBOARD_SECTION_SURFACE}>
          <p className="text-sm font-semibold">Nothing on the go yet</p>
          <p className={dashboardHintClass()}>
            Open a tab under a name to start serving — no table needed. Add tables when you want to seat people at them.
          </p>
          {rights.canTakeOrders ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" onClick={() => setStarting("TAB")}>
                Open a tab
              </Button>
              <Button variant="outline" size="sm" onClick={() => setStarting("TAKEAWAY")}>
                Takeaway
              </Button>
              {rights.canManage ? (
                <Button variant="outline" size="sm" onClick={() => setManaging(true)}>
                  Add tables
                </Button>
              ) : null}
            </div>
          ) : rights.canManage ? (
            <Button className="mt-3" size="sm" onClick={() => setManaging(true)}>
              Add tables
            </Button>
          ) : (
            <p className={cn("mt-2", dashboardHintClass())}>Ask the owner or a manager to set things up.</p>
          )}
        </div>
      ) : (
        <div className={cn(DASHBOARD_TABLE_SURFACE, "grid grid-cols-[minmax(0,1fr)] lg:grid-cols-12")}>
          {/* The room: every table, by the part of the restaurant it stands in. */}
          <div className="lg:col-span-8 xl:col-span-9">
          <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b px-4 py-2.5 text-[12px] sm:px-5", FLOOR_RULE)}>
            {floor.myStaffProfileId ? (
              <FloorChip
                label="my tables"
                count={tally.mine}
                tone="forest"
                active={floorFilter === "mine"}
                onToggle={() => setFloorFilter((f) => (f === "mine" ? "all" : "mine"))}
              />
            ) : null}
            <FloorChip
              label="seated"
              count={tally.seated}
              tone="forest"
              active={floorFilter === "seated"}
              onToggle={() => setFloorFilter((f) => (f === "seated" ? "all" : "seated"))}
            />
            {tally.attention > 0 ? (
              <FloorChip
                label="need someone"
                count={tally.attention}
                tone="terracotta"
                active={floorFilter === "attention"}
                onToggle={() => setFloorFilter((f) => (f === "attention" ? "all" : "attention"))}
              />
            ) : null}
            {tally.booked > 0 ? <span className="px-1 text-[color-mix(in_srgb,var(--op-ink,#121A16)_60%,transparent)]">{tally.booked} booked</span> : null}
            <FloorChip
              label="free"
              count={tally.free}
              tone="muted"
              active={floorFilter === "free"}
              onToggle={() => setFloorFilter((f) => (f === "free" ? "all" : "free"))}
            />
            {takings ? (
              <Link
                href={APP_ROUTES.restaurantReports}
                className="ml-auto font-medium text-[var(--op-ink,#121A16)] underline-offset-4 hover:underline"
              >
                <span className="font-mono tabular-nums">{kes(takings.taken)}</span> taken today · by table
              </Link>
            ) : null}
          </div>
          {areas.map(([area, entries], areaIndex) => (
            <section
              key={area || "floor"}
              aria-label={area || "Tables"}
              className={cn("p-4 sm:p-5", areaIndex > 0 && "border-t", FLOOR_RULE)}
            >
              <header className="mb-3">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className={FLOOR_TITLE}>{area || (areas.length > 1 ? "Everywhere else" : "The room")}</h2>
                  <span className="font-mono text-[12px] tabular-nums text-[color-mix(in_srgb,var(--op-ink,#121A16)_60%,transparent)]">
                    {entries.length}
                  </span>
                </div>
                <span aria-hidden className="mt-2.5 block h-px w-7 bg-[#1D4B3B]" />
              </header>
              <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
                {entries.map(({ table, orders }) => {
                  const busy = orders.filter((o) => !o.booked);
                  const first = busy[0] ?? orders[0];
                  const attn = first ? needsSomeone(first) : false;
                  const booked = Boolean(first?.booked) && busy.length === 0;
                  const takenToday = takenByTable.get(table.id) ?? 0;
                  // A filter dims the tables it excludes rather than hiding them, so the room keeps
                  // its shape and a seated table never vanishes mid-service.
                  const dimmed =
                    floorFilter === "mine"
                      ? !isMine(table, orders)
                      : floorFilter !== "all" && tableStatus(orders) !== floorFilter;
                  return (
                    <li key={table.id} className={cn(dimmed && "opacity-35 transition-opacity")}>
                      <button
                        type="button"
                        disabled={!first && !rights.canTakeOrders}
                        className={cn(
                          "group relative flex w-full flex-col gap-1 overflow-hidden rounded-[2px] border p-2 text-left",
                          "transition-[background-color,border-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
                          "border-[color-mix(in_srgb,var(--order-ink,#121A16)_12%,transparent)] bg-[var(--op-surface,#FCFAF5)]",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#1D4B3B)]",
                          "motion-safe:active:scale-[0.985]",
                          // Busy, booked and attention each tint the whole card so the floor reads by colour.
                          !attn && busy.length > 0 &&
                            "border-[var(--pos-primary,#1D4B3B)] bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_7%,var(--op-surface,#FCFAF5))]",
                          booked &&
                            "border-dashed border-[#8f3f2f] bg-[color-mix(in_srgb,#8f3f2f_5%,var(--op-surface,#FCFAF5))]",
                          attn &&
                            "border-[#8f3f2f] bg-[color-mix(in_srgb,#8f3f2f_8%,var(--op-surface,#FCFAF5))]",
                        )}
                        onClick={() => (first ? setOpenId(first.orderId) : setSeating(table))}
                      >
                        <span className="flex items-center justify-between gap-1.5">
                          <span className="flex min-w-0 items-center gap-1.5">
                            {table.imageUrl ? (
                              <span className="relative size-6 shrink-0 overflow-hidden rounded-[2px] border border-[color-mix(in_srgb,var(--order-ink,#121A16)_12%,transparent)]">
                                <Image src={table.imageUrl} alt="" fill sizes="24px" unoptimized className="object-cover" />
                              </span>
                            ) : null}
                            <span className="min-w-0 truncate text-sm font-semibold leading-none text-[var(--op-ink,#121A16)]">
                              {table.name}
                            </span>
                          </span>
                          {table.capacity ? (
                            <TableSeats
                              size="sm"
                              capacity={table.capacity}
                              taken={first && !first.booked ? (first.guestCount ?? busy.length) : 0}
                              booked={booked}
                              attention={attn}
                              className="h-7 w-11 shrink-0"
                            />
                          ) : null}
                        </span>

                        {first ? (
                          <>
                            <span className="flex items-baseline justify-between gap-1.5">
                              <span
                                className={cn(
                                  "min-w-0 truncate text-[12px] leading-tight",
                                  attn ? "font-semibold text-[#8f3f2f]" : "text-[color-mix(in_srgb,var(--op-ink,#121A16)_72%,transparent)]",
                                )}
                              >
                                {cardState(first)}
                              </span>
                              {!first.booked ? (
                                <span className="shrink-0 font-mono text-[13px] font-semibold tabular-nums leading-none text-[var(--op-ink,#121A16)]">
                                  {kesShort(first.total)}
                                </span>
                              ) : null}
                            </span>
                            <span className="flex items-center justify-between gap-1 text-[10.5px] text-[color-mix(in_srgb,var(--op-ink,#121A16)_55%,transparent)]">
                              <span className="min-w-0 truncate">
                                {first.booked
                                  ? (first.customerName ?? "")
                                  : `${elapsedLabel(first.openedAt, now)}${first.servedByName ? ` · ${first.servedByName}` : ""}`}
                              </span>
                              {orders.length > 1 ? (
                                <span className="shrink-0 rounded-full bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_14%,transparent)] px-1 font-mono tabular-nums text-[var(--pos-primary,#1D4B3B)]">
                                  +{orders.length - 1}
                                </span>
                              ) : null}
                            </span>
                          </>
                        ) : (
                          <span className="flex items-center justify-between text-[11px] text-[color-mix(in_srgb,var(--op-ink,#121A16)_45%,transparent)]">
                            <span>Free</span>
                            {takenToday > 0 ? (
                              <span className="font-mono tabular-nums">{kesShort(takenToday)}</span>
                            ) : table.capacity ? (
                              <span className="tabular-nums">{table.capacity}</span>
                            ) : null}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {floor.tables.length === 0 ? (
            <p className={cn("p-4 sm:p-5", dashboardHintClass())}>No tables yet. Takeaway and delivery orders need none.</p>
          ) : null}
          </div>

          {/* Off the floor: orders nobody is sitting down for, and where a new one is started. */}
          <aside
            aria-label="Orders with no table"
            className={cn(
              "border-t bg-[var(--kiosk-panel,#EFEBE2)] p-4 sm:p-5 lg:col-span-4 lg:border-l lg:border-t-0 xl:col-span-3",
              FLOOR_RULE,
            )}
          >
            <header>
              <div className="flex items-baseline justify-between gap-3">
                <h2 className={FLOOR_TITLE}>Off the floor</h2>
                <span className="font-mono text-[12px] tabular-nums text-[color-mix(in_srgb,var(--op-ink,#121A16)_60%,transparent)]">
                  {floor.otherOrders.length}
                </span>
              </div>
              <span aria-hidden className="mt-2.5 block h-px w-7 bg-[#1D4B3B]" />
            </header>
            {rights.canTakeOrders ? (
              <div className="mt-3 hidden gap-2 lg:grid">
                <Button variant="outline" className="h-11 justify-start bg-[#FFFEFA]" onClick={() => setStarting("TAB")}>
                  <NotebookPen className="size-4" aria-hidden /> Open a tab
                </Button>
                <Button variant="outline" className="h-11 justify-start bg-[#FFFEFA]" onClick={() => setStarting("TAKEAWAY")}>
                  <ShoppingBag className="size-4" aria-hidden /> New takeaway
                </Button>
                <Button variant="outline" className="h-11 justify-start bg-[#FFFEFA]" onClick={() => setStarting("DELIVERY")}>
                  <Bike className="size-4" aria-hidden /> New delivery
                </Button>
                <Button variant="outline" className="h-11 justify-start bg-[#FFFEFA]" onClick={() => setStarting("BOOKING")}>
                  <CalendarClock className="size-4" aria-hidden /> Book a table
                </Button>
              </div>
            ) : null}
            {floor.otherOrders.length === 0 ? (
              <p className={cn("mt-4", dashboardHintClass())}>
                Open a tab under a name and it waits here until it is settled. Takeaway and delivery orders live here
                too; a delivery stays until it reaches the customer.
              </p>
            ) : (
              <div className="mt-4 grid gap-4">
                {(() => {
                  const tabs = floor.otherOrders.filter(isTab);
                  const rest = floor.otherOrders.filter((o) => !isTab(o));
                  const renderRow = (o: OrderCardRecord) => (
                    <li key={o.orderId} className={cn(floorFilter === "mine" && !isMine(null, [o]) && "opacity-35")}>
                      <button
                        type="button"
                        className={cn(
                          "flex w-full items-center gap-3 rounded-[2px] border bg-[#FFFEFA] px-3 py-2.5 text-left",
                          "transition-colors duration-200 hover:border-[var(--pos-primary,#1D4B3B)]",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#1D4B3B)]",
                          needsSomeone(o) && "border-[#8f3f2f]",
                          FLOOR_RULE,
                        )}
                        onClick={() => setOpenId(o.orderId)}
                      >
                        <span className="w-12 font-mono text-2xl font-semibold tabular-nums">{o.orderNumber}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">
                            {isTab(o)
                              ? o.customerName || "Tab"
                              : o.channel === "TAKEAWAY"
                                ? "Takeaway"
                                : o.channel === "DELIVERY"
                                  ? "Delivery"
                                  : "Table order"}
                            {!isTab(o) && o.customerName ? ` · ${o.customerName}` : ""}
                          </span>
                          <span className={cn(dashboardHintClass(), needsSomeone(o) && "font-semibold text-[#8f3f2f]")}>
                            {cardState(o)}
                            {o.booked ? "" : ` · ${elapsedLabel(o.openedAt, now)}`}
                          </span>
                        </span>
                        <span className="font-mono text-sm tabular-nums">{kes(o.total)}</span>
                      </button>
                    </li>
                  );
                  return (
                    <>
                      {tabs.length > 0 ? (
                        <div>
                          {rest.length > 0 ? (
                            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[color-mix(in_srgb,var(--op-ink,#121A16)_55%,transparent)]">
                              Tabs
                            </p>
                          ) : null}
                          <ul className="grid gap-2">{tabs.map(renderRow)}</ul>
                        </div>
                      ) : null}
                      {rest.length > 0 ? (
                        <div>
                          {tabs.length > 0 ? (
                            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[color-mix(in_srgb,var(--op-ink,#121A16)_55%,transparent)]">
                              Takeaway &amp; delivery
                            </p>
                          ) : null}
                          <ul className="grid gap-2">{rest.map(renderRow)}</ul>
                        </div>
                      ) : null}
                    </>
                  );
                })()}
              </div>
            )}
          </aside>
        </div>
      )}

      {seating ? (
        <StartOrderDialog
          branchId={branchId}
          mode="DINE_IN"
          sendHint={sendHint}
          table={seating}
          tables={[]}
          onClose={() => setSeating(null)}
          onOpened={(id) => {
            setSeating(null);
            setOpenId(id);
          }}
        />
      ) : null}
      {starting ? (
        <StartOrderDialog
          branchId={branchId}
          mode={starting}
          sendHint={sendHint}
          table={null}
          tables={(floor?.tables ?? []).map((t) => t.table).filter((t) => t.active)}
          onClose={() => setStarting(null)}
          onOpened={(id, booked) => {
            setStarting(null);
            if (booked) void load();
            else setOpenId(id);
          }}
        />
      ) : null}
      {managing ? (
        <TablesDialog
          branchId={branchId}
          tables={(floor?.tables ?? []).map((t) => t.table)}
          onClose={() => {
            setManaging(false);
            void load();
          }}
          onChanged={() => void load()}
        />
      ) : null}
    </div>
  );
}

/** Seats a table, starts a takeaway or delivery order, or books a table for later. */
function StartOrderDialog({
  branchId,
  mode,
  sendHint,
  table,
  tables,
  onClose,
  onOpened,
}: {
  branchId: string;
  mode: "DINE_IN" | "TAB" | "TAKEAWAY" | "DELIVERY" | "BOOKING";
  /** How this house talks about sending: a kitchen gets food, a bar gets the round. */
  sendHint: string;
  table: RestaurantTableRecord | null;
  tables: RestaurantTableRecord[];
  onClose: () => void;
  onOpened: (orderId: string, booked: boolean) => void;
}) {
  const [guests, setGuests] = useState(mode === "DINE_IN" ? "2" : "");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [tableId, setTableId] = useState(table?.id ?? "");
  const [when, setWhen] = useState("");
  const [hours, setHours] = useState("2");
  const [deposit, setDeposit] = useState("");
  const [depositMethod, setDepositMethod] = useState<"cash" | "mpesa_manual">("cash");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One id for this dialog: a second tap, or a retry after a dropped connection, opens nothing new.
  const [clientOrderId] = useState(() => nextIdempotencyKey());

  const title =
    mode === "DINE_IN"
      ? `Seat ${table?.name ?? "table"}`
      : mode === "TAB"
        ? "Open a tab"
        : mode === "TAKEAWAY"
          ? "Takeaway order"
          : mode === "DELIVERY"
            ? "Delivery order"
            : "Book a table";

  async function start() {
    setError(null);
    const guestCount = guests.trim() === "" ? undefined : Number(guests);
    if (guestCount != null && (!Number.isInteger(guestCount) || guestCount < 1)) return setError("Check the number of guests");
    if (mode === "DELIVERY" && !address.trim()) return setError("Where is it being delivered?");
    if (mode === "TAB" && !name.trim()) return setError("Name the tab");
    let scheduledStart: string | undefined;
    let scheduledEnd: string | undefined;
    let depositAmount = 0;
    if (mode === "BOOKING") {
      if (!tableId) return setError("Choose the table");
      if (!name.trim()) return setError("Whose booking is it?");
      const start = new Date(when);
      const length = Number(hours);
      if (!when || Number.isNaN(start.getTime())) return setError("Choose the day and time");
      if (start.getTime() < Date.now() - 5 * 60000) return setError("That time has passed");
      if (!Number.isFinite(length) || length <= 0 || length > 12) return setError("How long is the table needed for?");
      scheduledStart = start.toISOString();
      scheduledEnd = new Date(start.getTime() + length * 3600000).toISOString();
      if (deposit.trim()) {
        depositAmount = Number(deposit);
        if (!Number.isFinite(depositAmount) || depositAmount <= 0) return setError("Check the deposit amount");
        if (!phone.trim()) return setError("A deposit needs the customer's phone number");
      }
    }
    setBusy(true);
    try {
      const order = await openOrder({
        branchId,
        // A tab is a dine-in order with no table, run under a name.
        channel: mode === "BOOKING" || mode === "TAB" ? "DINE_IN" : mode,
        tableId: mode === "DINE_IN" || mode === "BOOKING" ? tableId : undefined,
        guestCount,
        customerName: name.trim() || undefined,
        customerPhone: phone.trim() || undefined,
        deliveryAddress: mode === "DELIVERY" ? address.trim() : undefined,
        clientOrderId,
        scheduledStart,
        scheduledEnd,
      });
      // The booking is made; take the deposit if one was entered. If it fails, the booking stands —
      // staff see the error and can take it again from the order rather than lose the table.
      if (depositAmount > 0) {
        await takeBookingDeposit(order.id, depositAmount, depositMethod);
      }
      onOpened(order.id, mode === "BOOKING");
    } catch (e) {
      setError(e instanceof ApiRequestError && e.message ? e.message : "That did not go through. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {mode === "BOOKING"
              ? "The table is held for that time. Seat the booking when the guests arrive."
              : mode === "DINE_IN"
                ? `Opens an order for this table. ${sendHint}`
                : mode === "TAB"
                  ? "Opens a tab under a name, with no table. Add to it over the night and settle it once."
                  : "Opens an order with no table."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {mode === "BOOKING" ? (
            <label className="grid gap-1">
              <span className={dashboardLabelClass()}>Table</span>
              <select className={dashboardSelectClass(false)} value={tableId} onChange={(e) => setTableId(e.target.value)}>
                <option value="">Choose a table</option>
                {tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                    {t.capacity ? ` (seats ${t.capacity})` : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {mode === "BOOKING" ? (
            <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
              <label className="grid gap-1">
                <span className={dashboardLabelClass()}>Day and time</span>
                <input type="datetime-local" className={dashboardInputClass(false)} value={when} onChange={(e) => setWhen(e.target.value)} />
              </label>
              <label className="grid gap-1">
                <span className={dashboardLabelClass()}>Hours</span>
                <input
                  className={dashboardInputClass(false, "font-mono")}
                  inputMode="decimal"
                  value={hours}
                  onChange={(e) => setHours(e.target.value.replace(/[^0-9.]/g, ""))}
                />
              </label>
            </div>
          ) : null}
          {mode === "DINE_IN" || mode === "BOOKING" ? (
            <label className="grid gap-1">
              <span className={dashboardLabelClass()}>Guests</span>
              <input
                className={dashboardInputClass(false, "w-24 font-mono")}
                inputMode="numeric"
                value={guests}
                onChange={(e) => setGuests(e.target.value.replace(/[^0-9]/g, "").slice(0, 3))}
              />
            </label>
          ) : null}
          {mode !== "DINE_IN" ? (
            <>
              <label className="grid gap-1">
                <span className={dashboardLabelClass()}>
                  {mode === "BOOKING" ? "Name" : mode === "TAB" ? "Tab name" : "Name (optional)"}
                </span>
                <input
                  className={dashboardInputClass(false)}
                  value={name}
                  maxLength={120}
                  placeholder={mode === "TAB" ? "e.g. the back corner, or a customer's name" : undefined}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label className="grid gap-1">
                <span className={dashboardLabelClass()}>Phone{mode === "BOOKING" ? " (needed for a deposit)" : " (optional)"}</span>
                <input className={dashboardInputClass(false, "font-mono")} inputMode="tel" value={phone} maxLength={32} onChange={(e) => setPhone(e.target.value)} />
              </label>
            </>
          ) : null}
          {mode === "BOOKING" ? (
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
              <label className="grid gap-1">
                <span className={dashboardLabelClass()}>Deposit (optional)</span>
                <input
                  className={dashboardInputClass(false, "font-mono")}
                  inputMode="decimal"
                  placeholder="0"
                  value={deposit}
                  onChange={(e) => setDeposit(e.target.value.replace(/[^0-9.]/g, ""))}
                />
              </label>
              <label className="grid gap-1">
                <span className={dashboardLabelClass()}>How paid</span>
                <select
                  className={dashboardSelectClass(false, "w-32")}
                  value={depositMethod}
                  onChange={(e) => setDepositMethod(e.target.value as "cash" | "mpesa_manual")}
                >
                  <option value="cash">Cash</option>
                  <option value="mpesa_manual">M-Pesa code</option>
                </select>
              </label>
            </div>
          ) : null}
          {mode === "DELIVERY" ? (
            <label className="grid gap-1">
              <span className={dashboardLabelClass()}>Deliver to</span>
              <input className={dashboardInputClass(false)} value={address} maxLength={500} onChange={(e) => setAddress(e.target.value)} />
            </label>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void start()} disabled={busy}>
            {busy
              ? "Opening…"
              : mode === "BOOKING"
                ? "Book"
                : mode === "DINE_IN"
                  ? "Seat"
                  : mode === "TAB"
                    ? "Open tab"
                    : "Start order"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Add tables and take one out of use. A table with an open order stays on the floor until it is settled. */
function TablesDialog({
  branchId,
  tables,
  onClose,
  onChanged,
}: {
  branchId: string;
  tables: RestaurantTableRecord[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const [rows, setRows] = useState(tables);
  const [servers, setServers] = useState<{ staffProfileId: string; name: string }[]>([]);
  useEffect(() => {
    // The list is a convenience: without it the tables can still be added and changed.
    void fetchServers()
      .then(setServers)
      .catch(() => setServers([]));
  }, []);

  async function assign(table: RestaurantTableRecord, staffProfileId: string) {
    setBusy(true);
    setError(null);
    try {
      const updated = await updateTable(table.id, { waiterStaffProfileId: staffProfileId });
      setRows((prev) => prev.map((t) => (t.id === table.id ? updated : t)));
      onChanged();
    } catch (e) {
      setError(e instanceof ApiRequestError && e.message ? e.message : "Could not change the table's waiter. Try again.");
    } finally {
      setBusy(false);
    }
  }
  const [name, setName] = useState("");
  const [seats, setSeats] = useState("");
  const [area, setArea] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Which table's picture the hidden picker is choosing for (or a new table's). */
  const [photoFor, setPhotoFor] = useState<{ kind: "row"; tableId: string } | { kind: "new" } | null>(null);
  const [newPhoto, setNewPhoto] = useState<File | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  function pickPhoto(target: { kind: "row"; tableId: string } | { kind: "new" }) {
    setPhotoFor(target);
    if (photoInputRef.current) {
      photoInputRef.current.value = "";
      photoInputRef.current.click();
    }
  }

  async function uploadPhoto(table: RestaurantTableRecord, file: File) {
    setBusy(true);
    setError(null);
    try {
      const updated = await setTablePicture(table.id, file);
      setRows((prev) => prev.map((t) => (t.id === table.id ? updated : t)));
      onChanged();
    } catch (e) {
      setError(e instanceof ApiRequestError && e.message ? e.message : "Could not save the picture. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function clearPhoto(table: RestaurantTableRecord) {
    setBusy(true);
    setError(null);
    try {
      const updated = await removeTablePicture(table.id);
      setRows((prev) => prev.map((t) => (t.id === table.id ? updated : t)));
      onChanged();
    } catch (e) {
      setError(e instanceof ApiRequestError && e.message ? e.message : "Could not remove the picture. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    if (!name.trim()) return setError("Give the table a name or number");
    setBusy(true);
    setError(null);
    try {
      const created = await createTable({
        branchId,
        name: name.trim(),
        capacity: seats ? Number(seats) : undefined,
        area: area.trim() || undefined,
      });
      const withPhoto = newPhoto ? await setTablePicture(created.id, newPhoto).catch(() => created) : created;
      setRows((prev) => [...prev, withPhoto]);
      setName("");
      setSeats("");
      setNewPhoto(null);
      onChanged();
    } catch (e) {
      setError(e instanceof ApiRequestError && e.message ? e.message : "Could not add the table. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(table: RestaurantTableRecord) {
    setBusy(true);
    try {
      const updated = await updateTable(table.id, { active: !table.active });
      setRows((prev) => prev.map((t) => (t.id === table.id ? updated : t)));
      onChanged();
    } catch {
      setError("Could not change the table. Try again.");
    } finally {
      setBusy(false);
    }
  }

  /** The address the table's QR code should open: this shop's own page, with the table's code. */
  function qrLink(token: string): string {
    return `${window.location.origin}/shop/table?t=${token}`;
  }

  async function qr(table: RestaurantTableRecord, enabled: boolean) {
    if (table.qrToken && enabled && !window.confirm("Make a new code? The one printed on the table stops working.")) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await setTableQr(table.id, enabled);
      setRows((prev) => prev.map((t) => (t.id === table.id ? updated : t)));
      onChanged();
    } catch {
      setError("Could not change the table's code. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      setError("Could not copy. Select the address and copy it by hand.");
    }
  }

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Tables</DialogTitle>
          <DialogDescription>
            The tables at this branch. Give a table its waiter and every new order there is theirs. Give it a QR code
            here, then print the codes as table cards under Menu, QR codes; a code only works while ordering from
            tables is switched on under Menu.
          </DialogDescription>
        </DialogHeader>
        <input
          ref={photoInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          aria-hidden
          onChange={(e) => {
            const file = e.target.files?.[0] ?? null;
            e.currentTarget.value = "";
            if (!file) return;
            if (photoFor?.kind === "row") {
              const target = rows.find((t) => t.id === photoFor.tableId);
              if (target) void uploadPhoto(target, file);
            } else if (photoFor?.kind === "new") {
              setNewPhoto(file);
              setError(null);
            }
          }}
        />
        <ul className="divide-y">
          {rows.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-2 py-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => pickPhoto({ kind: "row", tableId: t.id })}
                title={t.imageUrl ? "Change the table's picture" : "Add a picture of the table"}
                aria-label={t.imageUrl ? `Change the picture for ${t.name}` : `Add a picture for ${t.name}`}
                className="relative size-9 shrink-0 overflow-hidden rounded-[2px] border border-[color-mix(in_srgb,var(--order-ink,#121A16)_12%,transparent)] bg-[var(--op-surface,#FCFAF5)] disabled:opacity-60"
              >
                {t.imageUrl ? (
                  <Image src={t.imageUrl} alt="" fill sizes="36px" unoptimized className="object-cover" />
                ) : (
                  <span className="flex size-full items-center justify-center text-[10px] font-semibold uppercase tracking-wide text-[color-mix(in_srgb,var(--op-ink,#121A16)_45%,transparent)]">
                    Photo
                  </span>
                )}
              </button>
              <span className={cn("min-w-0 flex-1 text-sm font-medium", !t.active && "line-through opacity-60")}>
                {t.name}
                <span className={dashboardHintClass()}>
                  {t.capacity ? ` · seats ${t.capacity}` : ""}
                  {t.area ? ` · ${t.area}` : ""}
                </span>
              </span>
              {t.imageUrl ? (
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => void clearPhoto(t)}>
                  No picture
                </Button>
              ) : null}
              {servers.length > 0 || t.waiterStaffProfileId ? (
                <select
                  className={dashboardSelectClass(false, "h-9 w-36 text-sm")}
                  aria-label={`Waiter for ${t.name}`}
                  value={t.waiterStaffProfileId ?? ""}
                  disabled={busy}
                  onChange={(e) => void assign(t, e.target.value)}
                >
                  <option value="">No waiter</option>
                  {/* Someone assigned earlier may no longer be in the list of people who serve. */}
                  {t.waiterStaffProfileId && !servers.some((p) => p.staffProfileId === t.waiterStaffProfileId) ? (
                    <option value={t.waiterStaffProfileId}>{t.waiterName ?? "Staff"}</option>
                  ) : null}
                  {servers.map((p) => (
                    <option key={p.staffProfileId} value={p.staffProfileId}>
                      {p.name}
                    </option>
                  ))}
                </select>
              ) : null}
              <Button variant="outline" size="sm" disabled={busy} onClick={() => void qr(t, !t.qrToken)}>
                {t.qrToken ? "Remove QR code" : "QR code"}
              </Button>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => void toggle(t)}>
                {t.active ? "Take out of use" : "Use again"}
              </Button>
              {t.qrToken ? (
                <div className="basis-full text-xs">
                  <span className="break-all font-mono">{qrLink(t.qrToken)}</span>{" "}
                  <button type="button" className="underline" onClick={() => void copy(qrLink(t.qrToken!))}>
                    Copy
                  </button>{" "}
                  <button type="button" className="underline" disabled={busy} onClick={() => void qr(t, true)}>
                    New code
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
        <form
          className="grid grid-cols-[minmax(0,1fr)_5rem] gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <input className={dashboardInputClass(false)} aria-label="Table name or number" placeholder="Table 1" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          <input
            className={dashboardInputClass(false, "font-mono")}
            aria-label="Seats"
            placeholder="Seats"
            inputMode="numeric"
            value={seats}
            onChange={(e) => setSeats(e.target.value.replace(/[^0-9]/g, "").slice(0, 3))}
          />
          <input className={dashboardInputClass(false)} aria-label="Area (optional)" placeholder="Area, e.g. Terrace (optional)" maxLength={60} value={area} onChange={(e) => setArea(e.target.value)} />
          <button
            type="button"
            disabled={busy}
            onClick={() => pickPhoto({ kind: "new" })}
            className={cn(dashboardInputClass(false), "truncate text-left text-muted-foreground")}
            title="Optional: a picture of the new table"
          >
            {newPhoto ? newPhoto.name : "Picture (optional)"}
          </button>
          <Button type="submit" variant="outline" disabled={busy}>
            Add
          </Button>
        </form>
        {error ? (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
