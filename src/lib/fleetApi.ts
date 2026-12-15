// Fleet data access: thin wrappers over the Express API.
// All rules (isolation, plate uniqueness, overlaps) are enforced
// server-side; these functions only carry the request and return
// the API's answer or its French error.

import { apiFetch } from "./api";
import {
  normalizePlate,
  type MaintenanceRecordFormValues,
  type VehicleFormValues,
} from "./fleet";
import type {
  AgencyAlert,
  AgencyBranch,
  AgencyCategory,
  AgencyVehicle,
  MaintenanceBlock,
  MaintenanceRecord,
  VehicleGallery,
  VehiclePhoto,
} from "./types";

export interface FleetResult {
  vehicles: AgencyVehicle[];
  branches: AgencyBranch[];
  categories: AgencyCategory[];
}

export function fetchFleet(): Promise<FleetResult> {
  return apiFetch<FleetResult>("/api/agences/vehicules");
}

export async function fetchAgencyAlerts(): Promise<AgencyAlert[]> {
  const data = await apiFetch<{ alerts: AgencyAlert[] }>(
    "/api/agences/alertes",
  );
  return data.alerts;
}

/**
 * Form strings -> API body. Empty optional fields become null.
 * keepPhoto omits photo_url entirely: the edit form only shows an
 * http(s) URL, so an uploaded/seeded primary photo must survive a
 * save where the URL field was left empty.
 */
function toVehicleBody(values: VehicleFormValues, keepPhoto = false) {
  return {
    brand: values.brand.trim(),
    model: values.model.trim(),
    year: Number(values.year),
    plate_number: normalizePlate(values.plate_number),
    branch_id: values.branch_id || null,
    category_id: values.category_id || null,
    transmission: values.transmission,
    fuel: values.fuel,
    seats: Number(values.seats),
    mileage_km: Number(values.mileage_km),
    ...(keepPhoto ? {} : { photo_url: values.photo_url.trim() || null }),
    daily_price: Number(values.daily_price),
    deposit: Number(values.deposit),
    status: values.status,
    published: values.published,
    insurance_expires_at: values.insurance_expires_at || null,
    technical_inspection_expires_at:
      values.technical_inspection_expires_at || null,
  };
}

export async function createVehicle(
  values: VehicleFormValues,
): Promise<AgencyVehicle> {
  const data = await apiFetch<{ vehicle: AgencyVehicle }>(
    "/api/agences/vehicules",
    { method: "POST", body: toVehicleBody(values) },
  );
  return data.vehicle;
}

export async function updateVehicle(
  vehicleId: string,
  values: VehicleFormValues,
  keepPhoto = false,
): Promise<AgencyVehicle> {
  const data = await apiFetch<{ vehicle: AgencyVehicle }>(
    `/api/agences/vehicules/${vehicleId}`,
    { method: "PATCH", body: toVehicleBody(values, keepPhoto) },
  );
  return data.vehicle;
}

export async function setVehiclePublished(
  vehicleId: string,
  published: boolean,
): Promise<AgencyVehicle> {
  const data = await apiFetch<{ vehicle: AgencyVehicle }>(
    `/api/agences/vehicules/${vehicleId}`,
    { method: "PATCH", body: { published } },
  );
  return data.vehicle;
}

export function deleteVehicle(vehicleId: string): Promise<unknown> {
  return apiFetch(`/api/agences/vehicules/${vehicleId}`, {
    method: "DELETE",
  });
}

export async function updateVehicleDocuments(
  vehicleId: string,
  insuranceExpiresAt: string,
  technicalInspectionExpiresAt: string,
): Promise<AgencyVehicle> {
  const data = await apiFetch<{ vehicle: AgencyVehicle }>(
    `/api/agences/vehicules/${vehicleId}/documents`,
    {
      method: "PUT",
      body: {
        insurance_expires_at: insuranceExpiresAt || null,
        technical_inspection_expires_at:
          technicalInspectionExpiresAt || null,
      },
    },
  );
  return data.vehicle;
}

export async function createMaintenance(
  vehicleId: string,
  input: { startsAt: string; endsAt: string; reason: string; cost: string },
): Promise<MaintenanceBlock> {
  const data = await apiFetch<{ maintenance: MaintenanceBlock }>(
    `/api/agences/vehicules/${vehicleId}/maintenance`,
    {
      method: "POST",
      body: {
        starts_at: new Date(input.startsAt).toISOString(),
        ends_at: new Date(input.endsAt).toISOString(),
        reason: input.reason.trim(),
        cost: input.cost.trim() === "" ? null : Number(input.cost),
      },
    },
  );
  return data.maintenance;
}

