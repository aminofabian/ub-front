"use client";

import { useEffect, useState } from "react";

import {
  DashboardFeedback,
  dashboardHintClass,
  dashboardInputClass,
  dashboardLabelClass,
  dashboardSelectClass,
} from "@/components/dashboard-page-ui";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  createVehicle,
  createVehicleOwner,
  updateVehicle,
  TRANSPORT_CATEGORY_OPTIONS,
  type TransportCategory,
  type VehicleOwnerRecord,
  type VehicleRecord,
} from "@/lib/transport-api";
import { cn } from "@/lib/utils";

type Props = {
  open: boolean;
  vehicle: VehicleRecord | null;
  owners: VehicleOwnerRecord[];
  canManage: boolean;
  onClose: () => void;
  onSaved: (vehicle: VehicleRecord) => void;
  onOwnerCreated: (owner: VehicleOwnerRecord) => void;
};

const EMPTY = {
  registration: "",
  category: "MATATU" as TransportCategory,
  approvedCapacity: "14",
  make: "",
  model: "",
  modelYear: "",
  chassisNo: "",
  engineNo: "",
  fuelType: "",
  ownership: "OWNED" as VehicleRecord["ownership"],
  ownerId: "",
  odometerKm: "0",
};

/** Add a vehicle, or change one. A retired vehicle never opens here. */
export function VehicleFormDialog({
  open,
  vehicle,
  owners,
  canManage,
  onClose,
  onSaved,
  onOwnerCreated,
}: Props) {
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addingOwner, setAddingOwner] = useState(false);
  const [ownerName, setOwnerName] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [ownerBusy, setOwnerBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setAddingOwner(false);
    setForm(
      vehicle
        ? {
            registration: vehicle.registration,
            category: vehicle.category,
            approvedCapacity: String(vehicle.approvedCapacity),
            make: vehicle.make ?? "",
            model: vehicle.model ?? "",
            modelYear: vehicle.modelYear == null ? "" : String(vehicle.modelYear),
            chassisNo: vehicle.chassisNo ?? "",
            engineNo: vehicle.engineNo ?? "",
            fuelType: vehicle.fuelType ?? "",
            ownership: vehicle.ownership,
            ownerId: vehicle.ownerId ?? "",
            odometerKm: String(vehicle.odometerKm),
          }
        : EMPTY,
    );
  }, [open, vehicle]);

  function set<K extends keyof typeof EMPTY>(key: K, value: (typeof EMPTY)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function saveOwnerInline() {
    if (!ownerName.trim()) return;
    setOwnerBusy(true);
    setError(null);
    try {
      const created = await createVehicleOwner({ name: ownerName.trim(), phone: ownerPhone.trim() || null });
      onOwnerCreated(created);
      set("ownerId", created.id);
      setAddingOwner(false);
      setOwnerName("");
      setOwnerPhone("");
    } catch {
      setError("Could not save that owner. Check the number and try again.");
    } finally {
      setOwnerBusy(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!canManage) return;
    setSaving(true);
    setError(null);
    const payload = {
      registration: form.registration.trim(),
      category: form.category,
      approvedCapacity: Number(form.approvedCapacity || 0),
      make: form.make.trim() || null,
      model: form.model.trim() || null,
      modelYear: form.modelYear ? Number(form.modelYear) : null,
      chassisNo: form.chassisNo.trim() || null,
      engineNo: form.engineNo.trim() || null,
      fuelType: form.fuelType || null,
      ownership: form.ownership,
      ownerId: form.ownerId || null,
      odometerKm: Number(form.odometerKm || 0),
    };
    try {
      const saved = vehicle
        ? await updateVehicle(vehicle.id, { ...payload, version: vehicle.version })
        : await createVehicle(payload);
      onSaved(saved);
      onClose();
    } catch (err) {
      const status = (err as { status?: number }).status;
      setError(
        status === 409
          ? "That plate is already in the fleet, or this vehicle was changed elsewhere. Reload and try again."
          : "Could not save the vehicle. Check the plate and the capacity, then try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  const disabled = !canManage || saving;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{vehicle ? `Edit ${vehicle.registration}` : "Add a vehicle"}</DialogTitle>
          <DialogDescription>
            The plate and the approved capacity are the two facts everything else leans on.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className={dashboardLabelClass()}>Registration</span>
            <input
              className={cn(dashboardInputClass(disabled), "mt-1")}
              value={form.registration}
              onChange={(e) => set("registration", e.target.value)}
              placeholder="KDA 123A"
              required
              disabled={disabled}
            />
          </label>

          <label className="block">
            <span className={dashboardLabelClass()}>Approved capacity</span>
            <input
              type="number"
              min={1}
              max={100}
              className={cn(dashboardInputClass(disabled), "mt-1")}
              value={form.approvedCapacity}
              onChange={(e) => set("approvedCapacity", e.target.value)}
              required
              disabled={disabled}
            />
            <span className={cn("mt-1 block", dashboardHintClass())}>
              What the PSV licence allows — never what the seats look like.
            </span>
          </label>

          <label className="block">
            <span className={dashboardLabelClass()}>What it is</span>
            <select
              className={cn(dashboardSelectClass(disabled), "mt-1")}
              value={form.category}
              onChange={(e) => set("category", e.target.value as TransportCategory)}
              disabled={disabled}
            >
              {TRANSPORT_CATEGORY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className={dashboardLabelClass()}>Whose it is</span>
            <select
              className={cn(dashboardSelectClass(disabled), "mt-1")}
              value={form.ownerId}
              onChange={(e) => set("ownerId", e.target.value)}
              disabled={disabled}
            >
              <option value="">The business&apos;s own</option>
              {owners.map((owner) => (
                <option key={owner.id} value={owner.id}>
                  {owner.name}
                </option>
              ))}
            </select>
            <span className={cn("mt-1 block", dashboardHintClass())}>
              {form.ownership === "THIRD_PARTY"
                ? "A third-party vehicle needs its owner recorded."
                : "Leave blank when the business owns the vehicle."}
            </span>
          </label>

          <label className="block">
            <span className={dashboardLabelClass()}>Ownership</span>
            <select
              className={cn(dashboardSelectClass(disabled), "mt-1")}
              value={form.ownership}
              onChange={(e) => set("ownership", e.target.value as VehicleRecord["ownership"])}
              disabled={disabled}
            >
              <option value="OWNED">Owned</option>
              <option value="LEASED">Leased</option>
              <option value="THIRD_PARTY">Someone else&apos;s</option>
            </select>
          </label>

          <label className="block">
            <span className={dashboardLabelClass()}>Odometer (km)</span>
            <input
              type="number"
              min={0}
              className={cn(dashboardInputClass(disabled), "mt-1")}
              value={form.odometerKm}
              onChange={(e) => set("odometerKm", e.target.value)}
              disabled={disabled}
            />
            <span className={cn("mt-1 block", dashboardHintClass())}>
              It can go up, never down.
            </span>
          </label>

          <label className="block">
            <span className={dashboardLabelClass()}>Make</span>
            <input
              className={cn(dashboardInputClass(disabled), "mt-1")}
              value={form.make}
              onChange={(e) => set("make", e.target.value)}
              placeholder="Toyota"
              disabled={disabled}
            />
          </label>

          <label className="block">
            <span className={dashboardLabelClass()}>Model</span>
            <input
              className={cn(dashboardInputClass(disabled), "mt-1")}
              value={form.model}
              onChange={(e) => set("model", e.target.value)}
              placeholder="Hiace"
              disabled={disabled}
            />
          </label>

          <label className="block">
            <span className={dashboardLabelClass()}>Year</span>
            <input
              type="number"
              className={cn(dashboardInputClass(disabled), "mt-1")}
              value={form.modelYear}
              onChange={(e) => set("modelYear", e.target.value)}
              placeholder="2019"
              disabled={disabled}
            />
          </label>

          <label className="block">
            <span className={dashboardLabelClass()}>Fuel</span>
            <select
              className={cn(dashboardSelectClass(disabled), "mt-1")}
              value={form.fuelType}
              onChange={(e) => set("fuelType", e.target.value)}
              disabled={disabled}
            >
              <option value="">Not recorded</option>
              <option value="DIESEL">Diesel</option>
              <option value="PETROL">Petrol</option>
              <option value="HYBRID">Hybrid</option>
              <option value="ELECTRIC">Electric</option>
            </select>
          </label>

          {addingOwner ? (
            <div className="rounded-[2px] border p-2 sm:col-span-2">
              <p className="text-sm font-medium">New owner</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <input
                  className={dashboardInputClass(ownerBusy)}
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Name"
                  disabled={ownerBusy}
                />
                <input
                  className={dashboardInputClass(ownerBusy)}
                  value={ownerPhone}
                  onChange={(e) => setOwnerPhone(e.target.value)}
                  placeholder="Phone, 07…"
                  disabled={ownerBusy}
                />
              </div>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => void saveOwnerInline()}
                  className="h-8 rounded-[2px] border px-2 text-sm"
                  disabled={ownerBusy || !ownerName.trim()}
                >
                  {ownerBusy ? "Saving…" : "Add owner"}
                </button>
                <button
                  type="button"
                  onClick={() => setAddingOwner(false)}
                  className="h-8 rounded-[2px] px-2 text-sm"
                  disabled={ownerBusy}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAddingOwner(true)}
              className="justify-self-start text-sm font-medium underline underline-offset-2 sm:col-span-2"
              disabled={disabled}
            >
              Add an owner who is not on the list
            </button>
          )}

          {error ? <div className="sm:col-span-2"><DashboardFeedback kind="error" text={error} /></div> : null}

          <div className="flex items-center gap-2 sm:col-span-2">
            <button
              type="submit"
              className="h-9 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-3 text-sm font-medium text-white disabled:opacity-60"
              disabled={saving || !canManage}
            >
              {saving ? "Saving…" : vehicle ? "Save changes" : "Add vehicle"}
            </button>
            <button type="button" className="h-9 rounded-[2px] px-3 text-sm" onClick={onClose} disabled={saving}>
              Cancel
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
