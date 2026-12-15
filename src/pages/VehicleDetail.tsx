import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { VehiclePhoto } from "../components/VehiclePhoto";
import {
  Alert,
  Eyebrow,
  Field,
  Spinner,
  btnPrimary,
} from "../components/ui";
import {
  estimateTotal,
  filtersFromSearchParams,
  formatMad,
  fuelLabel,
  rentalDays,
  transmissionLabel,
  validateSearchDates,
} from "../lib/catalogue";
import {
  fetchVehicleDetail,
  type VehicleDetailResult,
} from "../lib/catalogueApi";
import { searchInstants } from "../lib/catalogue";
import { createReservation } from "../lib/reservationsApi";
import { formatReservationDateTime } from "../lib/reservations";
import { formatMileage } from "../lib/fleet";
import { useLanguage } from "../i18n/LanguageContext";
import { categoryLabel, daysLabel } from "../lib/i18n";
import { buildGalleryUrls, isLocalPhoto } from "../lib/photos";

const PHOTO_CREDITS_URL =
  "https://github.com/MrAdnane/sayara-car-rental-saas/blob/main/docs/PHOTO-CREDITS.md";
import type { Reservation } from "../lib/types";

function SpecRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5 border-t border-line py-3">
      <dt className="text-sm font-semibold uppercase tracking-[0.12em] text-muted">
        {label}
      </dt>
      <dd className="font-medium text-ink">{value}</dd>
    </div>
  );
}

