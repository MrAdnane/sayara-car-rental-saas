// Maintenance history (v1.1): completed work per vehicle (vidange,
// brakes, tyres...) and when the next one is due.
//
// This is deliberately separate from maintenance_blocks: a block is
// a FUTURE period where the vehicle is unavailable, a record here is
// PAST work that was actually done. A record never hides a vehicle
// from the catalogue; it only feeds the due alerts (fleet alerts
// panel + agency notifications).
//
// Due rule (one place, unit-tested): only the most recent record of
// each type for a vehicle can be due — an old vidange superseded by
// a newer one must not keep alerting. A record is overdue when the
// vehicle mileage passed next_due_km or today (Africa/Casablanca)
// passed next_due_date; due soon within 1 000 km or 30 days.

import { ApiError } from "./http.js";

export const MAINTENANCE_TYPES = [
  "oil_change", // vidange
  "brakes",
  "tires",
  "battery",
  "suspension",
  "engine",
  "other",
];

export const MAINTENANCE_DUE_KM = 1000;
export const MAINTENANCE_DUE_DAYS = 30;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ODOMETER_KM = 2_000_000;

/** "2026-12-15" for an instant, in the agency timezone. */
export function casablancaDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Casablanca",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const byType = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${byType.year}-${byType.month}-${byType.day}`;
}

/** pg returns date columns as strings, PGlite as Date objects. */
export function normalizeDateKey(value) {
  if (!value) return null;
  if (value instanceof Date) {
    return [
      value.getFullYear(),
      String(value.getMonth() + 1).padStart(2, "0"),
      String(value.getDate()).padStart(2, "0"),
    ].join("-");
  }
  return String(value).slice(0, 10);
}

function isRealDateKey(key) {
  if (!DATE_RE.test(key)) return false;
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/** Whole days from one YYYY-MM-DD key to another (negative = past). */
export function daysBetweenKeys(fromKey, toKey) {
  return Math.round(
    (Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) /
      86_400_000,
  );
}

/**
 * Due state of one record against the vehicle's current mileage.
 * Returns { status, km_remaining, days_remaining } where status is
 * "overdue" | "due_soon" | "ok" | "none" (no next-due set at all).
 * km_remaining / days_remaining are null when that trigger is unset;
 * negative means passed. Exactly at the trigger (0) is due soon,
 * not overdue: the work is due now, it is late only once passed.
 */
export function maintenanceDue(record, vehicleMileageKm, todayKey) {
  const kmRemaining =
    record.next_due_km === null || record.next_due_km === undefined
      ? null
      : Number(record.next_due_km) - Number(vehicleMileageKm ?? 0);
  const nextDueDate = normalizeDateKey(record.next_due_date);
  const daysRemaining = nextDueDate
    ? daysBetweenKeys(todayKey, nextDueDate)
    : null;

  let status = "none";
  if (kmRemaining !== null || daysRemaining !== null) {
    status = "ok";
    if (
      (kmRemaining !== null && kmRemaining <= MAINTENANCE_DUE_KM) ||
      (daysRemaining !== null && daysRemaining <= MAINTENANCE_DUE_DAYS)
    ) {
      status = "due_soon";
    }
    if (
      (kmRemaining !== null && kmRemaining < 0) ||
      (daysRemaining !== null && daysRemaining < 0)
    ) {
      status = "overdue";
    }
  }
  return { status, km_remaining: kmRemaining, days_remaining: daysRemaining };
}

// ---------------------------------------------------------------------
// Validation. `current` is the existing row on PATCH (null on POST):
// fields absent from the body keep their current value, optional
// fields sent as null/"" are cleared.
// ---------------------------------------------------------------------

function intOrNull(raw, { min, max, message }) {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "boolean") throw new ApiError(400, message);
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ApiError(400, message);
  }
  return value;
}

export function validateMaintenanceRecord(body, current = null, todayKey) {
  const pick = (key, fallback = null) =>
    body[key] === undefined ? (current?.[key] ?? fallback) : body[key];

  const serviceDate = normalizeDateKey(pick("service_date"));
  if (!serviceDate || !isRealDateKey(serviceDate)) {
    throw new ApiError(400, "Date de l'entretien invalide (AAAA-MM-JJ).");
  }
  if (serviceDate > todayKey) {
    throw new ApiError(
      400,
      "La date de l'entretien ne peut pas être dans le futur : l'historique ne contient que des travaux effectués.",
    );
  }
  if (serviceDate < "1990-01-01") {
    throw new ApiError(400, "Date de l'entretien trop ancienne.");
  }

  const type = pick("type");
  if (!MAINTENANCE_TYPES.includes(type)) {
    throw new ApiError(
      400,
      "Type d'entretien invalide (vidange, freins, pneus, batterie, suspension, moteur ou autre).",
    );
  }

  const odometerKm = intOrNull(pick("odometer_km"), {
    min: 0,
    max: MAX_ODOMETER_KM,
    message: "Kilométrage invalide (nombre entier de kilomètres).",
  });
  if (odometerKm === null) {
    throw new ApiError(400, "Indiquez le kilométrage au moment de l'entretien.");
  }

  const provider = String(pick("provider", "") ?? "").trim();
  if (provider.length > 120) {
    throw new ApiError(400, "Prestataire trop long (120 caractères maximum).");
  }
  const notes = String(pick("notes", "") ?? "").trim();
  if (notes.length > 500) {
    throw new ApiError(400, "Note trop longue (500 caractères maximum).");
  }

  let cost = pick("cost");
  if (cost === "" || cost === undefined) cost = null;
  if (cost !== null) {
    if (typeof cost === "boolean") {
      throw new ApiError(400, "Le coût de l'entretien ne peut pas être négatif.");
    }
    cost = Number(cost);
    if (!Number.isFinite(cost) || cost < 0 || cost > 1_000_000) {
      throw new ApiError(400, "Le coût de l'entretien ne peut pas être négatif.");
    }
    cost = Math.round(cost * 100) / 100;
  }

  const nextDueKm = intOrNull(pick("next_due_km"), {
    min: 1,
    max: MAX_ODOMETER_KM,
    message: "Kilométrage de la prochaine échéance invalide.",
  });
  if (nextDueKm !== null && nextDueKm <= odometerKm) {
    throw new ApiError(
      400,
      "La prochaine échéance en kilomètres doit être après le kilométrage de cet entretien.",
    );
  }

  const nextDueDate = normalizeDateKey(pick("next_due_date"));
  if (nextDueDate !== null && !isRealDateKey(nextDueDate)) {
    throw new ApiError(400, "Date de la prochaine échéance invalide (AAAA-MM-JJ).");
  }
  if (nextDueDate !== null && nextDueDate <= serviceDate) {
    throw new ApiError(
      400,
      "La prochaine échéance doit être après la date de cet entretien.",
    );
  }

  return {
    service_date: serviceDate,
    type,
    odometer_km: odometerKm,
    provider,
    cost,
    notes,
    next_due_km: nextDueKm,
    next_due_date: nextDueDate,
  };
}
