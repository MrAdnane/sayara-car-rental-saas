// Reservation data access: thin wrappers over the Express API.
// All rules (availability, price, transitions) are enforced
// server-side; these functions only carry the request and return
// the API's answer or its French error.

import { apiFetch } from "./api";
import type { Reservation, ReservationStatus } from "./types";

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

export async function changeReservationStatus(
  reservationId: string,
  status: ReservationStatus,
): Promise<Reservation> {
  const data = await apiFetch<{ reservation: Reservation }>(
    `/api/reservations/${reservationId}/statut`,
    { method: "PATCH", body: { status } },
  );
  return data.reservation;
}
