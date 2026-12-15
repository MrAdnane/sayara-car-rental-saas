// Reservation data access: thin wrappers over the Express API.
// All rules (availability, price, transitions) are enforced
// server-side; these functions only carry the request and return
// the API's answer or its French error.

import { apiFetch } from "./api";
import type { InspectionInput } from "./rental";
import type {
  Reservation,
  ReservationDocument,
  ReservationStatus,
} from "./types";

export async function createReservation(input: {
  vehicleId: string;
  startsAt: string;
  endsAt: string;
}): Promise<Reservation> {
  const data = await apiFetch<{ reservation: Reservation }>(
    "/api/reservations",
    {
      method: "POST",
      body: {
        vehicle_id: input.vehicleId,
        starts_at: input.startsAt,
        ends_at: input.endsAt,
      },
    },
  );
  return data.reservation;
}

export async function fetchMyReservations(): Promise<Reservation[]> {
  const data = await apiFetch<{ reservations: Reservation[] }>(
    "/api/reservations/moi",
  );
  return data.reservations;
}

export async function fetchAgencyReservations(
  statut?: ReservationStatus | "",
): Promise<Reservation[]> {
  const query = statut ? `?statut=${encodeURIComponent(statut)}` : "";
  const data = await apiFetch<{ reservations: Reservation[] }>(
    `/api/agences/reservations${query}`,
  );
  return data.reservations;
}

/**
 * Change status. Pickup (in_progress) and return (completed)
 * require the inspection payload in the same request (Phase 9):
 * the API refuses the transition without odometer + fuel level.
 */
export async function changeReservationStatus(
  reservationId: string,
  status: ReservationStatus,
  inspection?: InspectionInput,
): Promise<Reservation> {
  const data = await apiFetch<{ reservation: Reservation }>(
    `/api/reservations/${reservationId}/statut`,
    {
      method: "PATCH",
      body: inspection ? { status, inspection } : { status },
    },
  );
  return data.reservation;
}

/** Printable invoice / contract data for one reservation (v1.1).
 *  The API only answers the client owner and the owning agency. */
export async function fetchReservationDocument(
  reservationId: string,
): Promise<ReservationDocument> {
  const data = await apiFetch<{ document: ReservationDocument }>(
    `/api/reservations/${reservationId}/document`,
  );
  return data.document;
}
