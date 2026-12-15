// Form validation shared by the auth and agency-request screens.
// Pure functions returning French error messages, unit-tested.
// The API re-checks everything server-side: this layer
// only gives fast, friendly feedback.

import { translate, type Lang } from "./i18n";

export type FieldErrors = Record<string, string>;

const messages = {
  fr: {
    email: "Adresse e-mail invalide.",
    passwordRequired: "Le mot de passe est requis.",
    fullName: "Indiquez votre nom complet.",
    passwordShort: "Le mot de passe doit contenir au moins 8 caractères.",
    phone: "Numéro marocain invalide (ex. 0612345678 ou +212612345678).",
    agencyName: "Indiquez le nom de l'agence.",
    agencyCity: "Indiquez la ville de l'agence.",
    network: "Connexion au serveur impossible. Vérifiez que l'API est démarrée.",
    generic: "Une erreur est survenue. Réessayez dans un instant.",
  },
  en: {
    email: "Invalid e-mail address.",
    passwordRequired: "Password is required.",
    fullName: "Enter your full name.",
    passwordShort: "Password must be at least 8 characters.",
    phone: "Invalid Moroccan number (e.g. 0612345678 or +212612345678).",
    agencyName: "Enter the agency name.",
    agencyCity: "Enter the agency city.",
    network: "Cannot reach the server. Check that the API is running.",
    generic: "Something went wrong. Try again in a moment.",
  },
} as const;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Moroccan numbers: +212 followed by 9 digits, or 0 followed by 9 digits.
// Spaces/dashes are stripped before checking.
const PHONE_RE = /^(\+212|0)[5-7]\d{8}$/;

export function normalizePhone(phone: string): string {
  return phone.replace(/[\s.-]/g, "");
}

export function validateLogin(
  email: string,
  password: string,
  lang: Lang = "fr",
): FieldErrors {
  const m = messages[lang];
  const errors: FieldErrors = {};
  if (!EMAIL_RE.test(email.trim())) {
    errors.email = m.email;
  }
  if (password.length === 0) {
    errors.password = m.passwordRequired;
  }
  return errors;
}

export function validateRegister(
  input: {
    fullName: string;
    email: string;
  password: string;
    phone: string;
  },
  lang: Lang = "fr",
): FieldErrors {
  const m = messages[lang];
  const errors: FieldErrors = {};
  if (input.fullName.trim().length < 2) {
    errors.fullName = m.fullName;
  }
  if (!EMAIL_RE.test(input.email.trim())) {
    errors.email = m.email;
  }
  if (input.password.length < 8) {
    errors.password = m.passwordShort;
  }
  if (
    input.phone.trim() !== "" &&
    !PHONE_RE.test(normalizePhone(input.phone))
  ) {
    errors.phone = m.phone;
  }
  return errors;
}

export function validateAgencyRequest(input: {
  name: string;
  city: string;
    phone: string;
  },
  lang: Lang = "fr",
): FieldErrors {
  const m = messages[lang];
  const errors: FieldErrors = {};
  if (input.name.trim().length < 2) {
    errors.name = m.agencyName;
  }
  if (input.city.trim().length < 2) {
    errors.city = m.agencyCity;
  }
  if (!PHONE_RE.test(normalizePhone(input.phone))) {
    errors.phone = m.phone;
  }
  return errors;
}

/**
 * The API already answers with clear French messages; pass them
 * through, and only translate network failures.
 */
export function authErrorMessage(message: string, lang: Lang = "fr"): string {
  const m = messages[lang];
  const lower = message.toLowerCase();
  if (
    lower.includes("fetch") ||
    lower.includes("network") ||
    lower.includes("serveur impossible")
  ) {
    return m.network;
  }
  // Server messages arrive in French; they are shown as-is.
  if (message.trim().length > 0) return message;
  return m.generic;
}

/** Edit my profile (Phase 9): name required, phone optional Moroccan. */
export function validateProfile(
  input: { fullName: string; phone: string },
  lang: Lang = "fr",
): FieldErrors {
  const errors: FieldErrors = {};
  if (input.fullName.trim().length < 2 || input.fullName.trim().length > 80) {
    errors.fullName = translate(lang, "profile.errorName");
  }
  if (
    input.phone.trim() !== "" &&
    !PHONE_RE.test(normalizePhone(input.phone))
  ) {
    errors.phone = translate(lang, "profile.errorPhone");
  }
  return errors;
}

/** Change password (Phase 9): current required, new >= 8, confirmed. */
export function validatePasswordChange(
  input: { current: string; next: string; confirm: string },
  lang: Lang = "fr",
): FieldErrors {
  const errors: FieldErrors = {};
  if (input.current.length === 0) {
    errors.current = translate(lang, "profile.errorCurrent");
  }
  if (input.next.length < 8) {
    errors.next = translate(lang, "profile.errorNewShort");
  } else if (input.next === input.current) {
    errors.next = translate(lang, "profile.errorSame");
  }
  if (input.confirm !== input.next) {
    errors.confirm = translate(lang, "profile.errorConfirm");
  }
  return errors;
}

/** Agency name/city (Phase 9, owner-only on the API). */
export function validateAgencyProfile(
  input: { name: string; city: string },
  lang: Lang = "fr",
): FieldErrors {
  const errors: FieldErrors = {};
  if (input.name.trim().length < 2 || input.name.trim().length > 80) {
    errors.name = translate(lang, "agencyProfile.errorName");
  }
  if (input.city.trim().length < 2 || input.city.trim().length > 80) {
    errors.city = translate(lang, "agencyProfile.errorCity");
  }
  return errors;
}
