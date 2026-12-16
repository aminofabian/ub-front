"use client";

import { useState } from "react";

import { supplierCategoryLabel } from "@/lib/supplier-roster";
import { cn } from "@/lib/utils";

const PRESETS = [
  "Grocery",
  "Eggs",
  "Butchery",
  "Confectionery",
  "Airtime",
  "Bakery",
  "Drinks",
  "Household",
];

export function categoryChoices(
  existing: readonly string[],
  current: string | null | undefined,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (raw: string | null | undefined) => {
    const label = supplierCategoryLabel(raw);
    if (!label || label.length > 32) return;
    const key = label.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(label);
  };
  for (const preset of PRESETS) add(preset);
  for (const value of existing) add(value);
  add(current);
  return out;
}

const fieldClass =
  "h-9 w-full rounded-[2px] border border-[color-mix(in_srgb,var(--order-ink,#15231f)_14%,transparent)] bg-white px-2 text-[13px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pos-primary,#1D4B3B)]/30 disabled:opacity-50";

export function SupplierPlacementFields({
  supplierType,
  itemTypeId,
  categories,
  departments,
  disabled = false,
  onCategory,
  onDepartment,
}: {
  supplierType: string | null | undefined;
  itemTypeId: string | null | undefined;
  categories: readonly string[];
  departments: ReadonlyArray<{ id: string; label: string; active: boolean }>;
  disabled?: boolean;
  onCategory: (category: string) => void;
  onDepartment: (itemTypeId: string) => void;
}) {
  const choices = categoryChoices(categories, supplierType);
  const current = supplierCategoryLabel(supplierType) ?? "";
  const [other, setOther] = useState(
    current !== "" && !choices.some((choice) => choice.toLowerCase() === current.toLowerCase()),
  );
  const [otherDraft, setOtherDraft] = useState(current);
  const activeDepartments = departments.filter((department) => department.active);
  const departmentKnown = activeDepartments.some((department) => department.id === itemTypeId);

  return (
    <div className="mt-3 grid grid-cols-2 gap-2">
      <label className="flex min-w-0 flex-col gap-1">
        <span className="text-[12px] font-medium text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
          Category
        </span>
        <select
          className={fieldClass}
          value={other ? "__other" : current}
          disabled={disabled}
          aria-label="Supplier category"
          onChange={(event) => {
            const value = event.target.value;
            if (value === "__other") {
              setOther(true);
              setOtherDraft("");
              return;
            }
            setOther(false);
            onCategory(value);
          }}
        >
          <option value="">Not set</option>
          {choices.map((choice) => (
            <option key={choice} value={choice}>
              {choice}
            </option>
          ))}
          <option value="__other">Other…</option>
        </select>
        {other ? (
          <input
            className={cn(fieldClass, "mt-1")}
            value={otherDraft}
            disabled={disabled}
            maxLength={32}
            placeholder="Type a category"
            aria-label="Custom category"
            onChange={(event) => setOtherDraft(event.target.value)}
            onBlur={() => {
              const next = otherDraft.trim();
              if (next && next !== current) onCategory(next);
            }}
          />
        ) : null}
      </label>
      <label className="flex min-w-0 flex-col gap-1">
        <span className="text-[12px] font-medium text-[color-mix(in_srgb,var(--order-ink,#121A16)_62%,transparent)]">
          Department
        </span>
        <select
          className={fieldClass}
          value={itemTypeId ?? ""}
          disabled={disabled}
          aria-label="Supplier department"
          onChange={(event) => onDepartment(event.target.value)}
        >
          <option value="">All departments</option>
          {!departmentKnown && itemTypeId ? (
            <option value={itemTypeId}>This department</option>
          ) : null}
          {activeDepartments.map((department) => (
            <option key={department.id} value={department.id}>
              {department.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
