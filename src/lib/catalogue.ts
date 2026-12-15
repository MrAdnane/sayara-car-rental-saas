// Pure catalogue logic: dates, price estimates, filtering, sorting
// and URL parameters. No React, no network — unit-tested in
// catalogue.test.ts. The API re-checks availability and
// periods server-side; this layer only gives fast, friendly feedback
// and powers the clearly-labelled demonstration preview.

import { localeFor, translate, type Lang } from "./i18n";
import type { CatalogueVehicle } from "./types";

export type SortOrder = "prix-asc" | "prix-desc";

export interface CatalogueFilters {
  /** Pickup day, "YYYY-MM-DD" (date input value). */
  pickup: string;
  /** Return day, "YYYY-MM-DD". */
  returnDate: string;
  city: string;
  category: string;
  transmission: string;
  fuel: string;
  minSeats: string;
  maxPrice: string;
  sort: SortOrder;
}

export const MAX_RENTAL_DAYS = 90;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Local calendar day as "YYYY-MM-DD" (no timezone shift). */
export function toDateInputValue(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function addDays(dateInput: string, days: number): string {
  const date = parseDateInput(dateInput);
  if (!date) return dateInput;
  date.setDate(date.getDate() + days);
  return toDateInputValue(date);
}

/** Strict "YYYY-MM-DD" parse; rejects 2026-02-31 and friends. */
export function parseDateInput(value: string): Date | null {
  if (!DATE_RE.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

/** Default search: pickup tomorrow, return three days later. */
export function defaultSearchDates(today = new Date()): {
  pickup: string;
  returnDate: string;
} {
  const pickup = addDays(toDateInputValue(today), 1);
  return { pickup, returnDate: addDays(pickup, 3) };
}

/** Whole rental days between two date inputs (0 when invalid). */
export function rentalDays(pickup: string, returnDate: string): number {
  const start = parseDateInput(pickup);
  const end = parseDateInput(returnDate);
  if (!start || !end) return 0;
  return Math.round((end.getTime() - start.getTime()) / 86_400_000);
}

export interface DateErrors {
  pickup?: string;
  returnDate?: string;
}

const dateMessages = {
  fr: {
    pickupMissing: "Choisissez une date de départ.",
    pickupPast: "La date de départ ne peut pas être dans le passé.",
    returnMissing: "Choisissez une date de retour.",
    returnBefore: "Le retour doit être après le départ (au moins 1 jour).",
    tooLong: `La durée maximale est de ${MAX_RENTAL_DAYS} jours.`,
  },
  en: {
    pickupMissing: "Choose a pickup date.",
    pickupPast: "The pickup date cannot be in the past.",
    returnMissing: "Choose a return date.",
    returnBefore: "Return must be after pickup (at least 1 day).",
    tooLong: `The maximum rental length is ${MAX_RENTAL_DAYS} days.`,
  },
} as const;

export function validateSearchDates(
  pickup: string,
  returnDate: string,
  today = new Date(),
  lang: Lang = "fr",
): DateErrors {
  const messages = dateMessages[lang];
  const errors: DateErrors = {};
  const todayValue = toDateInputValue(today);
  if (!parseDateInput(pickup)) {
    errors.pickup = messages.pickupMissing;
  } else if (pickup < todayValue) {
    errors.pickup = messages.pickupPast;
  }
  if (!parseDateInput(returnDate)) {
    errors.returnDate = messages.returnMissing;
  } else if (!errors.pickup && rentalDays(pickup, returnDate) < 1) {
    errors.returnDate = messages.returnBefore;
  } else if (rentalDays(pickup, returnDate) > MAX_RENTAL_DAYS) {
    errors.returnDate = messages.tooLong;
  }
  return errors;
}

/**
 * Pickup/return instants sent to the API: 09:00 local time on each
 * chosen day, the usual agency opening hour. Rental days therefore
 * match the calendar difference the visitor sees.
 */
export function searchInstants(pickup: string, returnDate: string) {
  return {
    startsAt: new Date(`${pickup}T09:00:00`).toISOString(),
    endsAt: new Date(`${returnDate}T09:00:00`).toISOString(),
  };
}

export function estimateTotal(
  vehicle: Pick<CatalogueVehicle, "daily_price">,
  days: number,
): number {
  return Math.max(0, days) * Number(vehicle.daily_price);
}

/** "1 200 MAD" — locale grouping, no decimals for whole dirhams. */
export function formatMad(amount: number, lang: Lang = "fr"): string {
  const formatted = new Intl.NumberFormat(localeFor(lang), {
    maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);
  return `${formatted} MAD`;
}

export function transmissionLabel(value: string, lang: Lang = "fr"): string {
  return translate(
    lang,
    value === "automatic" ? "transmission.automatic" : "transmission.manual",
  );
}

export function fuelLabel(value: string, lang: Lang = "fr"): string {
  switch (value) {
    case "diesel":
      return translate(lang, "fuel.diesel");
    case "hybrid":
      return translate(lang, "fuel.hybrid");
    case "electric":
      return translate(lang, "fuel.electric");
    default:
      return translate(lang, "fuel.petrol");
  }
}

export type SilhouetteKind =
  | "citadine"
  | "berline"
  | "suv"
  | "utilitaire"
  | "prestige";

/**
 * Which hand-drawn silhouette represents a vehicle. Model first
 * (an Evoque is an SUV whatever its "Prestige" category says),
 * then seats, then category.
 */
export function silhouetteKind(
  vehicle: Pick<CatalogueVehicle, "model" | "category_name" | "seats">,
): SilhouetteKind {
  const model = vehicle.model.toLowerCase();
  if (["duster", "t-roc", "tucson", "rav4", "evoque"].includes(model)) {
    return "suv";
  }
  if (vehicle.seats >= 7 || model === "jogger") return "utilitaire";
  if (["picanto", "clio", "208", "sandero"].includes(model)) {
    return "citadine";
  }
  // Sedans keep the berline shape even in the Economique category.
  if (["logan", "accent", "corolla", "golf", "classe c"].includes(model)) {
    return "berline";
  }
  const category = (vehicle.category_name ?? "").toLowerCase();
  if (category.includes("suv")) return "suv";
  if (category.includes("economique") || category.includes("économique")) {
    return "citadine";
  }
  return "berline";
}

export function sortVehicles(
  vehicles: CatalogueVehicle[],
  sort: SortOrder,
): CatalogueVehicle[] {
  const direction = sort === "prix-desc" ? -1 : 1;
  return [...vehicles].sort(
    (a, b) =>
      direction * (Number(a.daily_price) - Number(b.daily_price)) ||
      a.brand.localeCompare(b.brand) ||
      a.model.localeCompare(b.model),
  );
}

/**
 * Local filtering for the demonstration preview. Mirrors the API
 * filters (availability itself cannot be simulated honestly without
 * reservations, so the preview shows the seeded fleet and says so).
 */
export function filterDemoVehicles(
  vehicles: CatalogueVehicle[],
  filters: CatalogueFilters,
): CatalogueVehicle[] {
  const minSeats = filters.minSeats ? Number(filters.minSeats) : null;
  const maxPrice = filters.maxPrice ? Number(filters.maxPrice) : null;
  const filtered = vehicles.filter(
    (vehicle) =>
      (!filters.city || vehicle.city === filters.city) &&
      (!filters.category || vehicle.category_name === filters.category) &&
      (!filters.transmission ||
        vehicle.transmission === filters.transmission) &&
      (!filters.fuel || vehicle.fuel === filters.fuel) &&
      (minSeats === null || vehicle.seats >= minSeats) &&
      (maxPrice === null || Number(vehicle.daily_price) <= maxPrice),
  );
  return sortVehicles(filtered, filters.sort);
}

const FILTER_KEYS = [
  "ville",
  "categorie",
  "boite",
  "carburant",
  "places",
  "prix-max",
] as const;

/** Read filters from the URL, falling back to the default dates. */
export function filtersFromSearchParams(
  params: URLSearchParams,
  today = new Date(),
): CatalogueFilters {
  const defaults = defaultSearchDates(today);
  const sort = params.get("tri");
  return {
    pickup: params.get("depart") || defaults.pickup,
    returnDate: params.get("retour") || defaults.returnDate,
    city: params.get("ville") ?? "",
    category: params.get("categorie") ?? "",
    transmission: params.get("boite") ?? "",
    fuel: params.get("carburant") ?? "",
    minSeats: params.get("places") ?? "",
    maxPrice: params.get("prix-max") ?? "",
    sort: sort === "prix-desc" ? "prix-desc" : "prix-asc",
  };
}

/** Write filters to the URL; empty filters are omitted. */
export function filtersToSearchParams(
  filters: CatalogueFilters,
): URLSearchParams {
  const params = new URLSearchParams();
  params.set("depart", filters.pickup);
  params.set("retour", filters.returnDate);
  const values: Record<(typeof FILTER_KEYS)[number], string> = {
    ville: filters.city,
    categorie: filters.category,
    boite: filters.transmission,
    carburant: filters.fuel,
    places: filters.minSeats,
    "prix-max": filters.maxPrice,
  };
  for (const key of FILTER_KEYS) {
    if (values[key]) params.set(key, values[key]);
  }
  if (filters.sort === "prix-desc") params.set("tri", filters.sort);
  return params;
}

/** Distinct sorted values, for the city/category selects. */
export function distinctValues(values: (string | null | undefined)[]): string[] {
  return [...new Set(values.filter((v): v is string => Boolean(v)))].sort(
    (a, b) => a.localeCompare(b, "fr"),
  );
}

/**
 * Catalogue URL for the landing hero search card. City is optional;
 * dates always travel so the catalogue opens on the chosen period.
 */
export function heroSearchPath(
  city: string,
  pickup: string,
  returnDate: string,
): string {
  const params = new URLSearchParams({ depart: pickup, retour: returnDate });
  if (city) params.set("ville", city);
  return `/vehicules?${params.toString()}`;
}
