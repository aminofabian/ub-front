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

// ---------------------------------------------------------------- routes (M3)

export type RouteDirection = "OUTBOUND" | "INBOUND" | "CIRCULAR";

export type StageRecord = {
  id: string;
  sequence: number;
  name: string;
  terminal: boolean;
};

export type FareRecord = {
  id: string;
  fromStageId: string;
  toStageId: string;
  amount: number;
  /** An optional fare class (SCHOOL, NIGHT); null is the ordinary fare. */
  category: string | null;
  validFrom: string;
  validTo: string | null;
};

export type RouteSummaryRecord = {
  id: string;
  name: string;
  code: string | null;
  direction: RouteDirection | null;
  branchId: string | null;
  active: boolean;
  stageCount: number;
  fareCount: number;
  createdAt: string;
};

export type RouteDetailRecord = {
  id: string;
  name: string;
  code: string | null;
  direction: RouteDirection | null;
  branchId: string | null;
  notes: string | null;
  active: boolean;
  stages: StageRecord[];
  fares: FareRecord[];
};

export type RouteMatrixRecord = {
  routeId: string;
  on: string;
  stages: StageRecord[];
  fares: FareRecord[];
};

export type FareLookupRecord = {
  routeId: string;
  fromStageId: string;
  fromStage: string;
  toStageId: string;
  toStage: string;
  amount: number;
  category: string | null;
  validFrom: string;
  validTo: string | null;
};

export type RouteImportResult = {
  dryRun: boolean;
  total: number;
  routesCreated: number;
  stagesCreated: number;
  faresCreated: number;
  skipped: number;
  errors: FleetImportRowError[];
  warnings: string[];
};

export type RoutePayload = {
  name: string;
  code?: string | null;
  direction?: RouteDirection | null;
  branchId?: string | null;
  notes?: string | null;
};

export type FarePayload = {
  fromStageId: string;
  toStageId: string;
  amount: number;
  category?: string | null;
  validFrom: string;
  validTo?: string | null;
  bothWays?: boolean;
};

export async function fetchRoutes(branchId?: string): Promise<RouteSummaryRecord[]> {
  const suffix = branchId ? `?branchId=${encodeURIComponent(branchId)}` : "";
  return apiRequest<RouteSummaryRecord[]>(`/api/v1/transport/routes${suffix}`);
}

export async function fetchRoute(id: string): Promise<RouteDetailRecord> {
  return apiRequest<RouteDetailRecord>(`/api/v1/transport/routes/${id}`);
}

export async function createRoute(payload: RoutePayload): Promise<RouteDetailRecord> {
  return apiRequest<RouteDetailRecord>("/api/v1/transport/routes", { method: "POST", body: payload });
}

export async function updateRoute(id: string, payload: RoutePayload): Promise<RouteDetailRecord> {
  return apiRequest<RouteDetailRecord>(`/api/v1/transport/routes/${id}`, { method: "PUT", body: payload });
}

export async function deactivateRoute(id: string): Promise<RouteDetailRecord> {
  return apiRequest<RouteDetailRecord>(`/api/v1/transport/routes/${id}/deactivate`, { method: "POST" });
}

export async function addRouteStage(
  routeId: string,
  name: string,
  terminal?: boolean,
): Promise<RouteDetailRecord> {
  return apiRequest<RouteDetailRecord>(`/api/v1/transport/routes/${routeId}/stages`, {
    method: "POST",
    body: { name, terminal },
  });
}

export async function updateRouteStage(
  routeId: string,
  stageId: string,
  name: string,
  terminal?: boolean,
): Promise<RouteDetailRecord> {
  return apiRequest<RouteDetailRecord>(`/api/v1/transport/routes/${routeId}/stages/${stageId}`, {
    method: "PUT",
    body: { name, terminal },
  });
}

export async function deleteRouteStage(routeId: string, stageId: string): Promise<RouteDetailRecord> {
  return apiRequest<RouteDetailRecord>(`/api/v1/transport/routes/${routeId}/stages/${stageId}`, {
    method: "DELETE",
  });
}

export async function reorderRouteStages(routeId: string, stageIds: string[]): Promise<RouteDetailRecord> {
  return apiRequest<RouteDetailRecord>(`/api/v1/transport/routes/${routeId}/stages/order`, {
    method: "PUT",
    body: { stageIds },
  });
}

export async function addFare(routeId: string, payload: FarePayload): Promise<RouteDetailRecord> {
  return apiRequest<RouteDetailRecord>(`/api/v1/transport/routes/${routeId}/fares`, {
    method: "POST",
    body: payload,
  });
}

export async function updateFare(
  routeId: string,
  fareId: string,
  payload: { amount?: number; validFrom?: string; validTo?: string | null; category?: string | null },
): Promise<RouteDetailRecord> {
  return apiRequest<RouteDetailRecord>(`/api/v1/transport/routes/${routeId}/fares/${fareId}`, {
    method: "PUT",
    body: payload,
  });
}

export async function deleteFare(routeId: string, fareId: string): Promise<RouteDetailRecord> {
  return apiRequest<RouteDetailRecord>(`/api/v1/transport/routes/${routeId}/fares/${fareId}`, {
    method: "DELETE",
  });
}

