"use client";

import { useCallback, useEffect, useState } from "react";

import { useMediaLg } from "@/hooks/use-media-lg";

/**
 * Receive-stock lines layout. Shelf is the picture-tile grid, ledger is the
 * spreadsheet table. Ledger only applies at lg+ — phones keep the shelf cards.
 * Preference is per browser.
 */
export type SupplyReceiveLayout = "shelf" | "ledger";

const SUPPLY_RECEIVE_LAYOUT_STORAGE_KEY = "ub.supplyReceiveLayout";
const DEFAULT_SUPPLY_RECEIVE_LAYOUT: SupplyReceiveLayout = "ledger";

function parseLayout(raw: unknown): SupplyReceiveLayout {
  return raw === "shelf" ? "shelf" : "ledger";
}

function readLocalLayout(): SupplyReceiveLayout {
  if (typeof window === "undefined") {
    return DEFAULT_SUPPLY_RECEIVE_LAYOUT;
  }
  try {
    return parseLayout(
      window.localStorage.getItem(SUPPLY_RECEIVE_LAYOUT_STORAGE_KEY),
    );
  } catch {
    return DEFAULT_SUPPLY_RECEIVE_LAYOUT;
  }
}

export function useSupplyReceiveLayout(): {
  preferred: SupplyReceiveLayout;
  effective: SupplyReceiveLayout;
  isLedger: boolean;
  setLayout: (layout: SupplyReceiveLayout) => void;
} {
  const isLg = useMediaLg();
  const [preferred, setPreferred] = useState<SupplyReceiveLayout>(
    DEFAULT_SUPPLY_RECEIVE_LAYOUT,
  );

  useEffect(() => {
    setPreferred(readLocalLayout());
  }, []);

  const effective: SupplyReceiveLayout = isLg ? preferred : "shelf";

  const setLayout = useCallback((layout: SupplyReceiveLayout) => {
    const next = parseLayout(layout);
    setPreferred(next);
    if (typeof window === "undefined") {
      return;
    }
    try {
      window.localStorage.setItem(SUPPLY_RECEIVE_LAYOUT_STORAGE_KEY, next);
    } catch {
      /* private mode */
    }
  }, []);

  return {
    preferred,
    effective,
    isLedger: effective === "ledger",
    setLayout,
  };
}
