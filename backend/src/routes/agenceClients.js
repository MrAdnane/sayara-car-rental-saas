// Agency client files (v1.1): who rented from MY agency.
//
// There is no agency_clients table: a client file is derived at
// read time from reservations with the caller's agency. That is the
// isolation guarantee — counts, totals and the reservation list are
// computed with `r.agency_id = <my agency>` in every query, so a
// client who also rented elsewhere shows only what they did here,
// and a client with no reservation here is 404 even if their
// account exists.
//
// Deliberately absent: activating/deactivating a client account.
// Client accounts belong to the platform (one account, all
// agencies), so one agency cannot switch another agency's client
// off. The UI says so honestly instead of showing a dead button.

import { Router } from "express";
import { ApiError, asyncHandler } from "../utils/http.js";
import { isUuid } from "../utils/validation.js";
import {
  RESERVATION_SELECT,
  enrichReservations,
  expireStaleHolds,
  toReservation,
} from "./reservations.js";

function requireAgency(req) {
  if (!req.user.agency_id) {
    throw new ApiError(403, "Aucune agence rattachée à votre compte.");
  }
  return req.user.agency_id;
}

const CLIENT_AGGREGATES = `
  count(r.id)::int as reservations_count,
  count(r.id) filter (where r.status = 'completed')::int
    as completed_count,
  max(r.starts_at) as last_reservation_starts_at,
  coalesce(sum(r.total_price) filter (where r.status = 'completed'), 0)
    as total_spent_completed
`;

function toClient(row) {
  return {
    id: row.id,
    full_name: row.full_name,
    email: row.email,
    phone: row.phone,
    reservations_count: row.reservations_count,
    completed_count: row.completed_count,
    last_reservation_starts_at: row.last_reservation_starts_at,
    // Sum of the snapshotted totals of completed rentals with THIS
    // agency (same definition as the reports' completed revenue).
    total_spent_completed: Math.round(Number(row.total_spent_completed) * 100) / 100,
  };
}

/** Escape LIKE wildcards so a search for "%" stays a literal search. */
function likePattern(search) {
  return `%${search.replace(/[\\%_]/g, "\\$&")}%`;
}

export function createAgenceClientsRouter({ db, requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  // GET /api/agences/clients?q= — my clients, most recent rental
  // first. q matches name, e-mail or phone (case-insensitive).
  router.get(
    "/clients",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      const search = String(req.query.q ?? "").trim().slice(0, 80);
      await expireStaleHolds(db);
      const { rows } = await db.query(
        `select u.id, u.full_name, u.email, u.phone, ${CLIENT_AGGREGATES}
         from reservations r
         join users u on u.id = r.client_id
         where r.agency_id = $1
           and ($2 = ''
                or u.full_name ilike $3
                or u.email ilike $3
                or coalesce(u.phone, '') ilike $3)
         group by u.id, u.full_name, u.email, u.phone
         order by max(r.starts_at) desc, u.full_name asc
         limit 200`,
        [agencyId, search, likePattern(search)],
      );
      res.json({ clients: rows.map(toClient), search });
    }),
  );

  // GET /api/agences/clients/:clientId — one client file: the same
  // aggregates plus their reservations WITH MY AGENCY ONLY, in the
  // inbox shape (inspections, payments, balance included).
  router.get(
    "/clients/:clientId",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      if (!isUuid(req.params.clientId)) {
        throw new ApiError(404, "Client introuvable.");
      }
      await expireStaleHolds(db);
      const { rows } = await db.query(
        `select u.id, u.full_name, u.email, u.phone, ${CLIENT_AGGREGATES}
         from reservations r
         join users u on u.id = r.client_id
         where r.agency_id = $1 and r.client_id = $2
         group by u.id, u.full_name, u.email, u.phone`,
        [agencyId, req.params.clientId],
      );
      if (rows.length === 0) {
        // No reservation with my agency: do not reveal the account
        // exists (it may be another agency's client).
        throw new ApiError(404, "Client introuvable.");
      }
      const reservations = await db.query(
        `${RESERVATION_SELECT}
         where r.agency_id = $1 and r.client_id = $2
         order by r.starts_at desc, r.created_at desc`,
        [agencyId, req.params.clientId],
      );
      res.json({
        client: toClient(rows[0]),
        reservations: await enrichReservations(
          db,
          reservations.rows.map(toReservation),
        ),
      });
    }),
  );

  return router;
}