export function VehicleDetail() {
  const { lang, t } = useLanguage();
  const { id = "" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramsKey = searchParams.toString();
  const filters = useMemo(
    () => filtersFromSearchParams(new URLSearchParams(paramsKey)),
    [paramsKey],
  );
  const { user, loading: authLoading } = useAuth();
  const location = useLocation();
  const [pickup, setPickup] = useState(filters.pickup);
  const [returnDate, setReturnDate] = useState(filters.returnDate);
  const [result, setResult] = useState<VehicleDetailResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  const [booking, setBooking] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [booked, setBooked] = useState<Reservation | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState(0);

  useEffect(() => {
    setSelectedPhoto(0);
  }, [id]);

  useEffect(() => {
    setPickup(filters.pickup);
    setReturnDate(filters.returnDate);
  }, [filters.pickup, filters.returnDate]);

  const dateErrors = validateSearchDates(filters.pickup, filters.returnDate, new Date(), lang);
  const datesValid = !dateErrors.pickup && !dateErrors.returnDate;
  const days = rentalDays(filters.pickup, filters.returnDate);

  useEffect(() => {
    if (!datesValid) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchVehicleDetail(id, filters)
      .then((next) => {
        if (!cancelled) setResult(next);
      })
      .catch(() => {
        if (!cancelled) {
          setResult(null);
          setError(t("detail.loadError"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // filters is rebuilt from the URL; paramsKey identifies the search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, paramsKey, reloadCount, datesValid]);

  function handleDates(event: FormEvent) {
    event.preventDefault();
    setSearchParams({ depart: pickup, retour: returnDate });
  }

  async function handleBooking() {
    if (!vehicle) return;
    const errors = validateSearchDates(pickup, returnDate, new Date(), lang);
    if (errors.pickup || errors.returnDate) {
      setBookingError(errors.pickup ?? errors.returnDate ?? null);
      return;
    }
    setBooking(true);
    setBookingError(null);
    try {
      const { startsAt, endsAt } = searchInstants(pickup, returnDate);
      const reservation = await createReservation({
        vehicleId: vehicle.vehicle_id,
        startsAt,
        endsAt,
      });
      setBooked(reservation);
    } catch (error) {
      setBookingError(
        error instanceof Error
          ? error.message
          : t("detail.bookingError"),
      );
    } finally {
      setBooking(false);
    }
  }

  const backSearch = new URLSearchParams({
    depart: filters.pickup,
    retour: filters.returnDate,
  }).toString();

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-7xl px-5 py-14 sm:px-8">
        <Spinner label={t("detail.loading")} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto w-full max-w-3xl space-y-5 px-5 py-14 sm:px-8">
        <Alert kind="error">{error}</Alert>
        <button
          type="button"
          className={btnPrimary}
          onClick={() => setReloadCount((count) => count + 1)}
        >
          {t("common.retry")}
        </button>
      </div>
    );
  }

  const vehicle = result?.vehicle ?? null;

  if (!vehicle) {
    return (
      <div className="mx-auto w-full max-w-3xl px-5 py-14 sm:px-8">
        <Eyebrow>{t("detail.goneEyebrow")}</Eyebrow>
        <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight text-heading">
          {t("detail.goneTitle")}
        </h1>
        <p className="mt-3 leading-relaxed text-muted">{t("detail.goneText")}</p>
        <Link
          to={{ pathname: "/vehicules", search: backSearch }}
          className={`${btnPrimary} mt-6`}
        >
          {t("detail.seeAvailable")}
        </Link>
      </div>
    );
  }

  const selectedDays = rentalDays(pickup, returnDate);
  const total = estimateTotal(vehicle, selectedDays > 0 ? selectedDays : days);
  const formErrors = validateSearchDates(pickup, returnDate, new Date(), lang);

  return (
    <>
      <section className="bg-navy text-white">
        <div className="mx-auto w-full max-w-7xl px-5 py-10 sm:px-8 sm:py-12">
          <Link
            to={{ pathname: "/vehicules", search: backSearch }}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-cloud-muted underline decoration-amber decoration-2 underline-offset-4 transition hover:text-white"
          >
            {t("detail.back")}
          </Link>
          <div className="mt-6">
            <Eyebrow onDark>
              {vehicle.city} · {vehicle.agency_name}
            </Eyebrow>
            <h1 className="mt-3 font-display text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl">
              {vehicle.brand} {vehicle.model}
              <span className="ml-3 align-middle text-xl font-semibold text-cloud-muted">
                {vehicle.year}
              </span>
            </h1>
            <p className="mt-3 flex flex-wrap gap-1.5 text-xs font-semibold text-white">
              {vehicle.category_name && (
                <span className="rounded-full bg-navy-3 px-2.5 py-1 text-amber">
                  {categoryLabel(lang, vehicle.category_name)}
                </span>
              )}
              <span className="rounded-full bg-navy-3 px-2.5 py-1">
                {transmissionLabel(vehicle.transmission, lang)}
              </span>
              <span className="rounded-full bg-navy-3 px-2.5 py-1">
                {fuelLabel(vehicle.fuel, lang)}
              </span>
              <span className="rounded-full bg-navy-3 px-2.5 py-1">
                {t("common.seats", { count: vehicle.seats })}
              </span>
              {vehicle.branch_name && (
                <span className="rounded-full bg-navy-3 px-2.5 py-1">
                  {vehicle.branch_name}
                </span>
              )}
            </p>
          </div>
          {result?.demo && (
            <div className="mt-6 max-w-3xl">
              <Alert kind="info">{t("detail.demo")}</Alert>
            </div>
          )}
        </div>
      </section>

      <div className="mx-auto grid w-full max-w-7xl gap-12 px-5 py-10 sm:px-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16 lg:py-14">
        <div>
          {(() => {
            const galleryUrls = buildGalleryUrls(
              vehicle.photo_url,
              result?.photos ?? [],
            );
            const mainPhoto =
              galleryUrls[Math.min(selectedPhoto, galleryUrls.length - 1)] ??
              null;
            return (
              <>
                <div className="overflow-hidden rounded-2xl border border-line bg-mist shadow-sm">
                  <VehiclePhoto vehicle={vehicle} src={mainPhoto} />
                </div>
                {galleryUrls.length > 1 && (
                  <div
                    role="group"
                    aria-label={t("detail.galleryLabel")}
                    className="mt-3 flex flex-wrap gap-2"
                  >
                    {galleryUrls.map((url, index) => (
                      <button
                        key={`${index}-${url.slice(0, 64)}`}
                        type="button"
                        aria-pressed={index === selectedPhoto}
                        aria-label={t("detail.photoNumber", {
                          number: index + 1,
                        })}
                        onClick={() => setSelectedPhoto(index)}
                        className={`min-h-11 w-20 overflow-hidden rounded-lg border-2 transition ${
                          index === selectedPhoto
                            ? "border-amber"
                            : "border-line opacity-75 hover:opacity-100"
                        }`}
                      >
                        <img
                          src={url}
                          alt=""
                          loading="lazy"
                          className="aspect-[16/10] w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </>
            );
          })()}
          <p className="mt-3 text-xs leading-relaxed text-muted">
            {isLocalPhoto(vehicle.photo_url) ? (
              <>
                {t("detail.photoIllustration")}{" "}
                <a
                  href={PHOTO_CREDITS_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-heading underline decoration-amber decoration-2 underline-offset-4"
                >
                  {t("detail.photoCredits")}
                </a>
              </>
            ) : vehicle.photo_url ? (
              t("detail.photoByAgency")
            ) : (
              t("detail.silhouetteNote")
            )}
          </p>

          <h2 className="mt-12 font-display text-2xl font-extrabold tracking-tight text-heading">
            {t("detail.conditions")}
          </h2>
          <dl className="mt-4">
            <SpecRow label={t("detail.minAge")} value={t("detail.years", { count: vehicle.min_driver_age })} />
            <SpecRow label={t("detail.licenseYears")} value={t("detail.years", { count: vehicle.min_license_years })} />
            <SpecRow
              label={t("detail.includedKm")}
              value={t("detail.kmPerDay", { count: vehicle.included_km_per_day })}
            />
            <SpecRow
              label={t("detail.extraKm")}
              value={formatMad(Number(vehicle.extra_km_price), lang)}
            />
            <SpecRow
              label={t("detail.mileage")}
              value={
                vehicle.mileage_km > 0
                  ? formatMileage(vehicle.mileage_km, lang)
                  : t("detail.notProvided")
              }
            />
            <SpecRow label={t("common.deposit")} value={formatMad(Number(vehicle.deposit), lang)} />
            <SpecRow
              label={t("detail.freeCancel")}
              value={t("detail.freeCancelValue", {
                hours: vehicle.cancellation_free_hours,
              })}
            />
            <SpecRow
              label={t("detail.confirmation")}
              value={
                vehicle.auto_confirm
                  ? t("detail.confirmAuto")
                  : t("detail.confirmManual")
              }
            />
            <div className="border-t border-line" />
          </dl>
          <p className="mt-4 text-sm leading-relaxed text-muted">
            {t("detail.documentsNote")}
          </p>
        </div>

        <aside>
          <div className="rounded-2xl border border-line border-t-4 border-t-amber bg-surface p-6 shadow-xl lg:sticky lg:top-24">
            <p>
              <span className="font-display text-4xl font-extrabold tracking-tight text-heading">
                {formatMad(Number(vehicle.daily_price), lang)}
              </span>{" "}
              <span className="text-muted">{t("common.perDay")}</span>
            </p>

            <form onSubmit={handleDates} className="mt-6 grid gap-4 sm:grid-cols-2">
              <Field
                id="fiche-depart"
                label={t("search.pickup")}
                type="date"
                value={pickup}
                error={formErrors.pickup}
                onChange={(e) => setPickup(e.target.value)}
              />
              <Field
                id="fiche-retour"
                label={t("search.return")}
                type="date"
                value={returnDate}
                error={formErrors.returnDate}
                onChange={(e) => setReturnDate(e.target.value)}
              />
              <button type="submit" className={`${btnPrimary} sm:col-span-2`}>
                {t("detail.checkDates")}
              </button>
            </form>

            {!datesValid ? (
              <div className="mt-5">
                <Alert kind="error">
                  {dateErrors.pickup ?? dateErrors.returnDate}
                </Alert>
              </div>
            ) : (
              <>
                <dl className="mt-6">
                  <SpecRow
                    label={`${formatMad(Number(vehicle.daily_price), lang)} × ${daysLabel(lang, selectedDays > 0 ? selectedDays : days)}`}
                    value={formatMad(total, lang)}
                  />
                  <SpecRow
                    label={t("detail.depositAtAgency")}
                    value={formatMad(Number(vehicle.deposit), lang)}
                  />
                  <div className="flex flex-wrap items-baseline justify-between gap-x-6 border-t-2 border-heading/70 py-3">
                    <dt className="font-semibold text-ink">
                      {t("detail.totalEstimate")}
                    </dt>
                    <dd className="font-display text-2xl font-extrabold text-heading">
                      {formatMad(total, lang)}
                    </dd>
                  </div>
                </dl>
                <p className="text-sm leading-relaxed text-muted">
                  {t("detail.estimateNote")}
                </p>

                <div className="mt-6 space-y-3">
                  {bookingError && <Alert kind="error">{bookingError}</Alert>}
                  {booked ? (
                    <>
                      <Alert kind="success">
                        {booked.status === "confirmed"
                          ? t("detail.bookedConfirmed", {
                              agency: booked.agency.name,
                              total: formatMad(booked.total_price, lang),
                              deposit: formatMad(booked.deposit, lang),
                            })
                          : t("detail.bookedPending", {
                              agency: booked.agency.name,
                              deadline: booked.hold_expires_at
                                ? formatReservationDateTime(booked.hold_expires_at, lang)
                                : "—",
                            })}
                      </Alert>
                      <Link to="/espace-client" className={`${btnPrimary} w-full`}>
                        {t("detail.followBooking")}
                      </Link>
                    </>
                  ) : result?.demo ? (
                    <Alert kind="info">{t("detail.demoBooking")}</Alert>
                  ) : result && !result.available && pickup === filters.pickup && returnDate === filters.returnDate ? (
                    <Alert kind="info">{t("detail.notAvailable")}</Alert>
                  ) : authLoading ? (
                    <Spinner label={t("session.checking")} />
                  ) : user && user.role !== "client" ? (
                    <Alert kind="info">{t("detail.agencyCannotBook")}</Alert>
                  ) : user ? (
                    <>
                      <button
                        type="button"
                        disabled={booking}
                        onClick={() => void handleBooking()}
                        className={`${btnPrimary} w-full`}
                      >
                        {booking
                          ? t("detail.sending")
                          : vehicle.auto_confirm
                            ? t("detail.bookNow")
                            : t("detail.sendRequest")}
                      </button>
                      <p className="text-sm leading-relaxed text-muted">
                        {vehicle.auto_confirm
                          ? t("detail.autoNote")
                          : t("detail.manualNote")}{" "}
                        {t("detail.paymentNote")}
                      </p>
                    </>
                  ) : (
                    <div className="space-y-3">
                      <Link
                        to="/inscription"
                        state={{ from: `${location.pathname}?depart=${pickup}&retour=${returnDate}` }}
                        className={`${btnPrimary} w-full`}
                      >
                        {t("detail.createToBook")}
                      </Link>
                      <p className="text-center text-sm text-muted">
                        {t("detail.alreadyClient")}{" "}
                        <Link
                          to="/connexion"
                          state={{ from: `${location.pathname}?depart=${pickup}&retour=${returnDate}` }}
                          className="font-semibold text-heading underline decoration-amber decoration-2 underline-offset-4"
                        >
                          {t("nav.login")}
                        </Link>
                      </p>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
