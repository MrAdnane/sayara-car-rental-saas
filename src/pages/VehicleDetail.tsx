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
  btnQuiet,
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

  useEffect(() => {
    setPickup(filters.pickup);
    setReturnDate(filters.returnDate);
  }, [filters.pickup, filters.returnDate]);

  const dateErrors = validateSearchDates(filters.pickup, filters.returnDate);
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
          setError(
            "Impossible de charger ce véhicule pour le moment. Réessayez dans un instant.",
          );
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
    const errors = validateSearchDates(pickup, returnDate);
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
          : "La demande n'a pas pu être envoyée. Réessayez dans un instant.",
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
        <Spinner label="Chargement du véhicule…" />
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
          Réessayer
        </button>
      </div>
    );
  }

  const vehicle = result?.vehicle ?? null;

  if (!vehicle) {
    return (
      <div className="mx-auto w-full max-w-3xl px-5 py-14 sm:px-8">
        <Eyebrow>Catalogue</Eyebrow>
        <h1 className="mt-3 font-display text-4xl font-semibold tracking-tight text-green-deep">
          Ce véhicule n'est plus au catalogue.
        </h1>
        <p className="mt-3 leading-relaxed text-muted">
          Il a peut-être été retiré par son agence, ou son assurance /
          contrôle technique n'est plus à jour. D'autres véhicules sont
          disponibles aux mêmes dates.
        </p>
        <Link
          to={{ pathname: "/vehicules", search: backSearch }}
          className={`${btnPrimary} mt-6`}
        >
          Voir les véhicules disponibles
        </Link>
      </div>
    );
  }

  const selectedDays = rentalDays(pickup, returnDate);
  const total = estimateTotal(vehicle, selectedDays > 0 ? selectedDays : days);
  const formErrors = validateSearchDates(pickup, returnDate);

  return (
    <div className="mx-auto w-full max-w-7xl px-5 py-10 sm:px-8 sm:py-14">
      <Link
        to={{ pathname: "/vehicules", search: backSearch }}
        className={btnQuiet}
      >
        ← Retour au catalogue
      </Link>

      {result?.demo && (
        <div className="mt-5 max-w-3xl">
          <Alert kind="info">
            Aperçu démonstration — données fictives, API non démarrée.
            Cette fiche montre ce que verra un visiteur une fois l'API
            lancée.
          </Alert>
        </div>
      )}

      <div className="mt-8 grid gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
        <div>
          <Eyebrow>
            {vehicle.city} · {vehicle.agency_name}
          </Eyebrow>
          <h1 className="mt-3 font-display text-4xl font-semibold leading-[1.05] tracking-tight text-green-deep sm:text-5xl">
            {vehicle.brand} {vehicle.model}
            <span className="ml-3 align-middle text-xl font-medium text-muted">
              {vehicle.year}
            </span>
          </h1>
          <p className="mt-3 text-muted">
            {vehicle.category_name ? `${vehicle.category_name} · ` : ""}
            {transmissionLabel(vehicle.transmission)} ·{" "}
            {fuelLabel(vehicle.fuel)} · {vehicle.seats} places
            {vehicle.branch_name ? ` · ${vehicle.branch_name}` : ""}
          </p>

          <div className="mt-8 bg-paper-deep/70 px-6 pb-3 pt-6">
            <VehiclePhoto vehicle={vehicle} />
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted">
            {vehicle.photo_url
              ? "Photo fournie par l'agence."
              : "Silhouette du modèle — cette agence n'a pas encore ajouté de photo de ce véhicule."}
          </p>

          <h2 className="mt-12 font-display text-2xl font-semibold tracking-tight text-green-deep">
            Conditions de location
          </h2>
          <dl className="mt-4">
            <SpecRow label="Âge minimum du conducteur" value={`${vehicle.min_driver_age} ans`} />
            <SpecRow label="Permis depuis au moins" value={`${vehicle.min_license_years} ans`} />
            <SpecRow
              label="Kilométrage inclus"
              value={`${vehicle.included_km_per_day} km / jour`}
            />
            <SpecRow
              label="Kilomètre supplémentaire"
              value={formatMad(Number(vehicle.extra_km_price))}
            />
            <SpecRow
              label="Kilométrage du véhicule"
              value={
                vehicle.mileage_km > 0
                  ? formatMileage(vehicle.mileage_km)
                  : "Non renseigné"
              }
            />
            <SpecRow label="Caution" value={formatMad(Number(vehicle.deposit))} />
            <SpecRow
              label="Annulation gratuite"
              value={`jusqu'à ${vehicle.cancellation_free_hours} h avant le départ`}
            />
            <SpecRow
              label="Confirmation de la demande"
              value={
                vehicle.auto_confirm
                  ? "Automatique, si le véhicule est libre"
                  : "Après validation par l'agence"
              }
            />
            <div className="border-t border-line" />
          </dl>
          <p className="mt-4 text-sm leading-relaxed text-muted">
            Permis et pièce d'identité originaux à présenter à l'agence.
            L'état des lieux (kilométrage, carburant, photos) se fait
            ensemble au départ et au retour.
          </p>
        </div>

        <aside className="lg:pt-16">
          <div className="border-t-2 border-green pt-5">
            <p>
              <span className="font-display text-4xl font-semibold tracking-tight text-green-deep">
                {formatMad(Number(vehicle.daily_price))}
              </span>{" "}
              <span className="text-muted">/ jour</span>
            </p>

            <form onSubmit={handleDates} className="mt-6 grid gap-4 sm:grid-cols-2">
              <Field
                id="fiche-depart"
                label="Date de départ"
                type="date"
                value={pickup}
                error={formErrors.pickup}
                onChange={(e) => setPickup(e.target.value)}
              />
              <Field
                id="fiche-retour"
                label="Date de retour"
                type="date"
                value={returnDate}
                error={formErrors.returnDate}
                onChange={(e) => setReturnDate(e.target.value)}
              />
              <button type="submit" className={`${btnPrimary} sm:col-span-2`}>
                Vérifier ces dates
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
                    label={`${formatMad(Number(vehicle.daily_price))} × ${selectedDays > 0 ? selectedDays : days} jour${(selectedDays > 0 ? selectedDays : days) > 1 ? "s" : ""}`}
                    value={formatMad(total)}
                  />
                  <SpecRow
                    label="Caution (à l'agence)"
                    value={formatMad(Number(vehicle.deposit))}
                  />
                  <div className="flex flex-wrap items-baseline justify-between gap-x-6 border-t-2 border-green/70 py-3">
                    <dt className="font-semibold text-ink">
                      Estimation du total
                    </dt>
                    <dd className="font-display text-2xl font-semibold text-green-deep">
                      {formatMad(total)}
                    </dd>
                  </div>
                </dl>
                <p className="text-sm leading-relaxed text-muted">
                  Estimation hors options et kilomètres supplémentaires.
                  La caution n'est pas incluse dans le total : elle est
                  remise à l'agence au départ.
                </p>

                <div className="mt-6 space-y-3">
                  {bookingError && <Alert kind="error">{bookingError}</Alert>}
                  {booked ? (
                    <>
                      <Alert kind="success">
                        {booked.status === "confirmed"
                          ? `Réservation confirmée chez ${booked.agency.name}. Total ${formatMad(booked.total_price)}, caution ${formatMad(booked.deposit)} à remettre à l'agence au départ.`
                          : `Demande envoyée à ${booked.agency.name}. Réponse attendue avant le ${booked.hold_expires_at ? formatReservationDateTime(booked.hold_expires_at) : "—"} ; sans réponse, la demande expire et le véhicule est libéré.`}
                      </Alert>
                      <Link to="/espace-client" className={`${btnPrimary} w-full`}>
                        Suivre ma réservation
                      </Link>
                    </>
                  ) : result?.demo ? (
                    <Alert kind="info">
                      Aperçu démonstration : la réservation sera possible
                      une fois l'API démarrée (npm run dev:api).
                    </Alert>
                  ) : result && !result.available && pickup === filters.pickup && returnDate === filters.returnDate ? (
                    <Alert kind="info">
                      Ce véhicule n'est pas libre sur ces dates. Essayez
                      une autre période ou un autre véhicule du catalogue.
                    </Alert>
                  ) : authLoading ? (
                    <Spinner label="Vérification de la session…" />
                  ) : user && user.role !== "client" ? (
                    <Alert kind="info">
                      Les comptes agence et administration ne réservent pas.
                      Connectez-vous avec un compte client pour envoyer une
                      demande.
                    </Alert>
                  ) : user ? (
                    <>
                      <button
                        type="button"
                        disabled={booking}
                        onClick={() => void handleBooking()}
                        className={`${btnPrimary} w-full`}
                      >
                        {booking
                          ? "Envoi de la demande…"
                          : vehicle.auto_confirm
                            ? "Réserver ce véhicule"
                            : "Envoyer ma demande à l'agence"}
                      </button>
                      <p className="text-sm leading-relaxed text-muted">
                        {vehicle.auto_confirm
                          ? "Confirmation automatique si le véhicule est libre. "
                          : "L'agence valide votre demande avant confirmation. "}
                        Paiement et caution à l'agence au départ — aucun
                        paiement en ligne pour le moment. Suivi dans votre
                        espace client, sans e-mail pour le moment.
                      </p>
                    </>
                  ) : (
                    <div className="space-y-3">
                      <Link
                        to="/inscription"
                        state={{ from: `${location.pathname}?depart=${pickup}&retour=${returnDate}` }}
                        className={`${btnPrimary} w-full`}
                      >
                        Créer un compte pour réserver
                      </Link>
                      <p className="text-center text-sm text-muted">
                        Déjà client ?{" "}
                        <Link
                          to="/connexion"
                          state={{ from: `${location.pathname}?depart=${pickup}&retour=${returnDate}` }}
                          className="font-semibold text-green underline decoration-sand decoration-2 underline-offset-4"
                        >
                          Se connecter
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
    </div>
  );
}
