"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookUser,
  CalendarDays,
  RefreshCw,
  Search,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";

import { useDashboard } from "@/components/dashboard-provider";
import { usePharmacyTill } from "@/components/pharmacy/pharmacy-till";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { fetchItemById, type ItemSummaryRecord } from "@/lib/api";
import { isClinicBusiness } from "@/lib/business-store-type";
import {
  fetchClinicAppointments,
  type ClinicAppointment,
} from "@/lib/clinic-api";
import { APP_ROUTES } from "@/lib/config";
import { hasPermission, Permission } from "@/lib/permissions";
import {
  createPatient,
  fetchOwings,
  fetchPatientHistory,
  fetchPatients,
  fetchRefillsDue,
  formatPatientNo,
  type Owing,
  type PatientMatch,
  type PharmacyPatient,
  type RefillDue,
} from "@/lib/pharmacy-api";
import { errorText, formatDate } from "@/components/pharmacy/pharmacy-ui";
import { cn } from "@/lib/utils";

type DeskTab = "people" | "refills" | "bookings";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  branchId: string;
  /** The till's own add-to-sale, so a refill lands in the same cart. */
  addLine: (item: ItemSummaryRecord, qty?: number, unitPrice?: string) => boolean;
};

type PersonDraft = {
  name: string;
  phone: string;
  dateOfBirth: string;
  allergies: string;
  notes: string;
  reminderConsent: boolean;
};

const EMPTY_DRAFT: PersonDraft = {
  name: "",
  phone: "",
  dateOfBirth: "",
  allergies: "",
  notes: "",
  reminderConsent: false,
};

const PEOPLE_PAGE_SIZE = 8;

