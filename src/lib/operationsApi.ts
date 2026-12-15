// Operations data access (Phase 8): planning, reports and derived
// notifications. Thin wrappers over the Express API; isolation and
// every figure are computed server-side.

import { apiFetch } from "./api";
import type { AgencyReport, AppNotification, PlanningResult } from "./types";

export function fetchPlanning(
  from: string,
  to: string,
): Promise<PlanningResult> {
  const query = new URLSearchParams({ from, to });
  return apiFetch<PlanningResult>(`/api/agences/planning?${query}`);
}

export async function fetchAgencyReport(): Promise<AgencyReport> {
  const data = await apiFetch<{ report: AgencyReport }>(
    "/api/agences/rapports",
  );
  return data.report;
}

export async function fetchNotifications(): Promise<AppNotification[]> {
  const data = await apiFetch<{ notifications: AppNotification[] }>(
    "/api/notifications",
  );
  return data.notifications;
}
