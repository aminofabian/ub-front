import { beforeEach, describe, expect, it } from "bun:test";

import {
  WORK_TALLY_EVENT,
  formatDuration,
  nairobiDay,
  ordinal,
  readWorkTally,
  recordWork,
  unrecordWork,
  type WorkDesk,
  type WorkTallyEventDetail,
} from "@/lib/work-tally";

const store: Record<string, string> = {};
const events: WorkTallyEventDetail[] = [];
const target = new EventTarget();

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  events.length = 0;
  const g = globalThis as unknown as Record<string, unknown>;
  g.window = {
    localStorage: {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
      removeItem: (k: string) => {
        delete store[k];
      },
    },
    dispatchEvent: (e: Event) => {
      if (e.type === WORK_TALLY_EVENT) events.push((e as CustomEvent<WorkTallyEventDetail>).detail);
      return target.dispatchEvent(e);
    },
  };
});

const BIZ = "biz-1";
const BRANCH = "br-1";
// 10:00 in Nairobi on 1 Dec 2026.
const MORNING = new Date("2026-12-01T07:00:00Z");

function done(
  desk: WorkDesk,
  key: string,
  amount = 0,
  durationMs: number | null = null,
  refId?: string,
  now = MORNING,
) {
  return recordWork({ desk, businessId: BIZ, branchId: BRANCH, key, amount, durationMs, refId, label: "x", now });
}

describe("work tally", () => {
  it("counts events and amounts for the day and emits an event", () => {
    done("till", "a", 120);
    const d = done("till", "b", 80.5);
    expect(d?.tally.count).toBe(2);
    expect(d?.tally.amount).toBe(200.5);
    expect(d?.event?.number).toBe(2);
    expect(d?.event?.label).toBe("x");
    expect(events.length).toBe(2);
  });

  it("never counts the same key twice", () => {
    done("till", "a", 100);
    expect(done("till", "a", 100)).toBeNull();
    expect(readWorkTally("till", BIZ, BRANCH, MORNING).count).toBe(1);
  });

  it("starts a new day at zero in Nairobi time", () => {
    done("till", "a", 100);
    // 21:30 UTC on 1 Dec is 00:30 on 2 Dec in Nairobi.
    const nextDay = new Date("2026-12-01T21:30:00Z");
    expect(nairobiDay(nextDay)).toBe("2026-12-02");
    expect(readWorkTally("till", BIZ, BRANCH, nextDay).count).toBe(0);
  });

  it("keeps desks and branches apart", () => {
    done("till", "a", 100);
    expect(readWorkTally("clerk", BIZ, BRANCH, MORNING).count).toBe(0);
    expect(readWorkTally("till", BIZ, "br-2", MORNING).count).toBe(0);
  });

  it("marks round counts as a moment at every desk", () => {
    for (let i = 1; i <= 9; i += 1) done("kitchen", `k${i}`);
    expect(done("kitchen", "k10")?.event?.moment).toEqual({ kind: "count", count: 10 });
    for (let i = 11; i <= 24; i += 1) done("kitchen", `k${i}`);
    expect(done("kitchen", "k25")?.event?.moment).toEqual({ kind: "count", count: 25 });
  });

  it("marks money passing a round figure only where the desk counts money", () => {
    done("clerk", "a", 900);
    expect(done("clerk", "b", 4_500)?.event?.moment).toEqual({ kind: "amount", amount: 5_000 });
    done("floor", "a", 900);
    expect(done("floor", "b", 4_500)?.event?.moment?.kind).not.toBe("amount");
  });

  it("marks the biggest only once there is something to beat, and not in the kitchen", () => {
    expect(done("till", "a", 50)?.event?.moment).toBeNull();
    expect(done("till", "b", 60)?.event?.moment).toBeNull();
    expect(done("till", "c", 70)?.event?.moment).toEqual({ kind: "biggest", amount: 70 });
    expect(done("till", "d", 20)?.event?.moment).toBeNull();
    done("floor", "a", 3);
    done("floor", "b", 4);
    expect(done("floor", "c", 6)?.event?.moment).toEqual({ kind: "biggest", amount: 6 });
    done("kitchen", "a", 3);
    done("kitchen", "b", 4);
    expect(done("kitchen", "c", 6)?.event?.moment).toBeNull();
  });

  it("marks the quickest, ignoring untimed and implausibly short ones, and not on the floor", () => {
    done("kitchen", "a", 0, 600_000);
    done("kitchen", "b", 0, 500_000);
    expect(done("kitchen", "c", 0, 1_000)?.event?.moment).toBeNull();
    expect(done("kitchen", "d", 0, 300_000)?.event?.moment).toEqual({ kind: "quickest", ms: 300_000 });
    expect(readWorkTally("kitchen", BIZ, BRANCH, MORNING).quickestMs).toBe(300_000);
    done("floor", "a", 1, 60_000);
    done("floor", "b", 1, 50_000);
    expect(done("floor", "c", 1, 30_000)?.event?.moment).toBeNull();
  });

  it("takes an event back out by record id (a void) or by key (an undo)", () => {
    done("till", "a", 100, null, "sale-1");
    done("till", "b", 250, null, "sale-2");
    const afterVoid = unrecordWork({ desk: "till", businessId: BIZ, branchId: BRANCH, refId: "sale-2", now: MORNING });
    expect(afterVoid?.count).toBe(1);
    expect(afterVoid?.amount).toBe(100);
    expect(afterVoid?.biggest).toBe(100);
    done("kitchen", "line-1");
    const afterUndo = unrecordWork({ desk: "kitchen", businessId: BIZ, branchId: BRANCH, key: "line-1", now: MORNING });
    expect(afterUndo?.count).toBe(0);
    // Undone, the same line can be marked ready again and counts again.
    expect(done("kitchen", "line-1")?.tally.count).toBe(1);
    expect(unrecordWork({ desk: "till", businessId: BIZ, branchId: BRANCH, refId: "unknown", now: MORNING })).toBeNull();
  });

  it("formats durations and ordinals", () => {
    expect(formatDuration(42_000)).toBe("0:42");
    expect(formatDuration(65_400)).toBe("1:05");
    expect(ordinal(1)).toBe("1st");
    expect(ordinal(12)).toBe("12th");
    expect(ordinal(22)).toBe("22nd");
    expect(ordinal(113)).toBe("113th");
  });
});
