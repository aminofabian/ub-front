"use client";

import { useOptionalDashboard } from "@/components/dashboard-provider";
import { useFeatureFlags } from "@/components/providers/tenant-provider";
import { tillListenFromFlags } from "@/lib/till-listen-settings";
import { isPharmacyBusiness, isServiceBusiness } from "@/lib/business-store-type";
import { IS_DESKTOP } from "@/lib/runtime";
import { useEffect, useId, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Settings2, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useShiftsSwitch } from "@/components/setup/use-turn-off-shifts";
import { ShiftsSwitchRow } from "@/components/shifts/shifts-switch";
import { fetchUsers, patchBranch, updateBusiness, type UserRecord } from "@/lib/api";
import type { BranchReceiptSettings, ReceiptPaybill } from "@/lib/branch-receipt";
import { ReceiptSlipFields } from "@/components/cashier/receipt-slip-fields";
import { cashierTemplatesFor, type CashierTemplateId } from "@/lib/cashier-templates";
import { useCashierTemplate } from "@/hooks/use-cashier-template";
import {
  cashierDrawoutScopeFromAccess,
  cashierDrawoutUserIdsFromAccess,
  isTillCashierRole,
  type CashierDrawoutAccess,
  type CashierDrawoutScope,
} from "@/lib/pos-cashier-capabilities";
import { cn } from "@/lib/utils";

type CashierAdminCapabilitiesModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  brandTheme: CSSProperties;
  priceEditEnabled: boolean;
  createProductEnabled: boolean;
  weighedToggleEnabled: boolean;
  addPhotoEnabled: boolean;
  orderPadEnabled: boolean;
  supplierOrderGenerationEnabled: boolean;
  orderConfirmEnabled: boolean;
  drawoutEnabled: boolean;
  drawoutAccess?: CashierDrawoutAccess | null;
  catalogHybridEnabled: boolean;
  mpesaCodeEnabled: boolean;
  branchId?: string | null;
  branchReceipt?: BranchReceiptSettings | null;
  onSaved: () => Promise<void> | void;
};

/** Whether this shop sells services, so the floor till can be offered. Off on the desktop build. */
function useSellsServices(): boolean {
  const dashboard = useOptionalDashboard();
  return !IS_DESKTOP && isServiceBusiness(dashboard?.business ?? null);
}

function useIsPharmacy(): boolean {
  const dashboard = useOptionalDashboard();
  return isPharmacyBusiness(dashboard?.business ?? null);
}

function samePaybills(a: ReceiptPaybill[], b: ReceiptPaybill[]): boolean {
  const clean = (rows: ReceiptPaybill[]) =>
    rows
      .map((row) => ({ number: row.number.trim(), account: row.account.trim() }))
      .filter((row) => row.number || row.account);
  return JSON.stringify(clean(a)) === JSON.stringify(clean(b));
}

function sameIdSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const other = new Set(b.map((id) => id.toLowerCase()));
  return a.every((id) => other.has(id.toLowerCase()));
}

