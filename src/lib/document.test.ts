import { describe, expect, it } from "vitest";
import { buildDocumentModel, rentalDaysFromInstants } from "./document";
import type { ReservationDocument } from "./types";

function makeDocument(
  overrides: Partial<ReservationDocument["reservation"]> = {},
  options: ReservationDocument["options"] = [{ name: "GPS", price: 100 }],
): ReservationDocument {
  return {
    generated_at: "2026-12-15T10:00:00.000Z",
    options,
    conditions: {
      source: "current_agency_settings",
      min_driver_age: 21,
      min_license_years: 2,
      included_km_per_day: 250,
      extra_km_price: 2,
      cancellation_free_hours: 48,
    },
    reservation: {
      id: "r1",
      status: "completed",
      starts_at: "2026-12-10T08:00:00.000Z",
      ends_at: "2026-12-12T08:00:00.000Z",
      daily_price_snapshot: 300,
      options_total: 100,
      total_price: 700,
      deposit: 6000,
      payment_status: "deposit_paid",
      hold_expires_at: null,
      created_at: "2026-12-01T10:00:00.000Z",
      updated_at: "2026-12-12T10:00:00.000Z",
      vehicle: {
        id: "v1",
        brand: "Renault",
        model: "Clio",
        year: 2024,
        category_name: "Compacte",
        plate_number: "51734-B-6",
        transmission: "manual",
        fuel: "petrol",
        seats: 5,
      },
      agency: { id: "a1", name: "Casa Wheels", city: "Casablanca", currency: "MAD" },
      pickup_branch: null,
      return_branch: null,
      client: {
        id: "c1",
        full_name: "Amina Benali",
        email: "amina@test.ma",
        phone: "0612345678",
      },
      inspections: {
        pickup: {
          id: "i1", type: "pickup", odometer_km: 41200,
          fuel_level: "full", notes: "", created_at: "2026-12-10T08:05:00.000Z",
        },
        return: {
          id: "i2", type: "return", odometer_km: 41650,
          fuel_level: "three_quarters", notes: "",
          created_at: "2026-12-12T08:05:00.000Z",
        },
      },
      payments: [],
      paid_total: 200,
      balance_due: 500,
      cancellation: {
        free_hours: 48,
        free_until: "2026-12-08T08:00:00.000Z",
        within_free_window: false,
      },
      ...overrides,
    },
  };
}

describe("rentalDaysFromInstants", () => {
  it("counts whole days, ceil for partial, minimum 1", () => {
    expect(
      rentalDaysFromInstants("2026-12-10T08:00:00Z", "2026-12-12T08:00:00Z"),
    ).toBe(2);
    expect(
      rentalDaysFromInstants("2026-12-10T08:00:00Z", "2026-12-12T09:00:00Z"),
    ).toBe(3);
    expect(
      rentalDaysFromInstants("2026-12-10T08:00:00Z", "2026-12-10T20:00:00Z"),
    ).toBe(1);
  });
});

describe("buildDocumentModel", () => {
  it("derives days, subtotal, options, balance and driven km", () => {
    const model = buildDocumentModel(makeDocument());
    expect(model.days).toBe(2);
    expect(model.rentalSubtotal).toBe(600);
    expect(model.optionsTotal).toBe(100);
    expect(model.total).toBe(700);
    expect(model.deposit).toBe(6000); // separate, never in the total
    expect(model.paidTotal).toBe(200);
    expect(model.balanceDue).toBe(500);
    expect(model.drivenKm).toBe(450);
  });

  it("balance never goes negative and centimes do not drift", () => {
    const model = buildDocumentModel(
      makeDocument(
        { total_price: 100.1, paid_total: 100.2, daily_price_snapshot: 50.05 },
        [],
      ),
    );
    expect(model.balanceDue).toBe(0);
    expect(model.rentalSubtotal).toBe(100.1);
    expect(model.optionsTotal).toBe(0);
  });

  it("driven km is null without both inspections", () => {
    const model = buildDocumentModel(
      makeDocument({
        inspections: { pickup: null, return: null },
      }),
    );
    expect(model.drivenKm).toBeNull();
  });
});
