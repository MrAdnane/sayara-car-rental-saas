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
// - Phase 9: pickup (confirmed -> in_progress) and return
//   (in_progress -> completed) REQUIRE an inspection payload
//   (odometer + fuel level, notes optional) in the same request,
//   saved in the same transaction as the status change: a rental
//   never starts or closes without its état des lieux. Every
//   reservation payload also carries its inspections, its manual
//   payments and the balance due (see reservationOperations.js for
//   recording payments and correcting an inspection).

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

export const FUEL_LEVELS = [
  "empty",
  "quarter",
  "half",
  "three_quarters",
  "full",
];

// Which inspection a status transition must carry (Phase 9).
const INSPECTION_FOR_TARGET = {
  in_progress: "pickup",
  completed: "return",
};

// Pickup ("démarrer la location") is allowed from 12 hours before the
// scheduled start: enough for a client who arrives early the same
// morning, not enough to take the car days in advance.
const PICKUP_EARLY_MS = 12 * 3_600_000;

// Exported for the agency client file detail (agenceClients.js),
// which lists one client's reservations WITH THE CALLER'S AGENCY
// ONLY, in the exact same shape as the inbox.
export const RESERVATION_SELECT = `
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

export function toReservation(row) {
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
    // Filled by enrichReservations; defaults keep the shape stable.
    inspections: { pickup: null, return: null },
    payments: [],
    paid_total: 0,
    balance_due: Number(row.total_price),
    cancellation: {
      free_hours: Number(row.cancellation_free_hours),
      free_until: freeUntil.toISOString(),
      within_free_window: Date.now() <= freeUntil.getTime(),
    },
  };
}

export async function expireStaleHolds(db) {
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

export function toInspection(row) {
  return {
    id: row.id,
    type: row.type,
    odometer_km: row.odometer_km,
    fuel_level: row.fuel_level,
    notes: row.notes,
    created_at: row.created_at,
  };
}

export function toPayment(row) {
  return {
    id: row.id,
    amount: Number(row.amount),
    method: row.method,
    status: row.status,
    paid_at: row.paid_at,
    created_at: row.created_at,
  };
}

/** Money in centimes, so 0.1 + 0.2 style float drift never shows. */
export function toCentimes(amount) {
  return Math.round(Number(amount) * 100);
}

export function fromCentimes(centimes) {
  return centimes / 100;
}

/**
 * Attach inspections, payments, paid_total and balance_due to
 * reservation objects (two batch queries, whatever the list size).
 * balance_due = total_price - sum(payments with status 'paid');
 * the caution (deposit) is separate money held at the agency and
 * never counts toward the rental price.
 */
export async function enrichReservations(db, reservations) {
  if (reservations.length === 0) return reservations;
  const ids = reservations.map((r) => r.id);
  const placeholders = ids.map((_, i) => `$${i + 1}`).join(", ");
  const [inspections, payments] = await Promise.all([
    db.query(
      `select id, reservation_id, type, odometer_km, fuel_level, notes,
              created_at
       from inspections where reservation_id in (${placeholders})`,
      ids,
    ),
    db.query(
      `select id, reservation_id, amount, method, status, paid_at, created_at
       from payments where reservation_id in (${placeholders})
       order by paid_at asc nulls last, created_at asc`,
      ids,
    ),
  ]);
  const byId = new Map(reservations.map((r) => [r.id, r]));
  for (const row of inspections.rows) {
    const reservation = byId.get(row.reservation_id);
    if (reservation) reservation.inspections[row.type] = toInspection(row);
  }
  for (const row of payments.rows) {
    const reservation = byId.get(row.reservation_id);
    if (reservation) reservation.payments.push(toPayment(row));
  }
  for (const reservation of reservations) {
    const paidCentimes = reservation.payments
      .filter((payment) => payment.status === "paid")
      .reduce((sum, payment) => sum + toCentimes(payment.amount), 0);
    reservation.paid_total = fromCentimes(paidCentimes);
    reservation.balance_due = fromCentimes(
      Math.max(0, toCentimes(reservation.total_price) - paidCentimes),
    );
  }
  return reservations;
}

/** One reservation object, enriched, or null. */
export async function loadReservationObject(db, id) {
  const row = await loadReservation(db, id);
  if (!row) return null;
  const [reservation] = await enrichReservations(db, [toReservation(row)]);
  return reservation;
}

/**
 * Load the raw reservation row and who is asking. Someone who is
 * neither the client owner nor a member of the owning agency gets
 * 404, so the API never reveals the reservation exists.
 */
export async function loadReservationForActor(db, req, id) {
  if (!isUuid(id)) throw new ApiError(404, "Réservation introuvable.");
  const row = await loadReservation(db, id);
  if (!row) throw new ApiError(404, "Réservation introuvable.");
  const isClientOwner = row.client_id === req.user.id;
  const isAgencyMember =
    req.user.agency_id !== null && row.agency_id === req.user.agency_id;
  if (!isClientOwner && !isAgencyMember) {
    throw new ApiError(404, "Réservation introuvable.");
  }
  return { row, isClientOwner, isAgencyMember };
}

/** Writes (inspections, payments) are agency-only: the client owner
 *  reads them but a write attempt is a clear 403. */
export function requireAgencyActor(access) {
  if (!access.isAgencyMember) {
    throw new ApiError(
      403,
      "Seule l'agence peut enregistrer cette information.",
    );
  }
}

/**
 * Validate an inspection payload. Odometer and fuel level are
 * required (that is the point of an état des lieux); notes are
 * optional free text.
 */
export function validateInspection(raw, type) {
  const label = type === "pickup" ? "au départ" : "au retour";
  if (!raw || typeof raw !== "object") {
    throw new ApiError(
      400,
      `Indiquez le kilométrage et le niveau de carburant ${label} pour continuer.`,
    );
  }
  const odometer = raw.odometer_km;
  if (
    typeof odometer !== "number" ||
    !Number.isInteger(odometer) ||
    odometer < 0 ||
    odometer > 2_000_000
  ) {
    throw new ApiError(
      400,
      `Kilométrage ${label} invalide (nombre entier de kilomètres).`,
    );
  }
  if (!FUEL_LEVELS.includes(raw.fuel_level)) {
    throw new ApiError(400, `Niveau de carburant ${label} invalide.`);
  }
  const notes = String(raw.notes ?? "").trim();
  if (notes.length > 500) {
    throw new ApiError(400, "La note d'état des lieux est trop longue (500 caractères maximum).");
  }
  return { odometer_km: odometer, fuel_level: raw.fuel_level, notes };
}

/**
 * Insert or correct one inspection inside a transaction.
 * The return odometer can never be lower than the pickup one when
 * both are known (400, and the caller's transaction rolls back, so
 * a refused return does not close the rental). A return inspection
 * also raises the vehicle's mileage_km when it is higher — the
 * fleet figure only ever moves forward.
 */
export async function upsertInspection(tx, { row, type, inspection, actorId }) {
  const otherType = type === "pickup" ? "return" : "pickup";
  const other = await tx.query(
    "select odometer_km from inspections where reservation_id = $1 and type = $2",
    [row.id, otherType],
  );
  const otherOdometer = other.rows[0]?.odometer_km ?? null;
  if (otherOdometer !== null) {
    const pickupKm = type === "pickup" ? inspection.odometer_km : otherOdometer;
    const returnKm = type === "return" ? inspection.odometer_km : otherOdometer;
    if (returnKm < pickupKm) {
      throw new ApiError(
        400,
        "Le kilométrage au retour ne peut pas être inférieur à celui du départ.",
      );
    }
  }

  const existing = await tx.query(
    "select id from inspections where reservation_id = $1 and type = $2",
    [row.id, type],
  );
  const inserted = await tx.query(
    `insert into inspections
       (reservation_id, type, odometer_km, fuel_level, notes, created_by)
     values ($1, $2, $3, $4, $5, $6)
     on conflict (reservation_id, type) do update
       set odometer_km = excluded.odometer_km,
           fuel_level = excluded.fuel_level,
           notes = excluded.notes
     returning id, reservation_id, type, odometer_km, fuel_level, notes,
               created_at`,
    [
      row.id,
      type,
      inspection.odometer_km,
      inspection.fuel_level,
      inspection.notes,
      actorId,
    ],
  );

  if (type === "return") {
    await tx.query(
      `update vehicles set mileage_km = $2
       where id = $1 and mileage_km < $2`,
      [row.vehicle_id, inspection.odometer_km],
    );
  }

  await audit(tx, {
    agencyId: row.agency_id,
    actorId,
    action:
      existing.rows.length > 0
        ? `inspection.${type}_updated`
        : `inspection.${type}_recorded`,
    reservationId: row.id,
  });
  return inserted.rows[0];
}

async function audit(db, { agencyId, actorId, action, reservationId }) {
  await db.query(
    `insert into audit_logs (agency_id, actor_id, action, entity, entity_id)
     values ($1, $2, $3, 'reservation', $4)`,
    [agencyId, actorId, action, reservationId],
  );
}

// `limiters.booking` comes from app.js (rate limiting, v1.1):
// 20 booking creations / hour per signed-in client by default.
export function createReservationsRouter({ db, requireAuth, limiters = {} }) {
  const router = Router();
  router.use(requireAuth);

  // POST /api/reservations — a client requests a vehicle.
  router.post(
    "/",
    requireRole("client"),
    ...(limiters.booking ? [limiters.booking] : []),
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

      const reservation = await loadReservationObject(db, inserted.id);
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
      const reservations = await enrichReservations(
        db,
        rows.map(toReservation),
      );
      res.json({ reservations });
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

      // Pickup and return require their inspection in the same
      // request (Phase 9). Validated before the transaction, and
      // the odometer cross-check runs inside it, so a refused
      // inspection never leaves a half-moved status behind.
      const inspectionType = INSPECTION_FOR_TARGET[target] ?? null;
      const inspection = inspectionType
        ? validateInspection(req.body?.inspection, inspectionType)
        : null;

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
        if (inspection) {
          await upsertInspection(tx, {
            row,
            type: inspectionType,
            inspection,
            actorId: req.user.id,
          });
        }
        return result.rows[0];
      });

      const reservation = await loadReservationObject(db, updated.id);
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
      const reservations = await enrichReservations(
        db,
        rows.map(toReservation),
      );
      res.json({ reservations });
  });
}
