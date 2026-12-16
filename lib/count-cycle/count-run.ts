/** A sitting's unbroken run of first-time counts. Milestones are the only lines worth a callout. */
const MILESTONES: Record<number, string> = {
  5: "Warming up",
  10: "In the groove",
  25: "Can't miss",
  50: "The whole aisle",
  100: "Hundred straight",
};

export function countRunCallout(streak: number): string | null {
  return MILESTONES[streak] ?? null;
}

export function shelfIsClear(
  lines: ReadonlyArray<{ countedQty: number | string | null }>,
): boolean {
  return (
    lines.length > 0 &&
    lines.every((line) => line.countedQty != null && line.countedQty !== "")
  );
}
