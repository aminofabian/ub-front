"use client";

import type { ReactNode } from "react";

import { grainBowlFontVariables } from "@/components/storefront/templates/store/grain-bowl-fonts";
import styles from "@/components/storefront/templates/store/grain-bowl.module.css";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { isGrainBowlStoreTheme } from "@/lib/storefront-theme-detect";
import { cn } from "@/lib/utils";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: () => void;
  saveDisabled?: boolean;
  children: ReactNode;
};

/** Edit saved checkout delivery/contact fields above the checkout drawer stack. */
export function ShopCheckoutDeliveryEditModal({
  open,
  onOpenChange,
  onSave,
  saveDisabled = false,
  children,
}: Props) {
  const grain = isGrainBowlStoreTheme();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        side="right"
        className={cn(
          "z-[80] gap-0 overflow-hidden p-0 sm:max-w-md",
          grain && cn(styles.editorSheet, grainBowlFontVariables),
        )}
        overlayClassName="z-[79]"
      >
        <DialogHeader className={grain ? styles.signInHead : "border-b border-border/50 px-5 py-4"}>
          <DialogTitle className={grain ? styles.signInTitle : undefined}>
            {grain ? "Where it goes" : "Edit delivery details"}
          </DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-5 py-5">
          {children}
        </div>
        <DialogFooter
          className={
            grain
              ? "flex-col gap-2 bg-[var(--gb-butter)] px-4 py-3 sm:flex-row sm:items-center sm:justify-end"
              : "border-t border-border/50 px-4 py-3"
          }
        >
          {grain && saveDisabled ? (
            <p className="text-[12px] font-medium leading-snug text-[var(--gb-muted)] sm:mr-auto sm:max-w-[16rem]">
              Add a name, phone, delivery area, and street before this can save.
            </p>
          ) : null}
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={saveDisabled} onClick={onSave}>
            Save details
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
