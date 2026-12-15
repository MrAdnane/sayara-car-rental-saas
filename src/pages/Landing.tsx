import { useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { RouteMap } from "../components/RouteMap";
import { VehicleSilhouette } from "../components/VehicleSilhouette";
import { Eyebrow, btnGhostDark, btnOnDark, btnPrimary, btnSecondary } from "../components/ui";
import { useLanguage } from "../i18n/LanguageContext";
import {
  defaultSearchDates,
  heroSearchPath,
  rentalDays,
  validateSearchDates,
  type DateErrors,
} from "../lib/catalogue";
import { daysLabel, type MessageKey } from "../lib/i18n";

/** Cities with a seeded demo agency — the catalogue filter values. */
const CITIES = ["Casablanca", "Marrakech", "Agadir"] as const;

const AGENCIES = [
  {
    name: "Casa Wheels Location",
    city: "Casablanca",
    noteKey: "agencies.casaNote",
  },
  {
    name: "Medina Rent Cars",
    city: "Marrakech",
    noteKey: "agencies.medinaNote",
  },
  {
    name: "Sahara Drive Location",
    city: "Agadir",
    noteKey: "agencies.saharaNote",
  },
] as const;

const CATEGORIES: {
  labelKey: MessageKey;
  hintKey: MessageKey;
  query: string;
  kind: "berline" | "citadine" | "suv" | "utilitaire" | "prestige";
}[] = [
  { labelKey: "categories.economique", hintKey: "categories.economiqueDetail", query: "categorie=Economique", kind: "citadine" },
  { labelKey: "categories.compacte", hintKey: "categories.compacteDetail", query: "categorie=Compacte", kind: "berline" },
  { labelKey: "categories.suv", hintKey: "categories.suvDetail", query: "categorie=SUV", kind: "suv" },
  { labelKey: "categories.prestige", hintKey: "categories.prestigeDetail", query: "categorie=Prestige", kind: "prestige" },
  { labelKey: "categories.sevenSeats", hintKey: "categories.sevenSeatsDetail", query: "places=7", kind: "utilitaire" },
];

const STEPS = [
  { titleKey: "how.step1Title", textKey: "how.step1Text" },
  { titleKey: "how.step2Title", textKey: "how.step2Text" },
  { titleKey: "how.step3Title", textKey: "how.step3Text" },
  { titleKey: "how.step4Title", textKey: "how.step4Text" },
] as const;

export function Landing() {
  const { lang, t } = useLanguage();
  const navigate = useNavigate();
  const defaults = useMemo(() => defaultSearchDates(), []);
  const [city, setCity] = useState("");
  const [pickup, setPickup] = useState(defaults.pickup);
  const [returnDate, setReturnDate] = useState(defaults.returnDate);
  const [errors, setErrors] = useState<DateErrors>({});

  function handleSearch(event: FormEvent) {
    event.preventDefault();
    const found = validateSearchDates(pickup, returnDate, new Date(), lang);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    navigate(heroSearchPath(city, pickup, returnDate));
  }

  const days = rentalDays(pickup, returnDate);
  const searchFieldClass =
    "min-h-12 w-full rounded-lg border border-line bg-cloud px-3.5 py-2.5 text-base text-ink transition focus:border-blue aria-[invalid=true]:border-danger";

  return (
    <>
      {/* -------------------------------------------------- Hero */}
      <section className="relative bg-navy text-white">
        <img
          src="/hero-night-1280.webp"
          srcSet="/hero-night-768.webp 768w, /hero-night-1280.webp 1280w, /hero-night-1920.webp 1920w"
          sizes="100vw"
          alt={t("home.heroAlt")}
          className="absolute inset-0 h-full w-full object-cover object-[72%_82%]"
          fetchPriority="high"
        />
        {/* Navy scrim: darkest on the left where the text sits, so
            white/amber copy stays AA over the photograph. */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-navy via-navy/80 to-navy/25"
        />
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-navy to-transparent"
        />

        <div className="relative mx-auto w-full max-w-7xl px-5 pb-36 pt-16 sm:px-8 sm:pt-24">
          <div className="max-w-3xl">
            <div className="rise-in">
              <Eyebrow onDark>{t("home.eyebrow")}</Eyebrow>
              <h1 className="mt-4 font-display text-[2.6rem] font-extrabold leading-[1.05] tracking-tight sm:text-6xl">
                {t("home.title")}
              </h1>
              <p className="mt-5 max-w-2xl text-lg leading-relaxed text-cloud-muted">
                {t("home.subtitle")}
              </p>
            </div>
            <div className="rise-in-delay mt-8 flex flex-wrap gap-3">
              <Link to="/vehicules" className={btnOnDark}>
                {t("home.ctaVehicles")}
              </Link>
              <Link to="/#pour-les-agences" className={btnGhostDark}>
                {t("home.ctaAgency")}
              </Link>
            </div>
            <p className="mt-6 text-sm font-medium text-cloud-muted">
              {t("home.demoNote")}
            </p>
          </div>
        </div>

        {/* Functional search card, overlapping the hero bottom. */}
        <div className="relative mx-auto w-full max-w-7xl px-5 sm:px-8">
          <form
            onSubmit={handleSearch}
            noValidate
            aria-label={t("search.title")}
            className="relative z-10 -mb-16 rounded-2xl bg-surface p-5 text-ink shadow-2xl shadow-navy/40 sm:p-6"
          >
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <h2 className="font-display text-xl font-extrabold tracking-tight text-heading">
                {t("search.title")}
              </h2>
              {days >= 1 && (
                <p className="text-sm font-medium text-muted">
                  {t("search.duration", { days: daysLabel(lang, days) })}
                </p>
              )}
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_auto] lg:items-end">
              <div>
                <label htmlFor="recherche-ville" className="mb-1.5 block text-sm font-semibold">
                  {t("search.city")}
                </label>
                <select
                  id="recherche-ville"
                  value={city}
                  onChange={(event) => setCity(event.target.value)}
                  className={searchFieldClass}
                >
                  <option value="">{t("search.allCities")}</option>
                  {CITIES.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="recherche-depart" className="mb-1.5 block text-sm font-semibold">
                  {t("search.pickup")}
                </label>
                <input
                  id="recherche-depart"
                  type="date"
                  value={pickup}
                  aria-invalid={errors.pickup ? true : undefined}
                  aria-describedby={errors.pickup ? "recherche-depart-error" : undefined}
                  onChange={(event) => setPickup(event.target.value)}
                  className={searchFieldClass}
                />
                {errors.pickup && (
                  <p id="recherche-depart-error" className="mt-1.5 text-sm font-medium text-danger">
                    {errors.pickup}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="recherche-retour" className="mb-1.5 block text-sm font-semibold">
                  {t("search.return")}
                </label>
                <input
                  id="recherche-retour"
                  type="date"
                  value={returnDate}
                  aria-invalid={errors.returnDate ? true : undefined}
                  aria-describedby={errors.returnDate ? "recherche-retour-error" : undefined}
                  onChange={(event) => setReturnDate(event.target.value)}
                  className={searchFieldClass}
                />
                {errors.returnDate && (
                  <p id="recherche-retour-error" className="mt-1.5 text-sm font-medium text-danger">
                    {errors.returnDate}
                  </p>
                )}
              </div>
              <button type="submit" className={`${btnPrimary} min-h-12 px-7`}>
                {t("search.submit")}
              </button>
            </div>
            <p className="mt-3 text-sm text-muted">{t("search.note")}</p>
          </form>
        </div>
      </section>

      {/* --------------------------------------------- Categories */}
      <section className="mx-auto w-full max-w-7xl px-5 pb-4 pt-28 sm:px-8">
        <Eyebrow>{t("categories.title")}</Eyebrow>
        <h2 className="mt-2 max-w-2xl font-display text-3xl font-extrabold tracking-tight text-heading sm:text-4xl">
          {t("categories.subtitle")}
        </h2>
        <ul className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
          {CATEGORIES.map((category) => (
            <li key={category.query}>
              <Link
                to={`/vehicules?${category.query}`}
                className="group block h-full rounded-2xl border border-line bg-surface p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-blue hover:shadow-lg"
              >
                <VehicleSilhouette kind={category.kind} className="h-14 w-full" />
                <p className="mt-4 font-display text-lg font-extrabold tracking-tight text-heading group-hover:text-blue-ink">
                  {t(category.labelKey)}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  {t(category.hintKey)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* ------------------------------------------------ Agencies */}
      <section id="agences" className="mx-auto w-full max-w-7xl scroll-mt-24 px-5 py-16 sm:px-8">
        <div className="grid gap-10 lg:grid-cols-[1.15fr_1fr] lg:items-center">
          <div>
            <Eyebrow>{t("nav.agencies")}</Eyebrow>
            <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-heading sm:text-4xl">
              {t("agencies.title")}
            </h2>
            <p className="mt-4 max-w-2xl leading-relaxed text-muted">
              {t("agencies.demo")} {t("agencies.cities")} : Casablanca,
              Marrakech, Agadir.
            </p>
            <ul className="mt-8 divide-y divide-line border-y border-line">
              {AGENCIES.map((agency) => (
                <li
                  key={agency.name}
                  className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-4"
                >
                  <div>
                    <p className="font-display text-lg font-extrabold tracking-tight text-heading">
                      {agency.name}
                    </p>
                    <p className="text-sm text-muted">{t(agency.noteKey)}</p>
                  </div>
                  <Link
                    to={`/vehicules?ville=${encodeURIComponent(agency.city)}`}
                    className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-ink underline decoration-amber decoration-2 underline-offset-4 hover:text-heading"
                  >
                    {t("agencies.vehiclesIn", { city: agency.city })}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-3xl bg-navy p-6 text-white shadow-xl sm:p-8">
            <RouteMap
              ariaLabel={t("agencies.mapAriaLabel")}
              labels={{
                casablanca: "Casablanca",
                marrakech: "Marrakech",
                agadir: "Agadir",
              }}
            />
            <p className="mt-4 text-sm leading-relaxed text-cloud-muted">
              {t("agencies.mapCaption")}
            </p>
          </div>
        </div>
      </section>

      {/* ------------------------------------------- How it works */}
      <section id="comment-ca-marche" className="scroll-mt-24 bg-mist">
        <div className="mx-auto w-full max-w-7xl px-5 py-16 sm:px-8">
          <Eyebrow>{t("how.eyebrow")}</Eyebrow>
          <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-heading sm:text-4xl">
            {t("how.title")}
          </h2>
          <ol className="mt-10 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {STEPS.map((step, index) => (
              <li
                key={step.titleKey}
                className="rounded-2xl border border-line bg-surface p-6 shadow-sm"
              >
                <p
                  aria-hidden="true"
                  className="font-display text-4xl font-extrabold tracking-tight text-blue-pale"
                >
                  {String(index + 1).padStart(2, "0")}
                </p>
                <h3 className="mt-3 font-display text-lg font-extrabold tracking-tight text-heading">
                  {t(step.titleKey)}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  {t(step.textKey)}
                </p>
              </li>
            ))}
          </ol>
          <p className="mt-8 max-w-3xl text-sm leading-relaxed text-muted">
            {t("how.note")}
          </p>
        </div>
      </section>

      {/* ---------------------------------------------- Travellers */}
      <section className="bg-navy text-white">
        <div className="mx-auto grid w-full max-w-7xl gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[1fr_1.2fr] lg:items-center">
          <div>
            <Eyebrow onDark>{t("travellers.eyebrow")}</Eyebrow>
            <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
              {t("travellers.title")}
            </h2>
            <p className="mt-4 leading-relaxed text-cloud-muted">
              {t("travellers.text")}
            </p>
            <Link to="/vehicules" className={`${btnOnDark} mt-7`}>
              {t("home.ctaVehicles")}
            </Link>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2">
            {(
              [
                ["travellers.documentsTitle", "travellers.documentsText"],
                ["travellers.priceTitle", "travellers.priceText"],
                ["travellers.bilingualTitle", "travellers.bilingualText"],
                ["travellers.overlapTitle", "travellers.overlapText"],
              ] as const
            ).map(([titleKey, textKey]) => (
              <li
                key={titleKey}
                className="rounded-2xl border border-line-dark bg-navy-2 p-6"
              >
                <span aria-hidden="true" className="block h-1 w-10 rounded bg-amber" />
                <h3 className="mt-4 font-display text-lg font-extrabold tracking-tight">
                  {t(titleKey)}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-cloud-muted">
                  {t(textKey)}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* --------------------------------------------- For agencies */}
      <section id="pour-les-agences" className="mx-auto w-full max-w-7xl scroll-mt-24 px-5 py-16 sm:px-8">
        <div className="grid gap-10 lg:grid-cols-[1.2fr_1fr]">
          <div>
            <Eyebrow>{t("forAgencies.eyebrow")}</Eyebrow>
            <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-heading sm:text-4xl">
              {t("forAgencies.title")}
            </h2>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link to="/devenir-agence" className={btnPrimary}>
                {t("forAgencies.cta")}
              </Link>
              <Link to="/connexion" className={btnSecondary}>
                {t("nav.login")}
              </Link>
            </div>
          </div>
          <ul className="divide-y divide-line border-y border-line">
            {(
              [
                ["forAgencies.isolatedTitle", "forAgencies.isolatedText"],
                ["forAgencies.deadlinesTitle", "forAgencies.deadlinesText"],
                ["forAgencies.conditionsTitle", "forAgencies.conditionsText"],
              ] as const
            ).map(([titleKey, textKey]) => (
              <li key={titleKey} className="flex gap-3 py-4">
                <span
                  aria-hidden="true"
                  className="mt-2 h-2 w-2 shrink-0 rounded-full bg-amber"
                />
                <span>
                  <span className="block font-display font-extrabold tracking-tight text-heading">
                    {t(titleKey)}
                  </span>
                  <span className="mt-1 block leading-relaxed text-muted">
                    {t(textKey)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
