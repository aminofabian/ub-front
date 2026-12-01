/**
 * Today's tally at one workstation: how many things it finished (sales at the till, invoices at the grocery
 * clerk's counter, rounds sent from the floor, dishes made ready in the kitchen) and, where it means something,
 * what they came to. Kept on the device, so it works offline and with shifts switched off. It is a scoreboard for
 * the person working, not a report: the shift close and the reports stay the record.
 *
 * Each finished thing may earn one "moment" (a round count, the amount passing a round figure, the biggest or the
 * quickest of the day) that the workstation shows for a few seconds.
 *
 * Keyed by desk, business, branch and the Nairobi calendar day; a new day starts at zero. Each event is counted
 * once per key (an idempotency key, an invoice id, a kitchen line id), so a retry cannot count twice, and an undo
 * or a void takes it back out.
 */

export type WorkDesk = "till" | "clerk" | "floor" | "kitchen";

export const WORK_TALLY_EVENT = "kiosk:work-tally";

const STORAGE_PREFIX = "kiosk.work.tally.v1";
/** Events remembered for de-duplication and undo; older ones only stay in the totals. */
const MAX_REMEMBERED = 400;
/** Biggest and quickest moments start once the day has this many events to compare. */
const MIN_EVENTS_FOR_RECORDS = 3;
/** Anything quicker than this was not really timed (a one-tap repeat); it never counts as a record. */
const MIN_TIMED_MS = 4000;

const COUNT_MILESTONES = [10, 25, 50, 75, 100];
const COUNT_MILESTONE_STEP_AFTER = 50;
const MONEY_MILESTONES = [
  1_000, 2_000, 5_000, 10_000, 20_000, 50_000, 100_000, 200_000, 500_000, 1_000_000, 2_000_000, 5_000_000,
];

/** Which moments a desk can earn. A kitchen counts dishes, not money; a floor counts items, not shillings. */
const DESK_RULES: Record<WorkDesk, { money: boolean; biggest: boolean; quickest: boolean }> = {
  till: { money: true, biggest: true, quickest: true },
  clerk: { money: true, biggest: true, quickest: true },
  floor: { money: false, biggest: true, quickest: false },
  kitchen: { money: false, biggest: false, quickest: true },
};

export type WorkTally = {
  day: string;
  count: number;
  /** Money for the till and clerk; items for the floor; unused in the kitchen. */
  amount: number;
  biggest: number;
  quickestMs: number | null;
  /** Remembered events: key, optional record id (a sale id for voids), amount. */
  events: { key: string; refId?: string | null; amount: number }[];
};

export type WorkMoment =
  | { kind: "count"; count: number }
  | { kind: "amount"; amount: number }
  | { kind: "biggest"; amount: number }
  | { kind: "quickest"; ms: number };

export type WorkTallyEventDetail = {
  desk: WorkDesk;
  businessId: string;
  branchId: string;
  tally: WorkTally;
  /** Set for an event just recorded; absent for an undo or a refresh. */
  event?: {
    number: number;
    amount: number;
    durationMs: number | null;
    /** What it was: "Table 4", "Pilau", an invoice number. Shown, never stored. */
    label: string | null;
    moment: WorkMoment | null;
  };
};

/** YYYY-MM-DD in Africa/Nairobi. */
export function nairobiDay(at: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Nairobi",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(at);
  } catch {
    // Without time-zone data, Nairobi is UTC+3 all year.
    return new Date(at.getTime() + 3 * 3600_000).toISOString().slice(0, 10);
  }
}

function emptyTally(day: string): WorkTally {
  return { day, count: 0, amount: 0, biggest: 0, quickestMs: null, events: [] };
}

