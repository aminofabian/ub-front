"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, Truck } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createSupplier,
  createSupplierContact,
  type SupplierRecord,
} from "@/lib/api";
import { APP_ROUTES } from "@/lib/config";
import { cn } from "@/lib/utils";

/**
 * Add a supplier without leaving the buying flow: a name is enough, a phone
 * makes "Send + WhatsApp" work. Everything else lives on the Suppliers page.
 */
export function QuickAddSupplierDialog({
  open,
  onOpenChange,
  onCreated,
  initialName = "",
  layer = "default",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (supplier: SupplierRecord) => void;
  /** Prefill the name, e.g. with what was typed into a supplier search. */
  initialName?: string;
  /** "over-drawer" lifts it above full-screen FormDrawers (z-[250]). */
  layer?: "default" | "over-drawer";
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setName(initialName);
    } else {
      setName("");
      setPhone("");
      setBusy(false);
    }
  }, [open, initialName]);

  const submit = async () => {
    const trimmedName = name.trim();
    const trimmedPhone = phone.trim();
    if (!trimmedName) {
      toast.error("Enter the supplier’s name");
      return;
    }
    if (trimmedPhone && trimmedPhone.replace(/\D/g, "").length < 9) {
      toast.error("That phone number looks too short");
      return;
    }
    setBusy(true);
    try {
      const created = await createSupplier({
        name: trimmedName,
        status: "active",
        ...(trimmedPhone ? { payoutPhone: trimmedPhone } : {}),
      });
      if (trimmedPhone) {
        try {
          await createSupplierContact(created.id, {
            name: created.name,
            phone: trimmedPhone,
            primaryContact: true,
          });
        } catch {
          toast.message(
            `${created.name} was added, but the phone number was not saved. Add it on the Suppliers page.`,
          );
        }
      }
      toast.success(
        layer === "over-drawer"
          ? `${created.name} added.`
          : `${created.name} added. You can order from them now.`,
      );
      onCreated(created);
      onOpenChange(false);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not add the supplier",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent
        className={cn("sm:max-w-md", layer === "over-drawer" && "z-[300]")}
        overlayClassName={layer === "over-drawer" ? "z-[295]" : undefined}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Truck className="size-4 text-[var(--pos-primary,#1D4B3B)]" aria-hidden />
            Add a supplier
          </DialogTitle>
          <DialogDescription>
            A supplier is a person or company you buy stock from. A name is
            enough to start; add their phone to reach them on WhatsApp.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="quick-supplier-name">Supplier name</Label>
            <Input
              id="quick-supplier-name"
              autoFocus
              autoComplete="off"
              placeholder="e.g. Sunrise Fresh Produce"
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={busy}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="quick-supplier-phone">
              Phone <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Input
              id="quick-supplier-phone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              placeholder="07XX XXX XXX"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              disabled={busy}
            />
          </div>
          <DialogFooter className="items-center gap-2 sm:justify-between">
            {layer === "over-drawer" ? (
              <span />
            ) : (
              <Link
                href={`${APP_ROUTES.suppliers}?new=1`}
                className="text-[12px] font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
              >
                Add full details instead
              </Link>
            )}
            <Button type="submit" disabled={busy || !name.trim()}>
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              Add supplier
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
