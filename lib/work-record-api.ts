import { apiRequest } from "@/lib/api";

/**
 * Staff work record + CV data and references (ADR 0063). The "me" calls sit behind the profile
 * SMS lock; the reference-request calls are for owners/admins (users.update).
 */
export type WorkFacts = {
  name: string;
  email: string | null;
  phone: string | null;
  shopName: string | null;
  branchName: string | null;
  roleName: string | null;
  title: string | null;
  startDate: string | null;
  stillWorking: boolean;
  shiftsWorked: number;
};

export type ExperienceItem = {
  role: string;
  place: string;
  from: string;
  to: string;
  notes?: string;
};

export type EducationItem = {
  course: string;
  school: string;
  year: string;
};

export type WorkProfile = {
  facts: WorkFacts;
  headline: string | null;
  summary: string | null;
  skills: string[];
  experience: ExperienceItem[];
  education: EducationItem[];
  updatedAt: string | null;
};

export type WorkProfileUpdate = {
  headline: string | null;
  summary: string | null;
  skills: string[];
  experience: ExperienceItem[];
  education: EducationItem[];
};

export type RefereeCandidate = { userId: string; name: string | null; roleName: string | null };

export type ReferenceStatus = "requested" | "written" | "declined";

export type MyReference = {
  id: string;
  refereeUserId: string;
  refereeName: string | null;
  refereeTitle: string | null;
  status: ReferenceStatus;
  requestNote: string | null;
  referenceText: string | null;
  shareContact: boolean;
  refereePhone: string | null;
  refereeEmail: string | null;
  includeOnCv: boolean;
  requestedAt: string;
  respondedAt: string | null;
};

export type ReferenceRequest = {
  id: string;
  staffUserId: string;
  staffName: string;
  staffRoleName: string | null;
  staffStartDate: string | null;
  staffShiftsWorked: number;
  status: "requested" | "written";
  requestNote: string | null;
  referenceText: string | null;
  refereeTitle: string | null;
  shareContact: boolean;
  requestedAt: string;
  respondedAt: string | null;
};

export function fetchWorkProfile(): Promise<WorkProfile> {
  return apiRequest<WorkProfile>("/api/v1/me/work-profile", { toast: false });
}

export function saveWorkProfile(body: WorkProfileUpdate): Promise<WorkProfile> {
  return apiRequest<WorkProfile>("/api/v1/me/work-profile", { method: "PUT", body });
}

export function fetchMyReferences(): Promise<MyReference[]> {
  return apiRequest<MyReference[]>("/api/v1/me/references", { toast: false });
}

export function fetchRefereeCandidates(): Promise<RefereeCandidate[]> {
  return apiRequest<RefereeCandidate[]>("/api/v1/me/references/referees", { toast: false });
}

export function requestReference(refereeUserId: string, note: string): Promise<MyReference> {
  return apiRequest<MyReference>("/api/v1/me/references", {
    method: "POST",
    body: { refereeUserId, note: note.trim() || null },
  });
}

export function setReferenceOnCv(id: string, includeOnCv: boolean): Promise<MyReference> {
  return apiRequest<MyReference>(`/api/v1/me/references/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: { includeOnCv },
  });
}

export function withdrawReference(id: string): Promise<void> {
  return apiRequest<void>(`/api/v1/me/references/${encodeURIComponent(id)}/withdraw`, {
    method: "POST",
  });
}

export function fetchReferenceRequests(): Promise<ReferenceRequest[]> {
  return apiRequest<ReferenceRequest[]>("/api/v1/reference-requests", { toast: false });
}

export function writeReference(
  id: string,
  body: { text: string; refereeTitle: string | null; shareContact: boolean },
): Promise<ReferenceRequest> {
  return apiRequest<ReferenceRequest>(`/api/v1/reference-requests/${encodeURIComponent(id)}/write`, {
    method: "POST",
    body,
  });
}

export function declineReference(id: string): Promise<void> {
  return apiRequest<void>(`/api/v1/reference-requests/${encodeURIComponent(id)}/decline`, {
    method: "POST",
  });
}
