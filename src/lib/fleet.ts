// Pure fleet-management logic: document expiry status, form
// validation and labels. No React, no network — unit-tested in
// fleet.test.ts. The API re-checks every rule server-side; this
// layer only gives fast, friendly feedback in the agency form.

import { parseDateInput, toDateInputValue } from "./catalogue";
import {
  daysLabel,
  localeFor,
  translate,
  type Lang,
  type MessageKey,
} from "./i18n";
import type {
  DocumentExpiryStatus,
  MaintenanceRecord,
  MaintenanceRecordType,
} from "./types";
import { isValidPhotoUrl } from "./photos";

export { isValidPhotoUrl };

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
  lang: Lang = "fr",
): string {
  return translate(
    lang,
    type === "insurance" ? "fleet.docInsurance" : "fleet.docTechnical",
  );
}

/** "12 mars 2027" from a YYYY-MM-DD date input value. */
export function formatDocumentDate(
  value: string | null,
  lang: Lang = "fr",
): string {
  if (!value) return translate(lang, "fleet.dateNotProvided");
  const date = parseDateInput(value.slice(0, 10));
  if (!date) return value;
  return new Intl.DateTimeFormat(localeFor(lang), {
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
  lang: Lang = "fr",
): string {
  const document = documentTypeLabel(type, lang);
  const info = expiryInfo(expiresAt, today);
  switch (info.status) {
    case "missing":
      return translate(lang, "fleet.docMissing", { document });
    case "expired":
      return translate(lang, "fleet.docExpired", {
        document,
        date: formatDocumentDate(expiresAt, lang),
      });
    case "expiring":
      return info.daysRemaining === 0
        ? translate(lang, "fleet.docExpiresToday", { document })
        : translate(lang, "fleet.docExpiresIn", {
            document,
            days: info.daysRemaining ?? 0,
          });
    default:
      return translate(lang, "fleet.docUntil", {
        document,
        date: formatDocumentDate(expiresAt, lang),
      });
  }
}

export function vehicleStatusLabel(status: string, lang: Lang = "fr"): string {
  switch (status) {
    case "maintenance":
      return translate(lang, "fleet.stateMaintenance");
    case "out_of_service":
      return translate(lang, "fleet.stateOut");
    default:
      return translate(lang, "fleet.stateActive");
  }
}

/** "68 500 km" — French grouping. 0 means not filled in yet. */
export function formatMileage(km: number, lang: Lang = "fr"): string {
  if (!km) return translate(lang, "fleet.mileageUnknown");
  return `${new Intl.NumberFormat(localeFor(lang)).format(km)} km`;
}

const PLATE_RE = /^[A-Z0-9][A-Z0-9-]{2,14}$/;

export function normalizePlate(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, "-");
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

const vehicleMessages = {
  fr: {
    brand: "Indiquez la marque du véhicule.",
    model: "Indiquez le modèle du véhicule.",
    year: (max: number) => `L'année doit être entre 1990 et ${max}.`,
    plate: "Plaque invalide (ex. 48291-A-6).",
    transmission: "Choisissez la boîte de vitesses.",
    fuel: "Choisissez le carburant.",
    seats: "Le nombre de places doit être entre 2 et 12.",
    mileage: "Le kilométrage doit être un nombre positif.",
    photo:
      "Adresse de photo invalide : collez une adresse http ou https, ou laissez vide.",
    price: "Le prix par jour doit être supérieur à 0 MAD.",
    deposit: "La caution ne peut pas être négative.",
    date: "Date invalide.",
  },
  en: {
    brand: "Enter the vehicle brand.",
    model: "Enter the vehicle model.",
    year: (max: number) => `Year must be between 1990 and ${max}.`,
    plate: "Invalid plate (e.g. 48291-A-6).",
    transmission: "Choose the gearbox.",
    fuel: "Choose the fuel.",
    seats: "Seats must be between 2 and 12.",
    mileage: "Mileage must be a positive number.",
    photo: "Invalid photo address: paste an http or https address, or leave empty.",
    price: "Daily price must be above 0 MAD.",
    deposit: "Deposit cannot be negative.",
    date: "Invalid date.",
  },
} as const;

export function validateVehicleForm(
  values: VehicleFormValues,
  today = new Date(),
  lang: Lang = "fr",
): VehicleFormErrors {
  const m = vehicleMessages[lang];
  const errors: VehicleFormErrors = {};
  const currentYear = today.getFullYear();

  if (values.brand.trim().length < 2) {
    errors.brand = m.brand;
  }
  if (values.model.trim().length < 2) {
    errors.model = m.model;
  }
  const year = Number(values.year);
  if (!Number.isInteger(year) || year < 1990 || year > currentYear + 1) {
    errors.year = m.year(currentYear + 1);
  }
  if (!PLATE_RE.test(normalizePlate(values.plate_number))) {
    errors.plate_number = m.plate;
  }
  if (!["manual", "automatic"].includes(values.transmission)) {
    errors.transmission = m.transmission;
  }
  if (!["petrol", "diesel", "hybrid", "electric"].includes(values.fuel)) {
    errors.fuel = m.fuel;
  }
  const seats = Number(values.seats);
  if (!Number.isInteger(seats) || seats < 2 || seats > 12) {
    errors.seats = m.seats;
  }
  const mileage = Number(values.mileage_km);
  if (
    values.mileage_km.trim() === "" ||
    !Number.isInteger(mileage) ||
    mileage < 0
  ) {
    errors.mileage_km = m.mileage;
  }
  if (!isValidPhotoUrl(values.photo_url)) {
    errors.photo_url = m.photo;
  }
  const price = Number(values.daily_price);
  if (!Number.isFinite(price) || price <= 0) {
    errors.daily_price = m.price;
  }
  const deposit = Number(values.deposit);
  if (values.deposit.trim() === "" || !Number.isFinite(deposit) || deposit < 0) {
    errors.deposit = m.deposit;
  }
  for (const key of [
    "insurance_expires_at",
    "technical_inspection_expires_at",
  ] as const) {
    const value = values[key];
    if (value !== "" && !parseDateInput(value)) {
      errors[key] = m.date;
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

const maintenanceMessages = {
  fr: {
    start: "Indiquez le début de l'entretien.",
    end: "Indiquez la fin de l'entretien.",
    endAfter: "La fin doit être après le début.",
    reason: "Indiquez le motif (ex. vidange, pneus).",
    cost: "Le coût ne peut pas être négatif.",
  },
  en: {
    start: "Enter the maintenance start.",
    end: "Enter the maintenance end.",
    endAfter: "End must be after start.",
    reason: "Enter the reason (e.g. oil change, tyres).",
    cost: "Cost cannot be negative.",
  },
} as const;

export function validateMaintenanceForm(
  values: MaintenanceFormValues,
  lang: Lang = "fr",
): Partial<Record<keyof MaintenanceFormValues, string>> {
  const m = maintenanceMessages[lang];
  const errors: Partial<Record<keyof MaintenanceFormValues, string>> = {};
  const start = new Date(values.starts_at);
  const end = new Date(values.ends_at);
  if (!values.starts_at || Number.isNaN(start.getTime())) {
    errors.starts_at = m.start;
  }
  if (!values.ends_at || Number.isNaN(end.getTime())) {
    errors.ends_at = m.end;
  } else if (!errors.starts_at && end <= start) {
    errors.ends_at = m.endAfter;
  }
  if (values.reason.trim().length < 2) {
    errors.reason = m.reason;
  }
  if (values.cost.trim() !== "") {
    const cost = Number(values.cost);
    if (!Number.isFinite(cost) || cost < 0) {
      errors.cost = m.cost;
    }
  }
  return errors;
}

// ---------------------------------------------------------------------
// Maintenance history (v1.1): completed work + next-due. The API
// computes the due state; this layer validates the form and labels
// types/badges in FR/EN.
// ---------------------------------------------------------------------


export const MAINTENANCE_RECORD_TYPES: MaintenanceRecordType[] = [
  "oil_change",
  "brakes",
  "tires",
  "battery",
  "suspension",
  "engine",
  "other",
];

export function maintenanceTypeLabel(
  type: MaintenanceRecordType,
  lang: Lang = "fr",
): string {
  return translate(lang, `fleet.maintType.${type}` as MessageKey);
}

/**
 * Short due badge for the latest record of a type, e.g.
 * "Échéance dans 500 km" or "En retard de 3 jours". Null when the
 * record is superseded or has no next-due (nothing to warn about).
 * When both triggers exist, the most urgent one is shown: overdue
 * first, then whichever remaining fraction is smaller is overkill —
 * km is shown first because vidange is the common case, unless the
 * date is the overdue one.
 */
export function maintenanceDueLabel(
  record: Pick<MaintenanceRecord, "due">,
  lang: Lang = "fr",
): string | null {
  const { status, km_remaining, days_remaining } = record.due;
  if (status === "superseded" || status === "none") return null;
  if (status === "ok") return translate(lang, "fleet.dueOk");
  const formatKm = (km: number) =>
    new Intl.NumberFormat(localeFor(lang)).format(Math.abs(km));
  if (status === "overdue") {
    if (km_remaining !== null && km_remaining < 0) {
      return translate(lang, "fleet.dueOverdueKm", {
        count: formatKm(km_remaining),
      });
    }
    return translate(lang, "fleet.dueOverdueDays", {
      days: daysLabel(lang, Math.abs(days_remaining ?? 0)),
    });
  }
  // due_soon
  if (days_remaining === 0) return translate(lang, "fleet.dueToday");
  if (km_remaining !== null && km_remaining <= 1000) {
    return translate(lang, "fleet.dueSoonKm", {
      count: formatKm(km_remaining),
    });
  }
  return translate(lang, "fleet.dueSoonDays", {
    days: daysLabel(lang, days_remaining ?? 0),
  });
}


/** Form values are strings, as typed in the inputs. */
export interface MaintenanceRecordFormValues {
  service_date: string;
  type: string;
  odometer_km: string;
  provider: string;
  cost: string;
  notes: string;
  next_due_km: string;
  next_due_date: string;
}

const recordMessages = {
  fr: {
    date: "Indiquez la date des travaux.",
    dateFuture: "La date ne peut pas être dans le futur.",
    type: "Choisissez le type d'entretien.",
    odometer: "Kilométrage entier, 0 ou plus.",
    cost: "Le coût ne peut pas être négatif.",
    nextKm: "L'échéance en km doit être après le kilométrage de l'entretien.",
    nextDate: "L'échéance doit être après la date des travaux.",
  },
  en: {
    date: "Enter the date of work.",
    dateFuture: "The date cannot be in the future.",
    type: "Choose the maintenance type.",
    odometer: "Whole kilometres, 0 or more.",
    cost: "Cost cannot be negative.",
    nextKm: "The due mileage must be after the record odometer.",
    nextDate: "The due date must be after the date of work.",
  },
} as const;

export function validateMaintenanceRecordForm(
  values: MaintenanceRecordFormValues,
  today = new Date(),
  lang: Lang = "fr",
): Partial<Record<keyof MaintenanceRecordFormValues, string>> {
  const m = recordMessages[lang];
  const errors: Partial<Record<keyof MaintenanceRecordFormValues, string>> =
    {};
  if (!parseDateInput(values.service_date)) {
    errors.service_date = m.date;
  } else if (values.service_date > toDateInputValue(today)) {
    errors.service_date = m.dateFuture;
  }
  if (!MAINTENANCE_RECORD_TYPES.includes(values.type as MaintenanceRecordType)) {
    errors.type = m.type;
  }
  const odometer = Number(values.odometer_km);
  if (
    values.odometer_km.trim() === "" ||
    !Number.isInteger(odometer) ||
    odometer < 0
  ) {
    errors.odometer_km = m.odometer;
  }
  if (values.cost.trim() !== "") {
    const cost = Number(values.cost);
    if (!Number.isFinite(cost) || cost < 0) errors.cost = m.cost;
  }
  if (values.next_due_km.trim() !== "") {
    const nextKm = Number(values.next_due_km);
    if (
      !Number.isInteger(nextKm) ||
      (!errors.odometer_km && nextKm <= odometer)
    ) {
      errors.next_due_km = m.nextKm;
    }
  }
  if (values.next_due_date !== "") {
    if (
      !parseDateInput(values.next_due_date) ||
      (!errors.service_date && values.next_due_date <= values.service_date)
    ) {
      errors.next_due_date = m.nextDate;
    }
  }
  return errors;
}
