"use client";

import { useCallback, useEffect, useState, type CSSProperties } from "react";

import { fetchTables, type RestaurantTableRecord } from "@/lib/restaurant-api";
import { useRestaurantLive } from "@/lib/use-restaurant-live";

import { CashierTableDialog } from "./cashier-table-dialog";
import {
  CashierTableRail,
  type CashierTableRailTab,
} from "./cashier-table-rail";

type CashierTablesProps = {
  branchId: string;
  /** The shop seats people (a restaurant or a bar): its rows are the floor's tables. */
  tableService: boolean;
  /** `restaurant.menu.manage`: may add a table, rename it or give it a picture. */
  canManageTables: boolean;
  brandTheme?: CSSProperties;
  tabs: CashierTableRailTab[];
  activeCartId: string;
  currency: string;
  canCreateCart: boolean;
  onCreateCart: () => void;
  onSwitchCart: (id: string) => void;
  onRemoveCart: (id: string) => void;
  onOpenTable: (table: { id: string; name: string }) => void;
};

/**
 * The bar till's tables: the restaurant floor's own rows, with the till's bills on
 * them. One place reads them (the floor), one place names and pictures them (here
 * or the floor's Tables dialog), and the till never invents a table of its own.
 *
 * A house with no floor — or a shop where the restaurant rooms are switched off —
 * falls back to the numbered sale lanes, so the template still works anywhere.
 */
export function CashierTables({
  branchId,
  tableService,
  canManageTables,
  brandTheme,
  tabs,
  activeCartId,
  currency,
  canCreateCart,
  onCreateCart,
  onSwitchCart,
  onRemoveCart,
  onOpenTable,
}: CashierTablesProps) {
  const [tables, setTables] = useState<RestaurantTableRecord[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [dialog, setDialog] = useState<RestaurantTableRecord | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const load = useCallback(async () => {
    if (!tableService || !branchId.trim()) return;
    try {
      const rows = await fetchTables(branchId);
      setTables(rows);
      setFailed(false);
    } catch {
      // The restaurant rooms are switched off, or the device is offline. Either
      // way the till keeps a usable rail rather than an empty one.
      setFailed(true);
    }
  }, [branchId, tableService]);

  useEffect(() => {
    void load();
  }, [load]);
  useRestaurantLive(() => void load(), 25_000, tableService && Boolean(branchId));

  const floorMode = tableService && !failed;

  return (
    <>
      <CashierTableRail
        tabs={tabs}
        activeCartId={activeCartId}
        currency={currency}
        canCreateCart={canCreateCart}
        onCreateCart={onCreateCart}
        onSwitchCart={onSwitchCart}
        onRemoveCart={onRemoveCart}
        tables={floorMode ? (tables ?? []) : undefined}
        tablesLoading={floorMode && tables === null}
        canManageTables={canManageTables}
        onOpenTable={onOpenTable}
        onNewTable={() => {
          setDialog(null);
          setDialogOpen(true);
        }}
        onEditTable={(table) => {
          setDialog(table);
          setDialogOpen(true);
        }}
      />
      <CashierTableDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        branchId={branchId}
        table={dialog}
        brandTheme={brandTheme}
        onSaved={(saved, created) => {
          setDialogOpen(false);
          setDialog(null);
          void load();
          // A new table opens its bill at once: name it, then ring.
          if (created) onOpenTable({ id: saved.id, name: saved.name });
        }}
      />
    </>
  );
}
