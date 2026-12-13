// Form validation shared by the auth and agency-request screens.
// Pure functions returning French error messages, unit-tested.
// The API re-checks everything server-side: this layer
// only gives fast, friendly feedback.

export type FieldErrors = Record<string, string>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Moroccan numbers: +212 followed by 9 digits, or 0 followed by 9 digits.
// Spaces/dashes are stripped before checking.
const PHONE_RE = /^(\+212|0)[5-7]\d{8}$/;

export function normalizePhone(phone: string): string {
  return phone.replace(/[\s.-]/g, "");
}

export function validateLogin(email: string, password: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!EMAIL_RE.test(email.trim())) {
    errors.email = "Adresse e-mail invalide.";
  }
  if (password.length === 0) {
    errors.password = "Le mot de passe est requis.";
  }
  return errors;
}

export function validateRegister(input: {
  fullName: string;
  email: string;
  password: string;
  phone: string;
}): FieldErrors {
  const errors: FieldErrors = {};
  if (input.fullName.trim().length < 2) {
    errors.fullName = "Indiquez votre nom complet.";
  }
  if (!EMAIL_RE.test(input.email.trim())) {
    errors.email = "Adresse e-mail invalide.";
  }
  if (input.password.length < 8) {
    errors.password = "Le mot de passe doit contenir au moins 8 caractères.";
  }
  if (
    input.phone.trim() !== "" &&
    !PHONE_RE.test(normalizePhone(input.phone))
  ) {
    errors.phone = "Numéro marocain invalide (ex. 0612345678 ou +212612345678).";
  }
  return errors;
}

export function validateAgencyRequest(input: {
  name: string;
  city: string;
  phone: string;
}): FieldErrors {
  const errors: FieldErrors = {};
  if (input.name.trim().length < 2) {
    errors.name = "Indiquez le nom de l'agence.";
  }
  if (input.city.trim().length < 2) {
    errors.city = "Indiquez la ville de l'agence.";
  }
  if (!PHONE_RE.test(normalizePhone(input.phone))) {
    errors.phone = "Numéro marocain invalide (ex. 0612345678 ou +212612345678).";
  }
  return errors;
}

/**
 * The API already answers with clear French messages; pass them
 * through, and only translate network failures.
 */
export function authErrorMessage(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("fetch") || m.includes("network") || m.includes("serveur impossible")) {
    return "Connexion au serveur impossible. Vérifiez que l'API est démarrée.";
  }
  if (message.trim().length > 0) return message;
  return "Une erreur est survenue. Réessayez dans un instant.";
}
