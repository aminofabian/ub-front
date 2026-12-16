"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCw, Search } from "lucide-react";

import { useDashboard } from "@/components/dashboard-provider";
import { FormDrawer } from "@/components/form-drawer";
import { Button } from "@/components/ui/button";
import { fetchSuppliers, type SupplierRecord } from "@/lib/api";
import { hasPermission, Permission } from "@/lib/permissions";
import { displaySupplierName } from "@/lib/supplier-display";
import { cn } from "@/lib/utils";
import { SupplierOrderDrawer } from "@/app/(dashboard)/suppliers/_components/SupplierOrderDrawer";

/**
 * The till's automatic reordering entry. Pick the supplier, then the ordinary
 * SupplierOrderDrawer builds the draft from that supplier's history and the
 * branch's stock — review, edit, print, PDF, WhatsApp.
 */
export function CashierReplenishFlow({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { me, branchId } = useDashboard();
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<SupplierRecord | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!open) {
      setPicked(null);
      setQuery("");
      return;
    }
    if (picked) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    void fetchSuppliers()
      .then((rows) => {
        if (cancelled) return;
        setSuppliers(
          rows.filter((row) => {
            const status = (row.status || "active").toLowerCase();
            return !row.deletedAt && status !== "inactive" && status !== "blocked";
          }),
        );
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Could not load suppliers");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, picked, reloadKey]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter((row) =>
      [row.name, row.code, row.supplierNumber]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q)),
    );
  }, [query, suppliers]);

  if (picked) {
    return (
      <SupplierOrderDrawer
        open
        supplier={picked}
        branchId={branchId?.trim() || ""}
        canSend={hasPermission(me?.permissions, Permission.PurchasingPathAWrite)}
        onClose={() => {
          setPicked(null);
          onOpenChange(false);
        }}
      />
    );
  }

  return (
    <FormDrawer
      open={open}
      onOpenChange={(next) => {
        if (!next) setQuery("");
        onOpenChange(next);
      }}
      title="Reorder stock"
      contextLabel="Automatic supplier order"
      description="Pick a supplier. We check what it usually supplies, what is running low and estimate the order level from your usual purchases — then you review the draft."
      icon={<RefreshCw className="size-4" aria-hidden />}
      width="wide"
      appearance="sharp"
    >
      <div className="flex flex-col gap-3">
        <label className="relative block">
          <span className="sr-only">Search suppliers</span>
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            className="h-10 w-full border border-border bg-white pl-8 pr-3 text-[13px] outline-none placeholder:text-muted-foreground focus-visible:border-[var(--pos-primary,#1D4B3B)]"
            placeholder="Search suppliers by name or code…"
            value={query}
            autoFocus
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>

        {loading ? (
          <p className="flex items-center gap-2 py-6 text-[12px] text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Loading suppliers…
          </p>
        ) : error ? (
          <div className="border border-destructive/35 bg-destructive/[0.06] px-3 py-2.5 text-[12px] text-destructive">
            <p>{error}</p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="mt-2 h-8 gap-1.5"
              onClick={() => setReloadKey((key) => key + 1)}
            >
              <RefreshCw className="size-3.5" aria-hidden />
              Try again
            </Button>
          </div>
        ) : visible.length === 0 ? (
          <div className="border border-border bg-muted/20 px-3 py-5 text-[12px] text-muted-foreground">
            {suppliers.length === 0
              ? "Add a supplier first — there is nobody to order from yet."
              : "No supplier matches that search."}
          </div>
        ) : (
          <ul className="flex max-h-[52vh] flex-col gap-1.5 overflow-y-auto [scrollbar-width:thin]">
            {visible.map((supplier) => (
              <li key={supplier.id}>
                <button
                  type="button"
                  onClick={() => setPicked(supplier)}
                  className={cn(
                    "flex w-full items-center gap-3 border border-border bg-white px-3 py-2.5 text-left transition-colors",
                    "hover:border-[var(--pos-primary,#1D4B3B)] hover:bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_5%,white)]",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-foreground">
                      {displaySupplierName({ name: supplier.name, code: supplier.code })}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                      {[supplier.supplierNumber, supplier.code]
                        .filter(Boolean)
                        .join(" · ") || "Tap to check its products"}
                    </span>
                  </span>
                  <span className="shrink-0 text-[12px] font-semibold text-[var(--pos-primary,#1D4B3B)]">
                    Generate order
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </FormDrawer>
  );
}
