/**
 * How a supplier reads in the directory. Stored names sometimes include a
 * phone or sit in all-lowercase; this only changes what the screen shows.
 */

const PHONE_RE = /(?:\+?254|0)[17]\d{8}/;

const GENERIC_TYPES = new Set([
  "",
  "vendor",
  "supplier",
  "distributor",
  "manufacturer",
  "wholesaler",
]);

function titleCaseToken(token: string): string {
  if (!token) return token;
  const lower = token.toLowerCase();
  if (token !== lower && token !== token.toUpperCase()) return token;
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function titleCasePhrase(value: string): string {
  return value.replace(/[A-Za-z][A-Za-z']*/g, (word) => titleCaseToken(word));
}

export function presentSupplierName(raw: string): {
  name: string;
  embeddedPhone: string | null;
} {
  const embeddedPhone = raw.match(PHONE_RE)?.[0] ?? null;
  const withoutPhone = embeddedPhone ? raw.replace(embeddedPhone, " ") : raw;
  const cleaned = withoutPhone
    .replace(/\s+/g, " ")
    .replace(/\s+\)/g, ")")
    .replace(/\(\s+/g, "(")
    .trim();
  return {
    name: titleCasePhrase(cleaned),
    embeddedPhone,
  };
}

/** A specific supplier type, or null when the field is still the generic default. */
export function supplierCategoryLabel(supplierType: string | null | undefined): string | null {
  const trimmed = supplierType?.trim() ?? "";
  if (GENERIC_TYPES.has(trimmed.toLowerCase())) return null;
  return titleCasePhrase(trimmed);
}
