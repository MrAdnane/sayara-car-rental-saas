// Pure shaping for the printable invoice / contract (v1.1).
// The API sends the reservation (booking-time price snapshot,
// payments, inspections) plus options and the agency's current
// conditions; this layer derives the printed figures. Money is
// handled in centimes so float drift never shows on paper.
// No React, no network — unit-tested in document.test.ts.

import type { ReservationDocument } from "./types";

export interface DocumentModel {
  /** Rental days, same rule as the pricing trigger: ceil, min 1. */
  days: number;
  dailyPrice: number;
  /** days x daily price snapshot. */
  rentalSubtotal: number;
  optionsTotal: number;
  /** API total (snapshot); equals subtotal + options in practice. */
  total: number;
  /** Deposit held at the agency — never part of the total. */
  deposit: number;
  paidTotal: number;
  balanceDue: number;
  /** Return odometer - pickup odometer, when both are known. */
  drivenKm: number | null;
}

function toCentimes(amount: number): number {
  return Math.round(Number(amount) * 100);
}

export function rentalDaysFromInstants(
  startsAt: string,
  endsAt: string,
): number {
  const ms = new Date(endsAt).getTime() - new Date(startsAt).getTime();
  return Math.max(1, Math.ceil(ms / 86_400_000));
}

export function buildDocumentModel(
  document: ReservationDocument,
): DocumentModel {
  const reservation = document.reservation;
  const days = rentalDaysFromInstants(
    reservation.starts_at,
    reservation.ends_at,
  );
  const dailyPrice = Number(reservation.daily_price_snapshot);
  const rentalSubtotal =
    (toCentimes(dailyPrice) * days) / 100;
  const optionsTotal =
    document.options.reduce(
      (sum, option) => sum + toCentimes(option.price),
      0,
    ) / 100;
  const total = Number(reservation.total_price);
  const paidTotal = Number(reservation.paid_total);
  // Recompute the balance from total - paid (centimes, never
  // negative) instead of trusting a second figure blindly.
  const balanceDue =
    Math.max(0, toCentimes(total) - toCentimes(paidTotal)) / 100;

  const pickupKm = reservation.inspections.pickup?.odometer_km ?? null;
  const returnKm = reservation.inspections.return?.odometer_km ?? null;
  const drivenKm =
    pickupKm !== null && returnKm !== null && returnKm >= pickupKm
      ? returnKm - pickupKm
      : null;

  return {
    days,
    dailyPrice,
    rentalSubtotal,
    optionsTotal,
    total,
    deposit: Number(reservation.deposit),
    paidTotal,
    balanceDue,
    drivenKm,
  };
}
