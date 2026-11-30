"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, Loader2, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cvMonth, downloadCvPdf } from "@/lib/cv-pdf";
import {
  fetchMyReferences,
  fetchRefereeCandidates,
  fetchWorkProfile,
  requestReference,
  saveWorkProfile,
  setReferenceOnCv,
  withdrawReference,
  type EducationItem,
  type ExperienceItem,
  type MyReference,
  type RefereeCandidate,
  type WorkProfile,
} from "@/lib/work-record-api";
import { cn } from "@/lib/utils";

const hair = "border-[color-mix(in_srgb,var(--order-ink,#15231f)_12%,transparent)]";
const ink = "text-[var(--order-ink,#15231f)]";
const mute = "text-[color-mix(in_srgb,var(--order-ink,#15231f)_52%,transparent)]";
const label = cn("text-[10px] font-semibold uppercase tracking-[0.12em]", mute);

const MAX_SKILLS = 20;
const MAX_SKILL_CHARS = 40;
const MAX_ROWS = 10;

function errorText(e: unknown, fallback: string): string {
  return e instanceof Error && e.message.trim() ? e.message : fallback;
}

/**
 * "CV" tab of My profile (ADR 0063): the job here as Kiosk recorded it, what the person adds,
 * references from an owner or admin, and a CV download. Private; nothing here is published.
 */
export function StaffCvSection() {
  const [profile, setProfile] = useState<WorkProfile | null>(null);
  const [references, setReferences] = useState<MyReference[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [headline, setHeadline] = useState("");
  const [summary, setSummary] = useState("");
  const [skillsText, setSkillsText] = useState("");
  const [experience, setExperience] = useState<ExperienceItem[]>([]);
  const [education, setEducation] = useState<EducationItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const fill = useCallback((p: WorkProfile) => {
    setProfile(p);
    setHeadline(p.headline ?? "");
    setSummary(p.summary ?? "");
    setSkillsText(p.skills.join(", "));
    setExperience(p.experience);
    setEducation(p.education);
  }, []);

  const loadReferences = useCallback(async () => {
    try {
      setReferences(await fetchMyReferences());
    } catch {
      setReferences([]);
    }
  }, []);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      fill(await fetchWorkProfile());
      await loadReferences();
    } catch (e) {
      setLoadError(errorText(e, "Could not load your work record."));
    }
  }, [fill, loadReferences]);

  useEffect(() => {
    void load();
  }, [load]);

  const skills = skillsText
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const onSave = async () => {
    if (saving) return;
    if (skills.length > MAX_SKILLS) {
      toast.error(`Keep it to ${MAX_SKILLS} skills`);
      return;
    }
    if (skills.some((s) => s.length > MAX_SKILL_CHARS)) {
      toast.error(`Keep each skill under ${MAX_SKILL_CHARS} characters`);
      return;
    }
    setSaving(true);
    try {
      fill(
        await saveWorkProfile({
          headline: headline.trim() || null,
          summary: summary.trim() || null,
          skills,
          experience,
          education,
        }),
      );
      toast.success("Saved");
    } catch {
      // The API client already showed the error.
    } finally {
      setSaving(false);
    }
  };

  const onDownload = async () => {
    if (!profile || downloading) return;
    setDownloading(true);
    try {
      // What is on screen, minus the empty rows the server would drop on save.
      await downloadCvPdf(
        {
          ...profile,
          headline: headline.trim() || null,
          summary: summary.trim() || null,
          skills,
          experience: experience.filter((e) => e.role.trim() || e.place.trim()),
          education: education.filter((e) => e.course.trim() || e.school.trim()),
        },
        references,
      );
    } catch (e) {
      toast.error(errorText(e, "Could not build the CV"));
    } finally {
      setDownloading(false);
    }
  };

  if (loadError) {
    return (
      <div className="space-y-3 py-6 text-center">
        <p className="text-sm text-destructive">{loadError}</p>
        <Button variant="outline" onClick={() => void load()}>
          Try again
        </Button>
      </div>
    );
  }
  if (!profile) {
    return (
      <div className={cn("flex items-center justify-center gap-2 py-10 text-sm", mute)}>
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Loading your work record…
      </div>
    );
  }

  const f = profile.facts;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className={cn("max-w-md text-[12px]", mute)}>
          Only you see this. Fill it in, then download your CV to send to employers.
        </p>
        <Button size="sm" className="h-8 gap-1.5 shadow-none" onClick={() => void onDownload()} disabled={downloading}>
          {downloading ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
          ) : (
            <Download className="size-3.5" aria-hidden />
          )}
          Download CV
        </Button>
      </div>

      <section className={cn("border p-3", hair)} aria-label="From Kiosk">
        <p className={cn("mb-2 flex items-center gap-1.5", label)}>
          <ShieldCheck className="size-3.5" aria-hidden />
          From the shop&apos;s records
        </p>
        <p className={cn("text-[14px] font-semibold", ink)}>
          {[f.title, f.roleName].filter(Boolean)[0] ?? "Staff"}
          {f.shopName ? `, ${[f.shopName, f.branchName].filter(Boolean).join(", ")}` : ""}
        </p>
        <p className={cn("mt-0.5 text-[12px]", mute)}>
          {f.startDate ? cvMonth(f.startDate) : "—"} – {f.stillWorking ? "Present" : "Ended"}
          {f.shiftsWorked > 0 ? ` · ${f.shiftsWorked} shifts worked` : ""}
        </p>
      </section>

      <section className="space-y-3" aria-label="About you">
        <div className="space-y-1.5">
          <Label htmlFor="cv-headline">Headline</Label>
          <Input
            id="cv-headline"
            maxLength={160}
            placeholder="Cashier with 2 years in a busy supermarket"
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cv-summary">About you</Label>
          <Textarea
            id="cv-summary"
            maxLength={2000}
            rows={4}
            placeholder="What you are good at and the work you want next."
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cv-skills">Skills</Label>
          <Input
            id="cv-skills"
            placeholder="M-Pesa, customer care, stock counts"
            value={skillsText}
            onChange={(e) => setSkillsText(e.target.value)}
          />
          <p className={cn("text-[11px]", mute)}>Separate with commas. Up to {MAX_SKILLS}.</p>
        </div>
      </section>

      <RowsEditor
        title="Other jobs"
        addLabel="Add a job"
        rows={experience}
        onChange={setExperience}
        blank={{ role: "", place: "", from: "", to: "", notes: "" }}
        fields={[
          { key: "role", label: "Job title", placeholder: "Shop attendant", max: 120 },
          { key: "place", label: "Where", placeholder: "Kamau Stores, Thika", max: 120 },
          { key: "from", label: "From", placeholder: "Jan 2023", max: 20 },
          { key: "to", label: "To", placeholder: "Jun 2024", max: 20 },
          { key: "notes", label: "What you did", placeholder: "Ran the till on weekends", max: 500, wide: true },
        ]}
      />

      <RowsEditor
        title="Education"
        addLabel="Add education"
        rows={education}
        onChange={setEducation}
        blank={{ course: "", school: "", year: "" }}
        fields={[
          { key: "course", label: "Course or certificate", placeholder: "KCSE", max: 160 },
          { key: "school", label: "School", placeholder: "Ruiru High School", max: 160 },
          { key: "year", label: "Year", placeholder: "2022", max: 20 },
        ]}
      />

      <div className="flex justify-end">
        <Button onClick={() => void onSave()} disabled={saving}>
          {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          Save
        </Button>
      </div>

      <ReferencesBlock references={references} onChanged={() => void loadReferences()} />
    </div>
  );
}

