"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Link2, PackagePlus, Plus, ShoppingCart } from "lucide-react";

import { SupplierReceiveLinkModal } from "@/components/supplier-receive/supplier-receive-link-modal";
import { useDashboard } from "@/components/dashboard-provider";
import { APP_ROUTES } from "@/lib/config";
import {
  fetchSupplierItemLinks,
  type SupplierItemLinkRecord,
  type SupplierRecord,
} from "@/lib/api";
import { posBrandThemeStyle } from "@/lib/brand-theme";
import { canLinkSupplierProducts } from "@/lib/supplier-access";
import { displaySupplierName } from "@/lib/supplier-display";
import { cn } from "@/lib/utils";

const NewSupplyDrawer = dynamic(
  () =>
    import("@/app/(dashboard)/supplies/_components/new-supply-drawer").then(
      (mod) => mod.NewSupplyDrawer,
    ),
  { ssr: false },
);

const actionClass =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[2px] px-3.5 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#1D4B3B)] focus-visible:ring-offset-2";

const primaryClass = cn(actionClass, "bg-[var(--pos-primary,#1D4B3B)] text-white");

const quietClass = cn(
  actionClass,
  "border border-[var(--op-rule,rgba(18,26,22,0.14))] bg-white text-[var(--order-ink,#15231f)]",
);

function supplierName(supplier: SupplierRecord): string {
  return displaySupplierName({ name: supplier.name, code: supplier.code });
}

function productNames(links: SupplierItemLinkRecord[]): string[] {
  return links
    .map((link) => link.itemName?.trim())
    .filter((name): name is string => Boolean(name));
}

const PRODUCT_PREVIEW = 8;

