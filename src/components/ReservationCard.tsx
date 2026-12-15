import { useState } from "react";
import { Link } from "react-router-dom";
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
import type { InspectionInput } from "../lib/rental";
import type { Reservation, ReservationStatus } from "../lib/types";
import {
  InspectionForm,
  InspectionsBlock,
  PaymentsBlock,
} from "./ReservationOperations";
import { btnDanger, btnQuiet, btnSecondary, btnSmallPrimary } from "./ui";
import { useLanguage } from "../i18n/LanguageContext";
import { daysLabel } from "../lib/i18n";

const toneDot: Record<string, string> = {
  green: "bg-success",
  sand: "bg-amber",
  danger: "bg-danger",
  muted: "bg-muted",
};

export function ReservationStatusBadge({
  status,
}: {
  status: ReservationStatus;
}) {
  const { lang } = useLanguage();
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink">
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${toneDot[reservationStatusTone(status)]}`}
      />
      {reservationStatusLabel(status, lang)}
    </span>
  );
}

interface Props {
  reservation: Reservation;
  /** Whose screen this is: decides which actions are offered. */
  actor: "client" | "agency";
  onAction: (
    reservation: Reservation,
    status: ReservationStatus,
    inspection?: InspectionInput,
  ) => Promise<void>;
  /** Reload the list after a payment / inspection correction. */
  onChanged?: () => Promise<void>;
  busy: boolean;
}

/**
 * One reservation as a card: vehicle, dates, money, status,
 * and the actions this actor may take. Destructive actions ask once
 * more inline instead of opening a modal.
 */
export function ReservationCard({
  reservation,
  actor,
  onAction,
  onChanged,
  busy,
}: Props) {
  const { lang, t } = useLanguage();
  const [confirming, setConfirming] = useState<ReservationStatus | null>(null);
  // Pickup / return first open their inspection form (Phase 9):
  // the transition is only sent with odometer + fuel level.
  const [inspectionFor, setInspectionFor] = useState<
    "in_progress" | "completed" | null
  >(null);
  const actions: ReservationAction[] =
    actor === "client"
      ? clientActions(reservation, lang)
      : agencyActions(reservation, new Date(), lang);
  const holdText = holdExpiryText(reservation, new Date(), lang);
  const days = Math.max(
    1,
    Math.round(
      (new Date(reservation.ends_at).getTime() -
        new Date(reservation.starts_at).getTime()) /
        86_400_000,
    ),
  );

  async function run(action: ReservationAction) {
    if (
      actor === "agency" &&
      (action.status === "in_progress" || action.status === "completed")
    ) {
      setConfirming(null);
      setInspectionFor(action.status);
      return;
    }
    if (action.confirmText && confirming !== action.status) {
      setConfirming(action.status);
      return;
    }
    setConfirming(null);
    await onAction(reservation, action.status);
  }

  return (
    <article className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-xl font-extrabold tracking-tight text-heading">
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
          <dt className="text-muted">{t("reservation.pickup")}</dt>
          <dd className="font-medium text-ink">
            {formatReservationDate(reservation.starts_at, lang)} {t("reservation.at9")}
            {reservation.pickup_branch
              ? ` · ${reservation.pickup_branch.name}`
              : ""}
          </dd>
        </div>
        <div className="flex flex-wrap justify-between gap-x-4">
          <dt className="text-muted">{t("reservation.return")}</dt>
          <dd className="font-medium text-ink">
            {formatReservationDate(reservation.ends_at, lang)} {t("reservation.at9")}
            {reservation.return_branch
              ? ` · ${reservation.return_branch.name}`
              : ""}
          </dd>
        </div>
        <div className="flex flex-wrap justify-between gap-x-4">
          <dt className="text-muted">
            {t("reservation.total", { days: daysLabel(lang, days) })}
          </dt>
          <dd className="font-bold text-blue-ink">
            {formatMad(reservation.total_price, lang)}
          </dd>
        </div>
        <div className="flex flex-wrap justify-between gap-x-4">
          <dt className="text-muted">{t("reservation.depositAtAgency")}</dt>
          <dd className="font-medium text-ink">
            {formatMad(reservation.deposit, lang)}
          </dd>
        </div>
      </dl>

      <p className="mt-3 text-sm leading-relaxed text-muted">
        {reservation.balance_due > 0 ? t("reservation.paymentNote") : ""}
        {reservation.status === "pending" ||
        reservation.status === "confirmed"
          ? reservation.cancellation.within_free_window
            ? ` ${t("reservation.freeCancelUntil", {
                date: formatReservationDateTime(
                  reservation.cancellation.free_until,
                  lang,
                ),
              })}`
            : ` ${t("reservation.lateCancel")}`
          : ""}
      </p>
      {holdText && (
        <p className="mt-1 text-sm font-medium text-amber-ink">{holdText}</p>
      )}

      <InspectionsBlock
        reservation={reservation}
        actor={actor}
        busy={busy}
        onChanged={onChanged}
      />
      <PaymentsBlock
        reservation={reservation}
        actor={actor}
        busy={busy}
        onChanged={onChanged}
      />

      {inspectionFor && (
        <InspectionForm
          idPrefix={`insp-${reservation.id}-transition`}
          title={
            inspectionFor === "in_progress"
              ? t("inspection.startTitle")
              : t("inspection.completeTitle")
          }
          type={inspectionFor === "in_progress" ? "pickup" : "return"}
          pickupOdometer={
            reservation.inspections.pickup?.odometer_km ?? null
          }
          returnOdometer={
            reservation.inspections.return?.odometer_km ?? null
          }
          submitLabel={
            inspectionFor === "in_progress"
              ? t("reservation.action.start")
              : t("reservation.action.complete")
          }
          busy={busy}
          onSubmit={async (inspection) => {
            await onAction(reservation, inspectionFor, inspection);
            setInspectionFor(null);
          }}
          onCancel={() => setInspectionFor(null)}
        />
      )}

      {!inspectionFor && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Link
            to={`/reservations/${reservation.id}/document`}
            className={btnSecondary}
          >
            {t("reservation.document")}
          </Link>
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
              {t("reservation.keep")}
            </button>
          )}
        </div>
      )}
    </article>
  );
}
