// Authentication routes: register, login, current user, profile
// edit and password change (Phase 9).
//
// New accounts are ALWAYS clients. The role is never read from the
// request body, because the body is controlled by the person signing
// up: trusting it would let anyone register as super_admin.

import { Router } from "express";
import bcrypt from "bcryptjs";
import { ApiError, asyncHandler } from "../utils/http.js";
import {
  cleanEmail,
  requireText,
  validateEmail,
  validateOptionalPhone,
  validatePassword,
} from "../utils/validation.js";
import { signToken } from "../middleware/auth.js";

function publicUser(row) {
  return {
    id: row.id,
    full_name: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role,
  };
}

/** The signed-in user plus their agency membership (if any). */
export async function loadMe(db, userId) {
  const { rows } = await db.query(
    `select u.id, u.full_name, u.email, u.phone, u.role,
            m.agency_id, m.role as member_role,
            a.id as a_id, a.name as a_name, a.slug as a_slug,
            a.city as a_city, a.status as a_status,
            a.currency as a_currency, a.created_at as a_created_at
     from users u
     left join agency_members m on m.user_id = u.id
     left join agencies a on a.id = m.agency_id and a.deleted_at is null
     where u.id = $1
     order by m.created_at
     limit 1`,
    [userId],
  );
  if (rows.length === 0) return null;
  const row = rows[0];
  return {
    user: publicUser(row),
    membership: row.agency_id
      ? {
          agency_id: row.agency_id,
          role: row.member_role,
          agency: row.a_id
            ? {
                id: row.a_id,
                name: row.a_name,
                slug: row.a_slug,
                city: row.a_city,
                status: row.a_status,
                currency: row.a_currency,
                created_at: row.a_created_at,
              }
            : null,
        }
      : null,
  };
}

// `limiters` comes from app.js (rate limiting, v1.1): login is an
// array of two middlewares (IP + e-mail, then IP), register one.
// Absent = no limiting (router used standalone in a test).
export function createAuthRouter({
  db,
  jwtSecret,
  bcryptRounds,
  requireAuth,
  limiters = {},
}) {
  const router = Router();

  router.post(
    "/register",
    ...(limiters.register ? [limiters.register] : []),
    asyncHandler(async (req, res) => {
      const body = req.body ?? {};
      const fullName = requireText(
        body.full_name ?? body.fullName,
        "Indiquez votre nom complet.",
      );
      const email = validateEmail(cleanEmail(body.email));
      const password = validatePassword(body.password);
      const phone = validateOptionalPhone(body.phone);
      // body.role is deliberately ignored: see the file header.

      const passwordHash = await bcrypt.hash(password, bcryptRounds);
      let inserted;
      try {
        inserted = await db.query(
          `insert into users (full_name, email, password_hash, phone, role)
           values ($1, $2, $3, $4, 'client')
           returning id, full_name, email, phone, role`,
          [fullName, email, passwordHash, phone],
        );
      } catch (error) {
        // Unique index on lower(email).
        if (error.code === "23505") {
          throw new ApiError(
            409,
            "Un compte existe déjà avec cet e-mail. Connectez-vous.",
          );
        }
        throw error;
      }

      const user = inserted.rows[0];
      res.status(201).json({
        token: signToken(user.id, jwtSecret),
        user: publicUser(user),
        membership: null,
      });
    }),
  );

  router.post(
    "/login",
    ...(limiters.login ?? []),
    asyncHandler(async (req, res) => {
      const body = req.body ?? {};
      const email = cleanEmail(body.email);
      const password = typeof body.password === "string" ? body.password : "";
      if (!email || !password) {
        throw new ApiError(400, "E-mail et mot de passe requis.");
      }

      const { rows } = await db.query(
        "select id, password_hash from users where lower(email) = $1",
        [email],
      );
      const user = rows[0];
      // Same message for unknown e-mail and wrong password, so the
      // endpoint does not reveal which accounts exist.
      const ok = user
        ? await bcrypt.compare(password, user.password_hash)
        : false;
      if (!ok) {
        throw new ApiError(401, "E-mail ou mot de passe incorrect.");
      }

      const me = await loadMe(db, user.id);
      res.json({ token: signToken(user.id, jwtSecret), ...me });
    }),
  );

  router.get(
    "/me",
    requireAuth,
    asyncHandler(async (req, res) => {
      const me = await loadMe(db, req.user.id);
      if (!me) throw new ApiError(401, "Session invalide ou expirée.");
      res.json(me);
    }),
  );

  // PATCH /api/auth/me — edit my own name / phone (any signed-in
  // user). The e-mail is the login identity and is deliberately not
  // editable here; role and agency fields in the body are ignored.
  // Sending phone as null or "" clears it.
  router.patch(
    "/me",
    requireAuth,
    asyncHandler(async (req, res) => {
      const body = req.body ?? {};
      const hasName = body.full_name !== undefined;
      const hasPhone = body.phone !== undefined;
      if (!hasName && !hasPhone) {
        throw new ApiError(400, "Aucune modification à enregistrer.");
      }
      const fullName = hasName
        ? requireText(body.full_name, "Indiquez votre nom complet.")
        : req.user.full_name;
      if (fullName.length > 80) {
        throw new ApiError(400, "Le nom est trop long (80 caractères maximum).");
      }
      const phone = hasPhone
        ? validateOptionalPhone(body.phone)
        : req.user.phone;

      await db.transaction(async (tx) => {
        await tx.query(
          "update users set full_name = $2, phone = $3 where id = $1",
          [req.user.id, fullName, phone],
        );
        await tx.query(
          `insert into audit_logs (agency_id, actor_id, action, entity, entity_id)
           values ($1, $2, 'profile.updated', 'user', $2)`,
          [req.user.agency_id, req.user.id],
        );
      });

      res.json(await loadMe(db, req.user.id));
    }),
  );

  // POST /api/auth/change-password — the current password is
  // required and checked with bcrypt; the new one follows the same
  // rule as registration (8 characters minimum). A wrong current
  // password is a 400, not a 401: the session itself is valid.
  router.post(
    "/change-password",
    requireAuth,
    asyncHandler(async (req, res) => {
      const body = req.body ?? {};
      const current =
        typeof body.current_password === "string" ? body.current_password : "";
      if (!current) {
        throw new ApiError(400, "Indiquez votre mot de passe actuel.");
      }
      const next = validatePassword(body.new_password);
      if (next === current) {
        throw new ApiError(
          400,
          "Le nouveau mot de passe doit être différent de l'actuel.",
        );
      }

      const { rows } = await db.query(
        "select password_hash from users where id = $1",
        [req.user.id],
      );
      const ok =
        rows.length > 0 &&
        (await bcrypt.compare(current, rows[0].password_hash));
      if (!ok) {
        throw new ApiError(400, "Mot de passe actuel incorrect.");
      }

      const passwordHash = await bcrypt.hash(next, bcryptRounds);
      await db.transaction(async (tx) => {
        await tx.query(
          "update users set password_hash = $2 where id = $1",
          [req.user.id, passwordHash],
        );
        await tx.query(
          `insert into audit_logs (agency_id, actor_id, action, entity, entity_id)
           values ($1, $2, 'profile.password_changed', 'user', $2)`,
          [req.user.agency_id, req.user.id],
        );
      });

      // The JWT stays valid (it only carries the user id); other
      // sessions are not revoked — documented in PHASE9.md.
      res.json({ changed: true });
    }),
  );

  return router;
}
