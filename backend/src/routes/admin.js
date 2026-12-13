// Super-admin routes: aggregated totals and agency approval.
//
// This role never sees client documents or reservation details: the
// stats endpoint returns counts and a revenue total only.

import { Router } from "express";
import { ApiError, asyncHandler } from "../utils/http.js";
import { isUuid } from "../utils/validation.js";
import { requireRole } from "../middleware/auth.js";

const STATUSES = ["pending", "approved", "suspended"];

export function createAdminRouter({ db, requireAuth }) {
  const router = Router();
  router.use(requireAuth, requireRole("super_admin"));

  router.get(
    "/stats",
    asyncHandler(async (_req, res) => {
      const { rows } = await db.query(
        `select
           (select count(*)::int from agencies where deleted_at is null)
             as total_agencies,
           (select count(*)::int from agencies
             where status = 'approved' and deleted_at is null)
             as approved_agencies,
           (select count(*)::int from agencies
             where status = 'pending' and deleted_at is null)
             as pending_agencies,
           (select count(*)::int from vehicles where deleted_at is null)
             as total_vehicles,
           (select count(*)::int from reservations) as total_reservations,
           (select count(*)::int from reservations where status = 'completed')
             as completed_reservations,
           (select coalesce(sum(total_price), 0) from reservations
             where status = 'completed') as completed_revenue`,
      );
      const stats = rows[0];
      res.json({
        stats: { ...stats, completed_revenue: Number(stats.completed_revenue) },
      });
    }),
  );

  router.get(
    "/agences",
    asyncHandler(async (_req, res) => {
      const { rows } = await db.query(
        `select id, name, slug, city, status, currency, created_at
         from agencies
         where deleted_at is null
         order by created_at asc`,
      );
      res.json({ agencies: rows });
    }),
  );

  // PATCH /api/admin/agences/:id/statut  { status: "approved" }
  // Approving also promotes the owner to agency_owner, same transaction.
  router.patch(
    "/agences/:id/statut",
    asyncHandler(async (req, res) => {
      if (!isUuid(req.params.id)) {
        throw new ApiError(404, "Agence introuvable.");
      }
      const status = req.body?.status;
      if (!STATUSES.includes(status)) {
        throw new ApiError(400, "Statut d'agence invalide.");
      }

      const agency = await db.transaction(async (tx) => {
        const updated = await tx.query(
          `update agencies set status = $2
           where id = $1 and deleted_at is null
           returning id, name, slug, city, status, currency, created_at`,
          [req.params.id, status],
        );
        if (updated.rows.length === 0) {
          throw new ApiError(404, "Agence introuvable.");
        }
        if (status === "approved") {
          await tx.query(
            `update users u set role = 'agency_owner'
             from agency_members m
             where m.agency_id = $1 and m.role = 'owner'
               and u.id = m.user_id and u.role = 'client'`,
            [req.params.id],
          );
        }
        return updated.rows[0];
      });

      res.json({ agency });
    }),
  );

  return router;
}