type FieldSpec<T> = {
  key: keyof T & string;
  label: string;
  placeholder: string;
  /** Matches the server's limit for this field. */
  max: number;
  wide?: boolean;
};

function RowsEditor<T extends Record<string, string | undefined>>({
  title,
  addLabel,
  rows,
  onChange,
  blank,
  fields,
}: {
  title: string;
  addLabel: string;
  rows: T[];
  onChange: (rows: T[]) => void;
  blank: T;
  fields: FieldSpec<T>[];
}) {
  const update = (i: number, key: keyof T, value: string) => {
    onChange(rows.map((r, idx) => (idx === i ? { ...r, [key]: value } : r)));
  };
  return (
    <section className="space-y-2" aria-label={title}>
      <p className={label}>{title}</p>
      {rows.map((row, i) => (
        <div key={i} className={cn("grid gap-2 border p-2 sm:grid-cols-2", hair)}>
          {fields.map((f) => (
            <Input
              key={f.key}
              aria-label={f.label}
              placeholder={f.placeholder}
              className={f.wide ? "sm:col-span-2" : undefined}
              maxLength={f.max}
              value={row[f.key] ?? ""}
              onChange={(e) => update(i, f.key, e.target.value)}
            />
          ))}
          <div className="sm:col-span-2 flex justify-end">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 gap-1 text-xs"
              onClick={() => onChange(rows.filter((_, idx) => idx !== i))}
            >
              <Trash2 className="size-3.5" aria-hidden />
              Remove
            </Button>
          </div>
        </div>
      ))}
      {rows.length < MAX_ROWS ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 gap-1 shadow-none"
          onClick={() => onChange([...rows, { ...blank }])}
        >
          <Plus className="size-3.5" aria-hidden />
          {addLabel}
        </Button>
      ) : null}
    </section>
  );
}