export function CashierAdminCapabilitiesModal({
  open,
  onOpenChange,
  brandTheme: _brandTheme,
  priceEditEnabled,
  createProductEnabled,
  weighedToggleEnabled,
  addPhotoEnabled,
  orderPadEnabled,
  supplierOrderGenerationEnabled,
  orderConfirmEnabled,
  drawoutEnabled,
  drawoutAccess = null,
  catalogHybridEnabled,
  mpesaCodeEnabled,
  branchId = null,
  branchReceipt = null,
  onSaved,
}: CashierAdminCapabilitiesModalProps) {
  const sellsServices = useSellsServices();
  const savedScope = cashierDrawoutScopeFromAccess(drawoutAccess);
  const savedUserIds = cashierDrawoutUserIdsFromAccess(drawoutAccess);
  const [priceEdit, setPriceEdit] = useState(priceEditEnabled);
  const [createProduct, setCreateProduct] = useState(createProductEnabled);
  const [weighedToggle, setWeighedToggle] = useState(weighedToggleEnabled);
  const [addPhoto, setAddPhoto] = useState(addPhotoEnabled);
  const [orderPad, setOrderPad] = useState(orderPadEnabled);
  const [supplierOrderGeneration, setSupplierOrderGeneration] = useState(
    supplierOrderGenerationEnabled,
  );
  const [orderConfirm, setOrderConfirm] = useState(orderConfirmEnabled);
  const [drawout, setDrawout] = useState(drawoutEnabled);
  const [drawoutScope, setDrawoutScope] = useState<CashierDrawoutScope>(savedScope);
  const [drawoutUserIds, setDrawoutUserIds] = useState<string[]>(savedUserIds);
  const [staff, setStaff] = useState<UserRecord[]>([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [catalogHybrid, setCatalogHybrid] = useState(catalogHybridEnabled);
  const [mpesaCode, setMpesaCode] = useState(mpesaCodeEnabled);
  const [receiptTemplate, setReceiptTemplate] = useState<"standard" | "slip">(
    branchReceipt?.template === "slip" ? "slip" : "standard",
  );
  const [tagline, setTagline] = useState(branchReceipt?.tagline ?? "");
  const [returnsNote, setReturnsNote] = useState(branchReceipt?.returnsNote ?? "");
  const [receiptPrefix, setReceiptPrefix] = useState(branchReceipt?.receiptPrefix ?? "");
  const [headerQr, setHeaderQr] = useState(branchReceipt?.headerQr ?? "");
  const [paybills, setPaybills] = useState<ReceiptPaybill[]>(
    branchReceipt?.paybills ?? [],
  );
  // Same flag as "On open cart tab" in Business configuration; off unless a shop turns it on.
  const pharmacy = useIsPharmacy();
  const listenOpenTabEnabled = tillListenFromFlags(useFeatureFlags()).openCart;
  const [listenOpenTab, setListenOpenTab] = useState(listenOpenTabEnabled);
  const [saving, setSaving] = useState(false);
  // Shifts save on their own tap (same switch as the shift count), not with the Save button.
  const shifts = useShiftsSwitch();
  const [shiftsError, setShiftsError] = useState("");
  const { preferred, setTemplate } = useCashierTemplate(branchId);
  // Phones get the same panel as a bottom sheet — a right-edge slide-over is a
  // desktop habit, and this drawer is opened from the till menu on a phone.
  const [phone, setPhone] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(max-width: 639px)").matches
      : false,
  );

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const sync = () => setPhone(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!open) return;
    setPriceEdit(priceEditEnabled);
    setCreateProduct(createProductEnabled);
    setWeighedToggle(weighedToggleEnabled);
    setAddPhoto(addPhotoEnabled);
    setOrderPad(orderPadEnabled);
    setSupplierOrderGeneration(supplierOrderGenerationEnabled);
    setOrderConfirm(orderConfirmEnabled);
    setDrawout(drawoutEnabled);
    setDrawoutScope(cashierDrawoutScopeFromAccess(drawoutAccess));
    setDrawoutUserIds(cashierDrawoutUserIdsFromAccess(drawoutAccess));
    setCatalogHybrid(catalogHybridEnabled);
    setMpesaCode(mpesaCodeEnabled);
    setListenOpenTab(listenOpenTabEnabled);
    setReceiptTemplate(branchReceipt?.template === "slip" ? "slip" : "standard");
    setTagline(branchReceipt?.tagline ?? "");
    setReturnsNote(branchReceipt?.returnsNote ?? "");
    setReceiptPrefix(branchReceipt?.receiptPrefix ?? "");
    setHeaderQr(branchReceipt?.headerQr ?? "");
    setPaybills(branchReceipt?.paybills ?? []);
  }, [
    open,
    priceEditEnabled,
    createProductEnabled,
    weighedToggleEnabled,
    addPhotoEnabled,
    orderPadEnabled,
    supplierOrderGenerationEnabled,
    orderConfirmEnabled,
    drawoutEnabled,
    drawoutAccess,
    catalogHybridEnabled,
    mpesaCodeEnabled,
    listenOpenTabEnabled,
    branchReceipt,
  ]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setStaffLoading(true);
    setStaffError(null);
    void fetchUsers({ status: "active" })
      .then((rows) => {
        if (cancelled) return;
        setStaff(rows);
      })
      .catch(() => {
        if (cancelled) return;
        setStaff([]);
        setStaffError("Could not load people. You can still allow all cashiers.");
      })
      .finally(() => {
        if (!cancelled) setStaffLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const selectableStaff = useMemo(() => {
    const selected = new Set(drawoutUserIds);
    const till = staff.filter((u) => isTillCashierRole(u.role?.key));
    const extra = staff.filter(
      (u) => !isTillCashierRole(u.role?.key) && selected.has(u.id),
    );
    const byName = (a: UserRecord, b: UserRecord) =>
      (a.name || a.email || "").localeCompare(b.name || b.email || "", undefined, {
        sensitivity: "base",
      });
    return [...till.sort(byName), ...extra.sort(byName)];
  }, [staff, drawoutUserIds]);

  const savedTemplate = branchReceipt?.template === "slip" ? "slip" : "standard";
  const receiptDirty =
    Boolean(branchId) &&
    (receiptTemplate !== savedTemplate ||
      tagline !== (branchReceipt?.tagline ?? "") ||
      returnsNote !== (branchReceipt?.returnsNote ?? "") ||
      receiptPrefix !== (branchReceipt?.receiptPrefix ?? "") ||
      headerQr !== (branchReceipt?.headerQr ?? "") ||
      !samePaybills(paybills, branchReceipt?.paybills ?? []));

  const dirty =
    priceEdit !== priceEditEnabled ||
    createProduct !== createProductEnabled ||
    weighedToggle !== weighedToggleEnabled ||
    addPhoto !== addPhotoEnabled ||
    orderPad !== orderPadEnabled ||
    supplierOrderGeneration !== supplierOrderGenerationEnabled ||
    orderConfirm !== orderConfirmEnabled ||
    drawout !== drawoutEnabled ||
    drawoutScope !== savedScope ||
    !sameIdSet(drawoutUserIds, savedUserIds) ||
    catalogHybrid !== catalogHybridEnabled ||
    mpesaCode !== mpesaCodeEnabled ||
    listenOpenTab !== listenOpenTabEnabled ||
    receiptDirty;

  const toggleDrawoutUser = (userId: string) => {
    setDrawoutUserIds((prev) => {
      const has = prev.some((id) => id.toLowerCase() === userId.toLowerCase());
      return has
        ? prev.filter((id) => id.toLowerCase() !== userId.toLowerCase())
        : [...prev, userId];
    });
  };

  const onSave = async () => {
    if (!dirty) {
      onOpenChange(false);
      return;
    }
    setSaving(true);
    try {
      const saves: Promise<unknown>[] = [
        updateBusiness({
        featureFlags: {
          posCashierPriceEdit: priceEdit,
          posCashierCreateProduct: createProduct,
          posCashierWeighedToggle: weighedToggle,
          posCashierAddPhoto: addPhoto,
          posCashierOrderPad: orderPad,
          posCashierOrderConfirm: orderConfirm,
          posCashierDrawout: drawout,
          posCashierDrawoutAccess: {
            scope: drawoutScope,
            userIds: drawoutUserIds,
          },
          posCatalogHybrid: catalogHybrid,
          posCashierMpesaCode: mpesaCode,
          // Only this one switch: the other "when to listen" choices stay as they are.
          ...(listenOpenTab !== listenOpenTabEnabled
            ? { tillListen: { openCart: listenOpenTab } }
            : {}),
        },
        inventory: {
          suppliers: {
            allowSupplierOrderGenerationForCashier: supplierOrderGeneration,
          },
        },
      }),
      ];
      if (branchId && receiptDirty) {
        saves.push(
          patchBranch(branchId, {
            receipt: {
              template: receiptTemplate,
              tagline: tagline.trim(),
              returnsNote: returnsNote.trim(),
              receiptPrefix: receiptPrefix.trim(),
              headerQr: headerQr.trim(),
              paybills: paybills
                .map((row) => ({
                  number: row.number.trim(),
                  account: row.account.trim(),
                }))
                .filter((row) => row.number || row.account)
                .slice(0, 4),
            },
          }),
        );
      }
      await Promise.all(saves);
      await onSaved();
      toast.success("Till settings updated");
      onOpenChange(false);
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Could not save cashier permissions",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        side={phone ? "bottom" : "right"}
        sheetDrag={phone}
        showCloseButton={!phone}
        overlayClassName="bg-black/45 backdrop-blur-[3px] dark:bg-black/55"
        className={cn(
          "gap-0 overflow-hidden p-0 [&>button]:rounded-none",
          "bg-[var(--op-surface)]",
          phone && "max-h-[min(92dvh,44rem)] rounded-t-[2px]",
        )}
      >
        <div
          className={cn(
            "shrink-0 border-b border-[var(--op-rule)] px-5 pb-4",
            phone ? "pt-1" : "pt-5 pr-12",
          )}
        >
          <div className="flex items-start gap-3">
          <DialogHeader className="min-w-0 flex-1 space-y-1 text-left">
            <DialogTitle
              className="flex items-center gap-2 text-[1.5rem] tracking-[-0.02em] text-[var(--op-ink)]"
              style={{
                fontFamily:
                  'var(--font-cormorant), Georgia, "Times New Roman", serif',
              }}
            >
              <Settings2
                className="size-4 text-[var(--op-accent)]"
                aria-hidden
              />
              Till settings
            </DialogTitle>
            <DialogDescription className="text-[12.5px] leading-relaxed">
              What cashiers may do on this shop, and how this register looks.
            </DialogDescription>
          </DialogHeader>
          {phone ? (
            <DialogClose asChild>
              <button
                type="button"
                className="flex size-9 shrink-0 items-center justify-center rounded-none text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 dark:hover:bg-white/10"
                aria-label="Close till settings"
              >
                <X className="size-4" aria-hidden />
              </button>
            </DialogClose>
          ) : null}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
          <SettingSection title="Selling">
            <SettingToggle
              title="Edit prices"
              description="Change the unit price on a cart line."
              checked={priceEdit}
              onCheckedChange={setPriceEdit}
            />
            <SettingToggle
              title="Add products"
              description="Create a simple item and add it to the cart."
              checked={createProduct}
              onCheckedChange={setCreateProduct}
            />
            <SettingToggle
              title="Sell by weight"
              description="Enter quantity in kilograms on a line."
              checked={weighedToggle}
              onCheckedChange={setWeighedToggle}
            />
            <SettingToggle
              title="Add photos"
              description="Owners and admins can fill missing shelf photos."
              checked={addPhoto}
              onCheckedChange={setAddPhoto}
            />
          </SettingSection>

          {shifts.canChange ? (
            <SettingSection
              title="Shifts"
              hint="Applies on every till as soon as you switch it."
            >
              <ShiftsSwitchRow
                tone="pos"
                className="px-3.5 py-2.5"
                on={!shifts.shiftsOff}
                saving={shifts.saving}
                error={shiftsError}
                confirmOn
                onChange={(next) => {
                  setShiftsError("");
                  shifts
                    .setShiftsOff(!next)
                    .then(() =>
                      toast.success(
                        next
                          ? "Shifts are on. Tills ask for an opening count."
                          : "Shifts are off. Tills now sell without opening one.",
                      ),
                    )
                    .catch((e: unknown) =>
                      setShiftsError(
                        e instanceof Error && e.message
                          ? e.message
                          : "Could not change shifts. Try again.",
                      ),
                    );
                }}
              />
            </SettingSection>
          ) : null}

          <SettingSection title="Cash">
            <SettingToggle
              title="Drawouts"
              description="Cashiers can pull cash from an open till. Larger amounts still need your approval."
              checked={drawout}
              onCheckedChange={setDrawout}
            />
            {drawout ? (
              <div className="px-3.5 py-3">
                <p className="text-[13px] font-medium leading-snug text-foreground">
                  Who
                </p>
                <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">
                  Owners, admins, and managers always can. Pick cashiers below,
                  or allow every cashier.
                </p>
                <ChoicePair className="mt-3" ariaLabel="Who may record drawouts">
                  <Choice
                    selected={drawoutScope === "all"}
                    title="All cashiers"
                    hint="Anyone on a till"
                    onSelect={() => setDrawoutScope("all")}
                  />
                  <Choice
                    selected={drawoutScope === "selected"}
                    title="Selected people"
                    hint="Only the names you tick"
                    onSelect={() => setDrawoutScope("selected")}
                  />
                </ChoicePair>
                {drawoutScope === "selected" ? (
                  <div className="mt-3">
                    {staffLoading ? (
                      <p className="text-[12px] text-muted-foreground">
                        Loading people…
                      </p>
                    ) : staffError ? (
                      <p className="text-[12px] text-muted-foreground">{staffError}</p>
                    ) : selectableStaff.length === 0 ? (
                      <p className="text-[12px] text-muted-foreground">
                        No cashiers to pick yet. Add a cashier user first.
                      </p>
                    ) : (
                      <ul className="max-h-56 overflow-y-auto rounded-none border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] dark:border-border/60">
                        {selectableStaff.map((user) => {
                          const checked = drawoutUserIds.some(
                            (id) => id.toLowerCase() === user.id.toLowerCase(),
                          );
                          const roleName =
                            user.role?.name?.trim() ||
                            user.role?.key?.replace(/_/g, " ") ||
                            "Staff";
                          return (
                            <li
                              key={user.id}
                              className="flex cursor-pointer items-center gap-3 border-b border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_8%,transparent)] px-3 py-2.5 last:border-b-0 dark:border-border/50"
                              onClick={(e) => {
                                if (
                                  (e.target as HTMLElement).closest(
                                    '[data-slot="switch"]',
                                  )
                                ) {
                                  return;
                                }
                                toggleDrawoutUser(user.id);
                              }}
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-[13px] font-medium text-foreground">
                                  {user.name?.trim() || user.email}
                                </p>
                                <p className="truncate text-[11.5px] text-muted-foreground">
                                  {roleName}
                                </p>
                              </div>
                              <Switch
                                checked={checked}
                                onCheckedChange={() => toggleDrawoutUser(user.id)}
                                aria-label={`Allow drawouts for ${user.name?.trim() || user.email}`}
                                className="data-checked:bg-[var(--pos-primary)]"
                              />
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    {drawoutScope === "selected" &&
                    !staffLoading &&
                    drawoutUserIds.length === 0 ? (
                      <p className="mt-2 text-[12px] text-muted-foreground">
                        No one selected — cashiers will not see Drawout until you
                        tick at least one name.
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </SettingSection>

          <SettingSection title="M-Pesa">
            <SettingToggle
              title="Transaction code"
              description="Type the code from the customer's message when they have already paid. Off waits for the prompt."
              checked={mpesaCode}
              onCheckedChange={setMpesaCode}
            />
            <SettingToggle
              title="Listen on open tabs"
              description="Start listening for a till payment as soon as the open tab has a total, before Checkout. Off waits for the pay drawer."
              checked={listenOpenTab}
              onCheckedChange={setListenOpenTab}
            />
          </SettingSection>

          <SettingSection title="Suppliers">
            <SettingToggle
              title="Order"
              description="Place a supplier order from the till."
              checked={orderPad}
              onCheckedChange={setOrderPad}
            />
            <SettingToggle
              title="Auto order"
              description="Let cashiers generate a supplier order from history and low stock — review, edit, download, share and print it. Sending stays with purchasing permission."
              checked={supplierOrderGeneration}
              onCheckedChange={setSupplierOrderGeneration}
            />
            <SettingToggle
              title="Confirm"
              description="Receive a supplier order from the till."
              checked={orderConfirm}
              onCheckedChange={setOrderConfirm}
            />
          </SettingSection>

          <SettingSection
            title="Receipt"
            hint="Name, address, phone, and email stay under Receipt details. Slip adds the lines from a shop till roll: QR, qty × price, tax, tagline, and paybills."
          >
            <div className="px-3.5 py-3">
              <p className="text-[13px] font-medium leading-snug text-foreground">
                Receipt layout
              </p>
              <ChoicePair className="mt-3" ariaLabel="Receipt layout">
                <Choice
                  selected={receiptTemplate === "standard"}
                  title="Standard"
                  hint="Columns, total, and a thank-you"
                  onSelect={() => setReceiptTemplate("standard")}
                />
                <Choice
                  selected={receiptTemplate === "slip"}
                  title="Slip"
                  hint="QR, qty × price, tax, paybills"
                  onSelect={() => setReceiptTemplate("slip")}
                />
              </ChoicePair>
              {receiptTemplate === "slip" ? (
                <div className="mt-3">
                  <ReceiptSlipFields
                    tagline={tagline}
                    returnsNote={returnsNote}
                    receiptPrefix={receiptPrefix}
                    headerQr={headerQr}
                    paybills={paybills}
                    disabled={!branchId || saving}
                    inputClassName="h-9 w-full rounded-none border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_14%,transparent)] bg-transparent px-2.5 text-[13px] outline-none"
                    textareaClassName="min-h-[3.5rem] w-full rounded-none border border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_14%,transparent)] bg-transparent px-2.5 py-2 text-[13px] outline-none"
                    onTagline={setTagline}
                    onReturnsNote={setReturnsNote}
                    onReceiptPrefix={setReceiptPrefix}
                    onHeaderQr={setHeaderQr}
                    onPaybills={setPaybills}
                  />
                </div>
              ) : null}
              {!branchId ? (
                <p className="mt-2 text-[12px] text-muted-foreground">
                  Select a branch on the till before saving a receipt layout.
                </p>
              ) : null}
            </div>
          </SettingSection>

          <SettingSection
            title="This register"
            hint="Layout applies on this till immediately. Catalog layout saves with the rest."
          >
            <div className="px-3.5 py-3">
              <p className="text-[13px] font-medium leading-snug text-foreground">
                Till layout
              </p>
              <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">
                {pharmacy
                  ? "Pharmacy cashier for the dispensary, patients and the counter book. Ledger for a spreadsheet till."
                  : "Shelf for picture tiles. Counter for sizes and flavours in three columns. Tables for a bar's open bills down the side. Ledger for a spreadsheet till."}
              </p>
              <ChoicePair
                className="mt-3 grid-cols-3"
                ariaLabel="This till cashier layout"
              >
                {cashierTemplatesFor(sellsServices).map((t) => (
                  <Choice
                    key={t.id}
                    selected={preferred === t.id}
                    title={pharmacy && t.id === "shelf" ? "Pharmacy cashier" : t.name}
                    hint={
                      pharmacy && t.id === "shelf"
                        ? "Dispensary, patients and the counter book"
                        : t.blurb
                    }
                    onSelect={() => void setTemplate(t.id as CashierTemplateId)}
                  />
                ))}
              </ChoicePair>
            </div>
            <div className="border-t border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_8%,transparent)] px-3.5 py-3">
              <p className="text-[13px] font-medium leading-snug text-foreground">
                Product shelf
              </p>
              <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">
                Grid for visual retail. Hybrid for scan-first, SKU-heavy catalogs.
              </p>
              <ChoicePair
                className="mt-3"
                ariaLabel="POS product shelf layout"
              >
                <Choice
                  selected={!catalogHybrid}
                  title="Grid"
                  hint="Picture tiles"
                  onSelect={() => setCatalogHybrid(false)}
                />
                <Choice
                  selected={catalogHybrid}
                  title="Hybrid"
                  hint="Scan · search list"
                  onSelect={() => setCatalogHybrid(true)}
                />
              </ChoicePair>
            </div>
          </SettingSection>
        </div>

        <DialogFooter className="shrink-0 flex-row items-center justify-end gap-2 border-t border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)] bg-[color-mix(in_srgb,var(--pos-paper,#f1ece3)_78%,white)] px-5 py-3 dark:bg-background">
          <Button
            type="button"
            variant="ghost"
            disabled={saving}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={saving || !dirty}
            onClick={() => void onSave()}
            className="min-w-[5.5rem] bg-[var(--pos-primary)] text-[var(--pos-primary-foreground,#fff)] hover:bg-[var(--pos-primary)]/90 disabled:opacity-40"
          >
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SettingSection({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section className="mb-6 last:mb-0">
      <h3 className="mb-2 text-[13px] font-semibold tracking-[-0.015em] text-[var(--pos-ink,#1c1915)] dark:text-foreground">
        {title}
      </h3>
      {hint ? (
        <p className="-mt-1 mb-2 text-[11.5px] leading-snug text-muted-foreground">
          {hint}
        </p>
      ) : null}
      <div
        className={cn(
          "overflow-hidden rounded-none border",
          "border-[color-mix(in_srgb,var(--pos-ink,#1c1915)_10%,transparent)]",
          "bg-[color-mix(in_srgb,var(--card)_86%,white)]",
          "dark:border-border/60 dark:bg-card",
        )}
      >
        <div className="divide-y divide-[color-mix(in_srgb,var(--pos-ink,#1c1915)_8%,transparent)] dark:divide-border/50">
          {children}
        </div>
      </div>
    </section>
  );
}

function SettingToggle({
  title,
  description,
  checked,
  onCheckedChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
}) {
  const id = useId();
  return (
    <div
      className="flex cursor-pointer items-start gap-3 px-3.5 py-3"
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('[data-slot="switch"]')) return;
        onCheckedChange(!checked);
      }}
    >
      <div className="min-w-0 flex-1">
        <p
          id={id}
          className="text-[13px] font-medium leading-snug tracking-[-0.012em] text-foreground"
        >
          {title}
        </p>
        <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">
          {description}
        </p>
      </div>
      <Switch
        checked={checked}
        onCheckedChange={onCheckedChange}
        aria-labelledby={id}
        className="mt-0.5 data-checked:bg-[var(--pos-primary)]"
      />
    </div>
  );
}

function ChoicePair({
  ariaLabel,
  className,
  children,
}: {
  ariaLabel: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn("grid grid-cols-2 gap-1.5", className)}
      role="radiogroup"
      aria-label={ariaLabel}
    >
      {children}
    </div>
  );
}

function Choice({
  selected,
  title,
  hint,
  onSelect,
}: {
  selected: boolean;
  title: string;
  hint: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        "rounded-none px-3 py-2.5 text-left transition-colors duration-150",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--pos-primary)_40%,transparent)]",
        selected
          ? "bg-[color-mix(in_srgb,var(--pos-primary)_12%,transparent)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--pos-primary)_38%,transparent)]"
          : "bg-[color-mix(in_srgb,var(--pos-ink,#1c1915)_4%,transparent)] ring-1 ring-inset ring-transparent hover:bg-[color-mix(in_srgb,var(--pos-ink,#1c1915)_7%,transparent)]",
      )}
    >
      <span className="block text-[13px] font-semibold tracking-[-0.015em] text-foreground">
        {title}
      </span>
      <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
        {hint}
      </span>
    </button>
  );
}
