// Settings + branches data access: thin wrappers over the Express
// API. All rules (isolation, bounds, duplicate names, delete
// protection) are enforced server-side; these functions only carry
// the request and return the API's answer or its French error.

import { apiFetch } from "./api";
import {
  branchBodyFromForm,
  settingsBodyFromForm,
  type BranchFormValues,
  type SettingsFormValues,
} from "./agencySettings";
import type { AgencyBranchDetail, AgencySettings } from "./types";

export async function fetchAgencySettings(): Promise<AgencySettings> {
  const data = await apiFetch<{ settings: AgencySettings }>(
    "/api/agences/parametres",
  );
  return data.settings;
}

export async function updateAgencySettings(
  values: SettingsFormValues,
): Promise<AgencySettings> {
  const data = await apiFetch<{ settings: AgencySettings }>(
    "/api/agences/parametres",
    { method: "PATCH", body: settingsBodyFromForm(values) },
  );
  return data.settings;
}

export async function fetchBranches(): Promise<AgencyBranchDetail[]> {
  const data = await apiFetch<{ branches: AgencyBranchDetail[] }>(
    "/api/agences/succursales",
  );
  return data.branches;
}

export async function createBranch(
  values: BranchFormValues,
): Promise<AgencyBranchDetail> {
  const data = await apiFetch<{ branch: AgencyBranchDetail }>(
    "/api/agences/succursales",
    { method: "POST", body: branchBodyFromForm(values) },
  );
  return data.branch;
}

export async function updateBranch(
  branchId: string,
  values: BranchFormValues,
): Promise<AgencyBranchDetail> {
  const data = await apiFetch<{ branch: AgencyBranchDetail }>(
    `/api/agences/succursales/${branchId}`,
    { method: "PATCH", body: branchBodyFromForm(values) },
  );
  return data.branch;
}

export function deleteBranch(branchId: string): Promise<unknown> {
  return apiFetch(`/api/agences/succursales/${branchId}`, {
    method: "DELETE",
  });
}
