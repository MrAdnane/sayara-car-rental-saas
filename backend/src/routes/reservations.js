// Reservation routes: booking requests and their lifecycle.
//
// Rules that matter here:
// - The client and agency always come from the token + database,
//   never from the request body (agency_id / client_id / price /
//   status sent by the browser are ignored).
// - Availability is re-checked in SQL at booking time (buffer,
//   maintenance, documents), and the PostgreSQL exclusion constraint
//   is the final guard against two simultaneous bookings.
// - A reservation you do not own (client) or that belongs to another
//   agency is answered 404, so the API does not reveal it exists.
// - Status changes follow a strict transition table (see below).
//   Anything else is 403 (right reservation, wrong actor) or 409
//   (impossible transition from the current status).

import { Router } from "express";
import { ApiError, asyncHandler } from "../utils/http.js";
import { isUuid, parsePeriod } from "../utils/validation.js";
import { requireRole } from "../middleware/auth.js";

const STATUSES = [
  "pending",
  "confirmed",
  "in_progress",
  "completed",
  "rejected",
  "cancelled_client",
  "cancelled_agency",
  "expired",
  "no_show",
];

// Who may move a reservation where. Keys are "from>to".
const AGENCY_TRANSITIONS = new Set([
  "pending>confirmed",
  "pending>rejected",
  "pending>cancelled_agency",
  "confirmed>cancelled_agency",
  "confirmed>in_progress",
  "in_progress>completed",
]);
const CLIENT_TRANSITIONS = new Set([
  "pending>cancelled_client",
  "confirmed>cancelled_client",
]);

// Pickup ("démarrer la location") is allowed from 12 hours before the
// scheduled start: enough for a client who arrives early the same
// morning, not enough to take the car days in advance.
const PICKUP_EARLY_MS = 12 * 3_600_000;

const RESERVATION_SELECT = `
  select r.id, r.status, r.starts_at, r.ends_at,
         r.daily_price_snapshot, r.options_total, r.total_price,
         r.deposit, r.payment_status, r.hold_expires_at,
         r.created_at, r.updated_at,
         v.id as vehicle_id, v.brand, v.model, v.year,
         c.name as category_name,
         a.id as agency_id, a.name as agency_name, a.city as agency_city,
         a.currency,
         pb.id as pickup_branch_id, pb.name as pickup_branch_name,
         pb.city as pickup_branch_city,
         rb.id as return_branch_id, rb.name as return_branch_name,
         rb.city as return_branch_city,
         u.id as client_id, u.full_name as client_name,
         u.email as client_email, u.phone as client_phone,
         coalesce(s.cancellation_free_hours, 48) as cancellation_free_hours
  from reservations r
  join vehicles v on v.id = r.vehicle_id
  join agencies a on a.id = r.agency_id
  join users u on u.id = r.client_id
  left join categories c on c.id = v.category_id
  left join branches pb on pb.id = r.pickup_branch_id
  left join branches rb on rb.id = r.return_branch_id
  left join agency_settings s on s.agency_id = r.agency_id
`;

function toReservation(row) {
  const freeUntil = new Date(
    new Date(row.starts_at).getTime() -
      Number(row.cancellation_free_hours) * 3_600_000,
  );
  return {
    id: row.id,
    status: row.status,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    daily_price_snapshot: Number(row.daily_price_snapshot),
    options_total: Number(row.options_total),
    total_price: Number(row.total_price),
    deposit: Number(row.deposit),
    payment_status: row.payment_status,
    hold_expires_at: row.hold_expires_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    vehicle: {
      id: row.vehicle_id,
      brand: row.brand,
      model: row.model,
      year: row.year,
      category_name: row.category_name,
    },
    agency: {
      id: row.agency_id,
      name: row.agency_name,
      city: row.agency_city,
      currency: row.currency,
    },
    pickup_branch: row.pickup_branch_id
      ? {
          id: row.pickup_branch_id,
          name: row.pickup_branch_name,
          city: row.pickup_branch_city,
        }
      : null,
    return_branch: row.return_branch_id
      ? {
          id: row.return_branch_id,
          name: row.return_branch_name,
          city: row.return_branch_city,
        }
      : null,
    client: {
      id: row.client_id,
      full_name: row.client_name,
      email: row.client_email,
      phone: row.client_phone,
    },
    cancellation: {
      free_hours: Number(row.cancellation_free_hours),
      free_until: freeUntil.toISOString(),
      within_free_window: Date.now() <= freeUntil.getTime(),
    },
  };
}

async function expireStaleHolds(db) {
  // The function lives in schema.sql; calling it before reads/writes
  // keeps statuses honest without a background job.
  await db.query("select expire_reservation_holds()");
}

async function loadReservation(db, id) {
  const { rows } = await db.query(`${RESERVATION_SELECT} where r.id = $1`, [
    id,
  ]);
  return rows[0] ?? null;
}

