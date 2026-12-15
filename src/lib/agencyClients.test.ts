import { describe, expect, it } from "vitest";
import { clientsPath, summarizeClients } from "./agencyClients";
import type { AgencyClient } from "./types";

function client(overrides: Partial<AgencyClient>): AgencyClient {
  return {
    id: "c1",
    full_name: "Amina Benali",
    email: "amina@test.ma",
    phone: "0612345678",
    reservations_count: 2,
    completed_count: 1,
    last_reservation_starts_at: "2026-12-10T08:00:00.000Z",
    total_spent_completed: 750,
    ...overrides,
  };
}

describe("clientsPath", () => {
  it("omits the query when the search is empty", () => {
    expect(clientsPath("")).toBe("/api/agences/clients");
    expect(clientsPath("   ")).toBe("/api/agences/clients");
  });

  it("encodes the trimmed search term", () => {
    expect(clientsPath(" amina benali ")).toBe(
      "/api/agences/clients?q=amina%20benali",
    );
    expect(clientsPath("a&b")).toBe("/api/agences/clients?q=a%26b");
  });
});

describe("summarizeClients", () => {
  it("sums completed rentals and totals in centimes", () => {
    const summary = summarizeClients([
      client({ completed_count: 2, total_spent_completed: 750.1 }),
      client({ id: "c2", completed_count: 1, total_spent_completed: 440.2 }),
    ]);
    expect(summary).toEqual({
      clients: 2,
      completedRentals: 3,
      totalSpentCompleted: 1190.3,
    });
  });

  it("empty list is an honest zero", () => {
    expect(summarizeClients([])).toEqual({
      clients: 0,
      completedRentals: 0,
      totalSpentCompleted: 0,
    });
  });
});
