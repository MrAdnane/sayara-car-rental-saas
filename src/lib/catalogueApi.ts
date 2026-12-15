// Catalogue data access.
//
// API reachable: availability comes from GET /api/vehicules, where
// the Express API checks reservations, maintenance, documents and
// the agency buffer in SQL and returns public fields only.
//
// API unreachable (backend not started): a clearly-labelled
// demonstration preview over the seeded fleet (demoCatalogue.ts),
// filtered locally. The pages show a visible notice so demo data is
// never mistaken for live availability. A real API error (400...)
// is NOT masked by the demo preview: it is shown as an error.

import {
  distinctValues,
  filterDemoVehicles,
  searchInstants,
  sortVehicles,
  type CatalogueFilters,
} from "./catalogue";
import { demoVehicles } from "./demoCatalogue";
import { ApiError, apiFetch } from "./api";
import type { CatalogueVehicle, VehiclePhoto } from "./types";

export interface CatalogueResult {
  vehicles: CatalogueVehicle[];
  cities: string[];
  categories: string[];
  /** True when showing the bundled demonstration preview. */
  demo: boolean;
}

function queryString(filters: CatalogueFilters): string {
  const { startsAt, endsAt } = searchInstants(filters.pickup, filters.returnDate);
  const params = new URLSearchParams({ depart: startsAt, retour: endsAt });
  if (filters.city) params.set("ville", filters.city);
  if (filters.category) params.set("categorie", filters.category);
  if (filters.transmission) params.set("boite", filters.transmission);
  if (filters.fuel) params.set("carburant", filters.fuel);
  if (filters.minSeats) params.set("places", filters.minSeats);
  if (filters.maxPrice) params.set("prix-max", filters.maxPrice);
  if (filters.sort === "prix-desc") params.set("tri", filters.sort);
  return params.toString();
}

function demoCatalogue(filters: CatalogueFilters): CatalogueResult {
  return {
    vehicles: filterDemoVehicles(demoVehicles, filters),
    cities: distinctValues(demoVehicles.map((v) => v.city)),
    categories: distinctValues(demoVehicles.map((v) => v.category_name)),
    demo: true,
  };
}

export async function fetchCatalogue(
  filters: CatalogueFilters,
): Promise<CatalogueResult> {
  try {
    const data = await apiFetch<{
      vehicles: CatalogueVehicle[];
      cities: string[];
      categories: string[];
    }>(`/api/vehicules?${queryString(filters)}`, { auth: false });
    return {
      vehicles: sortVehicles(data.vehicles, filters.sort),
      cities: data.cities,
      categories: data.categories,
      demo: false,
    };
  } catch (error) {
    if (error instanceof ApiError && error.network) {
      return demoCatalogue(filters);
    }
    throw error;
  }
}

export interface VehicleDetailResult {
  vehicle: CatalogueVehicle | null;
  /** Uploaded gallery photos (detail only; empty in demo preview). */
  photos: VehiclePhoto[];
  /** Free for the chosen dates (API answer, or always true in demo). */
  available: boolean;
  demo: boolean;
}

export async function fetchVehicleDetail(
  vehicleId: string,
  filters: CatalogueFilters,
): Promise<VehicleDetailResult> {
  try {
    const data = await apiFetch<{
      vehicle: CatalogueVehicle;
      available: boolean;
      photos?: VehiclePhoto[];
    }>(`/api/vehicules/${vehicleId}?${queryString(filters)}`, {
      auth: false,
    });
    return {
      vehicle: data.vehicle,
      photos: data.photos ?? [],
      available: data.available,
      demo: false,
    };
  } catch (error) {
    if (error instanceof ApiError && error.network) {
      const vehicle =
        demoVehicles.find((v) => v.vehicle_id === vehicleId) ?? null;
      return { vehicle, photos: [], available: vehicle !== null, demo: true };
    }
    if (error instanceof ApiError && error.status === 404) {
      return { vehicle: null, photos: [], available: false, demo: false };
    }
    throw error;
  }
}
