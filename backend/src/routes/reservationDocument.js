// Printable invoice / rental contract data (v1.1):
// GET /api/reservations/:id/document
//
// Access: the client who owns the reservation, or a member of the
// owning agency. Everyone else gets 404 (the reservation's
// existence is not revealed), and the super admin is excluded on
// purpose: platform administration sees aggregates, never private
// client documents.
//
// Privacy decision: the plate number IS included here. The public
// catalogue never shows it, but a contract for your own booking
// must identify the exact vehicle handed over — the client already
// sees the plate on the car at pickup. It is only ever sent to the
// two parties of this reservation.
//
// Honesty rules: prices/deposit are the booking-time snapshot;
// rental conditions (age, licence, km, cancellation) are the
// agency's CURRENT settings — they are not snapshotted per
// reservation — so the payload labels them `current_agency_settings`
// and the printed page says so. No tax/VAT claim is made anywhere:
// amounts are simply in MAD.

import { Router } from "express";
import { ApiError, asyncHandler } from "../utils/http.js";
import {
  loadReservationForActor,
  loadReservationObject,
} from "./reservations.js";

export function createReservationDocumentRouter({ db, requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  router.get(
    "/:id/document",
    asyncHandler(async (req, res) => {
      if (req.user.role === "super_admin") {
        throw new ApiError(404, "Réservation introuvable.");
      }
      // 404 for anyone who is neither the client owner nor a member
      // of the owning agency.
      const { row } = await loadReservationForActor(db, req, req.params.id);
      const reservation = await loadReservationObject(db, row.id);

      const extras = await db.query(
        `select v.plate_number, v.transmission, v.fuel, v.seats,
                pb.address as pickup_branch_address,
                pb.phone as pickup_branch_phone,
                rb.address as return_branch_address,
                rb.phone as return_branch_phone,
                coalesce(s.min_driver_age, 21) as min_driver_age,
                coalesce(s.min_license_years, 2) as min_license_years,
                coalesce(s.included_km_per_day, 250) as included_km_per_day,
                coalesce(s.extra_km_price, 2) as extra_km_price,
                coalesce(s.cancellation_free_hours, 48)
                  as cancellation_free_hours
         from reservations r
         join vehicles v on v.id = r.vehicle_id
         left join branches pb on pb.id = r.pickup_branch_id
         left join branches rb on rb.id = r.return_branch_id
         left join agency_settings s on s.agency_id = r.agency_id
         where r.id = $1`,
        [row.id],
      );
      const extra = extras.rows[0];

      const options = await db.query(
        `select name, price from reservation_options
         where reservation_id = $1 order by name`,
        [row.id],
      );

      reservation.vehicle = {
        ...reservation.vehicle,
        plate_number: extra.plate_number,
        transmission: extra.transmission,
        fuel: extra.fuel,
        seats: extra.seats,
      };
      if (reservation.pickup_branch) {
        reservation.pickup_branch = {
          ...reservation.pickup_branch,
          address: extra.pickup_branch_address,
          phone: extra.pickup_branch_phone,
        };
      }
      if (reservation.return_branch) {
        reservation.return_branch = {
          ...reservation.return_branch,
          address: extra.return_branch_address,
          phone: extra.return_branch_phone,
        };
      }

      res.json({
        document: {
          generated_at: new Date().toISOString(),
          reservation,
          options: options.rows.map((option) => ({
            name: option.name,
            price: Number(option.price),
          })),
          conditions: {
            // Not a booking-time snapshot: see the file header.
            source: "current_agency_settings",
            min_driver_age: extra.min_driver_age,
            min_license_years: extra.min_license_years,
            included_km_per_day: extra.included_km_per_day,
            extra_km_price: Number(extra.extra_km_price),
            cancellation_free_hours: extra.cancellation_free_hours,
          },
        },
      });
    }),
  );

  return router;
}
