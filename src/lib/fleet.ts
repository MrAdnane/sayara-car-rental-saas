// Pure fleet-management logic: document expiry status, form
// validation and labels. No React, no network — unit-tested in
// fleet.test.ts. The API re-checks every rule server-side; this
// layer only gives fast, friendly feedback in the agency form.

import { parseDateInput, toDateInputValue } from "./catalogue";
import type { DocumentExpiryStatus } from "./types";

export const EXPIRY_ALERT_DAYS = 30;

export interface ExpiryInfo {
  status: DocumentExpiryStatus;
  /** Whole days until expiry; negative when already expired. */
  daysRemaining: number | null;
}

/**
 * Status of one document expiry date ("YYYY-MM-DD" or null).
 * Expired = before today, expiring = today or within 30 days.
 */
export function expiryInfo(
  expiresAt: string | null | undefined,
  today = new Date(),
): ExpiryInfo {
  if (!expiresAt) return { status: "missing", daysRemaining: null };
  const target = parseDateInput(expiresAt.slice(0, 10));
  if (!target) return { status: "missing", daysRemaining: null };
  const start = parseDateInput(toDateInputValue(today));
  const days = Math.round(
    (target.getTime() - (start?.getTime() ?? today.getTime())) / 86_400_000,
  );
  if (days < 0) return { status: "expired", daysRemaining: days };
  if (days <= EXPIRY_ALERT_DAYS) {
    return { status: "expiring", daysRemaining: days };
  }
  return { status: "ok", daysRemaining: days };
}

export function documentTypeLabel(
  type: "insurance" | "technical_inspection",
): string {
  return type === "insurance" ? "Assurance" : "Contrôle technique";
}

/** "12 mars 2027" from a YYYY-MM-DD date input value. */
export function formatDocumentDate(value: string | null): string {
  if (!value) return "non renseignée";
  const date = parseDateInput(value.slice(0, 10));
  if (!date) return value;
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

/** Short badge text for one document, e.g. "Assurance expirée". */
export function documentBadgeLabel(
  type: "insurance" | "technical_inspection",
  expiresAt: string | null,
  today = new Date(),
): string {
  const label = documentTypeLabel(type);
  const info = expiryInfo(expiresAt, today);
  switch (info.status) {
    case "missing":
      return `${label} : date manquante`;
    case "expired":
      return `${label} expirée le ${formatDocumentDate(expiresAt)}`;
    case "expiring":
      return info.daysRemaining === 0
        ? `${label} expire aujourd'hui`
        : `${label} expire dans ${info.daysRemaining} j`;
    default:
      return `${label} jusqu'au ${formatDocumentDate(expiresAt)}`;
  }
}

export function vehicleStatusLabel(status: string): string {
  switch (status) {
    case "maintenance":
      return "En entretien";
    case "out_of_service":
      return "Hors service";
    default:
      return "En service";
  }
}

/** "68 500 km" — French grouping. 0 means not filled in yet. */
export function formatMileage(km: number): string {
  if (!km) return "Kilométrage non renseigné";
  return `${new Intl.NumberFormat("fr-FR").format(km)} km`;
}

const PLATE_RE = /^[A-Z0-9][A-Z0-9-]{2,14}$/;

export function normalizePlate(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, "-");
}

export function isValidPhotoUrl(value: string): boolean {
  if (value.trim() === "") return true; // optional
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** Form values are strings, as typed in the inputs. */
export interface VehicleFormValues {
  brand: string;
  model: string;
  year: string;
  plate_number: string;
  branch_id: string;
  category_id: string;
  transmission: string;
  fuel: string;
  seats: string;
  mileage_km: string;
  photo_url: string;
  daily_price: string;
  deposit: string;
  status: string;
  published: boolean;
  insurance_expires_at: string;
  technical_inspection_expires_at: string;
}

export type VehicleFormErrors = Partial<
  Record<keyof VehicleFormValues, string>
>;

export function validateVehicleForm(
  values: VehicleFormValues,
  today = new Date(),
): VehicleFormErrors {
  const errors: VehicleFormErrors = {};
  const currentYear = today.getFullYear();

  if (values.brand.trim().length < 2) {
    errors.brand = "Indiquez la marque du véhicule.";
  }
  if (values.model.trim().length < 2) {
    errors.model = "Indiquez le modèle du véhicule.";
  }
  const year = Number(values.year);
  if (!Number.isInteger(year) || year < 1990 || year > currentYear + 1) {
    errors.year = `L'année doit être entre 1990 et ${currentYear + 1}.`;
  }
  if (!PLATE_RE.test(normalizePlate(values.plate_number))) {
    errors.plate_number = "Plaque invalide (ex. 48291-A-6).";
  }
  if (!["manual", "automatic"].includes(values.transmission)) {
    errors.transmission = "Choisissez la boîte de vitesses.";
  }
  if (!["petrol", "diesel", "hybrid", "electric"].includes(values.fuel)) {
    errors.fuel = "Choisissez le carburant.";
  }
  const seats = Number(values.seats);
  if (!Number.isInteger(seats) || seats < 2 || seats > 12) {
    errors.seats = "Le nombre de places doit être entre 2 et 12.";
  }
  const mileage = Number(values.mileage_km);
  if (
    values.mileage_km.trim() === "" ||
    !Number.isInteger(mileage) ||
    mileage < 0
  ) {
    errors.mileage_km = "Le kilométrage doit être un nombre positif.";
  }
  if (!isValidPhotoUrl(values.photo_url)) {
    errors.photo_url =
      "Adresse de photo invalide : collez une adresse http ou https, ou laissez vide.";
  }
  const price = Number(values.daily_price);
  if (!Number.isFinite(price) || price <= 0) {
    errors.daily_price = "Le prix par jour doit être supérieur à 0 MAD.";
  }
  const deposit = Number(values.deposit);
  if (values.deposit.trim() === "" || !Number.isFinite(deposit) || deposit < 0) {
    errors.deposit = "La caution ne peut pas être négative.";
  }
  for (const key of [
    "insurance_expires_at",
    "technical_inspection_expires_at",
  ] as const) {
    const value = values[key];
    if (value !== "" && !parseDateInput(value)) {
      errors[key] = "Date invalide.";
    }
  }
  return errors;
}

export interface MaintenanceFormValues {
  starts_at: string; // datetime-local value
  ends_at: string;
  reason: string;
  cost: string;
}

export function validateMaintenanceForm(
  values: MaintenanceFormValues,
): Partial<Record<keyof MaintenanceFormValues, string>> {
  const errors: Partial<Record<keyof MaintenanceFormValues, string>> = {};
  const start = new Date(values.starts_at);
  const end = new Date(values.ends_at);
  if (!values.starts_at || Number.isNaN(start.getTime())) {
    errors.starts_at = "Indiquez le début de l'entretien.";
  }
  if (!values.ends_at || Number.isNaN(end.getTime())) {
    errors.ends_at = "Indiquez la fin de l'entretien.";
  } else if (!errors.starts_at && end <= start) {
    errors.ends_at = "La fin doit être après le début.";
  }
  if (values.reason.trim().length < 2) {
    errors.reason = "Indiquez le motif (ex. vidange, pneus).";
  }
  if (values.cost.trim() !== "") {
    const cost = Number(values.cost);
    if (!Number.isFinite(cost) || cost < 0) {
      errors.cost = "Le coût ne peut pas être négatif.";
    }
  }
  return errors;
}
