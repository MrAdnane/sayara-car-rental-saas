// Demonstration catalogue, used ONLY when the API is unreachable
// (backend not started). It mirrors backend/db/seed.sql exactly,
// vehicles, prices and conditions) so the preview shows what the
// real catalogue will contain after setup. The UI labels it clearly
// as demonstration data; it is never presented as live availability
// (there are no reservations behind it).

import type { CatalogueVehicle } from "./types";

type Conditions = Pick<
  CatalogueVehicle,
  | "included_km_per_day"
  | "extra_km_price"
  | "min_driver_age"
  | "min_license_years"
  | "cancellation_free_hours"
  | "auto_confirm"
>;

const casaConditions: Conditions = {
  included_km_per_day: 250,
  extra_km_price: 2,
  min_driver_age: 21,
  min_license_years: 2,
  cancellation_free_hours: 48,
  auto_confirm: false,
};

const saharaConditions: Conditions = {
  included_km_per_day: 300,
  extra_km_price: 1.5,
  min_driver_age: 21,
  min_license_years: 2,
  cancellation_free_hours: 48,
  auto_confirm: true,
};

const medinaConditions: Conditions = {
  included_km_per_day: 200,
  extra_km_price: 3,
  min_driver_age: 23,
  min_license_years: 3,
  cancellation_free_hours: 72,
  auto_confirm: false,
};

function vehicle(
  partial: Omit<
    CatalogueVehicle,
    | "currency"
    | "included_km_per_day"
    | "extra_km_price"
    | "min_driver_age"
    | "min_license_years"
    | "cancellation_free_hours"
    | "auto_confirm"
  >,
  conditions: Conditions,
): CatalogueVehicle {
  return { currency: "MAD", ...conditions, ...partial };
}

const CASA = {
  agency_id: "a0000000-0000-4000-8000-000000000001",
  agency_name: "Casa Wheels Location",
  agency_slug: "casa-wheels",
  city: "Casablanca",
};
const SAHARA = {
  agency_id: "a0000000-0000-4000-8000-000000000002",
  agency_name: "Sahara Drive Location",
  agency_slug: "sahara-drive",
  city: "Agadir",
};
const MEDINA = {
  agency_id: "a0000000-0000-4000-8000-000000000003",
  agency_name: "Medina Rent Cars",
  agency_slug: "medina-rent",
  city: "Marrakech",
};

