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
  createRoute,
  updateRoute,
  type RouteDetailRecord,
  type RouteDirection,
} from "@/lib/transport-api";
import { cn } from "@/lib/utils";

const DIRECTIONS: readonly { value: RouteDirection; label: string }[] = [
  { value: "OUTBOUND", label: "Outbound" },
  { value: "INBOUND", label: "Inbound" },
  { value: "CIRCULAR", label: "Circular (ends where it starts)" },
];

/** Add a route, or rename one. Stages and fares are edited on the route itself. */
export function RouteFormDialog({
  open,
  route,
  branchId,
  onClose,
  onSaved,
}: {
  open: boolean;
  route: RouteDetailRecord | null;
  branchId: string;
  onClose: () => void;
  onSaved: (route: RouteDetailRecord) => void;
}) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [direction, setDirection] = useState<"" | RouteDirection>("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setName(route?.name ?? "");
    setCode(route?.code ?? "");
    setDirection(route?.direction ?? "");
    setNotes(route?.notes ?? "");
  }, [open, route]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: name.trim(),
        code: code.trim() || null,
        direction: direction || null,
        branchId: route?.branchId ?? branchId ?? null,
        notes: notes.trim() || null,
      };
      const saved = route ? await updateRoute(route.id, payload) : await createRoute(payload);
      onSaved(saved);
      onClose();
    } catch {
      setError("Could not save the route. A name is required.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{route ? `Edit ${route.name}` : "New route"}</DialogTitle>
          <DialogDescription>
            A route is a way a vehicle runs: its stages, in order, and what a passenger pays between them.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="mt-2 grid gap-2">
          <label className="block">
            <span className={dashboardLabelClass()}>Name</span>
            <input
              className={cn(dashboardInputClass(saving), "mt-1")}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="R46 Town"
              required
              disabled={saving}
            />
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block">
              <span className={dashboardLabelClass()}>Code</span>
              <input
                className={cn(dashboardInputClass(saving), "mt-1")}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="R46"
                disabled={saving}
              />
            </label>
            <label className="block">
              <span className={dashboardLabelClass()}>Direction</span>
              <select
                className={cn(dashboardSelectClass(saving), "mt-1")}
                value={direction}
                onChange={(e) => setDirection(e.target.value as "" | RouteDirection)}
                disabled={saving}
              >
                <option value="">Not said</option>
                {DIRECTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block">
            <span className={dashboardLabelClass()}>Notes</span>
            <input
              className={cn(dashboardInputClass(saving), "mt-1")}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Anything a dispatcher should know"
              disabled={saving}
            />
            <span className={cn("mt-1 block", dashboardHintClass())}>
              Direction and notes are wording only — they never price anything.
            </span>
          </label>

          {error ? <DashboardFeedback kind="error" text={error} /> : null}

          <div className="mt-1 flex items-center gap-2">
            <button
              type="submit"
              className="h-9 rounded-[2px] bg-[var(--pos-primary,#1D4B3B)] px-3 text-sm font-medium text-white disabled:opacity-60"
              disabled={saving}
            >
              {saving ? "Saving…" : route ? "Save route" : "Create route"}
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