function ReferencesBlock({
  references,
  onChanged,
}: {
  references: MyReference[];
  onChanged: () => void;
}) {
  const [candidates, setCandidates] = useState<RefereeCandidate[] | null>(null);
  const [asking, setAsking] = useState(false);
  const [refereeId, setRefereeId] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const openAsk = async () => {
    setAsking(true);
    if (candidates === null) {
      try {
        const list = await fetchRefereeCandidates();
        setCandidates(list);
        if (list.length === 1) setRefereeId(list[0].userId);
      } catch {
        setCandidates([]);
      }
    }
  };

  const ask = async () => {
    if (!refereeId || busy) return;
    setBusy(true);
    try {
      await requestReference(refereeId, note);
      toast.success("Request sent");
      setAsking(false);
      setNote("");
      onChanged();
    } catch {
      // Shown by the API client.
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (r: MyReference, include: boolean) => {
    try {
      await setReferenceOnCv(r.id, include);
      onChanged();
    } catch {
      // Shown by the API client.
    }
  };

  const remove = async (r: MyReference) => {
    try {
      await withdrawReference(r.id);
      onChanged();
    } catch {
      // Shown by the API client.
    }
  };

  return (
    <section className={cn("space-y-3 border-t pt-4", hair)} aria-label="References">
      <div className="flex items-center justify-between gap-2">
        <p className={label}>References</p>
        {!asking ? (
          <Button size="sm" variant="outline" className="h-8 shadow-none" onClick={() => void openAsk()}>
            Ask for a reference
          </Button>
        ) : null}
      </div>

      {asking ? (
        <div className={cn("space-y-2 border p-3", hair)}>
          {candidates === null ? (
            <p className={cn("flex items-center gap-2 text-sm", mute)}>
              <Loader2 className="size-4 animate-spin" aria-hidden /> Loading…
            </p>
          ) : candidates.length === 0 ? (
            <p className={cn("text-sm", mute)}>There is no owner or admin you can ask at this shop.</p>
          ) : (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="ref-who">Who should write it?</Label>
                <select
                  id="ref-who"
                  className={cn("h-9 w-full border bg-white px-2 text-sm", hair)}
                  value={refereeId}
                  onChange={(e) => setRefereeId(e.target.value)}
                >
                  <option value="">Choose…</option>
                  {candidates.map((c) => (
                    <option key={c.userId} value={c.userId}>
                      {c.name ?? "Unnamed"}
                      {c.roleName ? ` (${c.roleName})` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ref-note">Note (optional)</Label>
                <Input
                  id="ref-note"
                  maxLength={500}
                  placeholder="I'm applying for a supervisor job"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
            </>
          )}
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => void ask()} disabled={!refereeId || busy}>
              {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
              Send request
            </Button>
          </div>
        </div>
      ) : null}

      {references.length === 0 && !asking ? (
        <p className={cn("text-[12px]", mute)}>
          Ask the owner or a manager to write a few lines about your work. You choose whether it
          goes on your CV.
        </p>
      ) : null}

      <ul className="space-y-2">
        {references.map((r) => (
          <li key={r.id} className={cn("border p-3", hair)}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className={cn("text-[13px] font-semibold", ink)}>
                {r.refereeName ?? "Referee"}
                {r.refereeTitle ? <span className={cn("font-normal", mute)}> · {r.refereeTitle}</span> : null}
              </p>
              <span className={cn("text-[11px]", mute)}>
                {r.status === "written" ? "Written" : r.status === "declined" ? "Declined" : "Waiting"}
              </span>
            </div>
            {r.status === "written" && r.referenceText ? (
              <>
                <p className={cn("mt-1.5 whitespace-pre-line text-[13px] italic", ink)}>“{r.referenceText}”</p>
                <label className="mt-2 flex items-center gap-2 text-[12px]">
                  <Switch checked={r.includeOnCv} onCheckedChange={(v) => void toggle(r, v)} />
                  Put it on my CV
                  {r.shareContact ? <span className={mute}> (with their contact)</span> : null}
                </label>
              </>
            ) : (
              <div className="mt-1 flex justify-end">
                <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => void remove(r)}>
                  {r.status === "declined" ? "Remove" : "Withdraw"}
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
