import { useState } from "react";
import { formatMad } from "../lib/catalogue";
import {
  agencyActions,
  clientActions,
  formatReservationDate,
  formatReservationDateTime,
  holdExpiryText,
  reservationStatusLabel,
  reservationStatusTone,
  type ReservationAction,
} from "../lib/reservations";
import type { Reservation, ReservationStatus } from "../lib/types";
import { btnDanger, btnQuiet, btnSmallPrimary } from "./ui";

const toneDot: Record<string, string> = {
  green: "bg-green",
  sand: "bg-sand",
  danger: "bg-danger",
  muted: "bg-muted",
};

export function ReservationStatusBadge({
  status,
}: {
  status: ReservationStatus;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink">
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${toneDot[reservationStatusTone(status)]}`}
      />
      {reservationStatusLabel(status)}
    </span>
  );
}

interface Props {
  reservation: Reservation;
  /** Whose screen this is: decides which actions are offered. */
  actor: "client" | "agency";
  onAction: (reservation: Reservation, status: ReservationStatus) => Promise<void>;
  busy: boolean;
}

/**
 * One reservation as an editorial row: vehicle, dates, money, status,
 * and the actions this actor may take. Destructive actions ask once
 * more inline instead of opening a modal.
 */
export function ReservationCard({ reservation, actor, onAction, busy }: Props) {
  const [confirming, setConfirming] = useState<ReservationStatus | null>(null);
  const actions: ReservationAction[] =
    actor === "client"
      ? clientActions(reservation)
      : agencyActions(reservation);
  const holdText = holdExpiryText(reservation);
  const days = Math.max(
    1,
    Math.round(
      (new Date(reservation.ends_at).getTime() -
        new Date(reservation.starts_at).getTime()) /
        86_400_000,
    ),
  );

  async function run(action: ReservationAction) {
    if (action.confirmText && confirming !== action.status) {
      setConfirming(action.status);
      return;
    }
    setConfirming(null);
    await onAction(reservation, action.status);
  }

  return (
    <article className="border-t border-line py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-xl font-semibold tracking-tight text-green-deep">
            {reservation.vehicle.brand} {reservation.vehicle.model}
            <span className="ml-2 align-middle text-sm font-medium text-muted">
              {reservation.vehicle.year}
            </span>
          </h3>
          <p className="mt-1 text-sm text-muted">
            {actor === "client"
              ? `${reservation.agency.name} · ${reservation.agency.city}`
              : `${reservation.client.full_name}${
                  reservation.client.phone ? ` · ${reservation.client.phone}` : ""
                } · ${reservation.client.email}`}
          </p>
        </div>
        <ReservationStatusBadge status={reservation.status} />
      </div>

      <dl className="mt-4 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
        <div className="flex flex-wrap justify-between gap-x-4">
          <dt className="text-muted">Départ</dt>
          <dd className="font-medium text-ink">
            {formatReservationDate(reservation.starts_at)} à 9 h
            {reservation.pickup_branch
              ? ` · ${reservation.pickup_branch.name}`
              : ""}
          </dd>
        </div>
        <div className="flex flex-wrap justify-between gap-x-4">
          <dt className="text-muted">Retour</dt>
          <dd className="font-medium text-ink">
            {formatReservationDate(reservation.ends_at)} à 9 h
            {reservation.return_branch
              ? ` · ${reservation.return_branch.name}`
              : ""}
          </dd>
        </div>
        <div className="flex flex-wrap justify-between gap-x-4">
          <dt className="text-muted">
            Total ({days} jour{days > 1 ? "s" : ""})
          </dt>
          <dd className="font-semibold text-ink">
            {formatMad(reservation.total_price)}
          </dd>
        </div>
        <div className="flex flex-wrap justify-between gap-x-4">
          <dt className="text-muted">Caution à l'agence</dt>
          <dd className="font-medium text-ink">
            {formatMad(reservation.deposit)}
          </dd>
        </div>
      </dl>

      <p className="mt-3 text-sm leading-relaxed text-muted">
        Paiement à l'agence au départ — aucun paiement en ligne pour le
        moment.
        {reservation.status === "pending" ||
        reservation.status === "confirmed"
          ? reservation.cancellation.within_free_window
            ? ` Annulation gratuite jusqu'au ${formatReservationDateTime(reservation.cancellation.free_until)}.`
            : " Le délai d'annulation gratuite est dépassé : des frais peuvent s'appliquer selon les conditions de l'agence."
          : ""}
      </p>
      {holdText && (
        <p className="mt-1 text-sm font-medium text-sand-ink">{holdText}</p>
      )}

      {actions.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {actions.map((action) => (
            <span key={action.status} className="inline-flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy || action.disabled}
                title={action.disabledReason}
                onClick={() => void run(action)}
                className={
                  action.kind === "primary"
                    ? btnSmallPrimary
                    : action.kind === "danger"
                      ? btnDanger
                      : btnQuiet
                }
              >
                {confirming === action.status
                  ? action.confirmText
                  : action.label}
              </button>
              {action.disabled && action.disabledReason && (
                <span className="text-xs text-muted">
                  {action.disabledReason}
                </span>
              )}
            </span>
          ))}
          {confirming && (
            <button
              type="button"
              className={btnQuiet}
              onClick={() => setConfirming(null)}
            >
              Garder ma réservation
            </button>
          )}
        </div>
      )}
    </article>
  );
}
