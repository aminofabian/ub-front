import {
  isClinicBusiness,
  isPharmacyBusiness,
} from "@/lib/business-store-type";

/** The two health formats that share the dispensary look across the back office and the till. */
export type CareTheme = "pharmacy" | "clinic";

type CareSource = Parameters<typeof isPharmacyBusiness>[0];

/**
 * A pharmacy wins when a shop is both a chemist and a clinic: the medicines shelf is the
 * stronger identity there. The clinic-only look keeps its own wording, not "front shop".
 */
export function careThemeFor(source: CareSource): CareTheme | null {
  if (isPharmacyBusiness(source)) return "pharmacy";
  if (isClinicBusiness(source)) return "clinic";
  return null;
}