async function audit(db, { agencyId, actorId, action, reservationId }) {
  await db.query(
    `insert into audit_logs (agency_id, actor_id, action, entity, entity_id)
     values ($1, $2, $3, 'reservation', $4)`,
    [agencyId, actorId, action, reservationId],
  );
}

export function createReservationsRouter({ db, requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  // POST /api/reservations — a client requests a vehicle.
  router.post(
    "/",
    requireRole("client"),
    asyncHandler(async (req, res) => {
      const body = req.body ?? {};
      const vehicleId = body.vehicle_id;
      if (!isUuid(vehicleId)) {
        throw new ApiError(400, "Véhicule invalide.");
      }
      const { startsAt, endsAt } = parsePeriod(body.starts_at, body.ends_at);
      if (startsAt.getTime() < Date.now() - 3_600_000) {
        throw new ApiError(
          400,
          "La date de départ est déjà passée. Choisissez une date à venir.",
        );
      }
      for (const key of ["pickup_branch_id", "return_branch_id"]) {
        if (body[key] != null && !isUuid(body[key])) {
          throw new ApiError(400, "Agence de départ ou de retour invalide.");
        }
      }

      await expireStaleHolds(db);

      // One query answers: does the vehicle exist and is it bookable,
      // and is it free on these dates (buffer included)?
      const { rows } = await db.query(
        `select v.id, v.agency_id, v.branch_id,
                coalesce(s.auto_confirm, false) as auto_confirm,
                coalesce(s.buffer_minutes, 120) as buffer_minutes,
                exists (
                  select 1 from maintenance_blocks m
                  where m.vehicle_id = v.id
                    and tstzrange(m.starts_at, m.ends_at)
                        && tstzrange($2, $3)
                ) as in_maintenance,
                exists (
                  select 1 from vehicle_documents d
                  where d.vehicle_id = v.id and d.type = 'insurance'
                    and d.expires_at >= $3::date
                ) and exists (
                  select 1 from vehicle_documents d
                  where d.vehicle_id = v.id
                    and d.type = 'technical_inspection'
                    and d.expires_at >= $3::date
                ) as documents_ok,
                exists (
                  select 1 from reservations r
                  where r.vehicle_id = v.id
                    and r.status in ('pending', 'confirmed', 'in_progress')
                    and tstzrange(
                          r.starts_at - make_interval(
                            mins => coalesce(s.buffer_minutes, 120)),
                          r.ends_at + make_interval(
                            mins => coalesce(s.buffer_minutes, 120))
                        ) && tstzrange($2, $3)
                ) as already_booked
         from vehicles v
         join agencies a on a.id = v.agency_id
         left join agency_settings s on s.agency_id = v.agency_id
         where v.id = $1
           and v.published and v.status = 'active' and v.deleted_at is null
           and a.status = 'approved' and a.deleted_at is null`,
        [vehicleId, startsAt.toISOString(), endsAt.toISOString()],
      );
      if (rows.length === 0) {
        throw new ApiError(404, "Véhicule introuvable ou non réservable.");
      }
      const vehicle = rows[0];
      if (!vehicle.documents_ok) {
        throw new ApiError(
          409,
          "L'assurance ou le contrôle technique de ce véhicule n'est pas à jour sur ces dates.",
        );
      }
      if (vehicle.in_maintenance) {
        throw new ApiError(
          409,
          "Ce véhicule est en entretien sur ces dates. Choisissez une autre période.",
        );
      }
      if (vehicle.already_booked) {
        throw new ApiError(
          409,
          "Ce véhicule vient d'être réservé sur ces dates.",
        );
      }

      // Pickup/return branches must belong to the vehicle's agency.
      // Default: the vehicle's own branch.
      const pickupBranchId = body.pickup_branch_id ?? vehicle.branch_id;
      const returnBranchId = body.return_branch_id ?? pickupBranchId;
      for (const branchId of [pickupBranchId, returnBranchId]) {
        if (!branchId) continue;
        const branch = await db.query(
          "select id from branches where id = $1 and agency_id = $2",
          [branchId, vehicle.agency_id],
        );
        if (branch.rows.length === 0) {
          throw new ApiError(
            400,
            "L'agence de départ ou de retour ne correspond pas à ce véhicule.",
          );
        }
      }

      const status = vehicle.auto_confirm ? "confirmed" : "pending";
      let inserted;
      try {
        inserted = await db.transaction(async (tx) => {
          // Prices/deposit/hold expiry are set by the pricing trigger
          // from the vehicle row; the values sent here are placeholders
          // the trigger overwrites.
          const result = await tx.query(
            `insert into reservations
               (agency_id, vehicle_id, client_id, pickup_branch_id,
                return_branch_id, starts_at, ends_at, status,
                daily_price_snapshot, total_price, payment_status)
             values ($1, $2, $3, $4, $5, $6, $7, $8, 1, 1, 'unpaid')
             returning id`,
            [
              vehicle.agency_id,
              vehicleId,
              req.user.id,
              pickupBranchId,
              returnBranchId,
              startsAt.toISOString(),
              endsAt.toISOString(),
              status,
            ],
          );
          await audit(tx, {
            agencyId: vehicle.agency_id,
            actorId: req.user.id,
            action: `reservation.created.${status}`,
            reservationId: result.rows[0].id,
          });
          return result.rows[0];
        });
      } catch (error) {
        // 23P01 = exclusion constraint: someone booked the same
        // vehicle on overlapping dates at the same moment.
        if (error.code === "23P01") {
          throw new ApiError(
            409,
            "Ce véhicule vient d'être réservé sur ces dates.",
          );
        }
        throw error;
      }

      const reservation = toReservation(await loadReservation(db, inserted.id));
      res.status(201).json({ reservation });
    }),
  );

  // GET /api/reservations/moi — the client's own reservations.
  router.get(
    "/moi",
    requireRole("client"),
    asyncHandler(async (req, res) => {
      await expireStaleHolds(db);
      const { rows } = await db.query(
        `${RESERVATION_SELECT}
         where r.client_id = $1
         order by r.created_at desc`,
        [req.user.id],
      );
      res.json({ reservations: rows.map(toReservation) });
    }),
  );

  // PATCH /api/reservations/:id/statut { status: "confirmed" }
  router.patch(
    "/:id/statut",
    asyncHandler(async (req, res) => {
      if (!isUuid(req.params.id)) {
        throw new ApiError(404, "Réservation introuvable.");
      }
      const target = req.body?.status;
      if (!STATUSES.includes(target)) {
        throw new ApiError(400, "Statut de réservation invalide.");
      }

      await expireStaleHolds(db);
      const row = await loadReservation(db, req.params.id);
      if (!row) throw new ApiError(404, "Réservation introuvable.");

      const isClientOwner = row.client_id === req.user.id;
      const isAgencyMember =
        req.user.agency_id !== null && row.agency_id === req.user.agency_id;
      if (!isClientOwner && !isAgencyMember) {
        // Do not reveal that someone else's reservation exists.
        throw new ApiError(404, "Réservation introuvable.");
      }

      const transition = `${row.status}>${target}`;
      const allowedForAgency = AGENCY_TRANSITIONS.has(transition);
      const allowedForClient = CLIENT_TRANSITIONS.has(transition);
      const allowed =
        (isAgencyMember && allowedForAgency) ||
        (isClientOwner && allowedForClient);
      if (!allowed) {
        if (allowedForAgency || allowedForClient) {
          throw new ApiError(
            403,
            "Cette action n'est pas autorisée avec votre rôle.",
          );
        }
        throw new ApiError(
          409,
          "Ce changement de statut n'est pas possible pour cette réservation.",
        );
      }

      if (target === "in_progress") {
        const earliest = new Date(row.starts_at).getTime() - PICKUP_EARLY_MS;
        if (Date.now() < earliest) {
          throw new ApiError(
            409,
            "La location ne peut démarrer que le jour du départ (12 h avant l'heure prévue au plus tôt).",
          );
        }
      }

      const updated = await db.transaction(async (tx) => {
        // The status condition makes two simultaneous actions safe:
        // only the first one wins, the second gets a 409.
        const result = await tx.query(
          `update reservations set status = $2
           where id = $1 and status = $3
           returning id`,
          [row.id, target, row.status],
        );
        if (result.rows.length === 0) {
          throw new ApiError(
            409,
            "Cette réservation vient de changer de statut. Rechargez la page.",
          );
        }
        await audit(tx, {
          agencyId: row.agency_id,
          actorId: req.user.id,
          action: `reservation.status.${target}`,
          reservationId: row.id,
        });
        return result.rows[0];
      });

      const reservation = toReservation(await loadReservation(db, updated.id));
      res.json({ reservation });
    }),
  );

  return router;
}

/**
 * GET /api/agences/reservations?statut=pending — my agency's inbox,
 * pending requests first. Mounted by the agences router so unknown
 * /api routes still fall through to the French 404 handler.
 */
export function agencyReservationsHandler(db) {
  return asyncHandler(async (req, res) => {
      if (!req.user.agency_id) {
        throw new ApiError(403, "Aucune agence rattachée à votre compte.");
      }
      const statut = req.query.statut || null;
      if (statut && !STATUSES.includes(statut)) {
        throw new ApiError(400, "Statut de réservation inconnu.");
      }
      await expireStaleHolds(db);
      const { rows } = await db.query(
        `${RESERVATION_SELECT}
         where r.agency_id = $1
           and ($2::text is null or r.status::text = $2)
         order by case r.status
                    when 'pending' then 0
                    when 'confirmed' then 1
                    when 'in_progress' then 2
                    else 3
                  end,
                  r.starts_at asc`,
        [req.user.agency_id, statut],
      );
      res.json({ reservations: rows.map(toReservation) });
  });
}
