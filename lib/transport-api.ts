"use client";

import { apiRequest, apiUploadFile } from "@/lib/api";

/**
 * Client for the transport endpoints that exist today (milestone M1): how the business runs, and
 * what it still has to set up. Shapes mirror `docs/openapi/phase-1.yaml`.
 */

export type TransportCategory =
  | "MATATU"
  | "TUK_TUK"
  | "COACH"
  | "SCHOOL"
  | "TOUR"
  | "TAXI";

export type TransportTargetModel = "NONE" | "FIXED_DAILY" | "PERCENT";

export type TransportSettingsRecord = {
  /** Minutes after midnight, Nairobi, at which a service day starts (240 = 04:00). */
  dayStartsAtMinute: number;
  targetModel: TransportTargetModel;
  defaultCrewTarget: number | null;
  defaultCrewCommissionPercent: number | null;
  /** On by default: a declared collection is only money once a second person verifies it. */
  collectionsRequireVerification: boolean;
  blockDispatchOnExpiredDocument: boolean;
  /** How many days before a paper expires it starts showing as expiring. */
  documentWarningDays: number;
  defaultTransportCategory: TransportCategory | null;
};

/** A null field is left as it is; an empty category clears it. */
export type TransportSettingsPatch = Partial<{
  dayStartsAtMinute: number;
  targetModel: TransportTargetModel;
  defaultCrewTarget: number;
  defaultCrewCommissionPercent: number;
  collectionsRequireVerification: boolean;
  blockDispatchOnExpiredDocument: boolean;
  documentWarningDays: number;
  defaultTransportCategory: TransportCategory | "";
}>;

export type TransportSetupStep = {
  /** Stable: `fleet`, `routes`, `fares` or `crew`. */
  key: string;
  label: string;
  detail: string;
  done: boolean;
};

export type TransportSetupStatus = {
  ready: boolean;
  steps: TransportSetupStep[];
};

const SETTINGS = "/api/v1/transport/settings";
const SETUP_STATUS = "/api/v1/transport/setup-status";

export async function fetchTransportSettings(): Promise<TransportSettingsRecord> {
  return apiRequest<TransportSettingsRecord>(SETTINGS);
}

export async function saveTransportSettings(
  patch: TransportSettingsPatch,
): Promise<TransportSettingsRecord> {
  return apiRequest<TransportSettingsRecord>(SETTINGS, {
    method: "PATCH",
    body: patch,
  });
}

export async function fetchTransportSetupStatus(): Promise<TransportSetupStatus> {
  return apiRequest<TransportSetupStatus>(SETUP_STATUS);
}

/** The categories a business may pick, with the wording the screens use. */
export const TRANSPORT_CATEGORY_OPTIONS: readonly {
  value: TransportCategory;
  label: string;
}[] = [
  { value: "MATATU", label: "Matatu" },
  { value: "TUK_TUK", label: "Tuk-tuk" },
  { value: "COACH", label: "Coach / bus" },
  { value: "SCHOOL", label: "School transport" },
  { value: "TOUR", label: "Tours" },
  { value: "TAXI", label: "Taxi" },
];

// ---------------------------------------------------------------- fleet (M2)

export type VehicleRecord = {
  id: string;
  registration: string;
  category: TransportCategory;
  approvedCapacity: number;
  make: string | null;
  model: string | null;
  modelYear: number | null;
  chassisNo: string | null;
  engineNo: string | null;
  fuelType: string | null;
  ownership: "OWNED" | "LEASED" | "THIRD_PARTY";
  ownerId: string | null;
  ownerName: string | null;
  ownerPhone: string | null;
  revenueModel: "OWNER_OPERATOR" | "MANAGED";
  status: "AVAILABLE" | "ON_TRIP" | "MAINTENANCE" | "GROUNDED" | "RETIRED";
  odometerKm: number;
  active: boolean;
  /** Send back on update; a stale value is refused with 409. */
  version: number;
  createdAt: string;
};

export type VehiclePage = {
  items: VehicleRecord[];
  page: number;
  size: number;
  total: number;
  totalPages: number;
};

export type VehiclePayload = {
  registration: string;
  category?: TransportCategory;
  approvedCapacity: number;
  make?: string | null;
  model?: string | null;
  modelYear?: number | null;
  chassisNo?: string | null;
  engineNo?: string | null;
  fuelType?: string | null;
  ownership?: "OWNED" | "LEASED" | "THIRD_PARTY";
  ownerId?: string | null;
  odometerKm?: number;
};

export type VehicleOwnerRecord = {
  id: string;
  name: string;
  phone: string | null;
  customerId: string | null;
  payoutNotes: string | null;
  notes: string | null;
  active: boolean;
  vehicleCount: number;
};

export type VehicleOwnerPayload = {
  name: string;
  phone?: string | null;
  customerId?: string | null;
  payoutNotes?: string | null;
  notes?: string | null;
};

export type VehicleDocumentRecord = {
  id: string;
  vehicleId: string;
  docType: "INSURANCE" | "PSV" | "INSPECTION" | "PERMIT" | "OTHER";
  number: string | null;
  issuer: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
  fileUrl: string | null;
  active: boolean;
  /** EXPIRED, EXPIRING or VALID as of today in Nairobi; null when there is no expiry. */
  state: "EXPIRED" | "EXPIRING" | "VALID" | null;
};

