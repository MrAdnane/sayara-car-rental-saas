import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { VehicleSilhouette } from "../components/VehicleSilhouette";
import {
  Alert,
  Eyebrow,
  Field,
  SelectField,
  Spinner,
  btnPrimary,
  btnQuiet,
} from "../components/ui";
import {
  defaultSearchDates,
  estimateTotal,
  filtersFromSearchParams,
  filtersToSearchParams,
  formatMad,
  fuelLabel,
  rentalDays,
  silhouetteKind,
  transmissionLabel,
  validateSearchDates,
  type CatalogueFilters,
  type SortOrder,
} from "../lib/catalogue";
import { fetchCatalogue, type CatalogueResult } from "../lib/catalogueApi";
import type { CatalogueVehicle } from "../lib/types";

function VehicleCard({
  vehicle,
  days,
  detailSearch,
}: {
  vehicle: CatalogueVehicle;
  days: number;
  detailSearch: string;
}) {
  return (
    <article className="border-t-2 border-green/70 pt-4">
      <Link
        to={{ pathname: `/vehicules/${vehicle.vehicle_id}`, search: detailSearch }}
        className="group block"
        aria-label={`${vehicle.brand} ${vehicle.model} à ${vehicle.city}, ${formatMad(Number(vehicle.daily_price))} par jour`}
      >
        <div className="bg-paper-deep/70 px-4 pb-2 pt-4">
          <VehicleSilhouette
            kind={silhouetteKind(vehicle)}
            className="h-auto w-full"
          />
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pt-4">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-green-deep group-hover:underline group-hover:decoration-sand group-hover:decoration-2 group-hover:underline-offset-4">
            {vehicle.brand} {vehicle.model}
            <span className="ml-2 text-base font-medium text-muted">
              {vehicle.year}
            </span>
          </h2>
          {vehicle.category_name && (
            <span className="text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-sand-ink">
              {vehicle.category_name}
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-muted">
          {vehicle.agency_name} · {vehicle.city}
          {vehicle.branch_name ? ` · ${vehicle.branch_name}` : ""}
        </p>
        <p className="mt-2 text-sm text-ink">
          {transmissionLabel(vehicle.transmission)} · {fuelLabel(vehicle.fuel)}{" "}
          · {vehicle.seats} places · {vehicle.included_km_per_day} km/jour
          inclus
        </p>
        <div className="mt-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-line pt-3">
          <p>
            <span className="font-display text-2xl font-semibold text-green-deep">
              {formatMad(Number(vehicle.daily_price))}
            </span>{" "}
            <span className="text-sm text-muted">/ jour</span>
          </p>
          <p className="text-sm text-muted">
            Estimation {days} jour{days > 1 ? "s" : ""} :{" "}
            <strong className="font-semibold text-ink">
              {formatMad(estimateTotal(vehicle, days))}
            </strong>
          </p>
        </div>
        <p className="mt-1 text-sm text-muted">
          Caution {formatMad(Number(vehicle.deposit))} · annulation gratuite
          jusqu'à {vehicle.cancellation_free_hours} h avant le départ
        </p>
      </Link>
    </article>
  );
}

export function Catalogue() {
  const [searchParams, setSearchParams] = useSearchParams();
  const paramsKey = searchParams.toString();
  const filters = useMemo(
    () => filtersFromSearchParams(new URLSearchParams(paramsKey)),
    [paramsKey],
  );
  const [form, setForm] = useState<CatalogueFilters>(filters);
  const [result, setResult] = useState<CatalogueResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);

  // Keep the form in sync when the URL changes (back button, shared
  // link, city link from the landing page).
  useEffect(() => {
    setForm(filters);
  }, [filters]);

  const dateErrors = validateSearchDates(filters.pickup, filters.returnDate);
  const datesValid = !dateErrors.pickup && !dateErrors.returnDate;
  const days = rentalDays(filters.pickup, filters.returnDate);

  useEffect(() => {
    if (!datesValid) {
      setLoading(false);
      setResult(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchCatalogue(filters)
      .then((next) => {
        if (!cancelled) setResult(next);
      })
      .catch(() => {
        if (!cancelled) {
          setResult(null);
          setError(
            "Impossible de charger le catalogue pour le moment. Réessayez dans un instant.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // filters is rebuilt from the URL on every render; paramsKey is
    // the stable identity of the current search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramsKey, reloadCount, datesValid]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSearchParams(filtersToSearchParams(form));
  }

  function handleReset() {
    const defaults = defaultSearchDates();
    setSearchParams(
      filtersToSearchParams({
        pickup: defaults.pickup,
        returnDate: defaults.returnDate,
        city: "",
        category: "",
        transmission: "",
        fuel: "",
        minSeats: "",
        maxPrice: "",
        sort: "prix-asc",
      }),
    );
  }

  function handleSort(sort: SortOrder) {
    setSearchParams(filtersToSearchParams({ ...filters, sort }));
  }

  const formErrors = validateSearchDates(form.pickup, form.returnDate);
  const detailSearch = new URLSearchParams({
    depart: filters.pickup,
    retour: filters.returnDate,
  }).toString();

  return (
    <div className="mx-auto w-full max-w-7xl px-5 py-10 sm:px-8 sm:py-14">
      <Eyebrow>Catalogue public</Eyebrow>
      <h1 className="mt-3 max-w-3xl font-display text-4xl font-semibold leading-[1.05] tracking-tight text-green-deep sm:text-5xl">
        Les véhicules disponibles,{" "}
        <em className="font-medium italic text-green">à vos dates.</em>
      </h1>
      <p className="mt-4 max-w-2xl leading-relaxed text-muted">
        Choisissez vos dates : seuls les véhicules réellement libres sur
        la période s'affichent, toutes agences partenaires confondues.
        Le prix estimé et la caution sont indiqués avant toute demande.
      </p>

      {result?.demo && (
        <div className="mt-6 max-w-3xl">
          <Alert kind="info">
            Aperçu démonstration — données fictives, API non démarrée.
            Ce sont les trois agences de démonstration du projet ; les
            disponibilités réelles arriveront une fois l'API lancée
            (npm run dev:api, voir le README).
          </Alert>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="mt-10 border-y border-line py-6"
        aria-label="Recherche de véhicules"
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field
            id="depart"
            label="Date de départ"
            type="date"
            value={form.pickup}
            error={formErrors.pickup}
            onChange={(e) => setForm({ ...form, pickup: e.target.value })}
          />
          <Field
            id="retour"
            label="Date de retour"
            type="date"
            value={form.returnDate}
            error={formErrors.returnDate}
            onChange={(e) => setForm({ ...form, returnDate: e.target.value })}
          />
          <SelectField
            id="ville"
            label="Ville"
            value={form.city}
            onChange={(e) => setForm({ ...form, city: e.target.value })}
          >
            <option value="">Toutes les villes</option>
            {(result?.cities ?? []).map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </SelectField>
          <SelectField
            id="categorie"
            label="Catégorie"
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
          >
            <option value="">Toutes les catégories</option>
            {(result?.categories ?? []).map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </SelectField>
          <SelectField
            id="boite"
            label="Boîte de vitesses"
            value={form.transmission}
            onChange={(e) => setForm({ ...form, transmission: e.target.value })}
          >
            <option value="">Manuelle ou automatique</option>
            <option value="manual">Manuelle</option>
            <option value="automatic">Automatique</option>
          </SelectField>
          <SelectField
            id="carburant"
            label="Carburant"
            value={form.fuel}
            onChange={(e) => setForm({ ...form, fuel: e.target.value })}
          >
            <option value="">Tous les carburants</option>
            <option value="petrol">Essence</option>
            <option value="diesel">Diesel</option>
            <option value="hybrid">Hybride</option>
            <option value="electric">Électrique</option>
          </SelectField>
          <SelectField
            id="places"
            label="Places minimum"
            value={form.minSeats}
            onChange={(e) => setForm({ ...form, minSeats: e.target.value })}
          >
            <option value="">Peu importe</option>
            <option value="5">5 places</option>
            <option value="7">7 places</option>
          </SelectField>
          <Field
            id="prix-max"
            label="Prix max par jour (MAD)"
            type="number"
            min={1}
            inputMode="numeric"
            placeholder="Ex. 400"
            value={form.maxPrice}
            onChange={(e) => setForm({ ...form, maxPrice: e.target.value })}
          />
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
          <button type="submit" className={btnPrimary}>
            Rechercher
          </button>
          <button type="button" onClick={handleReset} className={btnQuiet}>
            Réinitialiser les filtres
          </button>
          <p className="text-sm text-muted">
            Prise et retour à 9 h, à l'agence choisie.
          </p>
        </div>
      </form>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="text-sm text-muted" aria-live="polite">
          {loading
            ? "Recherche en cours…"
            : result
              ? `${result.vehicles.length} véhicule${result.vehicles.length > 1 ? "s" : ""} disponible${result.vehicles.length > 1 ? "s" : ""} pour ${days} jour${days > 1 ? "s" : ""}`
              : ""}
        </p>
        <div className="flex items-center gap-3">
          <label htmlFor="tri" className="text-sm font-semibold text-ink">
            Trier
          </label>
          <select
            id="tri"
            value={filters.sort}
            onChange={(e) => handleSort(e.target.value as SortOrder)}
            className="min-h-11 rounded-[4px] border border-line bg-surface px-3 py-2 text-base text-ink focus:border-green"
          >
            <option value="prix-asc">Prix croissant</option>
            <option value="prix-desc">Prix décroissant</option>
          </select>
        </div>
      </div>

      {!datesValid && (
        <div className="mt-8 max-w-2xl">
          <Alert kind="error">
            {dateErrors.pickup ?? dateErrors.returnDate} Corrigez les dates
            puis relancez la recherche.
          </Alert>
        </div>
      )}

      {error && (
        <div className="mt-8 max-w-2xl space-y-4">
          <Alert kind="error">{error}</Alert>
          <button
            type="button"
            className={btnPrimary}
            onClick={() => setReloadCount((count) => count + 1)}
          >
            Réessayer
          </button>
        </div>
      )}

      {loading && (
        <div className="mt-10">
          <Spinner label="Recherche des véhicules disponibles…" />
        </div>
      )}

      {!loading && result && result.vehicles.length === 0 && (
        <div className="mt-10 max-w-2xl border-t-2 border-green/70 pt-5">
          <h2 className="font-display text-2xl font-semibold text-green-deep">
            Aucun véhicule libre à ces dates.
          </h2>
          <p className="mt-2 leading-relaxed text-muted">
            Essayez d'autres dates, une autre ville, ou retirez un filtre —
            les petites voitures partent vite le week-end.
          </p>
          <button type="button" onClick={handleReset} className={`${btnPrimary} mt-5`}>
            Voir tout le catalogue
          </button>
        </div>
      )}

      {!loading && result && result.vehicles.length > 0 && (
        <div className="mt-8 grid gap-x-8 gap-y-12 sm:grid-cols-2 xl:grid-cols-3">
          {result.vehicles.map((vehicle) => (
            <VehicleCard
              key={vehicle.vehicle_id}
              vehicle={vehicle}
              days={days}
              detailSearch={detailSearch}
            />
          ))}
        </div>
      )}
    </div>
  );
}
