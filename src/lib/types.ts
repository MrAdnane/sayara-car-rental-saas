// Shapes returned by the Express API (only what the UI reads).
// They mirror backend/db/schema.sql.

export type ProfileRole = "client" | "agency_owner" | "agent" | "super_admin";

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  role: ProfileRole;
}

export type AgencyStatus = "pending" | "approved" | "suspended";

export interface Agency {
  id: string;
  name: string;
  slug: string;
  city: string;
  status: AgencyStatus;
  currency: string;
  created_at: string;
}

export interface AgencyMembership {
  agency_id: string;
  role: "owner" | "agent";
  agency: Agency | null;
}

export interface PlatformStats {
  total_agencies: number;
  approved_agencies: number;
  pending_agencies: number;
  total_vehicles: number;
  total_reservations: number;
  completed_reservations: number;
  completed_revenue: number;
}

/**
 * One row of the public catalogue, as returned by GET /api/vehicules.
 * Public fields only —
 * no plate number, no client data. Conditions come from the agency's
 * settings (what a renter needs to see before booking).
 */
export interface CatalogueVehicle {
  vehicle_id: string;
  agency_id: string;
  agency_name: string;
  agency_slug: string;
  currency: string;
  branch_id: string | null;
  branch_name: string | null;
  city: string;
  category_name: string | null;
  brand: string;
  model: string;
  year: number;
  transmission: string;
  fuel: string;
  seats: number;
  daily_price: number;
  deposit: number;
  included_km_per_day: number;
  extra_km_price: number;
  min_driver_age: number;
  min_license_years: number;
  cancellation_free_hours: number;
  auto_confirm: boolean;
}

export type ReservationStatus =
  | "pending"
  | "confirmed"
  | "in_progress"
  | "completed"
  | "rejected"
  | "cancelled_client"
  | "cancelled_agency"
  | "expired"
  | "no_show";

/** One reservation as returned by the API (see reservations.js). */
export interface Reservation {
  id: string;
  status: ReservationStatus;
  starts_at: string;
  ends_at: string;
  daily_price_snapshot: number;
  options_total: number;
  total_price: number;
  deposit: number;
  payment_status: "unpaid" | "deposit_paid" | "paid" | "refunded";
  hold_expires_at: string | null;
  created_at: string;
  updated_at: string;
  vehicle: {
    id: string;
    brand: string;
    model: string;
    year: number;
    category_name: string | null;
  };
  agency: {
    id: string;
    name: string;
    city: string;
    currency: string;
  };
  pickup_branch: { id: string; name: string; city: string } | null;
  return_branch: { id: string; name: string; city: string } | null;
  client: {
    id: string;
    full_name: string;
    email: string;
    phone: string | null;
  };
  cancellation: {
    free_hours: number;
    free_until: string;
    within_free_window: boolean;
  };
}
