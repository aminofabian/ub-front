"use client";

import { useCallback, useEffect, useState } from "react";

import {
  DashboardFeedback,
  DashboardLoading,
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
  addVehicleDocument,
  fetchVehicleDocuments,
  replaceVehicleDocument,
  uploadVehicleDocumentFile,
  verifyVehicleDocument,
  type VehicleDocumentRecord,
  type VehicleRecord,
} from "@/lib/transport-api";
import { cn } from "@/lib/utils";

type DocumentType = VehicleDocumentRecord["docType"];

const DOC_TYPES: readonly { value: DocumentType; label: string }[] = [
  { value: "INSURANCE", label: "Insurance" },
  { value: "PSV", label: "PSV licence" },
  { value: "INSPECTION", label: "Inspection" },
  { value: "PERMIT", label: "Permit" },
  { value: "OTHER", label: "Other paper" },
];

const BADGE: Record<NonNullable<VehicleDocumentRecord["state"]>, string> = {
  EXPIRED: "border-destructive/40 text-destructive",
  EXPIRING: "border-[color-mix(in_srgb,var(--op-highlight,#A55237)_45%,transparent)] text-[var(--op-highlight,#A55237)]",
  VALID: "border-[color-mix(in_srgb,var(--op-ink,#121A16)_20%,transparent)]",
};

const STATE_LABEL: Record<NonNullable<VehicleDocumentRecord["state"]>, string> = {
  EXPIRED: "Expired",
  EXPIRING: "Expiring",
  VALID: "Valid",
};

