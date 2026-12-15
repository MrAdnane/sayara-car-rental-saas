// Pure rental-operations logic (Phase 9): inspections, manual
// payments, team and category form checks. No React, no network —
// unit-tested in rental.test.ts. The API re-checks every rule
// server-side; this layer only avoids offering actions that would
// be refused and gives fast, translated feedback.

import { translate, type Lang, type MessageKey } from "./i18n";
import type {
  FuelLevel,
  Payment,
  PaymentMethod,
  PaymentStatus,
  ReservationStatus,
} from "./types";

export const FUEL_LEVELS: FuelLevel[] = [
  "empty",
  "quarter",
  "half",
  "three_quarters",
  "full",
];

export const PAYMENT_METHODS: PaymentMethod[] = [
  "cash",
  "bank_transfer",
  "card_on_site",
];

export function fuelLevelLabel(level: FuelLevel, lang: Lang = "fr"): string {
  return translate(lang, `inspection.fuel.${level}` as MessageKey);
}

export function paymentMethodLabel(
  method: PaymentMethod,
  lang: Lang = "fr",
): string {
  return translate(lang, `payment.method.${method}` as MessageKey);
}

/**
 * deposit_paid means "partially paid" here — it has nothing to do
 * with the caution (deposit), which is separate money held at the
 * agency. The label says so plainly.
 */
export function paymentStatusLabel(
  status: PaymentStatus,
  lang: Lang = "fr",
): string {
  return translate(lang, `payment.status.${status}` as MessageKey);
}

/** Money in centimes, so float drift never shows a phantom balance. */
export function toCentimes(amount: number): number {
  return Math.round(amount * 100);
}

export function paidTotal(payments: Pick<Payment, "amount" | "status">[]): number {
  const centimes = payments
    .filter((payment) => payment.status === "paid")
    .reduce((sum, payment) => sum + toCentimes(payment.amount), 0);
  return centimes / 100;
}

export function balanceDue(
  totalPrice: number,
  payments: Pick<Payment, "amount" | "status">[],
): number {
  return Math.max(0, toCentimes(totalPrice) - toCentimes(paidTotal(payments))) / 100;
}

/** unpaid / deposit_paid (= partially paid) / paid, mirroring the API. */
export function paymentStatusFor(
  totalPrice: number,
  paid: number,
): PaymentStatus {
  if (toCentimes(paid) <= 0) return "unpaid";
  if (toCentimes(paid) >= toCentimes(totalPrice)) return "paid";
  return "deposit_paid";
}

/**
 * Money is recorded once the rental is real: confirmed, in
 * progress or completed. Never on a pending request (not accepted
 * yet) or a closed-without-fee-policy status. Mirrors the API.
 */
export function canRecordPayment(status: ReservationStatus): boolean {
  return (
    status === "confirmed" || status === "in_progress" || status === "completed"
  );
}

// ---------------------------------------------------------------------
// Inspection form
// ---------------------------------------------------------------------

export interface InspectionFormValues {
  odometer_km: string;
  fuel_level: FuelLevel;
  notes: string;
}

export interface InspectionInput {
  odometer_km: number;
  fuel_level: FuelLevel;
  notes: string;
}

export type InspectionFormErrors = Partial<
  Record<"odometer_km" | "notes", string>
>;

/**
 * Validate the pickup/return form. `pickupOdometer` is the known
 * pickup reading when validating a return (or correcting either
 * side): the return reading can never be lower.
 */
export function validateInspectionForm(
  values: InspectionFormValues,
  lang: Lang = "fr",
  pickupOdometer: number | null = null,
  type: "pickup" | "return" = "pickup",
  returnOdometer: number | null = null,
): InspectionFormErrors {
  const errors: InspectionFormErrors = {};
  const odometer = Number(values.odometer_km);
  if (
    values.odometer_km.trim() === "" ||
    !Number.isInteger(odometer) ||
    odometer < 0 ||
    odometer > 2_000_000
  ) {
    errors.odometer_km = translate(lang, "inspection.errorOdometer");
  } else if (
    type === "return" &&
    pickupOdometer !== null &&
    odometer < pickupOdometer
  ) {
    errors.odometer_km = translate(lang, "inspection.errorReturnLower", {
      count: pickupOdometer,
    });
  } else if (
    type === "pickup" &&
    returnOdometer !== null &&
    returnOdometer < odometer
  ) {
    errors.odometer_km = translate(lang, "inspection.errorReturnLower", {
      count: odometer,
    });
  }
  if (values.notes.trim().length > 500) {
    errors.notes = translate(lang, "inspection.errorNotes");
  }
  return errors;
}

export function inspectionInputFromForm(
  values: InspectionFormValues,
): InspectionInput {
  return {
    odometer_km: Number(values.odometer_km),
    fuel_level: values.fuel_level,
    notes: values.notes.trim(),
  };
}

// ---------------------------------------------------------------------
// Payment form
// ---------------------------------------------------------------------

export interface PaymentFormValues {
  amount: string;
  method: PaymentMethod;
  /** YYYY-MM-DD or empty (= today). */
  paid_at: string;
}

export type PaymentFormErrors = Partial<Record<"amount" | "paid_at", string>>;

/** Today in Morocco as YYYY-MM-DD, for the future-date check. */
export function todayInCasablanca(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Casablanca",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const byType = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${byType.year}-${byType.month}-${byType.day}`;
}

export function validatePaymentForm(
  values: PaymentFormValues,
  balance: number,
  lang: Lang = "fr",
  formatAmount: (amount: number) => string = (amount) => `${amount} MAD`,
  today: string = todayInCasablanca(),
): PaymentFormErrors {
  const errors: PaymentFormErrors = {};
  const amount = Number(values.amount);
  if (values.amount.trim() === "" || !Number.isFinite(amount) || amount <= 0) {
    errors.amount = translate(lang, "payment.errorAmount");
  } else if (toCentimes(amount) > toCentimes(balance)) {
    errors.amount = translate(lang, "payment.errorOverBalance", {
      amount: formatAmount(balance),
    });
  }
  if (values.paid_at && values.paid_at > today) {
    errors.paid_at = translate(lang, "payment.errorDate");
  }
  return errors;
}

// ---------------------------------------------------------------------
// Team / category forms
// ---------------------------------------------------------------------

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateTeamEmail(email: string, lang: Lang = "fr"): string | null {
  return EMAIL_RE.test(email.trim())
    ? null
    : translate(lang, "team.errorEmail");
}

export function validateCategoryName(
  name: string,
  lang: Lang = "fr",
): string | null {
  const trimmed = name.trim();
  return trimmed.length >= 2 && trimmed.length <= 60
    ? null
    : translate(lang, "categoryAdmin.errorName");
}
