"use client";

import { useCallback, useEffect, useState } from "react";

import { fetchTables, type RestaurantTableRecord } from "@/lib/restaurant-api";
import { useRestaurantLive } from "@/lib/use-restaurant-live";

/**
 * The branch's floor tables, for the tables till. One reader for both the wide
 * column and the compact picker, so the two can never disagree.
 *
 * `unavailable` means the floor cannot be read (the restaurant rooms are off, or
 * the device is offline): the till then falls back to drawing its sale tabs as
 * tables rather than showing an empty column.
 */
export function useCashierTables(
  branchId: string | null | undefined,
  enabled: boolean,
): {
  /** Null until the first answer; an empty array means the floor has no tables yet. */
  tables: RestaurantTableRecord[] | null;
  unavailable: boolean;
  reload: () => void;
} {
  const [tables, setTables] = useState<RestaurantTableRecord[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  const load = useCallback(async () => {
    if (!enabled || !branchId?.trim()) return;
    try {
      const rows = await fetchTables(branchId);
      setTables(rows);
      setUnavailable(false);
    } catch {
      setUnavailable(true);
    }
  }, [branchId, enabled]);

  useEffect(() => {
    void load();
  }, [load]);
  useRestaurantLive(() => void load(), 25_000, enabled && Boolean(branchId));

  return { tables, unavailable, reload: () => void load() };
}
