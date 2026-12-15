// Rental-operations data access (Phase 9): inspections, manual
// payments, team, categories and profiles. Thin wrappers over the
// Express API — every rule (isolation, owner-only writes, balance,
// odometer) is enforced server-side; these functions only carry
// the request and return the API's answer or its French error.

import { apiFetch } from "./api";
import type { InspectionInput, PaymentFormValues } from "./rental";
import type {
  Agency,
  AgencyCategoryDetail,
  AgencyMembership,
  Inspection,
  PaymentSummary,
  Profile,
  TeamMember,
} from "./types";

// ---------------------------------------------------------------------
// Inspections + payments on one reservation
// ---------------------------------------------------------------------

export async function correctInspection(
  reservationId: string,
  type: "pickup" | "return",
  input: InspectionInput,
): Promise<Inspection> {
  const data = await apiFetch<{ inspection: Inspection }>(
    `/api/reservations/${reservationId}/inspections/${type}`,
    { method: "PUT", body: input },
  );
  return data.inspection;
}

export async function recordPayment(
  reservationId: string,
  values: PaymentFormValues,
): Promise<PaymentSummary> {
  return apiFetch<PaymentSummary>(
    `/api/reservations/${reservationId}/paiements`,
    {
      method: "POST",
      body: {
        amount: Number(values.amount),
        method: values.method,
        paid_at: values.paid_at || null,
      },
    },
  );
}

// ---------------------------------------------------------------------
// Team (owner-only on the API)
// ---------------------------------------------------------------------

export async function fetchTeam(): Promise<TeamMember[]> {
  const data = await apiFetch<{ members: TeamMember[] }>("/api/agences/equipe");
  return data.members;
}

export async function addTeamMember(
  email: string,
  branchIds: string[],
): Promise<TeamMember> {
  const data = await apiFetch<{ member: TeamMember }>("/api/agences/equipe", {
    method: "POST",
    body: { email: email.trim().toLowerCase(), branch_ids: branchIds },
  });
  return data.member;
}

export async function updateTeamMemberBranches(
  userId: string,
  branchIds: string[],
): Promise<TeamMember> {
  const data = await apiFetch<{ member: TeamMember }>(
    `/api/agences/equipe/${userId}`,
    { method: "PATCH", body: { branch_ids: branchIds } },
  );
  return data.member;
}

export function removeTeamMember(userId: string): Promise<unknown> {
  return apiFetch(`/api/agences/equipe/${userId}`, { method: "DELETE" });
}

// ---------------------------------------------------------------------
// Categories (read: any member; write: owner-only)
// ---------------------------------------------------------------------

export async function fetchCategories(): Promise<AgencyCategoryDetail[]> {
  const data = await apiFetch<{ categories: AgencyCategoryDetail[] }>(
    "/api/agences/categories",
  );
  return data.categories;
}

export async function createCategory(
  name: string,
): Promise<AgencyCategoryDetail> {
  const data = await apiFetch<{ category: AgencyCategoryDetail }>(
    "/api/agences/categories",
    { method: "POST", body: { name: name.trim() } },
  );
  return data.category;
}

export async function renameCategory(
  categoryId: string,
  name: string,
): Promise<AgencyCategoryDetail> {
  const data = await apiFetch<{ category: AgencyCategoryDetail }>(
    `/api/agences/categories/${categoryId}`,
    { method: "PATCH", body: { name: name.trim() } },
  );
  return data.category;
}

export function deleteCategory(categoryId: string): Promise<unknown> {
  return apiFetch(`/api/agences/categories/${categoryId}`, {
    method: "DELETE",
  });
}

// ---------------------------------------------------------------------
// Profiles
// ---------------------------------------------------------------------

export interface MeResult {
  user: Profile;
  membership: AgencyMembership | null;
}

export function updateMyProfile(input: {
  fullName: string;
  phone: string;
}): Promise<MeResult> {
  return apiFetch<MeResult>("/api/auth/me", {
    method: "PATCH",
    body: {
      full_name: input.fullName.trim(),
      phone: input.phone.trim() || null,
    },
  });
}

export function changeMyPassword(input: {
  current: string;
  next: string;
}): Promise<unknown> {
  return apiFetch("/api/auth/change-password", {
    method: "POST",
    body: { current_password: input.current, new_password: input.next },
  });
}

export async function updateAgencyProfile(input: {
  name: string;
  city: string;
}): Promise<Agency> {
  const data = await apiFetch<{ agency: Agency }>("/api/agences/moi", {
    method: "PATCH",
    body: { name: input.name.trim(), city: input.city.trim() },
  });
  return data.agency;
}
