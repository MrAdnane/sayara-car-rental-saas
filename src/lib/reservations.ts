// Pure reservation logic: status labels, which actions the UI may
// offer, and French date formatting. No React, no network —
// unit-tested in reservations.test.ts. The API re-checks every
// transition server-side; this layer only avoids offering buttons
// that would be refused.

import { localeFor, translate, type Lang, type MessageKey } from "./i18n";
import type { Reservation, ReservationStatus } from "./types";

export function reservationStatusLabel(
  status: ReservationStatus,
  lang: Lang = "fr",
): string {
  return translate(lang, `reservation.status.${status}` as MessageKey);
}

/** Dot colour family for the status badge. */
export function reservationStatusTone(
  status: ReservationStatus,
): "green" | "sand" | "danger" | "muted" {
  switch (status) {
    case "confirmed":
    case "in_progress":
      return "green";
    case "pending":
      return "sand";
    case "rejected":
    case "cancelled_agency":
    case "no_show":
      return "danger";
    default:
      return "muted";
  }
}

export interface ReservationAction {
  status: ReservationStatus;
  label: string;
  kind: "primary" | "danger" | "quiet";
  /** Ask once more inline before sending (destructive actions). */
  confirmText?: string;
  disabled?: boolean;
  disabledReason?: string;
}

/** Actions a client may take on their own reservation. */
export function clientActions(
  reservation: Pick<Reservation, "status">,
  lang: Lang = "fr",
): ReservationAction[] {
  if (reservation.status === "pending" || reservation.status === "confirmed") {
    return [
      {
        status: "cancelled_client",
        label: translate(lang, "reservation.action.cancelMine"),
        kind: "danger",
        confirmText: translate(lang, "reservation.action.confirmCancel"),
      },
    ];
  }
  return [];
}

/**
 * Actions the owning agency may take. Pickup is offered from 12 hours
 * before the scheduled start, mirroring the API rule; before that the
 * button is present but disabled with the reason.
 */
export function agencyActions(
  reservation: Pick<Reservation, "status" | "starts_at">,
  now = new Date(),
  lang: Lang = "fr",
): ReservationAction[] {
  switch (reservation.status) {
    case "pending":
      return [
        { status: "confirmed", label: translate(lang, "reservation.action.confirm"), kind: "primary" },
        {
          status: "rejected",
          label: translate(lang, "reservation.action.refuse"),
          kind: "danger",
          confirmText: translate(lang, "reservation.action.confirmRefuse"),
        },
      ];
    case "confirmed": {
      const earliest =
        new Date(reservation.starts_at).getTime() - 12 * 3_600_000;
      const tooEarly = now.getTime() < earliest;
      return [
        {
          status: "in_progress",
          label: translate(lang, "reservation.action.start"),
          kind: "primary",
          disabled: tooEarly,
          disabledReason: tooEarly
            ? translate(lang, "reservation.action.startTooEarly")
            : undefined,
        },
        {
          status: "cancelled_agency",
          label: translate(lang, "reservation.action.cancel"),
          kind: "danger",
          confirmText: translate(lang, "reservation.action.confirmCancelAgency"),
        },
      ];
    }
    case "in_progress":
      return [
        { status: "completed", label: translate(lang, "reservation.action.complete"), kind: "primary" },
      ];
    default:
      return [];
  }
}

/** "lun. 14 déc. 2026" — agency timezone, whatever the browser's is. */
export function formatReservationDate(iso: string, lang: Lang = "fr"): string {
  return new Intl.DateTimeFormat(localeFor(lang), {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Casablanca",
  }).format(new Date(iso));
}

export function formatReservationDateTime(
  iso: string,
  lang: Lang = "fr",
): string {
  return new Intl.DateTimeFormat(localeFor(lang), {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Casablanca",
  }).format(new Date(iso));
}

/** "Réponse de l'agence attendue avant le 14 déc., 21:00" or expired. */
export function holdExpiryText(
  reservation: Pick<Reservation, "status" | "hold_expires_at">,
  now = new Date(),
  lang: Lang = "fr",
): string | null {
  if (reservation.status !== "pending" || !reservation.hold_expires_at) {
    return null;
  }
  const expiry = new Date(reservation.hold_expires_at);
  if (expiry.getTime() <= now.getTime()) {
    return translate(lang, "reservation.holdExpired");
  }
  return translate(lang, "reservation.holdUntil", {
    date: formatReservationDateTime(reservation.hold_expires_at, lang),
  });
}