function ageFromDateOfBirth(dob: string | null | undefined): number | null {
  if (!dob) return null;
  const date = new Date(dob);
  if (Number.isNaN(date.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - date.getFullYear();
  const month = today.getMonth() - date.getMonth();
  if (month < 0 || (month === 0 && today.getDate() < date.getDate())) age--;
  return age >= 0 && age < 130 ? age : null;
}

function toMatch(patient: PharmacyPatient): PatientMatch {
  return {
    id: patient.id,
    patientNo: patient.patientNo,
    name: patient.name,
    phone: patient.phone,
    ageYears: ageFromDateOfBirth(patient.dateOfBirth),
    allergies: patient.allergies,
  };
}

function personDetail(patient: PatientMatch): string {
  const bits = [
    formatPatientNo(patient.patientNo),
    patient.phone ?? "",
    patient.ageYears != null ? `${patient.ageYears} yrs` : "",
  ].filter((part) => part.trim().length > 0);
  return bits.join(" · ");
}

function todayBounds(): { from: string; to: string } {
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const to = new Date(from);
  to.setDate(to.getDate() + 1);
  return { from: from.toISOString(), to: to.toISOString() };
}

function clockTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit", hour12: false });
}

function isBeforeToday(iso: string): boolean {
  const date = new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(date.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return date.getTime() < today.getTime();
}

/**
 * The pharmacy counter book: the people a chemist dispenses to, what is due for a refill or a
 * balance, and the clinic appointments for today. It is the till's own small back office, so a
 * cashier never leaves the counter to find a patient or a refill.
 */
export function PharmacyDesk({ open, onOpenChange, branchId, addLine }: Props) {
  const router = useRouter();
  const { business, me } = useDashboard();
  const store = usePharmacyTill();

  const canReadRecords = hasPermission(me?.permissions, Permission.PharmacyRecordsRead);
  const canWritePatients =
    hasPermission(me?.permissions, Permission.PharmacyDispense) ||
    hasPermission(me?.permissions, Permission.PharmacyManage);
  const canBook =
    hasPermission(me?.permissions, Permission.ClinicReception) ||
    hasPermission(me?.permissions, Permission.ClinicConsult) ||
    hasPermission(me?.permissions, Permission.ClinicPerform) ||
    hasPermission(me?.permissions, Permission.ClinicManage);
  const clinic = isClinicBusiness(business);

  const [tab, setTab] = useState<DeskTab>("people");
  const [refreshKey, setRefreshKey] = useState(0);

  // People
  const [peopleQuery, setPeopleQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [patients, setPatients] = useState<PharmacyPatient[] | null>(null);
  const [peopleTotal, setPeopleTotal] = useState(0);
  const [peopleError, setPeopleError] = useState("");
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<PersonDraft>(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);

  // Refills and balances
  const [refills, setRefills] = useState<RefillDue[]>([]);
  const [owings, setOwings] = useState<Owing[]>([]);
  const [refillsLoading, setRefillsLoading] = useState(false);
  const [refillError, setRefillError] = useState("");
  const [refillBusy, setRefillBusy] = useState<string | null>(null);

  // Bookings
  const [appointments, setAppointments] = useState<ClinicAppointment[]>([]);
  const [bookingsLoading, setBookingsLoading] = useState(false);
  const [bookingError, setBookingError] = useState("");

  const branchRefills = useMemo(() => {
    const bid = branchId.trim();
    return bid ? refills.filter((row) => !row.branchId || row.branchId === bid) : refills;
  }, [refills, branchId]);
  const branchOwings = useMemo(() => {
    const bid = branchId.trim();
    return bid ? owings.filter((row) => !row.branchId || row.branchId === bid) : owings;
  }, [owings, branchId]);

  const tabs = useMemo(() => {
    const out: Array<{ id: DeskTab; label: string; count?: number }> = [];
    if (canReadRecords || canWritePatients) out.push({ id: "people", label: "People" });
    if (canReadRecords) {
      out.push({ id: "refills", label: "Refills", count: branchRefills.length + branchOwings.length });
    }
    if (clinic && canBook) {
      out.push({ id: "bookings", label: "Bookings", count: appointments.length });
    }
    return out;
  }, [canReadRecords, canWritePatients, clinic, canBook, branchRefills.length, branchOwings.length, appointments.length]);

  useEffect(() => {
    if (!open) return;
    if (tabs.length > 0 && !tabs.some((entry) => entry.id === tab)) {
      setTab(tabs[0]!.id);
    }
  }, [open, tabs, tab]);

  useEffect(() => {
    if (open) return;
    // A closed book starts fresh: no half-typed person, no stale search.
    setTab("people");
    setAdding(false);
    setDraft(EMPTY_DRAFT);
    setPeopleQuery("");
    setAppliedQuery("");
    setPeopleError("");
    setRefillError("");
    setBookingError("");
    setPatients(null);
    setPeopleTotal(0);
    setRefills([]);
    setOwings([]);
    setRefillsLoading(false);
    setAppointments([]);
    setBookingsLoading(false);
  }, [open]);

  useEffect(() => {
    if (!open || tab !== "people" || !canReadRecords) return;
    let alive = true;
    setPeopleError("");
    setPatients(null);
    fetchPatients({ q: appliedQuery, size: PEOPLE_PAGE_SIZE })
      .then((res) => {
        if (!alive) return;
        setPatients(res.patients);
        setPeopleTotal(res.total);
      })
      .catch((err) => {
        if (!alive) return;
        setPeopleError(errorText(err, "Could not load patients."));
        setPatients([]);
        setPeopleTotal(0);
      });
    return () => {
      alive = false;
    };
  }, [open, tab, canReadRecords, appliedQuery, refreshKey]);

  useEffect(() => {
    if (!open || tab !== "refills" || !canReadRecords) return;
    let alive = true;
    setRefillError("");
    setRefillsLoading(true);
    Promise.all([fetchRefillsDue(), fetchOwings()])
      .then(([due, owed]) => {
        if (!alive) return;
        setRefills(due);
        setOwings(owed);
      })
      .catch((err) => {
        if (!alive) return;
        setRefillError(errorText(err, "Could not load refills."));
        setRefills([]);
        setOwings([]);
      })
      .finally(() => {
        if (alive) setRefillsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, tab, canReadRecords, refreshKey]);

  useEffect(() => {
    if (!open || tab !== "bookings" || !clinic || !canBook || !branchId.trim()) return;
    let alive = true;
    setBookingError("");
    setBookingsLoading(true);
    const { from, to } = todayBounds();
    fetchClinicAppointments(branchId.trim(), from, to)
      .then((rows) => {
        if (alive) setAppointments(rows);
      })
      .catch((err) => {
        if (!alive) return;
        setBookingError(errorText(err, "Could not load today's bookings."));
        setAppointments([]);
      })
      .finally(() => {
        if (alive) setBookingsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, tab, clinic, canBook, branchId, refreshKey]);

  const attach = useCallback(
    (patient: PatientMatch) => {
      store.setPatient(patient);
      toast.success(`${patient.name} is on this sale.`);
      onOpenChange(false);
    },
    [onOpenChange, store],
  );

  const attachById = useCallback(
    async (patientId: string, fallback: { name?: string | null; phone?: string | null } = {}) => {
      try {
        const history = await fetchPatientHistory(patientId);
        attach(toMatch(history.patient));
      } catch {
        if (fallback.name?.trim()) {
          attach({
            id: patientId,
            name: fallback.name,
            phone: fallback.phone ?? null,
            allergies: null,
          });
          return;
        }
        toast.error("Could not open that patient profile. Try again.");
      }
    },
    [attach],
  );

  const addRefill = async (refill: RefillDue) => {
    const key = `refill-${refill.lineId}`;
    setRefillBusy(key);
    try {
      const item = await fetchItemById(refill.itemId, { branchId: branchId.trim() || null, toast: false });
      if (!addLine(item)) return;
      if (refill.patientId) {
        await attachById(refill.patientId, { name: refill.patientName, phone: refill.patientPhone });
      } else {
        toast.success(`${refill.itemName} added to the sale.`);
      }
      onOpenChange(false);
    } catch (err) {
      toast.error(errorText(err, "Could not add that medicine."));
    } finally {
      setRefillBusy(null);
    }
  };

  const addOwing = async (owing: Owing) => {
    const key = `owing-${owing.lineId}`;
    setRefillBusy(key);
    try {
      const item = await fetchItemById(owing.itemId, { branchId: branchId.trim() || null, toast: false });
      if (!addLine(item, Math.max(1, owing.quantityOutstanding))) return;
      if (owing.patientId) {
        await attachById(owing.patientId, { name: owing.patientName, phone: owing.patientPhone });
      } else {
        toast.success(`${owing.itemName} added to the sale.`);
      }
      onOpenChange(false);
    } catch (err) {
      toast.error(errorText(err, "Could not add that medicine."));
    } finally {
      setRefillBusy(null);
    }
  };

  const savePerson = async () => {
    const name = draft.name.trim();
    if (!name) {
      toast.error("A name is needed to add a person.");
      return;
    }
    setSaving(true);
    try {
      const saved = await createPatient({
        name,
        phone: draft.phone.trim() || null,
        dateOfBirth: draft.dateOfBirth || null,
        allergies: draft.allergies.trim() || null,
        notes: draft.notes.trim() || null,
        reminderConsent: draft.reminderConsent,
      });
      setDraft(EMPTY_DRAFT);
      setAdding(false);
      setRefreshKey((key) => key + 1);
      attach(toMatch(saved));
    } catch (err) {
      toast.error(errorText(err, "Could not add this person."));
    } finally {
      setSaving(false);
    }
  };

  const openClinicBook = () => {
    onOpenChange(false);
    router.push(`${APP_ROUTES.clinic}?tab=appointments`);
  };

  const openFormats = () => {
    onOpenChange(false);
    router.push(APP_ROUTES.businessFormats);
  };

  const hasPeople = canReadRecords || canWritePatients;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onOpenChange(false)}>
      <DialogContent side="center" className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader className="flex flex-row items-start gap-3 space-y-0 text-left">
          <span
            className="mt-1 flex size-8 shrink-0 items-center justify-center bg-[#1D4B3B] text-white"
            aria-hidden
          >
            <BookUser className="size-4" />
          </span>
          <div className="min-w-0 flex-1 space-y-1 pr-6">
            <DialogTitle>Counter book</DialogTitle>
            <DialogDescription className="text-[13px] leading-relaxed">
              People, refills and today&apos;s bookings at{" "}
              {business?.name?.trim() || "this counter"}. Anything you put on a sale goes into the
              cart you already have open.
            </DialogDescription>
          </div>
        </DialogHeader>

        {tabs.length > 1 ? (
          <div
            role="tablist"
            aria-label="Counter book sections"
            className="flex items-center gap-5 border-b border-[color-mix(in_srgb,var(--op-ink,#121a16)_10%,transparent)]"
          >
            {tabs.map((entry) => {
              const active = entry.id === tab;
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(entry.id)}
                  className={cn(
                    "-mb-px inline-flex h-10 items-center gap-1.5 border-b-2 text-[13.5px] transition-colors",
                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4B3B]",
                    active
                      ? "border-[#1D4B3B] font-semibold text-[#1D4B3B] dark:border-emerald-300 dark:text-emerald-300"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {entry.label}
                  {entry.count != null && entry.count > 0 ? (
                    <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                      {entry.count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : null}

        <div role="tabpanel" className="mt-3">
        {tab === "people" && hasPeople ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-end gap-2">
              {canReadRecords ? (
                <form
                  className="flex min-w-0 flex-1 items-end gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    setAppliedQuery(peopleQuery);
                  }}
                >
                  <label className="min-w-0 flex-1 space-y-1 text-sm">
                    <span className="font-medium">Find a person</span>
                    <Input
                      value={peopleQuery}
                      onChange={(event) => setPeopleQuery(event.target.value)}
                      placeholder="Name, phone or patient number"
                      maxLength={64}
                      autoComplete="off"
                    />
                  </label>
                  <Button type="submit" variant="outline" className="h-9 shrink-0 px-3">
                    <Search className="size-3.5" aria-hidden />
                    Search
                  </Button>
                </form>
              ) : null}
              {canWritePatients ? (
                <Button
                  type="button"
                  className="h-9 shrink-0"
                  onClick={() => {
                    setAdding((value) => !value);
                    setDraft(EMPTY_DRAFT);
                  }}
                >
                  <UserPlus className="size-3.5" aria-hidden />
                  Add a person
                </Button>
              ) : null}
            </div>

            {adding && canWritePatients ? (
              <form
                className="space-y-2 border border-[color-mix(in_srgb,var(--op-ink,#121a16)_10%,transparent)] bg-[color-mix(in_srgb,var(--op-surface,#FCFAF5)_70%,transparent)] p-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void savePerson();
                }}
              >
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Name</span>
                    <Input
                      value={draft.name}
                      onChange={(event) => setDraft((prev) => ({ ...prev, name: event.target.value }))}
                      placeholder="Full name"
                      maxLength={191}
                      autoComplete="off"
                      required
                    />
                  </label>
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Phone</span>
                    <Input
                      value={draft.phone}
                      onChange={(event) => setDraft((prev) => ({ ...prev, phone: event.target.value }))}
                      placeholder="07…"
                      maxLength={32}
                      inputMode="tel"
                      autoComplete="off"
                    />
                  </label>
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Allergies</span>
                    <Input
                      value={draft.allergies}
                      onChange={(event) => setDraft((prev) => ({ ...prev, allergies: event.target.value }))}
                      placeholder="Penicillin, sulfa…"
                      maxLength={500}
                      autoComplete="off"
                    />
                  </label>
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Date of birth</span>
                    <Input
                      type="date"
                      value={draft.dateOfBirth}
                      onChange={(event) => setDraft((prev) => ({ ...prev, dateOfBirth: event.target.value }))}
                    />
                  </label>
                </div>
                <label className="flex items-start gap-2 text-[12.5px] leading-snug text-muted-foreground">
                  <input
                    type="checkbox"
                    className="mt-0.5 accent-[#1D4B3B]"
                    checked={draft.reminderConsent}
                    onChange={(event) => setDraft((prev) => ({ ...prev, reminderConsent: event.target.checked }))}
                  />
                  They agreed to refill reminders on this number.
                </label>
                <p className="text-[11.5px] leading-snug text-muted-foreground">
                  This saves a patient profile and puts them on the sale. The phone number is how the
                  till finds them next time.
                </p>
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-9"
                    onClick={() => {
                      setAdding(false);
                      setDraft(EMPTY_DRAFT);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" className="h-9" disabled={saving}>
                    {saving ? "Adding…" : "Add and put on this sale"}
                  </Button>
                </div>
              </form>
            ) : null}

            {peopleError ? (
              <p role="alert" className="text-sm text-destructive">
                {peopleError}
              </p>
            ) : null}

            {canReadRecords ? (
              patients == null ? (
                <p className="py-6 text-center text-sm text-muted-foreground">Loading people…</p>
              ) : patients.length === 0 ? (
                peopleError ? null : (
                  <div className="border border-dashed border-[color-mix(in_srgb,var(--op-ink,#121a16)_14%,transparent)] px-4 py-8 text-center">
                    <Users className="mx-auto size-5 text-[#1D4B3B]/60 dark:text-emerald-300/70" aria-hidden />
                    <p className="mt-2 text-sm font-medium">
                      {appliedQuery ? "No one matches that search." : "No patient profiles yet."}
                    </p>
                    <p className="mt-1 text-[12.5px] text-muted-foreground">
                      {canWritePatients
                        ? "Add a person here and they are attached to the sale already in the cart."
                        : "Ask a pharmacist or the shop manager to add a profile."}
                    </p>
                  </div>
                )
              ) : (
                <ul className="divide-y divide-[color-mix(in_srgb,var(--op-ink,#121a16)_10%,transparent)]">
                  {patients.map((patient) => {
                    const match = toMatch(patient);
                    return (
                      <li key={patient.id} className="flex flex-wrap items-center gap-2 py-2.5">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13.5px] font-semibold">{patient.name}</p>
                          <p className="truncate text-[11.5px] text-muted-foreground">
                            {personDetail(match) || "No phone recorded"}
                          </p>
                          {patient.allergies?.trim() ? (
                            <p className="mt-0.5 text-[11.5px] font-semibold text-rose-700 dark:text-rose-300">
                              Allergy: {patient.allergies.trim()}
                            </p>
                          ) : null}
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          className="h-9 shrink-0 px-3 text-[12.5px]"
                          onClick={() => attach(match)}
                        >
                          Put on this sale
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )
            ) : (
              <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                You can add a person to this sale. Listing every patient needs records access.
              </p>
            )}
            {canReadRecords && patients != null && peopleTotal > PEOPLE_PAGE_SIZE ? (
              <p className="text-[11.5px] text-muted-foreground">
                Showing the first {PEOPLE_PAGE_SIZE} of {peopleTotal}. Search by name or phone to narrow it.
              </p>
            ) : null}
          </div>
        ) : null}

        {tab === "refills" && canReadRecords ? (
          <div className="space-y-4">
            {refillError ? (
              <p role="alert" className="text-sm text-destructive">
                {refillError}
              </p>
            ) : null}
            {refillsLoading && branchRefills.length === 0 && branchOwings.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Loading refills…</p>
            ) : branchRefills.length === 0 && branchOwings.length === 0 && !refillError ? (
              <div className="border border-dashed border-[color-mix(in_srgb,var(--op-ink,#121a16)_14%,transparent)] px-4 py-8 text-center">
                <RefreshCw className="mx-auto size-5 text-[#1D4B3B]/60 dark:text-emerald-300/70" aria-hidden />
                <p className="mt-2 text-sm font-medium">Nothing is due right now.</p>
                <p className="mt-1 text-[12.5px] text-muted-foreground">
                  Refills and balances appear here after a partial supply or a follow-up.
                </p>
              </div>
            ) : null}

            {branchRefills.length > 0 ? (
              <section className="space-y-1">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Refills due
                </h3>
                <ul className="divide-y divide-[color-mix(in_srgb,var(--op-ink,#121a16)_10%,transparent)]">
                  {branchRefills.map((refill) => (
                    <li key={refill.lineId} className="flex flex-wrap items-center gap-2 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-semibold">{refill.itemName}</p>
                        <p
                          className={cn(
                            "truncate text-[11.5px]",
                            isBeforeToday(refill.dueOn)
                              ? "font-semibold text-rose-700 dark:text-rose-300"
                              : "text-muted-foreground",
                          )}
                        >
                          {refill.patientName ?? "No patient linked"} ·{" "}
                          {isBeforeToday(refill.dueOn) ? "overdue from" : "due"} {formatDate(refill.dueOn)}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-9 shrink-0 px-3 text-[12.5px]"
                        disabled={refillBusy != null}
                        onClick={() => void addRefill(refill)}
                      >
                        {refillBusy === `refill-${refill.lineId}` ? "Adding…" : "Add to sale"}
                      </Button>
                      {refill.patientId ? (
                        <Button
                          type="button"
                          variant="ghost"
                          className="h-9 shrink-0 px-2 text-[12.5px]"
                          disabled={refillBusy != null}
                          onClick={() =>
                            void attachById(refill.patientId!, {
                              name: refill.patientName,
                              phone: refill.patientPhone,
                            })
                          }
                        >
                          Put patient on sale
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {branchOwings.length > 0 ? (
              <section className="space-y-1">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Balances owed
                </h3>
                <ul className="divide-y divide-[color-mix(in_srgb,var(--op-ink,#121a16)_10%,transparent)]">
                  {branchOwings.map((owing) => (
                    <li key={owing.lineId} className="flex flex-wrap items-center gap-2 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-semibold">{owing.itemName}</p>
                        <p className="truncate text-[11.5px] text-muted-foreground">
                          {owing.patientName ?? "No patient linked"} · {owing.quantityOutstanding} outstanding
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-9 shrink-0 px-3 text-[12.5px]"
                        disabled={refillBusy != null}
                        onClick={() => void addOwing(owing)}
                      >
                        {refillBusy === `owing-${owing.lineId}` ? "Adding…" : "Add to sale"}
                      </Button>
                      {owing.patientId ? (
                        <Button
                          type="button"
                          variant="ghost"
                          className="h-9 shrink-0 px-2 text-[12.5px]"
                          disabled={refillBusy != null}
                          onClick={() =>
                            void attachById(owing.patientId!, {
                              name: owing.patientName,
                              phone: owing.patientPhone,
                            })
                          }
                        >
                          Put patient on sale
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {!clinic ? (
              <p className="border-t border-[color-mix(in_srgb,var(--op-ink,#121a16)_10%,transparent)] pt-3 text-[11.5px] leading-relaxed text-muted-foreground">
                A chemist keeps refills and balances here. An appointment book needs the
                clinic format.{" "}
                <button
                  type="button"
                  onClick={openFormats}
                  className="font-medium text-[#1D4B3B] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4B3B] dark:text-emerald-300"
                >
                  Add the clinic format
                </button>{" "}
                to book consultations beside the counter.
              </p>
            ) : null}
          </div>
        ) : null}

        {tab === "bookings" && clinic && canBook ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12.5px] text-muted-foreground">
                {branchId.trim()
                  ? "Today's clinic appointments for this branch."
                  : "Pick a branch in the top bar to see today's bookings."}
              </p>
              <Button type="button" variant="outline" className="h-9 px-3" onClick={openClinicBook}>
                <CalendarDays className="size-3.5" aria-hidden />
                Book or open the clinic book
              </Button>
            </div>
            {!branchId.trim() ? null : bookingsLoading ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Loading bookings…</p>
            ) : bookingError ? (
              <p role="alert" className="text-sm text-destructive">
                {bookingError}
              </p>
            ) : appointments.length === 0 ? (
              <div className="border border-dashed border-[color-mix(in_srgb,var(--op-ink,#121a16)_14%,transparent)] px-4 py-8 text-center">
                <CalendarDays className="mx-auto size-5 text-[#1D4B3B]/60 dark:text-emerald-300/70" aria-hidden />
                <p className="mt-2 text-sm font-medium">Nobody is booked for today.</p>
                <p className="mt-1 text-[12.5px] text-muted-foreground">
                  Walk-ins do not need a booking; open a visit from the clinic.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[color-mix(in_srgb,var(--op-ink,#121a16)_10%,transparent)]">
                {appointments.map((appointment) => (
                  <li key={appointment.id} className="flex items-center gap-3 py-2.5">
                    <span className="w-14 shrink-0 font-mono text-[12px] tabular-nums text-muted-foreground">
                      {clockTime(appointment.start)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-semibold">{appointment.patientName}</p>
                      <p className="truncate text-[11.5px] text-muted-foreground">
                        {appointment.staffName ?? "Any clinician"}
                        {appointment.patientNo != null ? ` · ${formatPatientNo(appointment.patientNo)}` : ""}
                      </p>
                    </div>
                    {appointment.reminder ? (
                      <span className="shrink-0 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[#1D4B3B] dark:text-emerald-300">
                        Reminder
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