/** One vehicle's papers: what is on file, what it says, and renewing one without losing the old. */
export function VehicleDocumentsDialog({
  vehicle,
  canManage,
  onClose,
}: {
  vehicle: VehicleRecord | null;
  canManage: boolean;
  onClose: () => void;
}) {
  const [documents, setDocuments] = useState<VehicleDocumentRecord[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [renewing, setRenewing] = useState<string | null>(null);
  const [renewExpiry, setRenewExpiry] = useState("");
  const [newType, setNewType] = useState<DocumentType>("INSURANCE");
  const [newNumber, setNewNumber] = useState("");
  const [newExpiry, setNewExpiry] = useState("");

  const vehicleId = vehicle?.id ?? null;

  const load = useCallback(async () => {
    if (!vehicleId) return;
    setFailed(false);
    try {
      setDocuments(await fetchVehicleDocuments(vehicleId));
    } catch {
      setFailed(true);
    }
  }, [vehicleId]);

  useEffect(() => {
    if (vehicleId) void load();
    else setDocuments(null);
  }, [vehicleId, load]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await load();
    } catch {
      setError("That did not save. Check the dates and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function attach(documentId: string, file: File | null) {
    if (!file) return;
    await run(() => uploadVehicleDocumentFile(documentId, file));
  }

  const disabled = !canManage || busy;

  return (
    <Dialog open={vehicle != null} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{vehicle ? `${vehicle.registration} — papers` : "Papers"}</DialogTitle>
          <DialogDescription>
            Insurance, PSV, inspection and permit. A paper that expires today is still valid today.
          </DialogDescription>
        </DialogHeader>

        {failed ? (
          <DashboardFeedback kind="error" text="Could not load this vehicle's papers." />
        ) : documents == null ? (
          <DashboardLoading label="Loading papers…" />
        ) : documents.length === 0 ? (
          <p className={cn("mt-2", dashboardHintClass())}>
            No papers on file yet. Add insurance first — without it the vehicle is not road-legal.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {documents.map((doc) => (
              <li key={doc.id} className="rounded-[2px] border p-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">
                    {DOC_TYPES.find((type) => type.value === doc.docType)?.label ?? doc.docType}
                  </span>
                  {doc.number ? <span className="text-sm opacity-70">{doc.number}</span> : null}
                  {doc.state ? (
                    <span className={cn("rounded-[2px] border px-1.5 py-0.5 text-[11px] font-medium", BADGE[doc.state])}>
                      {STATE_LABEL[doc.state]}
                    </span>
                  ) : null}
                  {doc.expiresOn ? (
                    <span className="text-[12px] opacity-70">expires {doc.expiresOn}</span>
                  ) : null}
                  <span className="ml-auto flex items-center gap-2 text-[12px]">
                    {doc.fileUrl ? (
                      <a className="underline underline-offset-2" href={doc.fileUrl} target="_blank" rel="noreferrer">
                        Open file
                      </a>
                    ) : null}
                    {canManage ? (
                      <>
                        <label className="cursor-pointer underline underline-offset-2">
                          {doc.fileUrl ? "Replace photo" : "Attach photo"}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            disabled={disabled}
                            onChange={(e) => void attach(doc.id, e.target.files?.[0] ?? null)}
                          />
                        </label>
                        <button
                          type="button"
                          className="underline underline-offset-2"
                          disabled={disabled}
                          onClick={() => {
                            setRenewing(renewing === doc.id ? null : doc.id);
                            setRenewExpiry(doc.expiresOn ?? "");
                          }}
                        >
                          Renew
                        </button>
                        <button
                          type="button"
                          className="underline underline-offset-2"
                          disabled={disabled}
                          onClick={() => void run(() => verifyVehicleDocument(doc.id))}
                        >
                          Mark checked
                        </button>
                      </>
                    ) : null}
                  </span>
                </div>

                {renewing === doc.id ? (
                  <div className="mt-2 flex flex-wrap items-end gap-2">
                    <label className="block">
                      <span className={dashboardLabelClass()}>New expiry</span>
                      <input
                        type="date"
                        className={cn(dashboardInputClass(disabled), "mt-1")}
                        value={renewExpiry}
                        onChange={(e) => setRenewExpiry(e.target.value)}
                        disabled={disabled}
                      />
                    </label>
                    <button
                      type="button"
                      className="h-9 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-3 text-sm font-medium text-white disabled:opacity-60"
                      disabled={disabled || !renewExpiry}
                      onClick={() =>
                        void run(async () => {
                          await replaceVehicleDocument(doc.id, {
                            docType: doc.docType,
                            number: doc.number,
                            expiresOn: renewExpiry,
                          });
                          setRenewing(null);
                        })
                      }
                    >
                      Save renewal
                    </button>
                    <span className={cn("text-[12px]", dashboardHintClass())}>
                      The old paper stays on file, marked replaced.
                    </span>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {canManage ? (
          <div className="mt-4 rounded-[2px] border p-2">
            <p className="text-sm font-medium">Add a paper</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              <select
                className={dashboardSelectClass(disabled)}
                value={newType}
                onChange={(e) => setNewType(e.target.value as DocumentType)}
                disabled={disabled}
              >
                {DOC_TYPES.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </select>
              <input
                className={dashboardInputClass(disabled)}
                placeholder="Number"
                value={newNumber}
                onChange={(e) => setNewNumber(e.target.value)}
                disabled={disabled}
              />
              <input
                type="date"
                className={dashboardInputClass(disabled)}
                value={newExpiry}
                onChange={(e) => setNewExpiry(e.target.value)}
                disabled={disabled}
              />
            </div>
            <button
              type="button"
              className="mt-2 h-9 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-3 text-sm font-medium text-white disabled:opacity-60"
              disabled={disabled || !newExpiry}
              onClick={() =>
                void run(async () => {
                  if (!vehicleId) return;
                  await addVehicleDocument(vehicleId, {
                    docType: newType,
                    number: newNumber.trim() || null,
                    expiresOn: newExpiry,
                  });
                  setNewNumber("");
                  setNewExpiry("");
                })
              }
            >
              Add paper
            </button>
          </div>
        ) : null}

        {error ? <div className="mt-2"><DashboardFeedback kind="error" text={error} /></div> : null}
      </DialogContent>
    </Dialog>
  );
}