export const demoVehicles: CatalogueVehicle[] = [
  // Casa Wheels Location — Casablanca
  vehicle({ ...CASA, vehicle_id: "10000000-0000-4000-8000-000000000001", branch_id: "30000000-0000-4000-8000-000000000001", branch_name: "Casa Wheels - Centre", category_name: "Economique", brand: "Dacia", model: "Logan", year: 2023, transmission: "manual", fuel: "diesel", seats: 5, mileage_km: 68500, photo_url: "/cars/dacia-logan.webp", daily_price: 250, deposit: 5000 }, casaConditions),
  vehicle({ ...CASA, vehicle_id: "10000000-0000-4000-8000-000000000002", branch_id: "30000000-0000-4000-8000-000000000001", branch_name: "Casa Wheels - Centre", category_name: "Compacte", brand: "Renault", model: "Clio", year: 2024, transmission: "manual", fuel: "petrol", seats: 5, mileage_km: 41200, photo_url: "/cars/renault-clio.webp", daily_price: 300, deposit: 6000 }, casaConditions),
  vehicle({ ...CASA, vehicle_id: "10000000-0000-4000-8000-000000000003", branch_id: "30000000-0000-4000-8000-000000000002", branch_name: "Casa Wheels - Aeroport", category_name: "Compacte", brand: "Hyundai", model: "Accent", year: 2023, transmission: "automatic", fuel: "petrol", seats: 5, mileage_km: 53800, photo_url: "/cars/hyundai-accent.webp", daily_price: 320, deposit: 6000 }, casaConditions),
  vehicle({ ...CASA, vehicle_id: "10000000-0000-4000-8000-000000000004", branch_id: "30000000-0000-4000-8000-000000000002", branch_name: "Casa Wheels - Aeroport", category_name: "SUV", brand: "Dacia", model: "Duster", year: 2024, transmission: "manual", fuel: "diesel", seats: 5, mileage_km: 47100, photo_url: "/cars/dacia-duster.webp", daily_price: 450, deposit: 8000 }, casaConditions),
  vehicle({ ...CASA, vehicle_id: "10000000-0000-4000-8000-000000000005", branch_id: "30000000-0000-4000-8000-000000000001", branch_name: "Casa Wheels - Centre", category_name: "SUV", brand: "Volkswagen", model: "T-Roc", year: 2023, transmission: "automatic", fuel: "petrol", seats: 5, mileage_km: 29600, photo_url: "/cars/vw-t-roc.webp", daily_price: 550, deposit: 10000 }, casaConditions),
  // Sahara Drive Location — Agadir
  vehicle({ ...SAHARA, vehicle_id: "10000000-0000-4000-8000-000000000006", branch_id: "30000000-0000-4000-8000-000000000003", branch_name: "Sahara Drive - Marina", category_name: "Economique", brand: "Kia", model: "Picanto", year: 2023, transmission: "manual", fuel: "petrol", seats: 5, mileage_km: 72400, photo_url: "/cars/kia-picanto.webp", daily_price: 220, deposit: 4000 }, saharaConditions),
  vehicle({ ...SAHARA, vehicle_id: "10000000-0000-4000-8000-000000000007", branch_id: "30000000-0000-4000-8000-000000000003", branch_name: "Sahara Drive - Marina", category_name: "Economique", brand: "Dacia", model: "Sandero", year: 2024, transmission: "manual", fuel: "petrol", seats: 5, mileage_km: 58900, photo_url: "/cars/dacia-sandero.webp", daily_price: 260, deposit: 5000 }, saharaConditions),
  vehicle({ ...SAHARA, vehicle_id: "10000000-0000-4000-8000-000000000008", branch_id: "30000000-0000-4000-8000-000000000003", branch_name: "Sahara Drive - Marina", category_name: "SUV", brand: "Hyundai", model: "Tucson", year: 2024, transmission: "automatic", fuel: "diesel", seats: 5, mileage_km: 36500, photo_url: "/cars/hyundai-tucson.webp", daily_price: 650, deposit: 10000 }, saharaConditions),
  vehicle({ ...SAHARA, vehicle_id: "10000000-0000-4000-8000-000000000009", branch_id: "30000000-0000-4000-8000-000000000003", branch_name: "Sahara Drive - Marina", category_name: "SUV", brand: "Toyota", model: "RAV4", year: 2023, transmission: "automatic", fuel: "hybrid", seats: 5, mileage_km: 33800, photo_url: "/cars/toyota-rav4.webp", daily_price: 700, deposit: 12000 }, saharaConditions),
  vehicle({ ...SAHARA, vehicle_id: "10000000-0000-4000-8000-000000000010", branch_id: "30000000-0000-4000-8000-000000000003", branch_name: "Sahara Drive - Marina", category_name: "Economique", brand: "Peugeot", model: "208", year: 2024, transmission: "manual", fuel: "petrol", seats: 5, mileage_km: 44700, photo_url: "/cars/peugeot-208.webp", daily_price: 320, deposit: 6000 }, saharaConditions),
  // Medina Rent Cars — Marrakech
  vehicle({ ...MEDINA, vehicle_id: "10000000-0000-4000-8000-000000000011", branch_id: "30000000-0000-4000-8000-000000000004", branch_name: "Medina Rent - Gueliz", category_name: "Compacte", brand: "Toyota", model: "Corolla", year: 2024, transmission: "automatic", fuel: "hybrid", seats: 5, mileage_km: 25100, photo_url: "/cars/toyota-corolla.webp", daily_price: 450, deposit: 8000 }, medinaConditions),
  vehicle({ ...MEDINA, vehicle_id: "10000000-0000-4000-8000-000000000012", branch_id: "30000000-0000-4000-8000-000000000004", branch_name: "Medina Rent - Gueliz", category_name: "Compacte", brand: "Volkswagen", model: "Golf", year: 2023, transmission: "automatic", fuel: "petrol", seats: 5, mileage_km: 38900, photo_url: "/cars/vw-golf.webp", daily_price: 500, deposit: 10000 }, medinaConditions),
  vehicle({ ...MEDINA, vehicle_id: "10000000-0000-4000-8000-000000000013", branch_id: "30000000-0000-4000-8000-000000000004", branch_name: "Medina Rent - Gueliz", category_name: "Prestige", brand: "Mercedes-Benz", model: "Classe C", year: 2023, transmission: "automatic", fuel: "diesel", seats: 5, mileage_km: 21400, photo_url: "/cars/mercedes-classe-c.webp", daily_price: 1200, deposit: 20000 }, medinaConditions),
  vehicle({ ...MEDINA, vehicle_id: "10000000-0000-4000-8000-000000000014", branch_id: "30000000-0000-4000-8000-000000000004", branch_name: "Medina Rent - Gueliz", category_name: "Prestige", brand: "Range Rover", model: "Evoque", year: 2024, transmission: "automatic", fuel: "diesel", seats: 5, mileage_km: 18700, photo_url: "/cars/range-rover-evoque.webp", daily_price: 1500, deposit: 25000 }, medinaConditions),
  vehicle({ ...MEDINA, vehicle_id: "10000000-0000-4000-8000-000000000015", branch_id: "30000000-0000-4000-8000-000000000004", branch_name: "Medina Rent - Gueliz", category_name: "Compacte", brand: "Dacia", model: "Jogger", year: 2024, transmission: "manual", fuel: "diesel", seats: 7, mileage_km: 50200, photo_url: "/cars/dacia-jogger.webp", daily_price: 400, deposit: 7000 }, medinaConditions),
];