export function deleteMaintenance(
  vehicleId: string,
  blockId: string,
): Promise<unknown> {
  return apiFetch(
    `/api/agences/vehicules/${vehicleId}/maintenance/${blockId}`,
    { method: "DELETE" },
  );
}

// ---------------------------------------------------------------------
// Photo gallery (v1.1): uploads are JSON data URIs, already resized
// in the browser; the API re-checks type, size and count.
// ---------------------------------------------------------------------

export function fetchVehicleGallery(
  vehicleId: string,
): Promise<VehicleGallery> {
  return apiFetch<VehicleGallery>(`/api/agences/vehicules/${vehicleId}/photos`);
}

export async function uploadVehiclePhoto(
  vehicleId: string,
  dataUri: string,
  makePrimary = false,
): Promise<VehicleGallery & { photo: VehiclePhoto }> {
  return apiFetch(`/api/agences/vehicules/${vehicleId}/photos`, {
    method: "POST",
    body: { data_uri: dataUri, make_primary: makePrimary },
  });
}

export function setPrimaryVehiclePhoto(
  vehicleId: string,
  photoId: string,
): Promise<VehicleGallery> {
  return apiFetch(
    `/api/agences/vehicules/${vehicleId}/photos/${photoId}/primary`,
    { method: "POST", body: {} },
  );
}

export function deleteVehiclePhoto(
  vehicleId: string,
  photoId: string,
): Promise<VehicleGallery> {
  return apiFetch(`/api/agences/vehicules/${vehicleId}/photos/${photoId}`, {
    method: "DELETE",
  });
}

export function reorderVehiclePhotos(
  vehicleId: string,
  ids: string[],
): Promise<VehicleGallery> {
  return apiFetch(`/api/agences/vehicules/${vehicleId}/photos/order`, {
    method: "PUT",
    body: { ids },
  });
}

// ---------------------------------------------------------------------
// Maintenance history (v1.1): completed work, separate from the
// future maintenance blocks above.
// ---------------------------------------------------------------------


export interface MaintenanceHistoryResult {
  vehicle_id: string;
  vehicle_mileage_km: number;
  thresholds: { km: number; days: number };
  records: MaintenanceRecord[];
}

function toRecordBody(values: MaintenanceRecordFormValues) {
  return {
    service_date: values.service_date,
    type: values.type,
    odometer_km: Number(values.odometer_km),
    provider: values.provider.trim(),
    cost: values.cost.trim() === "" ? null : Number(values.cost),
    notes: values.notes.trim(),
    next_due_km:
      values.next_due_km.trim() === "" ? null : Number(values.next_due_km),
    next_due_date: values.next_due_date || null,
  };
}

export function fetchMaintenanceHistory(
  vehicleId: string,
): Promise<MaintenanceHistoryResult> {
  return apiFetch<MaintenanceHistoryResult>(
    `/api/agences/vehicules/${vehicleId}/historique-entretien`,
  );
}

export async function createMaintenanceRecord(
  vehicleId: string,
  values: MaintenanceRecordFormValues,
): Promise<MaintenanceHistoryResult> {
  return apiFetch<MaintenanceHistoryResult>(
    `/api/agences/vehicules/${vehicleId}/historique-entretien`,
    { method: "POST", body: toRecordBody(values) },
  );
}

export async function updateMaintenanceRecord(
  vehicleId: string,
  recordId: string,
  values: MaintenanceRecordFormValues,
): Promise<MaintenanceHistoryResult> {
  return apiFetch<MaintenanceHistoryResult>(
    `/api/agences/vehicules/${vehicleId}/historique-entretien/${recordId}`,
    { method: "PATCH", body: toRecordBody(values) },
  );
}

export async function deleteMaintenanceRecord(
  vehicleId: string,
  recordId: string,
): Promise<MaintenanceHistoryResult> {
  return apiFetch<MaintenanceHistoryResult>(
    `/api/agences/vehicules/${vehicleId}/historique-entretien/${recordId}`,
    { method: "DELETE" },
  );
}
