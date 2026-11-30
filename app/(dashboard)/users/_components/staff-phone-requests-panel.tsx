"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Smartphone } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  approveStaffPhoneRequest,
  declineStaffPhoneRequest,
  listStaffPhoneRequests,
  type StaffPhoneRequestRecord,
} from "@/lib/profile-lock-api";

/** 254722123456 → 0722 123 456, for the approver to read back to the staff member. */
function localPhone(phone: string | null): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (/^254\d{9}$/.test(digits)) {
    const local = "0" + digits.slice(3);
    return `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`;
  }
  return phone ?? "";
}

/**
 * Phone numbers staff entered for themselves, waiting for someone with users.update (ADR 0061).
 * An approved number is where that person's profile code is texted. Hidden when nothing waits.
 */
export function StaffPhoneRequestsPanel({
  currentUserId,
  onResolved,
}: {
  currentUserId: string | null;
  onResolved: () => void;
}) {
  const [rows, setRows] = useState<StaffPhoneRequestRecord[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await listStaffPhoneRequests());
    } catch {
      setRows([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (row: StaffPhoneRequestRecord, approve: boolean) => {
    if (busyId) return;
    setBusyId(row.id);
    try {
      if (approve) {
        await approveStaffPhoneRequest(row.id);
        toast.success(`${row.userName ?? "Their"} number is approved`);
      } else {
        await declineStaffPhoneRequest(row.id);
        toast.success("Number declined");
      }
      onResolved();
    } catch {
      // The API client already showed the error.
    } finally {
      setBusyId(null);
      void load();
    }
  };

  if (rows.length === 0) return null;

  return (
    <section
      id="phone-requests"
      aria-label="Phone numbers to approve"
      className="rounded-none border border-[color-mix(in_srgb,currentColor_14%,transparent)] px-3 py-2.5"
    >
      <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
        <Smartphone className="size-4" aria-hidden />
        Phone numbers to approve
      </h2>
      <p className="mb-2 text-xs text-muted-foreground">
        Staff profile codes are texted to the approved number. Check it is theirs before you
        approve.
      </p>
      <ul className="divide-y divide-[color-mix(in_srgb,currentColor_10%,transparent)]">
        {rows.map((row) => {
          const own = row.userId === currentUserId;
          return (
            <li key={row.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {row.userName?.trim() || row.userEmail || "Staff member"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {localPhone(row.phone)}
                  {row.currentPhone ? ` · replaces ${localPhone(row.currentPhone)}` : " · new"}
                </p>
              </div>
              {own ? (
                <span className="text-xs text-muted-foreground">
                  Someone else approves your number
                </span>
              ) : (
                <div className="flex gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 shadow-none"
                    disabled={busyId !== null}
                    onClick={() => void act(row, false)}
                  >
                    Decline
                  </Button>
                  <Button
                    size="sm"
                    className="h-8 shadow-none"
                    disabled={busyId !== null}
                    onClick={() => void act(row, true)}
                  >
                    {busyId === row.id ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden />
                    ) : null}
                    Approve
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
