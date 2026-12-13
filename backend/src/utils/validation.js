// Input validation for the API. The frontend checks the same rules
// for fast feedback, but this layer is the real gate: never trust
// what the browser sends.

import { ApiError } from "./http.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Moroccan numbers: +212 followed by 9 digits, or 0 followed by 9.
const PHONE_RE = /^(\+212|0)[5-7]\d{8}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizePhone(phone) {
  return String(phone ?? "").replace(/[\s.-]/g, "");
}

export function cleanEmail(email) {
  return String(email ?? "").trim().toLowerCase();
}

export function requireText(value, message, minLength = 2) {
  const text = String(value ?? "").trim();
  if (text.length < minLength) throw new ApiError(400, message);
  return text;
}

export function validateEmail(email) {
  if (!EMAIL_RE.test(email)) {
    throw new ApiError(400, "Adresse e-mail invalide.");
  }
  return email;
}

export function validatePassword(password) {
  if (typeof password !== "string" || password.length < 8) {
    throw new ApiError(
      400,
      "Le mot de passe doit contenir au moins 8 caractères.",
    );
  }
  return password;
}

/** Optional phone: returns null when empty, throws when malformed. */
export function validateOptionalPhone(phone) {
  if (phone === undefined || phone === null || String(phone).trim() === "") {
    return null;
  }
  const normalized = normalizePhone(phone);
  if (!PHONE_RE.test(normalized)) {
    throw new ApiError(
      400,
      "Numéro marocain invalide (ex. 0612345678 ou +212612345678).",
    );
  }
  return normalized;
}

export function validatePhone(phone) {
  const normalized = validateOptionalPhone(phone);
  if (!normalized) throw new ApiError(400, "Le téléphone est requis.");
  return normalized;
}

export function isUuid(value) {
  return UUID_RE.test(String(value ?? ""));
}

/**
 * Validate a rental period coming from query parameters.
 * Returns { startsAt, endsAt } as Date objects.
 */
export function parsePeriod(depart, retour) {
  const startsAt = new Date(depart);
  const endsAt = new Date(retour);
  if (
    !depart ||
    !retour ||
    Number.isNaN(startsAt.getTime()) ||
    Number.isNaN(endsAt.getTime())
  ) {
    throw new ApiError(400, "Dates de départ et de retour requises.");
  }
  if (endsAt <= startsAt) {
    throw new ApiError(400, "La date de retour doit être après le départ.");
  }
  const days = (endsAt - startsAt) / 86_400_000;
  if (days > 90) {
    throw new ApiError(400, "La durée maximale est de 90 jours.");
  }
  if (startsAt.getTime() > Date.now() + 365 * 86_400_000) {
    throw new ApiError(400, "La date de départ est trop éloignée.");
  }
  return { startsAt, endsAt };
}
