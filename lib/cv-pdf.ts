import type { MyReference, WorkProfile } from "@/lib/work-record-api";

/**
 * A plain one-column CV built from the staff work record (ADR 0063). The job at this shop and
 * its dates and shift count come from Kiosk; everything else is what the person wrote. jsPDF is
 * loaded on demand so it stays out of the main bundle.
 */

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 18;
const CONTENT_W = PAGE_W - MARGIN * 2;
const BOTTOM = PAGE_H - MARGIN - 2;

const INK: [number, number, number] = [22, 32, 43];
const MUTED: [number, number, number] = [100, 116, 139];
const LINE: [number, number, number] = [219, 227, 236];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2025-03-14" or "2025-03" → "Mar 2025"; anything else as typed. */
export function cvMonth(value: string | null | undefined): string {
  const v = (value ?? "").trim();
  const m = /^(\d{4})-(\d{2})/.exec(v);
  if (!m) return v;
  const month = Number(m[2]);
  return month >= 1 && month <= 12 ? `${MONTHS[month - 1]} ${m[1]}` : v;
}

/** 254722123456 → 0722 123 456. */
function localPhone(phone: string | null | undefined): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (/^254\d{9}$/.test(digits)) {
    const local = "0" + digits.slice(3);
    return `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`;
  }
  return (phone ?? "").trim();
}

function fileName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug || "cv"}-cv.pdf`;
}

export async function downloadCvPdf(profile: WorkProfile, references: MyReference[]): Promise<void> {
  const { doc, fileName: name } = await buildCvPdf(profile, references);
  doc.save(name);
}

/** Builds the CV without saving it (tests read it back). */
export async function buildCvPdf(profile: WorkProfile, references: MyReference[]) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const f = profile.facts;
  let y = MARGIN;

  const ensure = (h: number) => {
    if (y + h > BOTTOM) {
      doc.addPage();
      y = MARGIN;
    }
  };

  const paragraph = (text: string, size = 10, color = INK, style: "normal" | "bold" | "italic" = "normal") => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(text, CONTENT_W) as string[];
    const lh = size * 0.45;
    for (const line of lines) {
      ensure(lh);
      doc.text(line, MARGIN, y + lh * 0.8);
      y += lh;
    }
  };

  const heading = (text: string) => {
    ensure(22);
    y += 4;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.setCharSpace(1.2);
    doc.text(text.toUpperCase(), MARGIN, y + 3);
    doc.setCharSpace(0);
    y += 5;
    doc.setDrawColor(...LINE);
    doc.line(MARGIN, y, PAGE_W - MARGIN, y);
    y += 3;
  };

  const twoColumn = (left: string, right: string) => {
    ensure(6);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    const rightW = right ? Math.min(doc.getTextWidth(right), CONTENT_W * 0.45) : 0;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(...INK);
    const leftLines = doc.splitTextToSize(left, CONTENT_W - rightW - 4) as string[];
    doc.text(leftLines[0] ?? "", MARGIN, y + 4);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    const rightLines = doc.splitTextToSize(right, CONTENT_W * 0.45) as string[];
    doc.text(rightLines[0] ?? "", PAGE_W - MARGIN, y + 4, { align: "right" });
    y += 5.5;
    for (const extra of leftLines.slice(1)) {
      ensure(5);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10.5);
      doc.setTextColor(...INK);
      doc.text(extra, MARGIN, y + 4);
      y += 5;
    }
  };

  // ── Name and contact ───────────────────────────────────────────────────
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(...INK);
  for (const line of doc.splitTextToSize(f.name, CONTENT_W) as string[]) {
    doc.text(line, MARGIN, y + 7);
    y += 8.5;
  }
  y += 1.5;
  if (profile.headline) {
    paragraph(profile.headline, 11.5, MUTED);
  }
  const contact = [localPhone(f.phone), f.email?.trim() ?? ""].filter(Boolean).join("  ·  ");
  if (contact) {
    y += 1;
    paragraph(contact, 9.5, MUTED);
  }

  if (profile.summary) {
    heading("Profile");
    paragraph(profile.summary);
  }

  // ── Experience: this shop first, from Kiosk records ────────────────────
  heading("Experience");
  const role = [f.title, f.roleName].filter(Boolean)[0] ?? "Staff";
  const place = [f.shopName, f.branchName].filter(Boolean).join(", ");
  const dates = `${f.startDate ? cvMonth(f.startDate) : "—"} – ${f.stillWorking ? "Present" : "Ended"}`;
  twoColumn(place ? `${role}, ${place}` : role, dates);
  if (f.shiftsWorked > 0) {
    paragraph(`${f.shiftsWorked} shifts worked on the till.`, 9.5, MUTED);
  }
  for (const e of profile.experience) {
    y += 2;
    const title = [e.role, e.place].filter((s) => s && s.trim()).join(", ");
    const span = [cvMonth(e.from), cvMonth(e.to)].filter(Boolean).join(" – ");
    twoColumn(title, span);
    if (e.notes?.trim()) paragraph(e.notes.trim(), 9.5);
  }

  if (profile.skills.length > 0) {
    heading("Skills");
    paragraph(profile.skills.join("  ·  "));
  }

  if (profile.education.length > 0) {
    heading("Education");
    for (const e of profile.education) {
      twoColumn([e.course, e.school].filter((s) => s && s.trim()).join(", "), e.year?.trim() ?? "");
    }
  }

  const onCv = references.filter((r) => r.includeOnCv && r.status === "written" && r.referenceText);
  if (onCv.length > 0) {
    heading("References");
    for (const r of onCv) {
      paragraph(`“${r.referenceText!.trim()}”`, 10, INK, "italic");
      y += 1;
      const who = [r.refereeName, r.refereeTitle, f.shopName].filter(Boolean).join(", ");
      paragraph(`— ${who}`, 9.5, INK, "bold");
      if (r.shareContact) {
        const c = [localPhone(r.refereePhone), r.refereeEmail?.trim() ?? ""].filter(Boolean).join("  ·  ");
        if (c) paragraph(c, 9, MUTED);
      }
      y += 3;
    }
  }

  // ── Footer on every page ───────────────────────────────────────────────
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    const footer = f.shopName
      ? `Job, dates and shifts at ${f.shopName} are from the shop's Kiosk records.`
      : "Job and dates at the current shop are from Kiosk records.";
    const footerLines = (doc.splitTextToSize(footer, CONTENT_W) as string[]).slice(0, 2);
    footerLines.forEach((line, i) => doc.text(line, MARGIN, PAGE_H - 11 + i * 3.4));
  }

  return { doc, fileName: fileName(f.name) };
}
