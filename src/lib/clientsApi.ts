// Agency client files data access (v1.1): thin wrappers over the
// Express API. The files are derived server-side from reservations
// with the caller's agency only; search runs server-side too.

import { apiFetch } from "./api";
import { clientsPath } from "./agencyClients";
import type { AgencyClient, AgencyClientDetail } from "./types";

export async function fetchAgencyClients(
  search: string,
): Promise<AgencyClient[]> {
  const data = await apiFetch<{ clients: AgencyClient[] }>(
    clientsPath(search),
  );
  return data.clients;
}

export function fetchAgencyClientDetail(
  clientId: string,
): Promise<AgencyClientDetail> {
  return apiFetch<AgencyClientDetail>(`/api/agences/clients/${clientId}`);
}
