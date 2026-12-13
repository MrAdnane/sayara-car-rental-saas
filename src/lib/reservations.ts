// Pure reservation logic: status labels, which actions the UI may
// offer, and French date formatting. No React, no network —
// unit-tested in reservations.test.ts. The API re-checks every
// transition server-side; this layer only avoids offering buttons
// that would be refused.

import type { Reservation, ReservationStatus } from "./types";

export function reservationStatusLabel(status: ReservationStatus): string {
  switch (status) {
    case "pending":
      return "En attente de l'agence";
    case "confirmed":
      return "Confirmée";
    case "in_progress":
      return "Location en cours";
    case "completed":
      return "Terminée";
    case "rejected":
      return "Refusée par l'agence";
    case "cancelled_client":
      return "Annulée par vous";
    case "cancelled_agency":
      return "Annulée par l'agence";
    case "expired":
      return "Demande expirée";
    case "no_show":
      return "Non présenté";
  }
}

/** Dot colour family for the status badge (Sayara palette only). */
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
): ReservationAction[] {
  if (reservation.status === "pending" || reservation.status === "confirmed") {
    return [
      {
        status: "cancelled_client",
        label: "Annuler ma demande",
        kind: "danger",
        confirmText: "Confirmer l'annulation ?",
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
): ReservationAction[] {
  switch (reservation.status) {
    case "pending":
      return [
        { status: "confirmed", label: "Confirmer", kind: "primary" },
        {
          status: "rejected",
          label: "Refuser",
          kind: "danger",
          confirmText: "Refuser cette demande ?",
        },
      ];
    case "confirmed": {
      const earliest =
        new Date(reservation.starts_at).getTime() - 12 * 3_600_000;
      const tooEarly = now.getTime() < earliest;
      return [
        {
          status: "in_progress",
          label: "Démarrer la location",
          kind: "primary",
          disabled: tooEarly,
          disabledReason: tooEarly
            ? "Disponible le jour du départ (12 h avant au plus tôt)."
            : undefined,
        },
        {
          status: "cancelled_agency",
          label: "Annuler",
          kind: "danger",
          confirmText: "Annuler cette réservation confirmée ?",
        },
      ];
    }
    case "in_progress":
      return [
        { status: "completed", label: "Clôturer (retour)", kind: "primary" },
      ];
    default:
      return [];
  }
}

const dateFormatter = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Africa/Casablanca",
});

const dateTimeFormatter = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Africa/Casablanca",
});

/** "lun. 14 déc. 2026" — agency timezone, whatever the browser's is. */
export function formatReservationDate(iso: string): string {
  return dateFormatter.format(new Date(iso));
}

export function formatReservationDateTime(iso: string): string {
  return dateTimeFormatter.format(new Date(iso));
}

/** "Réponse de l'agence attendue avant le 14 déc., 21:00" or expired. */
export function holdExpiryText(
  reservation: Pick<Reservation, "status" | "hold_expires_at">,
  now = new Date(),
): string | null {
  if (reservation.status !== "pending" || !reservation.hold_expires_at) {
    return null;
  }
  const expiry = new Date(reservation.hold_expires_at);
  if (expiry.getTime() <= now.getTime()) {
    return "Délai de réponse dépassé : la demande va expirer.";
  }
  return `Réponse de l'agence attendue avant le ${formatReservationDateTime(reservation.hold_expires_at)}. Sans réponse, la demande expire et le véhicule est libéré.`;
}
