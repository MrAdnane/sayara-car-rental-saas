import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { VehiclePhoto } from "../components/VehiclePhoto";
import {
  Alert,
  Eyebrow,
  Field,
  SelectField,
  Spinner,
  btnPrimary,
  btnQuiet,
} from "../components/ui";
import { useLanguage } from "../i18n/LanguageContext";
import {
  defaultSearchDates,
  estimateTotal,
  filtersFromSearchParams,
  filtersToSearchParams,
  formatMad,
  fuelLabel,
  rentalDays,
  transmissionLabel,
  validateSearchDates,
  type CatalogueFilters,
  type SortOrder,
} from "../lib/catalogue";
import { fetchCatalogue, type CatalogueResult } from "../lib/catalogueApi";
import { categoryLabel, daysLabel } from "../lib/i18n";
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
  const { lang, t } = useLanguage();
  return (
    <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm transition hover:-translate-y-0.5 hover:shadow-xl">
      <Link
        to={{ pathname: `/vehicules/${vehicle.vehicle_id}`, search: detailSearch }}
        className="group block"
        aria-label={t("catalogue.cardAria", {
          brand: vehicle.brand,
          model: vehicle.model,
          city: vehicle.city,
          price: formatMad(Number(vehicle.daily_price), lang),
        })}
      >
        <div className="relative bg-mist">
          <VehiclePhoto vehicle={vehicle} />
          {vehicle.category_name && (
            <span className="absolute left-4 top-4 rounded-full bg-navy px-2.5 py-1 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-amber">
              {categoryLabel(lang, vehicle.category_name)}
            </span>
          )}
        </div>
        <div className="p-5">
          <h2 className="font-display text-2xl font-extrabold tracking-tight text-heading group-hover:text-blue-ink">
            {vehicle.brand} {vehicle.model}
            <span className="ml-2 text-base font-semibold text-muted">
              {vehicle.year}
            </span>
          </h2>
          <p className="mt-1 text-sm font-medium text-muted">
            {vehicle.agency_name} · {vehicle.city}
            {vehicle.branch_name ? ` · ${vehicle.branch_name}` : ""}
          </p>
          <p className="mt-3 flex flex-wrap gap-1.5 text-xs font-semibold text-ink">
            <span className="rounded-full bg-mist px-2.5 py-1">
              {transmissionLabel(vehicle.transmission, lang)}
            </span>
            <span className="rounded-full bg-mist px-2.5 py-1">
              {fuelLabel(vehicle.fuel, lang)}
            </span>
            <span className="rounded-full bg-mist px-2.5 py-1">
              {t("common.seats", { count: vehicle.seats })}
            </span>
            <span className="rounded-full bg-mist px-2.5 py-1">
              {t("common.kmIncluded", { count: vehicle.included_km_per_day })}
            </span>
          </p>
          <div className="mt-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-line pt-4">
            <p>
              <span className="font-display text-[1.7rem] font-extrabold tracking-tight text-heading">
                {formatMad(Number(vehicle.daily_price), lang)}
              </span>{" "}
              <span className="text-sm text-muted">{t("common.perDay")}</span>
            </p>
            <p className="text-sm text-muted">
              {t("catalogue.estimate", { days: daysLabel(lang, days) })}{" "}
              <strong className="font-bold text-blue-ink">
                {formatMad(estimateTotal(vehicle, days), lang)}
              </strong>
            </p>
          </div>
          <p className="mt-1.5 text-sm text-muted">
            {t("common.deposit")} {formatMad(Number(vehicle.deposit), lang)} ·{" "}
            {t("catalogue.freeCancel", {
              hours: vehicle.cancellation_free_hours,
            })}
          </p>
        </div>
      </Link>
    </article>
  );
}

