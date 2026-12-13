// Agency routes: onboarding request + "my agency" with real counts.
//
// The agency scope always comes from req.user.agency_id, which the
// auth middleware loaded from agency_members. An agency_id sent in
// the request body is ignored on purpose.

import { randomUUID } from "node:crypto";
import { Router } from "express";
import { ApiError, asyncHandler } from "../utils/http.js";
import { requireText, validatePhone } from "../utils/validation.js";
import { agencyReservationsHandler } from "./reservations.js";

function slugify(name) {
  const base = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  // Random suffix: two agencies with the same name never collide.
  return `${base || "agence"}-${randomUUID().replaceAll("-", "").slice(0, 6)}`;
}

export function createAgencesRouter({ db, requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  // POST /api/agences/demande — create a PENDING agency in one
  // transaction: agency + owner membership + first branch + settings.
  router.post(
    "/demande",
    asyncHandler(async (req, res) => {
      const body = req.body ?? {};
      const name = requireText(body.name, "Indiquez le nom de l'agence.");
      const city = requireText(body.city, "Indiquez la ville de l'agence.");
      const phone = validatePhone(body.phone);

      if (req.user.agency_id) {
        throw new ApiError(409, "Vous appartenez déjà à une agence.");
      }

      const agency = await db.transaction(async (tx) => {
        // Re-check inside the transaction (two simultaneous requests).
        const existing = await tx.query(
          "select agency_id from agency_members where user_id = $1",
          [req.user.id],
        );
        if (existing.rows.length > 0) {
          throw new ApiError(409, "Vous appartenez déjà à une agence.");
        }

        const inserted = await tx.query(
          `insert into agencies (name, slug, city, status)
           values ($1, $2, $3, 'pending')
           returning id, name, slug, city, status, currency, created_at`,
          [name, slugify(name), city],
        );
        const created = inserted.rows[0];

        await tx.query(
          "insert into agency_members (agency_id, user_id, role) values ($1, $2, 'owner')",
          [created.id, req.user.id],
        );
        await tx.query(
          "insert into branches (agency_id, name, city, phone) values ($1, $2, $3, $4)",
          [created.id, `${name} - ${city}`, city, phone],
        );
        // Default settings come from the column defaults in schema.sql.
        await tx.query(
          "insert into agency_settings (agency_id) values ($1)",
          [created.id],
        );
        return created;
      });

      res.status(201).json({
        agency,
        membership: { agency_id: agency.id, role: "owner", agency },
      });
    }),
  );

  // GET /api/agences/reservations — my agency's reservation inbox
  // (handler lives in reservations.js with the other booking rules).
  router.get("/reservations", agencyReservationsHandler(db));

  // GET /api/agences/moi — my agency and its real counters.
  router.get(
    "/moi",
    asyncHandler(async (req, res) => {
      if (!req.user.agency_id) {
        throw new ApiError(404, "Aucune agence rattachée à votre compte.");
      }
      const agencyId = req.user.agency_id;

      const [agency, counts] = await Promise.all([
        db.query(
          `select id, name, slug, city, status, currency, created_at
           from agencies where id = $1 and deleted_at is null`,
          [agencyId],
        ),
        db.query(
          `select
             (select count(*)::int from vehicles
               where agency_id = $1 and deleted_at is null) as vehicles,
             (select count(*)::int from reservations
               where agency_id = $1) as reservations,
             (select count(*)::int from reservations
               where agency_id = $1 and status = 'pending')
               as pending_reservations`,
          [agencyId],
        ),
      ]);

      if (agency.rows.length === 0) {
        throw new ApiError(404, "Aucune agence rattachée à votre compte.");
      }

      res.json({
        agency: agency.rows[0],
        member_role: req.user.member_role,
        counts: {
          vehicles: counts.rows[0].vehicles,
          reservations: counts.rows[0].reservations,
          pendingReservations: counts.rows[0].pending_reservations,
        },
      });
    }),
  );

  return router;
}
