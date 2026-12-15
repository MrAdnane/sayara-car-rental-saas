import { translate, type Lang } from "./i18n";
import type { ProfileRole } from "./types";

/**
 * Where each role lands after login. Pure function, unit-tested.
 * The API still decides what each role can actually read;
 * this only picks the home screen.
 */
export function homePathForRole(role: ProfileRole | null | undefined): string {
  switch (role) {
    case "super_admin":
      return "/admin";
    case "agency_owner":
    case "agent":
      return "/espace-agence";
    case "client":
    default:
      return "/espace-client";
  }
}

/** Roles allowed to open each protected area. */
export const AREA_ROLES: Record<string, ProfileRole[]> = {
  "/espace-client": ["client", "agency_owner", "agent", "super_admin"],
  "/espace-agence": ["agency_owner", "agent"],
  "/admin": ["super_admin"],
  // Agency onboarding lives on its own page, not in the client space.
  "/devenir-agence": ["client", "agency_owner", "agent"],
  // Printable invoice / contract: the two parties only. The super
  // admin is excluded (aggregates, never private documents); the
  // API enforces the same rule with a 404.
  "/reservations/:id/document": ["client", "agency_owner", "agent"],
};

export function roleLabel(role: ProfileRole, lang: Lang = "fr"): string {
  switch (role) {
    case "super_admin":
      return translate(lang, "role.superAdmin");
    case "agency_owner":
      return translate(lang, "role.agencyOwner");
    case "agent":
      return translate(lang, "role.agent");
    case "client":
      return translate(lang, "role.client");
  }
}

export function agencyStatusLabel(status: string, lang: Lang = "fr"): string {
  switch (status) {
    case "approved":
      return translate(lang, "agencyStatus.approved");
    case "pending":
      return translate(lang, "agencyStatus.pending");
    case "suspended":
      return translate(lang, "agencyStatus.suspended");
    default:
      return status;
  }
}