function storageKey(desk: WorkDesk, businessId: string, branchId: string): string {
  return `${STORAGE_PREFIX}:${desk}:${businessId}:${branchId}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function readWorkTally(
  desk: WorkDesk,
  businessId: string,
  branchId: string,
  now: Date = new Date(),
): WorkTally {
  const day = nairobiDay(now);
  if (typeof window === "undefined" || !businessId || !branchId) return emptyTally(day);
  try {
    const raw = window.localStorage.getItem(storageKey(desk, businessId, branchId));
    if (!raw) return emptyTally(day);
    const parsed = JSON.parse(raw) as Partial<WorkTally>;
    if (parsed.day !== day) return emptyTally(day);
    return {
      day,
      count: Number(parsed.count) || 0,
      amount: Number(parsed.amount) || 0,
      biggest: Number(parsed.biggest) || 0,
      quickestMs:
        parsed.quickestMs != null && Number.isFinite(parsed.quickestMs) ? Number(parsed.quickestMs) : null,
      events: Array.isArray(parsed.events) ? parsed.events.slice(-MAX_REMEMBERED) : [],
    };
  } catch {
    return emptyTally(day);
  }
}

function writeWorkTally(desk: WorkDesk, businessId: string, branchId: string, tally: WorkTally): void {
  try {
    window.localStorage.setItem(storageKey(desk, businessId, branchId), JSON.stringify(tally));
  } catch {
    // Storage full or blocked: the scoreboard is optional.
  }
}

function emit(detail: WorkTallyEventDetail): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<WorkTallyEventDetail>(WORK_TALLY_EVENT, { detail }));
}

function countMilestoneHit(count: number): boolean {
  if (COUNT_MILESTONES.includes(count)) return true;
  const last = COUNT_MILESTONES[COUNT_MILESTONES.length - 1];
  return count > last && (count - last) % COUNT_MILESTONE_STEP_AFTER === 0;
}

/** The largest round figure passed between `before` and `after`, if any. */
function moneyMilestoneCrossed(before: number, after: number): number | null {
  let hit: number | null = null;
  for (const m of MONEY_MILESTONES) {
    if (before < m && after >= m) hit = m;
  }
  return hit;
}

/** Which moment, if any, an event earns at this desk. One per event, in this order. Pure, for tests. */
export function momentFor(
  desk: WorkDesk,
  before: WorkTally,
  after: WorkTally,
  amount: number,
  durationMs: number | null,
): WorkMoment | null {
  const rules = DESK_RULES[desk];
  if (countMilestoneHit(after.count)) return { kind: "count", count: after.count };
  if (rules.money) {
    const passed = moneyMilestoneCrossed(before.amount, after.amount);
    if (passed != null) return { kind: "amount", amount: passed };
  }
  const enough = before.count >= MIN_EVENTS_FOR_RECORDS - 1;
  if (rules.biggest && enough && before.biggest > 0 && amount > before.biggest) {
    return { kind: "biggest", amount };
  }
  if (
    rules.quickest &&
    enough &&
    durationMs != null &&
    durationMs >= MIN_TIMED_MS &&
    before.quickestMs != null &&
    durationMs < before.quickestMs
  ) {
    return { kind: "quickest", ms: durationMs };
  }
  return null;
}

/** Add one finished thing. Returns null when this key was already counted. */
export function recordWork(input: {
  desk: WorkDesk;
  businessId: string;
  branchId: string;
  /** Counted once per key: an idempotency key, invoice id, kitchen line id. */
  key: string;
  /** A record id an undo may name later (a sale id for a void). */
  refId?: string | null;
  amount?: number;
  /** How long it took, when the desk timed it. */
  durationMs?: number | null;
  label?: string | null;
  now?: Date;
}): WorkTallyEventDetail | null {
  const { desk, businessId, branchId, key } = input;
  if (!businessId || !branchId || !key) return null;
  const amount = round2(Math.max(0, Number(input.amount) || 0));
  const before = readWorkTally(desk, businessId, branchId, input.now);
  if (before.events.some((e) => e.key === key)) return null;
  const durationMs =
    input.durationMs != null && Number.isFinite(input.durationMs) && input.durationMs > 0
      ? Math.round(input.durationMs)
      : null;
  const timed = durationMs != null && durationMs >= MIN_TIMED_MS ? durationMs : null;
  const after: WorkTally = {
    day: before.day,
    count: before.count + 1,
    amount: round2(before.amount + amount),
    biggest: Math.max(before.biggest, amount),
    quickestMs:
      timed == null ? before.quickestMs : before.quickestMs == null ? timed : Math.min(before.quickestMs, timed),
    events: [...before.events, { key, refId: input.refId ?? null, amount }].slice(-MAX_REMEMBERED),
  };
  writeWorkTally(desk, businessId, branchId, after);
  const detail: WorkTallyEventDetail = {
    desk,
    businessId,
    branchId,
    tally: after,
    event: {
      number: after.count,
      amount,
      durationMs,
      label: input.label?.trim() || null,
      moment: momentFor(desk, before, after, amount, durationMs),
    },
  };
  emit(detail);
  return detail;
}

/** Take an event back out (a void, an undo), found by its key or its record id. */
export function unrecordWork(input: {
  desk: WorkDesk;
  businessId: string;
  branchId: string;
  key?: string | null;
  refId?: string | null;
  now?: Date;
}): WorkTally | null {
  const { desk, businessId, branchId } = input;
  if (!businessId || !branchId || (!input.key && !input.refId)) return null;
  const before = readWorkTally(desk, businessId, branchId, input.now);
  const hit = before.events.find(
    (e) => (input.key != null && e.key === input.key) || (input.refId != null && e.refId === input.refId),
  );
  if (!hit) return null;
  const rest = before.events.filter((e) => e !== hit);
  const after: WorkTally = {
    ...before,
    count: Math.max(0, before.count - 1),
    amount: round2(Math.max(0, before.amount - hit.amount)),
    // The biggest is recomputed from what is remembered; the quickest stays (it still happened that fast).
    biggest: rest.reduce((m, e) => Math.max(m, e.amount), 0),
    events: rest,
  };
  writeWorkTally(desk, businessId, branchId, after);
  emit({ desk, businessId, branchId, tally: after });
  return after;
}

/** "0:42", "1:05", "12:30". */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

/** "10th", "21st", "52nd", "113th". */
export function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}
