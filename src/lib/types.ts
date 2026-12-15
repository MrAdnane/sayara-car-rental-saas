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
  mileage_km: number;
  /**
   * Primary photo: http(s) URL, same-origin local path (/cars/...)
   * or uploaded data URI. Null = hand-drawn silhouette.
   */
  photo_url: string | null;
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

export type PaymentStatus = "unpaid" | "deposit_paid" | "paid" | "refunded";
export type PaymentMethod = "cash" | "bank_transfer" | "card_on_site";
export type FuelLevel =
  | "empty"
  | "quarter"
  | "half"
  | "three_quarters"
  | "full";

/** Pickup / return état des lieux (Phase 9). */
export interface Inspection {
  id: string;
  type: "pickup" | "return";
  odometer_km: number | null;
  fuel_level: FuelLevel | null;
  notes: string;
  created_at: string;
}

/** One manual payment recorded at the agency (never online). */
export interface Payment {
  id: string;
  amount: number;
  method: PaymentMethod;
  status: PaymentStatus;
  paid_at: string | null;
  created_at: string;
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
  payment_status: PaymentStatus;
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
  inspections: { pickup: Inspection | null; return: Inspection | null };
  payments: Payment[];
  /** Sum of recorded payments; balance_due = total - paid_total. */
  paid_total: number;
  balance_due: number;
  cancellation: {
    free_hours: number;
    free_until: string;
    within_free_window: boolean;
  };
}

/** Agency-side shapes (Phase 5 fleet management). Plate included:
 *  this is the owning agency's private view, never public. */

export interface AgencyBranch {
  id: string;
  name: string;
  city: string;
}

export interface AgencyCategory {
  id: string;
  name: string;
}

export type DocumentExpiryStatus = "missing" | "expired" | "expiring" | "ok";

export interface DocumentSummary {
  expires_at: string | null;
  status: DocumentExpiryStatus;
  days_remaining: number | null;
}

/** Completed maintenance work (v1.1), as opposed to a future
 *  MaintenanceBlock below. Only the latest record of each type can
 *  be due; older ones report due.status "superseded". */
export type MaintenanceRecordType =
  | "oil_change"
  | "brakes"
  | "tires"
  | "battery"
  | "suspension"
  | "engine"
  | "other";

export type MaintenanceDueStatus =
  | "overdue"
  | "due_soon"
  | "ok"
  | "none"
  | "superseded";

export interface MaintenanceRecord {
  id: string;
  vehicle_id: string;
  service_date: string;
  type: MaintenanceRecordType;
  odometer_km: number;
  provider: string;
  cost: number | null;
  notes: string;
  next_due_km: number | null;
  next_due_date: string | null;
  is_latest_for_type: boolean;
  due: {
    status: MaintenanceDueStatus;
    km_remaining: number | null;
    days_remaining: number | null;
  };
  created_at: string;
  updated_at: string;
}

export interface MaintenanceBlock {
  id: string;
  vehicle_id: string;
  starts_at: string;
  ends_at: string;
  reason: string;
  cost: number | null;
}

export interface AgencyVehicle {
  id: string;
  agency_id: string;
  branch_id: string | null;
  branch_name: string | null;
  branch_city: string | null;
  category_id: string | null;
  category_name: string | null;
  brand: string;
  model: string;
  year: number;
  plate_number: string;
  transmission: string;
  fuel: string;
  seats: number;
  mileage_km: number;
  photo_url: string | null;
  daily_price: number;
  deposit: number;
  status: "active" | "maintenance" | "out_of_service";
  published: boolean;
  documents: {
    insurance: DocumentSummary;
    technical_inspection: DocumentSummary;
  };
  maintenance: MaintenanceBlock[];
  reservation_counts: { total: number; active: number };
  created_at: string;
  updated_at: string;
}

/** One uploaded gallery photo (data URI in `url`). */
export interface VehiclePhoto {
  id: string;
  url: string;
  sort_order: number;
  is_primary: boolean;
  created_at?: string;
}

/** Gallery answer of the agency photo endpoints. */
export interface VehicleGallery {
  vehicle_id: string;
  photo_url: string | null;
  photos: VehiclePhoto[];
  limits: { max_photos: number; max_bytes: number };
}

export interface AgencyAlert {
  type:
    | "document_expired"
    | "document_missing"
    | "document_expiring"
    | "maintenance_overdue"
    | "maintenance_due_soon"
    | "maintenance_upcoming"
    | "vehicle_unpublished";
  vehicle_id: string;
  vehicle_name: string;
  plate_number: string;
  document_type?: "insurance" | "technical_inspection";
  expires_at?: string | null;
  days_remaining?: number | null;
  maintenance_id?: string;
  starts_at?: string;
  ends_at?: string;
  reason?: string;
  /** Maintenance-history due alerts (v1.1). */
  record_id?: string;
  maintenance_type?: MaintenanceRecordType;
  service_date?: string;
  next_due_km?: number | null;
  next_due_date?: string | null;
  vehicle_mileage_km?: number;
  km_remaining?: number | null;
}

/** Agency settings (Phase 7): the rules of my agency. Changes apply
 *  to new reservations only; existing ones keep their snapshot. */
