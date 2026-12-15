import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { Alert, Eyebrow, Spinner, btnPrimary, btnSecondary } from "../components/ui";
import { formatMad, fuelLabel, transmissionLabel } from "../lib/catalogue";
import { buildDocumentModel } from "../lib/document";
import { fetchReservationDocument } from "../lib/reservationsApi";
import {
  formatReservationDate,
  formatReservationDateTime,
  reservationStatusLabel,
} from "../lib/reservations";
import { homePathForRole } from "../lib/roles";
import type { ReservationDocument as DocumentData } from "../lib/types";
import { useLanguage } from "../i18n/LanguageContext";
import { daysLabel, localeFor, type MessageKey } from "../lib/i18n";

/**
 * Printable invoice / rental contract (v1.1). One page for both
 * parties: the API only answers the client owner and the owning
 * agency (404 otherwise, super admin included). Prices and deposit
 * are the booking-time snapshot; rental conditions are the agency's
 * current settings and are labelled as such on the page. Amounts
 * are in MAD with no tax claim. Print CSS (index.css) hides the
 * site chrome and forces white/black even in dark mode.
 */

function Row({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className="flex flex-wrap justify-between gap-x-6 gap-y-0.5 border-b border-line/60 py-2 text-sm last:border-b-0">
      <dt className="text-muted">{label}</dt>
      <dd className={strong ? "font-bold text-heading" : "font-medium text-ink"}>
        {value}
      </dd>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-8">
      <h2 className="font-display text-lg font-extrabold tracking-tight text-heading">
        {title}
      </h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function branchLine(
  branch: { name: string; city: string; address: string | null; phone: string | null } | null,
  agencyCity: string,
): string {
  if (!branch) return agencyCity;
  const parts = [branch.name, branch.city];
  if (branch.address) parts.push(branch.address);
  if (branch.phone) parts.push(branch.phone);
  return parts.join(" · ");
}

export function ReservationDocument() {
  const { id } = useParams();
  const { profile } = useAuth();
  const { lang, t } = useLanguage();
  const [document, setDocument] = useState<DocumentData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!id) return;
    fetchReservationDocument(id)
      .then((data) => {
        if (!cancelled) setDocument(data);
      })
      .catch((loadError: unknown) => {
        if (cancelled) return;
        const status =
          loadError && typeof loadError === "object" && "status" in loadError
            ? Number((loadError as { status: unknown }).status)
            : 0;
        if (status === 404) setNotFound(true);
        else {
          setError(
            loadError instanceof Error
              ? loadError.message
              : t("document.loadError"),
          );
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, lang]);

  if (notFound) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-4 px-5 py-14 sm:px-8">
        <Eyebrow>{t("document.title")}</Eyebrow>
        <Alert kind="info">{t("document.notFound")}</Alert>
        <Link to={homePathForRole(profile?.role)} className={btnSecondary}>
          {t("document.back")}
        </Link>
      </div>
    );
  }
  if (error) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-4 px-5 py-14 sm:px-8">
        <Alert kind="error">{error}</Alert>
        <Link to={homePathForRole(profile?.role)} className={btnSecondary}>
          {t("document.back")}
        </Link>
      </div>
    );
  }
  if (!document) {
    return (
      <div className="mx-auto w-full max-w-3xl px-5 py-14 sm:px-8">
        <Spinner label={t("document.loading")} />
      </div>
    );
  }

  const reservation = document.reservation;
  const model = buildDocumentModel(document);
  const generatedDate = new Intl.DateTimeFormat(localeFor(lang), {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Casablanca",
  }).format(new Date(document.generated_at));

  const inspectionLine = (
    inspection: typeof reservation.inspections.pickup,
  ): string | null => {
    if (!inspection) return null;
    const parts: string[] = [];
    if (inspection.odometer_km !== null) {
      parts.push(
        `${new Intl.NumberFormat(localeFor(lang)).format(inspection.odometer_km)} km`,
      );
    }
    if (inspection.fuel_level) {
      parts.push(
        t(`inspection.fuel.${inspection.fuel_level}` as MessageKey),
      );
    }
    if (inspection.notes) parts.push(inspection.notes);
    return parts.join(" · ");
  };
  const pickupInspection = inspectionLine(reservation.inspections.pickup);
  const returnInspection = inspectionLine(reservation.inspections.return);

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-8">
      {/* Screen-only toolbar; print CSS hides it. */}
      <div className="no-print mb-6 flex flex-wrap gap-3">
        <button
          type="button"
          className={btnPrimary}
          onClick={() => window.print()}
        >
          {t("document.print")}
        </button>
        <Link to={homePathForRole(profile?.role)} className={btnSecondary}>
          {t("document.back")}
        </Link>
      </div>

      <article className="print-document rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-10">
        <Eyebrow>Sayara</Eyebrow>
        <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-heading">
          {t("document.title")}
        </h1>
        <p className="mt-2 text-sm text-muted">
          {t("document.reference")} :{" "}
          <span className="font-mono text-xs">{reservation.id}</span>
        </p>
        <p className="mt-1 text-sm text-muted">
          {t("document.generatedBy", { date: generatedDate })}
        </p>

        <dl className="mt-6">
          <Row
            label={t("document.status")}
            value={reservationStatusLabel(reservation.status, lang)}
            strong
          />
          <Row
            label={t("document.agency")}
            value={`${reservation.agency.name} · ${reservation.agency.city}`}
          />
          <Row
            label={t("document.client")}
            value={`${reservation.client.full_name}${
              reservation.client.phone ? ` · ${reservation.client.phone}` : ""
            } · ${reservation.client.email}`}
          />
          <Row
            label={t("document.vehicle")}
            value={`${reservation.vehicle.brand} ${reservation.vehicle.model} ${reservation.vehicle.year} · ${transmissionLabel(reservation.vehicle.transmission, lang)} · ${fuelLabel(reservation.vehicle.fuel, lang)} · ${t("common.seats", { count: reservation.vehicle.seats })}`}
          />
          <Row
            label={t("document.plate")}
            value={reservation.vehicle.plate_number}
            strong
          />
          <Row
            label={t("document.pickupBranch")}
            value={branchLine(reservation.pickup_branch, reservation.agency.city)}
          />
          <Row
            label={t("document.returnBranch")}
            value={branchLine(reservation.return_branch, reservation.agency.city)}
          />
          <Row
            label={t("document.period")}
            value={`${formatReservationDate(reservation.starts_at, lang)} ${t("reservation.at9")} → ${formatReservationDate(reservation.ends_at, lang)} ${t("reservation.at9")}`}
          />
          <Row label={t("document.days")} value={daysLabel(lang, model.days)} />
        </dl>

        <Section title={t("document.total")}>
          <dl>
            <Row
              label={t("document.rentalLine", {
                days: daysLabel(lang, model.days),
                price: formatMad(model.dailyPrice, lang),
              })}
              value={formatMad(model.rentalSubtotal, lang)}
            />
            {document.options.map((option, index) => (
              <Row
                key={`${option.name}-${index}`}
                label={`${t("document.options")} — ${option.name}`}
                value={formatMad(option.price, lang)}
              />
            ))}
            <Row
              label={t("document.total")}
              value={formatMad(model.total, lang)}
              strong
            />
            <Row
              label={t("document.deposit")}
              value={formatMad(model.deposit, lang)}
            />
          </dl>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            {t("document.amountsNote")}
          </p>
        </Section>

        <Section title={t("document.payments")}>
          {reservation.payments.length === 0 ? (
            <p className="text-sm text-muted">{t("document.noPayments")}</p>
          ) : (
            <dl>
              {reservation.payments.map((payment) => (
                <Row
                  key={payment.id}
                  label={`${t(`payment.method.${payment.method}` as MessageKey)} · ${t(`payment.status.${payment.status}` as MessageKey)}${
                    payment.paid_at
                      ? ` · ${formatReservationDateTime(payment.paid_at, lang)}`
                      : ""
                  }`}
                  value={formatMad(payment.amount, lang)}
                />
              ))}
            </dl>
          )}
          <dl className="mt-2">
            <Row
              label={t("document.paidTotal")}
              value={formatMad(model.paidTotal, lang)}
            />
            <Row
              label={t("document.balance")}
              value={formatMad(model.balanceDue, lang)}
              strong
            />
          </dl>
        </Section>

        {(pickupInspection || returnInspection) && (
          <Section title={t("document.inspections")}>
            <dl>
              {pickupInspection && (
                <Row
                  label={t("document.inspectionPickup")}
                  value={pickupInspection}
                />
              )}
              {returnInspection && (
                <Row
                  label={t("document.inspectionReturn")}
                  value={returnInspection}
                />
              )}
            </dl>
            {model.drivenKm !== null && (
              <p className="mt-2 text-sm text-muted">
                {t("document.driven", {
                  count: new Intl.NumberFormat(localeFor(lang)).format(
                    model.drivenKm,
                  ),
                })}
              </p>
            )}
          </Section>
        )}

        <Section title={t("document.conditions")}>
          <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-ink">
            <li>
              {t("document.minAge", {
                count: document.conditions.min_driver_age,
              })}
            </li>
            <li>
              {t("document.minLicense", {
                count: document.conditions.min_license_years,
              })}
            </li>
            <li>
              {t("document.includedKm", {
                count: document.conditions.included_km_per_day,
                price: formatMad(document.conditions.extra_km_price, lang),
              })}
            </li>
            <li>
              {t("document.cancellation", {
                count: document.conditions.cancellation_free_hours,
              })}
            </li>
          </ul>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            {t("document.conditionsNote")}
          </p>
        </Section>

        <Section title={t("document.signatures")}>
          <div className="grid gap-8 sm:grid-cols-2">
            {[
              t("document.signAgency", { name: reservation.agency.name }),
              t("document.signClient", {
                name: reservation.client.full_name,
              }),
            ].map((label) => (
              <div key={label}>
                <p className="text-sm font-semibold text-ink">{label}</p>
                <div className="mt-14 border-b border-line" />
                <p className="mt-1.5 text-xs text-muted">
                  {t("document.signDate")}
                </p>
              </div>
            ))}
          </div>
        </Section>
      </article>
    </div>
  );
}
