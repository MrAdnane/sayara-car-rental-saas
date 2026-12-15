// Pure agency-settings + branch form logic (Phase 7): bounds and
// validation shared by the two dashboard forms. No React, no
// network — unit-tested in agencySettings.test.ts. The API
// re-checks every bound server-side (agenceParametres.js); this
// layer only gives fast, friendly feedback next to each field.

import { translate, type Lang } from "./i18n";
import type { AgencyBranchDetail, AgencySettings } from "./types";

/** Bounds mirror backend/src/routes/agenceParametres.js exactly. */
export const SETTINGS_BOUNDS = {
  hold_expiry_hours: { min: 1, max: 168, integer: true },
  buffer_minutes: { min: 0, max: 1440, integer: true },
  min_driver_age: { min: 18, max: 99, integer: true },
  min_license_years: { min: 0, max: 50, integer: true },
  included_km_per_day: { min: 0, max: 2000, integer: true },
  extra_km_price: { min: 0, max: 100, integer: false },
  cancellation_free_hours: { min: 0, max: 720, integer: true },
  deposit_default: { min: 0, max: 100000, integer: false },
} as const;

export type SettingsNumberKey = keyof typeof SETTINGS_BOUNDS;

/** Form state: numbers stay strings until submit, like FleetManager. */
export interface SettingsFormValues {
  auto_confirm: boolean;
  hold_expiry_hours: string;
  buffer_minutes: string;
  min_driver_age: string;
  min_license_years: string;
  included_km_per_day: string;
  extra_km_price: string;
  cancellation_free_hours: string;
  deposit_default: string;
}

export type SettingsFormErrors = Partial<
  Record<SettingsNumberKey, string>
>;

export function settingsFormFromSettings(
  settings: AgencySettings,
): SettingsFormValues {
  return {
    auto_confirm: settings.auto_confirm,
    hold_expiry_hours: String(settings.hold_expiry_hours),
    buffer_minutes: String(settings.buffer_minutes),
    min_driver_age: String(settings.min_driver_age),
    min_license_years: String(settings.min_license_years),
    included_km_per_day: String(settings.included_km_per_day),
    extra_km_price: String(settings.extra_km_price),
    cancellation_free_hours: String(settings.cancellation_free_hours),
    deposit_default: String(settings.deposit_default),
  };
}

export function validateSettingsForm(
  values: SettingsFormValues,
  lang: Lang = "fr",
): SettingsFormErrors {
  const errors: SettingsFormErrors = {};
  for (const key of Object.keys(SETTINGS_BOUNDS) as SettingsNumberKey[]) {
    const bounds = SETTINGS_BOUNDS[key];
    const raw = values[key].trim();
    const value = Number(raw);
    if (
      raw === "" ||
      !Number.isFinite(value) ||
      (bounds.integer && !Number.isInteger(value)) ||
      value < bounds.min ||
      value > bounds.max
    ) {
      errors[key] = translate(lang, "settings.errorRange", {
        min: bounds.min,
        max: bounds.max,
      });
    }
  }
  return errors;
}

/** Form strings -> API body (numbers as numbers, strict server). */
export function settingsBodyFromForm(values: SettingsFormValues) {
  return {
    auto_confirm: values.auto_confirm,
    hold_expiry_hours: Number(values.hold_expiry_hours),
    buffer_minutes: Number(values.buffer_minutes),
    min_driver_age: Number(values.min_driver_age),
    min_license_years: Number(values.min_license_years),
    included_km_per_day: Number(values.included_km_per_day),
    extra_km_price: Number(values.extra_km_price),
    cancellation_free_hours: Number(values.cancellation_free_hours),
    deposit_default: Number(values.deposit_default),
  };
}

// ---------------------------------------------------------------------
// Branches
// ---------------------------------------------------------------------

export interface BranchFormValues {
  name: string;
  city: string;
  address: string;
  phone: string;
}

export type BranchFormErrors = Partial<Record<keyof BranchFormValues, string>>;

// Same Moroccan rule as the API: +212 or 0, then 5-7 and 8 digits.
const PHONE_RE = /^(\+212|0)[5-7]\d{8}$/;

export function branchFormFromBranch(
  branch: AgencyBranchDetail,
): BranchFormValues {
  return {
    name: branch.name,
    city: branch.city,
    address: branch.address ?? "",
    phone: branch.phone ?? "",
  };
}

export function validateBranchForm(
  values: BranchFormValues,
  lang: Lang = "fr",
): BranchFormErrors {
  const errors: BranchFormErrors = {};
  if (values.name.trim().length < 2 || values.name.trim().length > 80) {
    errors.name = translate(lang, "branch.errorName");
  }
  if (values.city.trim().length < 2 || values.city.trim().length > 80) {
    errors.city = translate(lang, "branch.errorCity");
  }
  if (values.address.trim().length > 200) {
    errors.address = translate(lang, "branch.errorAddress");
  }
  const phone = values.phone.replace(/[\s.-]/g, "");
  if (phone !== "" && !PHONE_RE.test(phone)) {
    errors.phone = translate(lang, "branch.errorPhone");
  }
  return errors;
}

/** Form strings -> API body. Empty optional fields become null. */
export function branchBodyFromForm(values: BranchFormValues) {
  return {
    name: values.name.trim(),
    city: values.city.trim(),
    address: values.address.trim() || null,
    phone: values.phone.trim() || null,
  };
}
