import {
  ApiRequestError,
  fetchRestockActiveRun,
  fetchRestockLatestRun,
  fetchRestockRun,
  type RestockRunRecord,
} from "@/lib/api";
import { orderRunTodayIso } from "@/lib/order-run";

/**
 * Today's restock run for the branch selected in the header.
 *
 * Prefer the active endpoint, then the latest run when it is still today's
 * (fully accepted runs drop out of the active lookup). A run from yesterday
 * is deliberately not presented as today's list.
 */
export async function readTodayRestockRun(
  branchId: string,
): Promise<RestockRunRecord | null> {
  const today = orderRunTodayIso();
  const active = await fetchRestockActiveRun(branchId);
  if (active.runId && active.runDate === today) {
    const run = await fetchRestockRun(active.runId);
    if (run.runDate === today) return run;
  }

  try {
    const latest = await fetchRestockLatestRun(branchId);
    return latest.runDate === today ? latest : null;
  } catch (cause) {
    if (cause instanceof ApiRequestError && cause.status === 404) return null;
    throw cause;
  }
}
