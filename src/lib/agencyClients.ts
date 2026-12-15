// Pure helpers for the agency client files (v1.1). The API derives
// the files from reservations with the caller's agency only and
// does the searching server-side; this layer only builds the query
// path and small display figures. Unit-tested in
// agencyClients.test.ts.

import type { AgencyClient } from "./types";

/** GET path for the client list, with the trimmed search term. */
export function clientsPath(search: string): string {
  const query = search.trim().slice(0, 80);
  return query
    ? `/api/agences/clients?q=${encodeURIComponent(query)}`
    : "/api/agences/clients";
}

export interface ClientsSummary {
  clients: number;
  completedRentals: number;
  totalSpentCompleted: number;
}

/** Header figures over the currently listed (possibly filtered) files. */
export function summarizeClients(
  clients: AgencyClient[],
): ClientsSummary {
  return {
    clients: clients.length,
    completedRentals: clients.reduce(
      (sum, client) => sum + client.completed_count,
      0,
    ),
    totalSpentCompleted:
      clients.reduce(
        (sum, client) =>
          sum + Math.round(client.total_spent_completed * 100),
        0,
      ) / 100,
  };
}