function SupplierNext({
  name,
  links,
  linkCount,
  linkError,
  shelfReady,
  shelfEmpty,
  canLink,
  canOrder,
  canAddSupplies,
  orderHref,
  onRetry,
  onLink,
  onAddSupplies,
}: {
  name: string;
  links: SupplierItemLinkRecord[] | null;
  linkCount: number | null;
  linkError: boolean;
  shelfReady: boolean;
  shelfEmpty: boolean;
  canLink: boolean;
  canOrder: boolean;
  canAddSupplies: boolean;
  orderHref: string;
  onRetry: () => void;
  onLink: () => void;
  onAddSupplies: () => void;
}) {
  const names = productNames(links ?? []);
  const shown = names.slice(0, PRODUCT_PREVIEW);
  const rest = names.length - shown.length;
  const waitingOnLinks = shelfEmpty && canLink;
  const showFork =
    linkCount != null && !waitingOnLinks && (canOrder || canAddSupplies);
  const soleAction = Number(canOrder) + Number(canAddSupplies) === 1;

  return (
    <div className="mt-4 border-t border-[var(--op-rule,rgba(18,26,22,0.10))] pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold text-[var(--order-ink,#121A16)]">
          Their products
        </h3>
        {linkError ? (
          <button type="button" onClick={onRetry} className={quietClass}>
            Try again
          </button>
        ) : waitingOnLinks ? (
          <button type="button" onClick={onLink} className={primaryClass}>
            <Link2 className="size-4" aria-hidden />
            Link products
          </button>
        ) : canLink && shelfReady ? (
          <button type="button" onClick={onLink} className={quietClass}>
            <Link2 className="size-4" aria-hidden />
            Link another
          </button>
        ) : null}
      </div>

      {linkCount == null ? (
        <p className="mt-1 text-[13px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
          Loading their products…
        </p>
      ) : linkError ? (
        <p className="mt-1 text-[13px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
          Could not load their products.
        </p>
      ) : shelfEmpty ? (
        <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
          {canLink
            ? `Link what you buy from ${name}. Then you can order it, or add it to stock.`
            : `Ask a manager to link products for ${name}.`}
        </p>
      ) : shown.length === 0 ? (
        <p className="mt-1 text-[13px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
          {linkCount} {linkCount === 1 ? "product" : "products"} linked.
        </p>
      ) : (
        <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={`Products from ${name}`}>
          {shown.map((product, index) => (
            <li
              key={`${product}-${index}`}
              className="max-w-[14rem] truncate border border-[var(--op-rule,rgba(18,26,22,0.12))] px-2 py-1 text-[12px] text-[var(--order-ink,#121A16)]"
            >
              {product}
            </li>
          ))}
          {rest > 0 ? (
            <li className="px-1 py-1 text-[12px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
              and {rest} more
            </li>
          ) : null}
        </ul>
      )}

      {showFork ? (
        <div className="mt-4">
          <h3 className="text-[13px] font-semibold text-[var(--order-ink,#121A16)]">
            What now?
          </h3>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            {canOrder ? (
              <Link
                href={orderHref}
                className={cn(soleAction ? primaryClass : quietClass, "w-full sm:w-auto")}
              >
                <ShoppingCart className="size-4" aria-hidden />
                Order for later
              </Link>
            ) : null}
            {canAddSupplies ? (
              <button
                type="button"
                onClick={onAddSupplies}
                className={cn(soleAction ? primaryClass : quietClass, "w-full sm:w-auto")}
              >
                <PackagePlus className="size-4" aria-hidden />
                Add to stock now
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function BuyingDesk({
  suppliers,
  selectedId,
  onSelect,
  canAddSupplier,
  onAddSupplier,
  canOrder,
  canAddSupplies,
}: {
  suppliers: SupplierRecord[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  canAddSupplier: boolean;
  onAddSupplier: () => void;
  canOrder: boolean;
  canAddSupplies: boolean;
}) {
  const { me, business, branchId } = useDashboard();
  const canLink = canLinkSupplierProducts(me, business);
  const brandTheme = useMemo(
    () => posBrandThemeStyle(business?.branding ?? null),
    [business?.branding],
  );
  const selected = suppliers.find((supplier) => supplier.id === selectedId) ?? null;
  const [supplierQuery, setSupplierQuery] = useState("");
  const [links, setLinks] = useState<SupplierItemLinkRecord[] | null>(null);
  const [linkError, setLinkError] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [linkOpen, setLinkOpen] = useState(false);
  const [suppliesOpen, setSuppliesOpen] = useState(false);

  useEffect(() => {
    if (!selected) {
      setLinks(null);
      setLinkError(false);
      return;
    }
    let cancelled = false;
    setLinks(null);
    setLinkError(false);
    void fetchSupplierItemLinks(selected.id, { branchId })
      .then((rows) => {
        if (!cancelled) setLinks(rows);
      })
      .catch(() => {
        if (!cancelled) {
          setLinks([]);
          setLinkError(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selected, branchId, reloadToken]);

  const filtered = useMemo(() => {
    const q = supplierQuery.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter((supplier) =>
      supplierName(supplier).toLowerCase().includes(q),
    );
  }, [suppliers, supplierQuery]);

  const linkedIds = useMemo(
    () => new Set((links ?? []).map((link) => link.itemId)),
    [links],
  );

  const name = selected ? supplierName(selected) : "";
  const linkCount = links?.length ?? null;
  const shelfReady = linkCount != null && !linkError;
  const shelfEmpty = shelfReady && linkCount === 0;
  const orderHref = selected
    ? `${APP_ROUTES.orderNew}?sid=${encodeURIComponent(selected.id)}`
    : APP_ROUTES.orderNew;

  if (suppliers.length === 0) {
    return (
      <section
        aria-labelledby="buying-desk-empty"
        className="border border-[var(--op-rule,rgba(18,26,22,0.10))] bg-white px-4 py-5"
      >
        <h2
          id="buying-desk-empty"
          className="text-[15px] font-semibold tracking-[-0.02em] text-[var(--order-ink,#121A16)]"
        >
          Add a supplier
        </h2>
        <p className="mt-1 max-w-lg text-[13px] leading-relaxed text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
          The shop or person you buy stock from. Next you will link the products they sell you.
        </p>
        {canAddSupplier ? (
          <button type="button" onClick={onAddSupplier} className={cn(primaryClass, "mt-4")}>
            <Plus className="size-4" aria-hidden />
            Add supplier
          </button>
        ) : (
          <p className="mt-3 text-[13px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
            Ask a manager to add the first supplier.
          </p>
        )}
      </section>
    );
  }

  return (
    <section
      aria-label="Buy from a supplier"
      className="border border-[var(--op-rule,rgba(18,26,22,0.10))] bg-white px-4 py-4"
    >
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[var(--order-ink,#121A16)]">
          {suppliers.length === 1 && selected
            ? `Buying from ${name}`
            : "Who are you buying from?"}
        </h2>
        <div className="flex items-center gap-3">
          {suppliers.length === 1 && canAddSupplier ? (
            <button
              type="button"
              onClick={onAddSupplier}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-[2px] px-2.5 text-[13px] font-semibold text-[var(--pos-primary,#1D4B3B)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#1D4B3B)] focus-visible:ring-offset-2"
            >
              <Plus className="size-3.5" aria-hidden />
              Add another
            </button>
          ) : null}
          <Link
            href={APP_ROUTES.suppliers}
            className="text-[12px] font-semibold text-[var(--pos-primary,#1D4B3B)] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#1D4B3B)] focus-visible:ring-offset-2"
          >
            All suppliers
          </Link>
        </div>
      </div>

      {suppliers.length > 1 && !selected ? (
        <p className="mt-1 text-[13px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
          Choose one to see their products.
        </p>
      ) : null}

      {suppliers.length > 8 ? (
        <input
          type="search"
          value={supplierQuery}
          onChange={(event) => setSupplierQuery(event.target.value)}
          placeholder="Find a supplier"
          aria-label="Find a supplier"
          className="mt-2 h-9 w-full max-w-xs rounded-[2px] border border-[var(--op-rule,rgba(18,26,22,0.12))] bg-white px-2.5 text-[13px] outline-none focus:border-[var(--pos-primary,#1D4B3B)]"
        />
      ) : null}

      {suppliers.length === 1 ? null : (
      <div className="mt-2 flex items-center gap-1.5">
        <div
          role="radiogroup"
          aria-label="Choose a supplier"
          className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-1 [scrollbar-width:thin]"
        >
          {filtered.map((supplier) => {
            const active = supplier.id === selected?.id;
            return (
              <button
                key={supplier.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onSelect(supplier.id)}
                className={cn(
                  "inline-flex h-9 max-w-[14rem] shrink-0 items-center rounded-[2px] px-3 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#1D4B3B)] focus-visible:ring-offset-2",
                  active
                    ? "bg-[var(--pos-primary,#1D4B3B)] text-white"
                    : "border border-[var(--op-rule,rgba(18,26,22,0.14))] bg-white text-[var(--order-ink,#15231f)]",
                )}
              >
                <span className="truncate">{supplierName(supplier)}</span>
              </button>
            );
          })}
        </div>
        {canAddSupplier ? (
          <button
            type="button"
            onClick={onAddSupplier}
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-[2px] px-2.5 text-[13px] font-semibold text-[var(--pos-primary,#1D4B3B)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#1D4B3B)] focus-visible:ring-offset-2"
          >
            <Plus className="size-3.5" aria-hidden />
            Add supplier
          </button>
        ) : null}
      </div>
      )}
      {supplierQuery.trim() && filtered.length === 0 ? (
        <p className="mt-2 text-[13px] text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
          No supplier matches “{supplierQuery.trim()}”.
        </p>
      ) : null}

      {selected ? (
        <SupplierNext
          name={name}
          links={links}
          linkCount={linkCount}
          linkError={linkError}
          shelfReady={shelfReady}
          shelfEmpty={shelfEmpty}
          canLink={canLink}
          canOrder={canOrder}
          canAddSupplies={canAddSupplies}
          orderHref={orderHref}
          onRetry={() => setReloadToken((token) => token + 1)}
          onLink={() => setLinkOpen(true)}
          onAddSupplies={() => setSuppliesOpen(true)}
        />
      ) : null}

      {selected && canLink ? (
        <SupplierReceiveLinkModal
          open={linkOpen}
          onOpenChange={setLinkOpen}
          brandTheme={brandTheme}
          supplier={selected}
          linkedItemIds={linkedIds}
          onLinked={() => setReloadToken((token) => token + 1)}
        />
      ) : null}

      {selected && canAddSupplies ? (
        <NewSupplyDrawer
          open={suppliesOpen}
          onOpenChange={setSuppliesOpen}
          onPosted={() => setSuppliesOpen(false)}
          initialSupplier={selected}
          title="Add to stock"
          description={`What arrived from ${name}. It goes into stock when you add it.`}
        />
      ) : null}

    </section>
  );
}
