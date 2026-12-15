// Authentication and role middleware.
//
// The JWT only carries the user id. On every request we reload the
// user, their platform role and their agency membership from the
// database: a role or agency_id sent by the browser is never trusted,
// and a role change (e.g. agency approval) applies immediately.

import jwt from "jsonwebtoken";
import { ApiError, asyncHandler } from "../utils/http.js";

export function signToken(userId, jwtSecret) {
  return jwt.sign({ sub: userId }, jwtSecret, { expiresIn: "7d" });
}

export function createRequireAuth({ db, jwtSecret }) {
  return asyncHandler(async (req, _res, next) => {
    const header = req.get("authorization") ?? "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) {
      throw new ApiError(401, "Connexion requise.");
    }

    let payload;
    try {
      payload = jwt.verify(token, jwtSecret);
    } catch {
      throw new ApiError(401, "Session invalide ou expirée. Reconnectez-vous.");
    }

    const { rows } = await db.query(
      `select u.id, u.full_name, u.email, u.phone, u.role,
              m.agency_id, m.role as member_role
       from users u
       left join agency_members m on m.user_id = u.id
       where u.id = $1
       order by m.created_at
       limit 1`,
      [payload.sub],
    );
    if (rows.length === 0) {
      throw new ApiError(401, "Session invalide ou expirée. Reconnectez-vous.");
    }

    const row = rows[0];
    req.user = {
      id: row.id,
      full_name: row.full_name,
      email: row.email,
      phone: row.phone,
      role: row.role,
      agency_id: row.agency_id ?? null,
      member_role: row.member_role ?? null,
    };
    next();
  });
}

/**
 * Permission matrix (Phase 9): any agency member (owner or agent)
 * operates the day-to-day work — fleet, reservations, inspections,
 * payments, planning, reports, notifications, and reading settings,
 * branches and categories. Only the owner changes the agency itself:
 * settings, branches, categories, team and agency name/city.
 * member_role comes from agency_members, reloaded above on every
 * request, so a demotion applies on the very next call.
 */
export function requireAgencyMember(req) {
  if (!req.user.agency_id) {
    throw new ApiError(403, "Aucune agence rattachée à votre compte.");
  }
  return req.user.agency_id;
}

export function requireAgencyOwner(req) {
  const agencyId = requireAgencyMember(req);
  if (req.user.member_role !== "owner") {
    throw new ApiError(
      403,
      "Seul le propriétaire de l'agence peut effectuer cette action.",
    );
  }
  return agencyId;
}

/** Allow only the given platform roles (after requireAuth). */
export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!roles.includes(req.user.role)) {
      return next(
        new ApiError(403, "Cette page n'est pas accessible avec votre rôle."),
      );
    }
    next();
  };
}
