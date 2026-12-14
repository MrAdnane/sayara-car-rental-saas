import { describe, expect, it } from "vitest";
import {
  documentBadgeLabel,
  expiryInfo,
  formatMileage,
  isValidPhotoUrl,
  normalizePlate,
  validateMaintenanceForm,
  validateVehicleForm,
  type VehicleFormValues,
} from "./fleet";

const TODAY = new Date(2026, 11, 14); // 14 December 2026, local

describe("document expiry status", () => {
  it("missing date is its own status", () => {
    expect(expiryInfo(null, TODAY)).toEqual({
      status: "missing",
      daysRemaining: null,
    });
    expect(expiryInfo("", TODAY).status).toBe("missing");
  });

  it("yesterday is expired, today and +30 days are expiring", () => {
    expect(expiryInfo("2026-12-13", TODAY)).toEqual({
      status: "expired",
      daysRemaining: -1,
    });
    expect(expiryInfo("2026-12-14", TODAY).status).toBe("expiring");
    expect(expiryInfo("2027-01-13", TODAY)).toEqual({
      status: "expiring",
      daysRemaining: 30,
    });
  });

  it("+31 days is ok", () => {
    expect(expiryInfo("2027-01-14", TODAY).status).toBe("ok");
  });

  it("badge labels say it in French", () => {
    expect(documentBadgeLabel("insurance", null, TODAY)).toContain(
      "date manquante",
    );
    expect(documentBadgeLabel("insurance", "2026-12-01", TODAY)).toContain(
      "expirée",
    );
    expect(
      documentBadgeLabel("technical_inspection", "2026-12-20", TODAY),
    ).toContain("expire dans 6 j");
    expect(documentBadgeLabel("insurance", "2027-06-01", TODAY)).toContain(
      "jusqu'au",
    );
  });
});

const validForm: VehicleFormValues = {
  brand: "Dacia",
  model: "Logan",
  year: "2023",
  plate_number: "48291-a-6",
  branch_id: "",
  category_id: "",
  transmission: "manual",
  fuel: "diesel",
  seats: "5",
  mileage_km: "68500",
  photo_url: "",
  daily_price: "250",
  deposit: "5000",
  status: "active",
  published: false,
  insurance_expires_at: "2027-10-01",
  technical_inspection_expires_at: "2027-08-01",
};

describe("vehicle form validation", () => {
  it("accepts a complete form and normalizes the plate", () => {
    expect(validateVehicleForm(validForm, TODAY)).toEqual({});
    expect(normalizePlate(" 48291 a 6 ")).toBe("48291-A-6");
  });

  it("rejects bad year, plate, seats, mileage and prices", () => {
    const errors = validateVehicleForm(
      {
        ...validForm,
        year: "1980",
        plate_number: "plaque!",
        seats: "20",
        mileage_km: "-5",
        daily_price: "0",
        deposit: "-100",
      },
      TODAY,
    );
    expect(errors.year).toBeTruthy();
    expect(errors.plate_number).toBeTruthy();
    expect(errors.seats).toBeTruthy();
    expect(errors.mileage_km).toBeTruthy();
    expect(errors.daily_price).toBeTruthy();
    expect(errors.deposit).toBeTruthy();
  });

  it("photo URL must be http(s) or empty", () => {
    expect(isValidPhotoUrl("")).toBe(true);
    expect(isValidPhotoUrl("https://example.com/car.jpg")).toBe(true);
    expect(isValidPhotoUrl("javascript:alert(1)")).toBe(false);
    expect(isValidPhotoUrl("pas une adresse")).toBe(false);
    expect(
      validateVehicleForm({ ...validForm, photo_url: "ftp://x/y.jpg" }, TODAY)
        .photo_url,
    ).toBeTruthy();
  });

  it("rejects impossible document dates", () => {
    const errors = validateVehicleForm(
      { ...validForm, insurance_expires_at: "2027-02-31" },
      TODAY,
    );
    expect(errors.insurance_expires_at).toBeTruthy();
  });
});

describe("maintenance form validation", () => {
  it("end must be after start, reason required, cost non-negative", () => {
    expect(
      validateMaintenanceForm({
        starts_at: "2026-12-20T09:00",
        ends_at: "2026-12-20T09:00",
        reason: "Vidange",
        cost: "",
      }).ends_at,
    ).toBeTruthy();
    expect(
      validateMaintenanceForm({
        starts_at: "2026-12-20T09:00",
        ends_at: "2026-12-21T09:00",
        reason: "",
        cost: "-10",
      }),
    ).toMatchObject({ reason: expect.any(String), cost: expect.any(String) });
    expect(
      validateMaintenanceForm({
        starts_at: "2026-12-20T09:00",
        ends_at: "2026-12-21T09:00",
        reason: "Vidange",
        cost: "450",
      }),
    ).toEqual({});
  });

  it("formats mileage in French", () => {
    expect(formatMileage(68500)).toMatch(/68.500 km/);
    expect(formatMileage(0)).toBe("Kilométrage non renseigné");
  });
});
