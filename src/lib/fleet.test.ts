import { describe, expect, it } from "vitest";
import {
  documentBadgeLabel,
  expiryInfo,
  formatMileage,
  isValidPhotoUrl,
  normalizePlate,
  maintenanceDueLabel,
  maintenanceTypeLabel,
  validateMaintenanceForm,
  validateMaintenanceRecordForm,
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

describe("maintenance history form and due labels (v1.1)", () => {
  const validRecord = {
    service_date: "2026-11-01",
    type: "oil_change",
    odometer_km: "68000",
    provider: "Garage Atlas",
    cost: "450",
    notes: "",
    next_due_km: "78000",
    next_due_date: "2027-05-01",
  };

  it("accepts a complete vidange record", () => {
    expect(validateMaintenanceRecordForm(validRecord, TODAY)).toEqual({});
    expect(maintenanceTypeLabel("oil_change")).toBe("Vidange");
    expect(maintenanceTypeLabel("oil_change", "en")).toBe("Oil change");
  });

  it("refuses future dates and incoherent next-due", () => {
    expect(
      validateMaintenanceRecordForm(
        { ...validRecord, service_date: "2026-12-15" },
        TODAY,
      ).service_date,
    ).toBeTruthy();
    expect(
      validateMaintenanceRecordForm(
        { ...validRecord, next_due_km: "68000" },
        TODAY,
      ).next_due_km,
    ).toBeTruthy();
    expect(
      validateMaintenanceRecordForm(
        { ...validRecord, next_due_date: "2026-11-01" },
        TODAY,
      ).next_due_date,
    ).toBeTruthy();
    expect(
      validateMaintenanceRecordForm({ ...validRecord, cost: "-1" }, TODAY)
        .cost,
    ).toBeTruthy();
  });

  it("labels due states in French and English, hides superseded", () => {
    const due = (status: string, km: number | null, days: number | null) =>
      maintenanceDueLabel(
        { due: { status, km_remaining: km, days_remaining: days } } as never,
      );
    expect(due("due_soon", 500, null)).toContain("500 km");
    expect(due("overdue", -200, null)).toContain("En retard");
    expect(due("overdue", null, -3)).toContain("3 jours");
    expect(due("due_soon", null, 0)).toBe("Échéance aujourd'hui");
    expect(due("ok", 9000, 90)).toBe("Échéance à jour");
    expect(due("superseded", -200, -3)).toBeNull();
    expect(due("none", null, null)).toBeNull();
    expect(
      maintenanceDueLabel(
        {
          due: { status: "due_soon", km_remaining: 500, days_remaining: null },
        } as never,
        "en",
      ),
    ).toContain("Due in 500 km");
  });
});