export function Catalogue() {
  const { lang, t } = useLanguage();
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

  const dateErrors = validateSearchDates(
    filters.pickup,
    filters.returnDate,
    new Date(),
    lang,
  );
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
          setError(t("catalogue.loadError"));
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

  const formErrors = validateSearchDates(
    form.pickup,
    form.returnDate,
    new Date(),
    lang,
  );
  const detailSearch = new URLSearchParams({
    depart: filters.pickup,
    retour: filters.returnDate,
  }).toString();

  // Keep a URL-provided city/category visible in its select even
  // before the API answer lists the available values.
  const cities = result?.cities ?? [];
  const categories = result?.categories ?? [];
  const cityOptions =
    form.city && !cities.includes(form.city) ? [form.city, ...cities] : cities;
  const categoryOptions =
    form.category && !categories.includes(form.category)
      ? [form.category, ...categories]
      : categories;

  return (
    <>
      <section className="bg-navy text-white">
        <div className="mx-auto w-full max-w-7xl px-5 py-12 sm:px-8 sm:py-16">
          <Eyebrow onDark>{t("catalogue.eyebrow")}</Eyebrow>
          <h1 className="mt-3 max-w-3xl font-display text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl">
            {t("catalogue.title")}
          </h1>
          <p className="mt-4 max-w-2xl leading-relaxed text-cloud-muted">
            {t("catalogue.subtitle")}
          </p>
          {result?.demo && (
            <div className="mt-6 max-w-3xl">
              <Alert kind="info">{t("catalogue.demo")}</Alert>
            </div>
          )}
        </div>
      </section>

      <div className="mx-auto w-full max-w-7xl px-5 pb-16 sm:px-8">
        <form
          onSubmit={handleSubmit}
          className="-mt-8 rounded-2xl border border-line bg-surface p-5 shadow-xl sm:p-6"
          aria-label={t("catalogue.searchLabel")}
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field
              id="depart"
              label={t("search.pickup")}
              type="date"
              value={form.pickup}
              error={formErrors.pickup}
              onChange={(e) => setForm({ ...form, pickup: e.target.value })}
            />
            <Field
              id="retour"
              label={t("search.return")}
              type="date"
              value={form.returnDate}
              error={formErrors.returnDate}
              onChange={(e) => setForm({ ...form, returnDate: e.target.value })}
            />
            <SelectField
              id="ville"
              label={t("catalogue.city")}
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
            >
              <option value="">{t("catalogue.allCities")}</option>
              {cityOptions.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </SelectField>
            <SelectField
              id="categorie"
              label={t("catalogue.category")}
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            >
              <option value="">{t("catalogue.allCategories")}</option>
              {categoryOptions.map((category) => (
                <option key={category} value={category}>
                  {categoryLabel(lang, category)}
                </option>
              ))}
            </SelectField>
            <SelectField
              id="boite"
              label={t("catalogue.gearbox")}
              value={form.transmission}
              onChange={(e) => setForm({ ...form, transmission: e.target.value })}
            >
              <option value="">{t("catalogue.anyGearbox")}</option>
              <option value="manual">{t("transmission.manual")}</option>
              <option value="automatic">{t("transmission.automatic")}</option>
            </SelectField>
            <SelectField
              id="carburant"
              label={t("catalogue.fuel")}
              value={form.fuel}
              onChange={(e) => setForm({ ...form, fuel: e.target.value })}
            >
              <option value="">{t("catalogue.allFuels")}</option>
              <option value="petrol">{t("fuel.petrol")}</option>
              <option value="diesel">{t("fuel.diesel")}</option>
              <option value="hybrid">{t("fuel.hybrid")}</option>
              <option value="electric">{t("fuel.electric")}</option>
            </SelectField>
            <SelectField
              id="places"
              label={t("catalogue.minSeats")}
              value={form.minSeats}
              onChange={(e) => setForm({ ...form, minSeats: e.target.value })}
            >
              <option value="">{t("catalogue.anySeats")}</option>
              <option value="5">{t("common.seats", { count: 5 })}</option>
              <option value="7">{t("common.seats", { count: 7 })}</option>
            </SelectField>
            <Field
              id="prix-max"
              label={t("catalogue.maxPrice")}
              type="number"
              min={1}
              inputMode="numeric"
              placeholder={t("catalogue.maxPricePlaceholder")}
              value={form.maxPrice}
              onChange={(e) => setForm({ ...form, maxPrice: e.target.value })}
            />
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
            <button type="submit" className={btnPrimary}>
              {t("search.submit")}
            </button>
            <button type="button" onClick={handleReset} className={btnQuiet}>
              {t("catalogue.reset")}
            </button>
            <p className="text-sm text-muted">{t("search.note")}</p>
          </div>
        </form>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <p className="text-sm font-medium text-muted" aria-live="polite">
            {loading
              ? t("catalogue.searching")
              : result
                ? t(
                    result.vehicles.length === 1
                      ? "catalogue.resultsOne"
                      : "catalogue.resultsMany",
                    {
                      count: result.vehicles.length,
                      days: daysLabel(lang, days),
                    },
                  )
                : ""}
          </p>
          <div className="flex items-center gap-3">
            <label htmlFor="tri" className="text-sm font-semibold text-ink">
              {t("catalogue.sort")}
            </label>
            <select
              id="tri"
              value={filters.sort}
              onChange={(e) => handleSort(e.target.value as SortOrder)}
              className="min-h-11 rounded-lg border border-line bg-cloud px-3 py-2 text-base text-ink focus:border-blue"
            >
              <option value="prix-asc">{t("catalogue.sortAsc")}</option>
              <option value="prix-desc">{t("catalogue.sortDesc")}</option>
            </select>
          </div>
        </div>

        {!datesValid && (
          <div className="mt-8 max-w-2xl">
            <Alert kind="error">
              {dateErrors.pickup ?? dateErrors.returnDate}{" "}
              {t("catalogue.fixDates")}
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
              {t("common.retry")}
            </button>
          </div>
        )}

        {loading && (
          <div className="mt-10">
            <Spinner label={t("catalogue.loadingVehicles")} />
          </div>
        )}

        {!loading && result && result.vehicles.length === 0 && (
          <div className="mt-10 max-w-2xl rounded-2xl border border-line bg-surface p-6 shadow-sm">
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-heading">
              {t("catalogue.emptyTitle")}
            </h2>
            <p className="mt-2 leading-relaxed text-muted">
              {t("catalogue.emptyText")}
            </p>
            <button
              type="button"
              onClick={handleReset}
              className={`${btnPrimary} mt-5`}
            >
              {t("catalogue.seeAll")}
            </button>
          </div>
        )}

        {!loading && result && result.vehicles.length > 0 && (
          <div className="mt-8 grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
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
    </>
  );
}
