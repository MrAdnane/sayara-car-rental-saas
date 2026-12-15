import { describe, expect, it } from "vitest";
import {
  branchBodyFromForm,
  settingsBodyFromForm,
  settingsFormFromSettings,
  validateBranchForm,
  validateSettingsForm,
  type SettingsFormValues,
} from "./agencySettings";
import type { AgencySettings } from "./types";

const VALID: SettingsFormValues = {
  auto_confirm: false,
  hold_expiry_hours: "24",
  buffer_minutes: "120",
  min_driver_age: "21",
  min_license_years: "2",
  included_km_per_day: "250",
  extra_km_price: "2",
  cancellation_free_hours: "48",
  deposit_default: "5000",
};

describe("settings form validation (Phase 7)", () => {
  it("accepts the seeded Casa Wheels values", () => {
    expect(validateSettingsForm(VALID)).toEqual({});
    expect(validateSettingsForm(VALID, "en")).toEqual({});
  });

  it("rejects out-of-bounds, fractional integers and empty fields", () => {
    const errors = validateSettingsForm({
      ...VALID,
      hold_expiry_hours: "0",
      buffer_minutes: "1441",
      min_driver_age: "17",
      min_license_years: "2.5",
      included_km_per_day: "",
      extra_km_price: "100.01",
      cancellation_free_hours: "-1",
      deposit_default: "abc",
    });
    expect(Object.keys(errors).sort()).toEqual([
      "buffer_minutes",
      "cancellation_free_hours",
      "deposit_default",
      "extra_km_price",
      "hold_expiry_hours",
      "included_km_per_day",
      "min_driver_age",
      "min_license_years",
    ]);
  });

  it("accepts boundary values and decimal money", () => {
    expect(
      validateSettingsForm({
        ...VALID,
        hold_expiry_hours: "168",
        buffer_minutes: "0",
        extra_km_price: "1.50",
        deposit_default: "0",
      }),
    ).toEqual({});
  });

  it("round-trips settings -> form -> API body with real numbers", () => {
    const settings: AgencySettings = {
      agency_id: "a0000000-0000-4000-8000-000000000001",
      deposit_default: 5000,
      min_driver_age: 21,
      min_license_years: 2,
      cancellation_free_hours: 48,
      included_km_per_day: 250,
      extra_km_price: 1.5,
      buffer_minutes: 120,
      hold_expiry_hours: 24,
      auto_confirm: true,
      updated_at: "2026-12-15T00:00:00.000Z",
    };
    const body = settingsBodyFromForm(settingsFormFromSettings(settings));
    expect(body).toEqual({
      auto_confirm: true,
      hold_expiry_hours: 24,
      buffer_minutes: 120,
      min_driver_age: 21,
      min_license_years: 2,
      included_km_per_day: 250,
      extra_km_price: 1.5,
      cancellation_free_hours: 48,
      deposit_default: 5000,
    });
  });
});

describe("branch form validation (Phase 7)", () => {
  it("accepts a complete branch and an empty optional phone", () => {
    expect(
      validateBranchForm({
        name: "Casa Wheels - Centre",
        city: "Casablanca",
        address: "Boulevard Mohammed V",
        phone: "06 12 34 56 78",
      }),
    ).toEqual({});
    expect(
      validateBranchForm({ name: "Agence", city: "Agadir", address: "", phone: "" }),
    ).toEqual({});
  });

  it("rejects short name/city and a non-Moroccan phone", () => {
    const errors = validateBranchForm({
      name: "X",
      city: "",
      address: "a".repeat(201),
      phone: "123",
    });
    expect(Object.keys(errors).sort()).toEqual([
      "address",
      "city",
      "name",
      "phone",
    ]);
  });

  it("empty optional fields become null in the API body", () => {
    expect(
      branchBodyFromForm({
        name: "  Agence Test ",
        city: " Agadir ",
        address: " ",
        phone: "",
      }),
    ).toEqual({ name: "Agence Test", city: "Agadir", address: null, phone: null });
  });
});
