import { apiRequest } from "@/lib/api";

/** Public pay page for a desktop licence (ADR 0073). The token in the link is the only key. */
export type PublicDesktopLicenceOrder = {
  businessName: string;
  planLabel: string;
  durationDays: number | null;
  amountKes: number;
  /** e.g. "A1B2-C3D4" */
  machineIdShort: string;
  /** AWAITING_PAYMENT | PAYING | ISSUED | EXPIRED */
  status: string;
  maskedPhone: string | null;
  linkExpiresAt: string;
};

export type PublicDesktopLicencePayResponse = { status: string; message: string };

const base = (token: string) => `/api/v1/public/desktop-license/${encodeURIComponent(token)}`;

export function fetchPublicDesktopLicenceOrder(token: string): Promise<PublicDesktopLicenceOrder> {
  return apiRequest<PublicDesktopLicenceOrder>(base(token), { requiresAuth: false, toast: false });
}

export function fetchPublicDesktopLicenceStatus(token: string): Promise<PublicDesktopLicenceOrder> {
  return apiRequest<PublicDesktopLicenceOrder>(`${base(token)}/status`, { requiresAuth: false, toast: false });
}

export function payPublicDesktopLicence(token: string, phone: string): Promise<PublicDesktopLicencePayResponse> {
  return apiRequest<PublicDesktopLicencePayResponse>(`${base(token)}/pay`, {
    method: "POST",
    body: { phone },
    requiresAuth: false,
    toast: false,
  });
}
