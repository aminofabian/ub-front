"use client";

import { useState } from "react";

import {
  DashboardFeedback,
  dashboardHintClass,
  DashboardLoading,
} from "@/components/dashboard-page-ui";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { importFleetCsv, type FleetImportResult } from "@/lib/transport-api";
import { cn } from "@/lib/utils";

/**
 * The fleet CSV: preview first, then import the same file. The preview writes nothing, and the
 * import keeps the rows it can and reports the rest by row number.
 */
export function FleetImportDialog({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<FleetImportResult | null>(null);
  const [result, setResult] = useState<FleetImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setFile(null);
    setPreview(null);
    setResult(null);
    setError(null);
    setBusy(false);
  }

  async function run(dryRun: boolean) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const outcome = await importFleetCsv(file, dryRun);
      if (dryRun) {
        setPreview(outcome);
      } else {
        setResult(outcome);
        onImported();
      }
    } catch {
      setError("That file could not be read. Check it is a CSV with a 'registration' column.");
    } finally {
      setBusy(false);
    }
  }

  const counts = result ?? preview;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          reset();
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Import a fleet</DialogTitle>
          <DialogDescription>
            Columns: registration, capacity, make, model, year, category, ownership, owner, ownerPhone,
            odometer. A plate already in the fleet is updated, not duplicated.
          </DialogDescription>
        </DialogHeader>

        <input
          type="file"
          accept=".csv,text/csv"
          className="mt-2 block w-full text-sm"
          disabled={busy}
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setPreview(null);
            setResult(null);
            setError(null);
          }}
        />

        {busy ? <DashboardLoading label="Reading the file…" /> : null}

        {counts ? (
          <div className="mt-3 rounded-[2px] border p-2 text-sm">
            <p className="font-medium">
              {result ? "Imported" : "Preview"} — {counts.total} rows
            </p>
            <p className={dashboardHintClass()}>
              {counts.created} new · {counts.updated} updated · {counts.skipped} skipped
            </p>
            {counts.warnings.length > 0 ? (
              <ul className={cn("mt-2 list-disc pl-5", dashboardHintClass())}>
                {counts.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            ) : null}
            {counts.errors.length > 0 ? (
              <ul className="mt-2 list-disc pl-5 text-sm text-destructive">
                {counts.errors.slice(0, 20).map((rowError) => (
                  <li key={`${rowError.row}-${rowError.message}`}>
                    Row {rowError.row}: {rowError.message}
                  </li>
                ))}
                {counts.errors.length > 20 ? (
                  <li>…and {counts.errors.length - 20} more.</li>
                ) : null}
              </ul>
            ) : null}
          </div>
        ) : null}

        {error ? <div className="mt-2"><DashboardFeedback kind="error" text={error} /></div> : null}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="h-9 rounded-[2px] border px-3 text-sm disabled:opacity-60"
            disabled={!file || busy}
            onClick={() => void run(true)}
          >
            Preview
          </button>
          <button
            type="button"
            className="h-9 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-3 text-sm font-medium text-white disabled:opacity-60"
            disabled={!file || busy || preview == null || result != null || preview.created + preview.updated === 0}
            onClick={() => void run(false)}
          >
            {preview ? `Import ${preview.created + preview.updated} vehicles` : "Import"}
          </button>
          <button type="button" className="h-9 rounded-[2px] px-3 text-sm" onClick={onClose} disabled={busy}>
            Close
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
