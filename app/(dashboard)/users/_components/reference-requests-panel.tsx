"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, ScrollText } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cvMonth } from "@/lib/cv-pdf";
import {
  declineReference,
  fetchReferenceRequests,
  writeReference,
  type ReferenceRequest,
} from "@/lib/work-record-api";

const MIN_CHARS = 20;

/**
 * References staff asked this owner/admin for (ADR 0063). Write a few lines or decline; the
 * staff member then chooses whether it goes on their CV. Hidden when nothing was asked.
 */
export function ReferenceRequestsPanel() {
  const [rows, setRows] = useState<ReferenceRequest[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await fetchReferenceRequests());
    } catch {
      setRows([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (rows.length === 0) return null;

  return (
    <section
      id="reference-requests"
      aria-label="Reference requests"
      className="rounded-none border border-[color-mix(in_srgb,currentColor_14%,transparent)] px-3 py-2.5"
    >
      <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
        <ScrollText className="size-4" aria-hidden />
        Reference requests
      </h2>
      <ul className="divide-y divide-[color-mix(in_srgb,currentColor_10%,transparent)]">
        {rows.map((row) => (
          <li key={row.id} className="py-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{row.staffName}</p>
                <p className="text-xs text-muted-foreground">
                  {[
                    row.staffRoleName,
                    row.staffStartDate ? `since ${cvMonth(row.staffStartDate)}` : null,
                    row.staffShiftsWorked > 0 ? `${row.staffShiftsWorked} shifts` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {row.requestNote ? (
                  <p className="mt-0.5 text-xs italic text-muted-foreground">“{row.requestNote}”</p>
                ) : null}
              </div>
              {openId !== row.id ? (
                <Button
                  size="sm"
                  variant={row.status === "written" ? "outline" : "default"}
                  className="h-8 shadow-none"
                  onClick={() => setOpenId(row.id)}
                >
                  {row.status === "written" ? "Edit reference" : "Write reference"}
                </Button>
              ) : null}
            </div>
            {openId === row.id ? (
              <WriteForm
                row={row}
                onDone={() => {
                  setOpenId(null);
                  void load();
                }}
                onCancel={() => setOpenId(null)}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function WriteForm({
  row,
  onDone,
  onCancel,
}: {
  row: ReferenceRequest;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(row.referenceText ?? "");
  const [title, setTitle] = useState(row.refereeTitle ?? "");
  const [share, setShare] = useState(row.shareContact);
  const [busy, setBusy] = useState(false);
  const tooShort = text.trim().length < MIN_CHARS;

  const save = async () => {
    if (busy || tooShort) return;
    setBusy(true);
    try {
      await writeReference(row.id, {
        text: text.trim(),
        refereeTitle: title.trim() || null,
        shareContact: share,
      });
      toast.success(`Reference saved for ${row.staffName}`);
      onDone();
    } catch {
      // Shown by the API client.
    } finally {
      setBusy(false);
    }
  };

  const decline = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await declineReference(row.id);
      toast.success("Request declined");
      onDone();
    } catch {
      // Shown by the API client.
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2 space-y-2">
      <div className="space-y-1.5">
        <Label htmlFor={`ref-text-${row.id}`}>Your reference</Label>
        <Textarea
          id={`ref-text-${row.id}`}
          rows={4}
          maxLength={3000}
          placeholder={`How ${row.staffName} worked: reliability, honesty with cash, how they treat customers.`}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <p className="text-[11px] text-muted-foreground">
          {row.staffName} sees exactly what you write and decides whether to put it on their CV.
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`ref-title-${row.id}`}>Your title</Label>
        <Input
          id={`ref-title-${row.id}`}
          maxLength={120}
          placeholder="Owner"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <Switch checked={share} onCheckedChange={setShare} />
        Show my phone and email so employers can call me
      </label>
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        {row.status === "requested" ? (
          <Button size="sm" variant="outline" className="shadow-none" onClick={() => void decline()} disabled={busy}>
            Decline
          </Button>
        ) : null}
        <Button size="sm" className="shadow-none" onClick={() => void save()} disabled={busy || tooShort}>
          {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
          Save reference
        </Button>
      </div>
    </div>
  );
}