export interface AgencySettings {
  agency_id: string;
  deposit_default: number;
  min_driver_age: number;
  min_license_years: number;
  cancellation_free_hours: number;
  included_km_per_day: number;
  extra_km_price: number;
  buffer_minutes: number;
  hold_expiry_hours: number;
  auto_confirm: boolean;
  updated_at: string;
}

/** One branch of my agency with its real counters (Phase 7). */
export interface AgencyBranchDetail {
  id: string;
  agency_id: string;
  name: string;
  city: string;
  address: string | null;
  phone: string | null;
  vehicles_count: number;
  upcoming_reservations_count: number;
  created_at: string;
}

/** Agency operations (Phase 8): planning, reports, notifications.
 *  Everything is computed by the API at read time; there is no
 *  notifications table and no read/unread state. */

export interface PlanningReservation {
  id: string;
  status: ReservationStatus;
  starts_at: string;
  ends_at: string;
  total_price: number;
  hold_expires_at: string | null;
  created_at: string;
  vehicle: {
    id: string;
    brand: string;
    model: string;
    plate_number: string;
  };
  client: { id: string; full_name: string; phone: string | null };
  pickup_branch_name: string | null;
  return_branch_name: string | null;
}

export interface PlanningResult {
  from: string;
  to: string;
  timezone: string;
  reservations: PlanningReservation[];
  upcoming: {
    pickups: PlanningReservation[];
    returns: PlanningReservation[];
  };
}

export interface AgencyReport {
  generated_at: string;
  currency: string;
  window_days: number;
  by_status_last_30d: Record<ReservationStatus, number>;
  completed_last_30d: { rentals: number; revenue: number };
  confirmed_upcoming_next_30d: { rentals: number; amount: number };
  occupancy_next_30d: {
    published_active_vehicles: number;
    booked_vehicle_days: number;
    available_vehicle_days: number;
    /** Null when there is no published active vehicle. */
    rate: number | null;
  };
  top_vehicles_last_30d: {
    vehicle_id: string;
    brand: string;
    model: string;
    plate_number: string;
    completed_rentals: number;
    revenue: number;
  }[];
  pending: {
    count: number;
    oldest_created_at: string | null;
    oldest_age_hours: number | null;
  };
}

export type NotificationType =
  | "pickup_today"
  | "pending_reservation"
  | "document_expired"
  | "document_missing"
  | "document_expiring"
  | "maintenance_overdue"
  | "maintenance_due_soon"
  | "reservation_confirmed"
  | "reservation_rejected"
  | "pickup_tomorrow"
  | "agency_requests_pending";

/** One derived notification. Fields depend on the type. */
export interface AppNotification {
  id: string;
  type: NotificationType;
  reservation_id?: string;
  vehicle_id?: string;
  vehicle_name?: string;
  plate_number?: string;
  client_name?: string;
  agency_name?: string;
  document_type?: "insurance" | "technical_inspection";
  expires_at?: string | null;
  days_remaining?: number | null;
  starts_at?: string;
  ends_at?: string;
  created_at?: string;
  updated_at?: string;
  hold_expires_at?: string | null;
  count?: number;
  /** Maintenance-history due notifications (v1.1). */
  record_id?: string;
  maintenance_type?: MaintenanceRecordType;
  next_due_km?: number | null;
  next_due_date?: string | null;
  vehicle_mileage_km?: number;
  km_remaining?: number | null;
}

/** Team member of my agency (Phase 9, owner-only list). */
export interface TeamMember {
  user_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  role: "owner" | "agent";
  platform_role: ProfileRole;
  branches: AgencyBranch[];
  created_at: string;
}

/** One of my agency's categories with its vehicle count (Phase 9). */
export interface AgencyCategoryDetail extends AgencyCategory {
  agency_id: string;
  vehicles_count: number;
}

/** Payments + balance answer of the paiements endpoints. */
export interface PaymentSummary {
  payments: Payment[];
  payment_status: PaymentStatus;
  total_price: number;
  paid_total: number;
  balance_due: number;
}

/** Agency client file (v1.1): derived from reservations with MY
 *  agency only — counts and totals never include other agencies. */
export interface AgencyClient {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  reservations_count: number;
  completed_count: number;
  last_reservation_starts_at: string | null;
  total_spent_completed: number;
}

export interface AgencyClientDetail {
  client: AgencyClient;
  reservations: Reservation[];
}

/** Printable invoice / contract data (v1.1). The vehicle carries
 *  the plate: this document is private to the two parties, unlike
 *  the public catalogue. Conditions are the agency's CURRENT
 *  settings (labelled in the UI), prices are the booking snapshot. */
export interface ReservationDocument {
  generated_at: string;
  reservation: Reservation & {
    vehicle: Reservation["vehicle"] & {
      plate_number: string;
      transmission: string;
      fuel: string;
      seats: number;
    };
    pickup_branch:
      | (NonNullable<Reservation["pickup_branch"]> & {
          address: string | null;
          phone: string | null;
        })
      | null;
    return_branch:
      | (NonNullable<Reservation["return_branch"]> & {
          address: string | null;
          phone: string | null;
        })
      | null;
  };
  options: { name: string; price: number }[];
  conditions: {
    source: "current_agency_settings";
    min_driver_age: number;
    min_license_years: number;
    included_km_per_day: number;
    extra_km_price: number;
    cancellation_free_hours: number;
  };
}
