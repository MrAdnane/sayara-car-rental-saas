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
};

export function roleLabel(role: ProfileRole): string {
  switch (role) {
    case "super_admin":
      return "Super admin";
    case "agency_owner":
      return "Propriétaire d'agence";
    case "agent":
      return "Agent d'agence";
    case "client":
      return "Client";
  }
}

export function agencyStatusLabel(status: string): string {
  switch (status) {
    case "approved":
      return "Approuvée";
    case "pending":
      return "En attente de validation";
    case "suspended":
      return "Suspendue";
    default:
      return status;
  }
}
