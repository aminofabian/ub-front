/** `slip` is the thermal layout with a QR, qty × price rows, and paybills. */
export type ReceiptTemplateId = "standard" | "slip";

export type ReceiptPaybill = {
  number: string;
  account: string;
};

export type BranchReceiptSettings = {
  phone: string | null;
  email: string | null;
  website: string | null;
  tillNumber: string | null;
  footerNote: string | null;
  /** Spooler / CUPS / Windows printer name on the till PC (`lpstat -v` / Detect). */
  printerCupsName: string | null;
  /**
   * When enabled, cashiers get a WhatsApp action after sale to send a
   * presentable digital receipt to the customer.
   */
  whatsappReceiptEnabled: boolean;
  /**
   * When enabled, cash / M-Pesa checkout keeps the optional customer-name
   * field visible so the name can print on the receipt.
   */
  customerNameOnReceipt: boolean;
  template: ReceiptTemplateId;
  /** Centred slogan on the slip, e.g. "YOU ARE POWER. OUR PROFESSIONAL TOUCH". */
  tagline: string | null;
  /** Centred returns line on the slip. */
  returnsNote: string | null;
  /** Printed in front of the receipt number, e.g. "26-200-". */
  receiptPrefix: string | null;
  /** Text or URL encoded in the QR. Blank encodes the receipt number. */
  headerQr: string | null;
  paybills: ReceiptPaybill[];
};

export type BranchReceiptDraft = {
  phone: string;
  email: string;
  website: string;
  tillNumber: string;
  footerNote: string;
  printerCupsName: string;
  whatsappReceiptEnabled: boolean;
  customerNameOnReceipt: boolean;
  template: ReceiptTemplateId;
  tagline: string;
  returnsNote: string;
  receiptPrefix: string;
  headerQr: string;
  paybills: ReceiptPaybill[];
};

export const EMPTY_BRANCH_RECEIPT: BranchReceiptSettings = {
  phone: null,
  email: null,
  website: null,
  tillNumber: null,
  footerNote: null,
  printerCupsName: null,
  whatsappReceiptEnabled: false,
  customerNameOnReceipt: false,
  template: "standard",
  tagline: null,
  returnsNote: null,
  receiptPrefix: null,
  headerQr: null,
  paybills: [],
};

export function parseBranchReceipt(raw: unknown): BranchReceiptSettings {
  if (!raw || typeof raw !== "object") {
    return { ...EMPTY_BRANCH_RECEIPT };
  }
  const o = raw as Record<string, unknown>;
  const text = (v: unknown) => {
    if (typeof v !== "string") return null;
    const t = v.trim();
    return t.length > 0 ? t : null;
  };
  return {
    phone: text(o.phone),
    email: text(o.email),
    website: text(o.website),
    tillNumber: text(o.tillNumber),
    footerNote: text(o.footerNote),
    printerCupsName: text(o.printerCupsName),
    whatsappReceiptEnabled:
      o.whatsappReceiptEnabled === true ||
      o.whatsappReceiptEnabled === "true" ||
      o.whatsappReceiptEnabled === 1,
    customerNameOnReceipt:
      o.customerNameOnReceipt === true ||
      o.customerNameOnReceipt === "true" ||
      o.customerNameOnReceipt === 1,
    template: o.template === "slip" ? "slip" : "standard",
    tagline: text(o.tagline),
    returnsNote: text(o.returnsNote),
    receiptPrefix: text(o.receiptPrefix),
    headerQr: text(o.headerQr),
    paybills: parsePaybills(o.paybills),
  };
}

function parsePaybills(raw: unknown): ReceiptPaybill[] {
  if (!Array.isArray(raw)) return [];
  const out: ReceiptPaybill[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object" || out.length >= 4) continue;
    const o = row as Record<string, unknown>;
    const number = typeof o.number === "string" ? o.number.trim() : "";
    const account = typeof o.account === "string" ? o.account.trim() : "";
    if (!number && !account) continue;
    out.push({ number, account });
  }
  return out;
}

export function branchReceiptDraft(
  settings?: BranchReceiptSettings | null,
): BranchReceiptDraft {
  return {
    phone: settings?.phone ?? "",
    email: settings?.email ?? "",
    website: settings?.website ?? "",
    tillNumber: settings?.tillNumber ?? "",
    footerNote: settings?.footerNote ?? "",
    printerCupsName: settings?.printerCupsName ?? "",
    whatsappReceiptEnabled: Boolean(settings?.whatsappReceiptEnabled),
    customerNameOnReceipt: Boolean(settings?.customerNameOnReceipt),
    template: settings?.template === "slip" ? "slip" : "standard",
    tagline: settings?.tagline ?? "",
    returnsNote: settings?.returnsNote ?? "",
    receiptPrefix: settings?.receiptPrefix ?? "",
    headerQr: settings?.headerQr ?? "",
    paybills: (settings?.paybills ?? []).map((row) => ({
      number: row.number,
      account: row.account,
    })),
  };
}

export function branchReceiptPayload(
  draft: BranchReceiptDraft,
): BranchReceiptSettings {
  const trim = (s: string) => {
    const t = s.trim();
    return t.length > 0 ? t : null;
  };
  return {
    phone: trim(draft.phone),
    email: trim(draft.email),
    website: trim(draft.website),
    tillNumber: trim(draft.tillNumber),
    footerNote: trim(draft.footerNote),
    printerCupsName: trim(draft.printerCupsName),
    whatsappReceiptEnabled: Boolean(draft.whatsappReceiptEnabled),
    customerNameOnReceipt: Boolean(draft.customerNameOnReceipt),
    template: draft.template === "slip" ? "slip" : "standard",
    // Empty string clears a saved line. Null would leave the old value.
    tagline: draft.tagline.trim(),
    returnsNote: draft.returnsNote.trim(),
    receiptPrefix: draft.receiptPrefix.trim(),
    headerQr: draft.headerQr.trim(),
    paybills: draft.paybills
      .map((row) => ({
        number: row.number.trim(),
        account: row.account.trim(),
      }))
      .filter((row) => row.number.length > 0 || row.account.length > 0)
      .slice(0, 4),
  };
}

/** Fields the on-screen receipt needs from the branch's saved slip settings. */
export function receiptPrintOptions(settings?: BranchReceiptSettings | null) {
  return {
    template: settings?.template === "slip" ? ("slip" as const) : ("standard" as const),
    tagline: settings?.tagline ?? null,
    returnsNote: settings?.returnsNote ?? null,
    receiptPrefix: settings?.receiptPrefix ?? null,
    headerQr: settings?.headerQr ?? null,
    paybills: settings?.paybills ?? [],
  };
}

/** Prefer branch website; fall back to business storefront domain. */
export function resolveReceiptWebsite(
  branchWebsite: string | null | undefined,
  businessPrimaryDomain: string | null | undefined,
): string | null {
  const b = branchWebsite?.trim();
  if (b) return b;
  const d = businessPrimaryDomain?.trim();
  if (!d) return null;
  return d.startsWith("http") ? d : `https://${d}`;
}