/** The rules in force on {@code on} (default today, Nairobi). */
export async function fetchRouteMatrix(routeId: string, on?: string): Promise<RouteMatrixRecord> {
  const suffix = on ? `?on=${encodeURIComponent(on)}` : "";
  return apiRequest<RouteMatrixRecord>(`/api/v1/transport/routes/${routeId}/matrix${suffix}`);
}

export async function lookupFare(
  routeId: string,
  fromStageId: string,
  toStageId: string,
  at?: string,
): Promise<FareLookupRecord> {
  const params = new URLSearchParams({ from: fromStageId, to: toStageId });
  if (at) params.set("at", at);
  return apiRequest<FareLookupRecord>(`/api/v1/transport/routes/${routeId}/fare?${params.toString()}`);
}

export async function importRoutesCsv(file: File, dryRun: boolean): Promise<RouteImportResult> {
  return apiUploadFile<RouteImportResult>(
    `/api/v1/transport/routes/import?dryRun=${dryRun ? "true" : "false"}`,
    file,
  );
}

// ---------------------------------------------------------------- trips (M4)

export type CrewRole = "DRIVER" | "CONDUCTOR" | "ATTENDANT" | "GUIDE";

export type TripStatus =
  | "PLANNED"
  | "ASSIGNED"
  | "INSPECTED"
  | "DEPARTED"
  | "COMPLETED"
  | "RECONCILED"
  | "CLOSED"
  | "ABORTED";

export type TripCrewRecord = {
  id: string;
  staffProfileId: string;
  name: string;
  role: CrewRole;
  startedAt: string;
  endedAt: string | null;
};

export type TripRecord = {
  id: string;
  routeId: string;
  routeName: string | null;
  vehicleId: string | null;
  registration: string | null;
  branchId: string | null;
  serviceDate: string;
  status: TripStatus;
  scheduledDeparture: string;
  scheduledArrival: string;
  actualDeparture: string | null;
  actualArrival: string | null;
  odometerOpenKm: number | null;
  odometerCloseKm: number | null;
  abortReason: string | null;
  notes: string | null;
  crew: TripCrewRecord[];
  version: number;
  /** An odometer sanity note, never a refusal. */
  warning: string | null;
};

export type TripBoardRecord = {
  date: string;
  vehicles: {
    id: string;
    registration: string;
    status: VehicleRecord["status"];
    capacity: number;
    odometerKm: number;
  }[];
  trips: TripRecord[];
  crew: { staffProfileId: string; name: string; title: string | null }[];
};

export type TripPayload = {
  routeId: string;
  vehicleId?: string | null;
  scheduledDeparture: string;
  scheduledArrival: string;
  clientTripId?: string | null;
  branchId?: string | null;
  notes?: string | null;
  crew?: { staffProfileId: string; role: CrewRole }[];
};

export async function fetchTripBoard(date?: string): Promise<TripBoardRecord> {
  const suffix = date ? `?date=${encodeURIComponent(date)}` : "";
  return apiRequest<TripBoardRecord>(`/api/v1/transport/trips/board${suffix}`);
}

export async function fetchTrips(query: { date?: string; status?: TripStatus; vehicleId?: string } = {}): Promise<TripRecord[]> {
  const params = new URLSearchParams();
  if (query.date) params.set("date", query.date);
  if (query.status) params.set("status", query.status);
  if (query.vehicleId) params.set("vehicleId", query.vehicleId);
  const suffix = params.toString();
  return apiRequest<TripRecord[]>(`/api/v1/transport/trips${suffix ? `?${suffix}` : ""}`);
}

export async function createTrip(payload: TripPayload): Promise<TripRecord> {
  return apiRequest<TripRecord>("/api/v1/transport/trips", { method: "POST", body: payload });
}

export async function assignTrip(
  tripId: string,
  version: number,
  vehicleId: string,
  crew: { staffProfileId: string; role: CrewRole }[],
): Promise<TripRecord> {
  return apiRequest<TripRecord>(`/api/v1/transport/trips/${tripId}/assign`, {
    method: "POST",
    body: { vehicleId, version, crew },
  });
}

export async function departTrip(tripId: string, version: number, odometerKm: number): Promise<TripRecord> {
  return apiRequest<TripRecord>(`/api/v1/transport/trips/${tripId}/depart`, {
    method: "POST",
    body: { odometerKm, version },
  });
}

export async function completeTrip(tripId: string, version: number, odometerKm: number): Promise<TripRecord> {
  return apiRequest<TripRecord>(`/api/v1/transport/trips/${tripId}/complete`, {
    method: "POST",
    body: { odometerKm, version },
  });
}

export async function abortTrip(tripId: string, version: number, reason: string): Promise<TripRecord> {
  return apiRequest<TripRecord>(`/api/v1/transport/trips/${tripId}/abort`, {
    method: "POST",
    body: { reason, version },
  });
}

export async function closeTrip(tripId: string, version: number): Promise<TripRecord> {
  return apiRequest<TripRecord>(`/api/v1/transport/trips/${tripId}/close`, {
    method: "POST",
    body: { version },
  });
}