export type VehicleDocumentPayload = {
  docType: VehicleDocumentRecord["docType"];
  number?: string | null;
  issuer?: string | null;
  issuedOn?: string | null;
  expiresOn?: string | null;
  notes?: string | null;
};

export type VehicleDocumentIssue = {
  docType: VehicleDocumentRecord["docType"];
  number: string | null;
  expiresOn: string | null;
  state: "EXPIRED" | "EXPIRING";
};

export type RoadWorthinessRecord = {
  vehicleId: string;
  registration: string;
  roadLegal: boolean;
  /** Gating papers on file; 0 means nothing has been recorded yet. */
  documentsOnFile: number;
  /** Whether this business's settings turn a lapsed paper into a refused dispatch (from M4). */
  blocking: boolean;
  issues: VehicleDocumentIssue[];
};

export type FleetImportRowError = { row: number; message: string };

export type FleetImportResult = {
  dryRun: boolean;
  total: number;
  created: number;
  updated: number;
  skipped: number;
  errors: FleetImportRowError[];
  warnings: string[];
};

export type VehicleListQuery = {
  q?: string;
  status?: VehicleRecord["status"];
  category?: TransportCategory;
  page?: number;
  size?: number;
};

export async function fetchVehicles(query: VehicleListQuery = {}): Promise<VehiclePage> {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.status) params.set("status", query.status);
  if (query.category) params.set("category", query.category);
  if (query.page != null) params.set("page", String(query.page));
  if (query.size != null) params.set("size", String(query.size));
  const suffix = params.toString();
  return apiRequest<VehiclePage>(`/api/v1/transport/vehicles${suffix ? `?${suffix}` : ""}`);
}

export async function createVehicle(payload: VehiclePayload): Promise<VehicleRecord> {
  return apiRequest<VehicleRecord>("/api/v1/transport/vehicles", { method: "POST", body: payload });
}

export async function updateVehicle(id: string, payload: VehiclePayload & { version: number }): Promise<VehicleRecord> {
  return apiRequest<VehicleRecord>(`/api/v1/transport/vehicles/${id}`, { method: "PUT", body: payload });
}

export async function changeVehicleStatus(
  id: string,
  status: "AVAILABLE" | "MAINTENANCE" | "GROUNDED",
  reason?: string,
): Promise<VehicleRecord> {
  return apiRequest<VehicleRecord>(`/api/v1/transport/vehicles/${id}/status`, {
    method: "POST",
    body: { status, reason },
  });
}

export async function retireVehicle(id: string, reason?: string): Promise<VehicleRecord> {
  return apiRequest<VehicleRecord>(`/api/v1/transport/vehicles/${id}/retire`, {
    method: "POST",
    body: { reason },
  });
}

export async function fetchVehicleOwners(): Promise<VehicleOwnerRecord[]> {
  return apiRequest<VehicleOwnerRecord[]>("/api/v1/transport/owners");
}

export async function createVehicleOwner(payload: VehicleOwnerPayload): Promise<VehicleOwnerRecord> {
  return apiRequest<VehicleOwnerRecord>("/api/v1/transport/owners", { method: "POST", body: payload });
}

export async function fetchVehicleDocuments(vehicleId: string): Promise<VehicleDocumentRecord[]> {
  return apiRequest<VehicleDocumentRecord[]>(`/api/v1/transport/vehicles/${vehicleId}/documents`);
}

export async function addVehicleDocument(
  vehicleId: string,
  payload: VehicleDocumentPayload,
): Promise<VehicleDocumentRecord> {
  return apiRequest<VehicleDocumentRecord>(`/api/v1/transport/vehicles/${vehicleId}/documents`, {
    method: "POST",
    body: payload,
  });
}

export async function replaceVehicleDocument(
  documentId: string,
  payload: VehicleDocumentPayload,
): Promise<VehicleDocumentRecord> {
  return apiRequest<VehicleDocumentRecord>(`/api/v1/transport/documents/${documentId}/replace`, {
    method: "POST",
    body: payload,
  });
}

export async function uploadVehicleDocumentFile(
  documentId: string,
  file: File,
): Promise<VehicleDocumentRecord> {
  return apiUploadFile<VehicleDocumentRecord>(`/api/v1/transport/documents/${documentId}/file`, file);
}

export async function verifyVehicleDocument(documentId: string): Promise<VehicleDocumentRecord> {
  return apiRequest<VehicleDocumentRecord>(`/api/v1/transport/documents/${documentId}/verify`, {
    method: "POST",
  });
}

export async function fetchExpiringDocuments(): Promise<VehicleDocumentRecord[]> {
  return apiRequest<VehicleDocumentRecord[]>("/api/v1/transport/documents/expiring");
}

export async function fetchRoadWorthiness(): Promise<RoadWorthinessRecord[]> {
  return apiRequest<RoadWorthinessRecord[]>("/api/v1/transport/vehicles/road-worthiness");
}

export async function importFleetCsv(file: File, dryRun: boolean): Promise<FleetImportResult> {
  return apiUploadFile<FleetImportResult>(
    `/api/v1/transport/vehicles/import?dryRun=${dryRun ? "true" : "false"}`,
    file,
  );
}
