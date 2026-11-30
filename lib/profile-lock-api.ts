import { apiRequest } from "@/lib/api";

/**
 * "My profile" lock (ADR 0061): an SMS code to the staff member's approved phone opens the
 * profile and pay pages for this sign-in. A number staff enter for themselves waits for an
 * admin with users.update. Phones come back masked to the last four digits.
 */
export type ProfileLockStatus = {
  unlocked: boolean;
  unlockedUntil: string | null;
  hasPhone: boolean;
  phoneHint: string | null;
  pendingPhoneHint: string | null;
  pendingRequestedAt: string | null;
};

export type ProfileCodeSent = {
  phoneHint: string | null;
  expiresAt: string;
  channel: string | null;
  /** Only in development, when no SMS provider is set up. */
  devCode: string | null;
};

export type PhoneRequestResult = {
  status: "pending" | "applied" | "unchanged";
  phoneHint: string | null;
};

export type StaffPhoneRequestRecord = {
  id: string;
  userId: string;
  userName: string | null;
  userEmail: string | null;
  phone: string;
  currentPhone: string | null;
  requestedAt: string;
};

export function fetchProfileLockStatus(): Promise<ProfileLockStatus> {
  return apiRequest<ProfileLockStatus>("/api/v1/me/profile-lock", { toast: false });
}

export function sendProfileCode(): Promise<ProfileCodeSent> {
  return apiRequest<ProfileCodeSent>("/api/v1/me/profile-lock/send-code", {
    method: "POST",
    toast: false,
  });
}

export function unlockProfile(code: string): Promise<{ unlocked: boolean; unlockedUntil: string }> {
  return apiRequest("/api/v1/me/profile-lock/unlock", {
    method: "POST",
    body: { code },
    toast: false,
  });
}

export function requestOwnPhone(phone: string): Promise<PhoneRequestResult> {
  return apiRequest<PhoneRequestResult>("/api/v1/me/phone-request", {
    method: "POST",
    body: { phone },
    toast: false,
  });
}

export function listStaffPhoneRequests(): Promise<StaffPhoneRequestRecord[]> {
  return apiRequest<StaffPhoneRequestRecord[]>("/api/v1/staff-phone-requests", { toast: false });
}

export function approveStaffPhoneRequest(id: string): Promise<void> {
  return apiRequest<void>(`/api/v1/staff-phone-requests/${encodeURIComponent(id)}/approve`, {
    method: "POST",
  });
}

export function declineStaffPhoneRequest(id: string): Promise<void> {
  return apiRequest<void>(`/api/v1/staff-phone-requests/${encodeURIComponent(id)}/decline`, {
    method: "POST",
  });
}
