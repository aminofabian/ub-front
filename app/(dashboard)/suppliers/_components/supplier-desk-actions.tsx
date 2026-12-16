"use client";

import Link from "next/link";

import { APP_ROUTES } from "@/lib/config";
import { cn } from "@/lib/utils";

import { HAIRLINE } from "./supplier-ui-tokens";

const cell = cn(
  "flex h-10 min-w-0 items-center justify-center border-r px-1.5 text-center text-[12px] font-semibold leading-tight tracking-[-0.02em]",
  HAIRLINE,
  "last:border-r-0",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--pos-primary,#1D4B3B)]",
);

export function SupplierDeskActions({
  canOrder,
  canGenerateOrder = false,
  canSupply,
  canCreate,
  supplierId,
  onGenerateOrder,
  onSupply,
  onCreate,
  className,
}: {
  canOrder: boolean;
  /** Supplier replenishment order generation (purchasing write, or a cashier when the owner enabled it). */
  canGenerateOrder?: boolean;
  canSupply: boolean;
  canCreate: boolean;
  /** When set, Order goods opens a purchase order for this supplier. */
  supplierId?: string | null;
  onGenerateOrder?: () => void;
  onSupply: () => void;
  onCreate: () => void;
  className?: string;
}) {
  const canGenerate = canGenerateOrder && Boolean(supplierId) && Boolean(onGenerateOrder);
  const actions = [
    canGenerate
      ? {
          key: "generate",
          label: "Generate order",
          onClick: () => onGenerateOrder?.(),
          filled: true,
        }
      : null,
    canOrder
      ? {
          key: "order",
          label: "Order goods",
          href: supplierId
            ? `${APP_ROUTES.orderNew}?sid=${encodeURIComponent(supplierId)}`
            : APP_ROUTES.order,
          filled: Boolean(supplierId) && !canGenerate,
        }
      : null,
    canSupply
      ? {
          key: "supply",
          label: "Record a delivery",
          onClick: onSupply,
          filled: false,
        }
      : null,
    canCreate
      ? {
          key: "supplier",
          label: "Add supplier",
          onClick: onCreate,
          filled: !supplierId,
        }
      : null,
  ].filter((action) => action != null);

  if (actions.length === 0) return null;

  return (
    <div
      className={cn("grid shrink-0 border-b bg-white", HAIRLINE, className)}
      style={{ gridTemplateColumns: `repeat(${actions.length}, minmax(0, 1fr))` }}
      role="group"
      aria-label="What you can do"
    >
      {actions.map((action) => {
        const tone = action.filled
          ? "bg-[var(--pos-primary,#1D4B3B)] text-white hover:bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_88%,black)]"
          : "bg-white text-[var(--pos-primary,#1D4B3B)] hover:bg-[color-mix(in_srgb,var(--pos-primary,#1D4B3B)_6%,white)]";
        if ("href" in action && action.href) {
          return (
            <Link key={action.key} href={action.href} className={cn(cell, tone)}>
              {action.label}
            </Link>
          );
        }
        return (
          <button
            key={action.key}
            type="button"
            className={cn(cell, tone)}
            onClick={action.onClick}
          >
            {action.label}
          </button>
        );
      })}
    </div>
  );
}
