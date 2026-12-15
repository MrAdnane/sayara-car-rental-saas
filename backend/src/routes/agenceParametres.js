// Agency settings + branches (Phase 7): an agency edits the rules
// that already drive its catalogue and bookings (auto-confirm, hold
// duration, buffer between rentals, driver conditions...) and
// manages its branches.
//
// Rules that matter here:
// - The agency scope always comes from req.user.agency_id, loaded by
//   the auth middleware from agency_members. An agency_id sent in
//   the body is ignored on purpose (same rule as fleet, Phase 5).
// - Permission matrix (tightened in Phase 9, when team management
//   arrived): any member may READ settings and branches, but only
//   the owner writes them. Agents keep fleet, reservations,
//   inspections, payments, planning and reports. A user with no
//   agency gets 403, an agent writing gets 403 with a clear message.
// - A branch of another agency is answered 404 on every verb, so
//   the API does not reveal it exists.
// - Settings changes apply to NEW reservations and catalogue
//   searches only: existing reservations keep their price/deposit
//   snapshot and their status (nothing here rewrites history).
// - A branch still used by a vehicle or a reservation can never be
//   deleted silently: 409 tells the agency to reassign first.
//   (The FKs are ON DELETE SET NULL, so without this guard the
//   database would quietly orphan the references.)

import { Router } from "express";
import { ApiError, asyncHandler } from "../utils/http.js";
import { isUuid, validateOptionalPhone } from "../utils/validation.js";
import { requireAgencyOwner } from "../middleware/auth.js";

function requireAgency(req) {
  if (!req.user.agency_id) {
    throw new ApiError(403, "Aucune agence rattachée à votre compte.");
  }
  return req.user.agency_id;
}

async function audit(db, { agencyId, actorId, action, entity, entityId }) {
  await db.query(
    `insert into audit_logs (agency_id, actor_id, action, entity, entity_id)
     values ($1, $2, $3, $4, $5)`,
    [agencyId, actorId, action, entity, entityId],
  );
}

// ---------------------------------------------------------------------
// Settings. One spec table drives validation AND the UPDATE column
// list, so a field can never be validated but not saved (or the
// reverse). Bounds are deliberately tighter than the database
// checks: they are business sanity limits, documented in PHASE7.md.
// ---------------------------------------------------------------------

const SETTINGS_FIELDS = [
  {
    key: "auto_confirm", type: "boolean",
    message: "La confirmation automatique doit être vraie ou fausse.",
  },
  {
    key: "hold_expiry_hours", type: "int", min: 1, max: 168,
    message: "La durée de blocage doit être entre 1 et 168 heures.",
  },
  {
    key: "buffer_minutes", type: "int", min: 0, max: 1440,
    message: "Le délai entre deux locations doit être entre 0 et 1440 minutes.",
  },
  {
    key: "min_driver_age", type: "int", min: 18, max: 99,
    message: "L'âge minimum du conducteur doit être entre 18 et 99 ans.",
  },
  {
    key: "min_license_years", type: "int", min: 0, max: 50,
    message: "L'ancienneté du permis doit être entre 0 et 50 ans.",
  },
  {
    key: "included_km_per_day", type: "int", min: 0, max: 2000,
    message: "Les kilomètres inclus doivent être entre 0 et 2000 par jour.",
  },
  {
    key: "extra_km_price", type: "money", min: 0, max: 100,
    message: "Le prix du kilomètre supplémentaire doit être entre 0 et 100 MAD.",
  },
  {
    key: "cancellation_free_hours", type: "int", min: 0, max: 720,
    message: "L'annulation gratuite doit être entre 0 et 720 heures avant le départ.",
  },
  {
    key: "deposit_default", type: "money", min: 0, max: 100000,
    message: "La caution par défaut doit être entre 0 et 100 000 MAD.",
  },
];

function toSettings(row) {
  return {
    agency_id: row.agency_id,
    deposit_default: Number(row.deposit_default),
    min_driver_age: row.min_driver_age,
    min_license_years: row.min_license_years,
    cancellation_free_hours: row.cancellation_free_hours,
    included_km_per_day: row.included_km_per_day,
    extra_km_price: Number(row.extra_km_price),
    buffer_minutes: row.buffer_minutes,
    hold_expiry_hours: row.hold_expiry_hours,
    auto_confirm: row.auto_confirm,
    updated_at: row.updated_at,
  };
}

async function loadSettings(db, agencyId) {
  // Agencies created before settings existed (or by hand) may have
  // no row: create it from the column defaults instead of failing.
  await db.query(
    "insert into agency_settings (agency_id) values ($1) on conflict (agency_id) do nothing",
    [agencyId],
  );
  const { rows } = await db.query(
    "select * from agency_settings where agency_id = $1",
    [agencyId],
  );
  return toSettings(rows[0]);
}

/**
 * Validate a PATCH body: only known fields present in the body are
 * returned (unknown fields, agency_id included, are ignored — the
 * same tolerance as the vehicle form). Types are strict: a string
 * "24" or a boolean for a number is refused, never coerced.
 */
function validateSettingsPatch(body) {
  const values = {};
  for (const field of SETTINGS_FIELDS) {
    if (body[field.key] === undefined) continue;
    const raw = body[field.key];
    if (field.type === "boolean") {
      if (typeof raw !== "boolean") throw new ApiError(400, field.message);
      values[field.key] = raw;
    } else if (field.type === "int") {
      if (
        typeof raw !== "number" ||
        !Number.isInteger(raw) ||
        raw < field.min ||
        raw > field.max
      ) {
        throw new ApiError(400, field.message);
      }
      values[field.key] = raw;
    } else {
      // money: a finite number in bounds, rounded to centimes.
      if (
        typeof raw !== "number" ||
        !Number.isFinite(raw) ||
        raw < field.min ||
        raw > field.max
      ) {
        throw new ApiError(400, field.message);
      }
      values[field.key] = Math.round(raw * 100) / 100;
    }
  }
  if (Object.keys(values).length === 0) {
    throw new ApiError(400, "Aucun paramètre à mettre à jour.");
  }
  return values;
}

// ---------------------------------------------------------------------
// Branches
// ---------------------------------------------------------------------

const BRANCH_SELECT = `
  select b.id, b.agency_id, b.name, b.city, b.address, b.phone,
         b.created_at,
         (select count(*)::int from vehicles v
           where v.branch_id = b.id and v.deleted_at is null)
           as vehicles_count,
         (select count(*)::int from reservations r
           where (r.pickup_branch_id = b.id or r.return_branch_id = b.id)
             and r.status in ('pending', 'confirmed', 'in_progress')
             and r.ends_at > now())
           as upcoming_reservations_count
  from branches b
`;

function toBranch(row) {
  return {
    id: row.id,
    agency_id: row.agency_id,
    name: row.name,
    city: row.city,
    address: row.address,
    phone: row.phone,
    vehicles_count: row.vehicles_count,
    upcoming_reservations_count: row.upcoming_reservations_count,
    created_at: row.created_at,
  };
}

async function loadOwnBranch(db, agencyId, branchId) {
  if (!isUuid(branchId)) {
    throw new ApiError(404, "Succursale introuvable.");
  }
  const { rows } = await db.query(
    `${BRANCH_SELECT} where b.id = $1 and b.agency_id = $2`,
    [branchId, agencyId],
  );
  if (rows.length === 0) {
    // Another agency's branch: do not reveal it exists.
    throw new ApiError(404, "Succursale introuvable.");
  }
  return rows[0];
}

function branchText(body, key, current, message, maxLength) {
  const raw = body[key] === undefined ? current : body[key];
  const text = String(raw ?? "").trim();
  if (text.length < 2 || text.length > maxLength) {
    throw new ApiError(400, message);
  }
  return text;
}

/** Partial branch validation; `current` is null on POST. */
function validateBranchBody(body, current = null) {
  const addressRaw =
    body.address === undefined ? current?.address : body.address;
  const address =
    addressRaw === null || String(addressRaw ?? "").trim() === ""
      ? null
      : String(addressRaw).trim();
  if (address && address.length > 200) {
    throw new ApiError(400, "L'adresse est trop longue (200 caractères maximum).");
  }
  return {
    name: branchText(
      body, "name", current?.name,
      "Indiquez le nom de la succursale.", 80,
    ),
    city: branchText(
      body, "city", current?.city,
      "Indiquez la ville de la succursale.", 80,
    ),
    address,
    // Optional Moroccan phone, normalized (+212… or 06…), null clears.
    phone: validateOptionalPhone(
      body.phone === undefined ? current?.phone : body.phone,
    ),
  };
}

const BRANCH_NAME_CONFLICT = new ApiError(
  409,
  "Une succursale de votre agence porte déjà ce nom.",
);

/** Duplicate name inside MY agency (case-insensitive) -> 409. */
async function checkBranchNameFree(db, agencyId, name, excludeId = null) {
  const { rows } = await db.query(
    `select id from branches
     where agency_id = $1 and lower(name) = lower($2)
       and ($3::uuid is null or id <> $3)`,
    [agencyId, name, excludeId],
  );
  if (rows.length > 0) throw BRANCH_NAME_CONFLICT;
}

function isBranchNameConflict(error) {
  return (
    error.code === "23505" &&
    String(error.constraint ?? error.message).includes("branches")
  );
}

export function createAgenceParametresRouter({ db, requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  // GET /api/agences/parametres — my agency's settings only.
  router.get(
    "/parametres",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      res.json({ settings: await loadSettings(db, agencyId) });
    }),
  );

  // PATCH /api/agences/parametres — partial update. The new values
  // are read by the catalogue/booking SQL on the very next request:
  // flipping auto_confirm changes the next booking's outcome.
  router.patch(
    "/parametres",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgencyOwner(req);
      const values = validateSettingsPatch(req.body ?? {});
      await loadSettings(db, agencyId); // ensure the row exists

      const keys = Object.keys(values);
      const assignments = keys
        .map((key, index) => `${key} = $${index + 2}`)
        .join(", ");
      await db.transaction(async (tx) => {
        await tx.query(
          `update agency_settings set ${assignments} where agency_id = $1`,
          [agencyId, ...keys.map((key) => values[key])],
        );
        await audit(tx, {
          agencyId, actorId: req.user.id,
          action: "settings.updated",
          entity: "agency_settings", entityId: agencyId,
        });
      });
      res.json({ settings: await loadSettings(db, agencyId) });
    }),
  );

  // GET /api/agences/succursales — my branches with real counts.
  router.get(
    "/succursales",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      const { rows } = await db.query(
        `${BRANCH_SELECT} where b.agency_id = $1 order by b.name`,
        [agencyId],
      );
      res.json({ branches: rows.map(toBranch) });
    }),
  );

  // POST /api/agences/succursales — create in MY agency. The same
  // name in another agency is fine; in mine it is a 409.
  router.post(
    "/succursales",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgencyOwner(req);
      const values = validateBranchBody(req.body ?? {});
      await checkBranchNameFree(db, agencyId, values.name);

      let createdId;
      try {
        createdId = await db.transaction(async (tx) => {
          const inserted = await tx.query(
            `insert into branches (agency_id, name, city, address, phone)
             values ($1, $2, $3, $4, $5) returning id`,
            [agencyId, values.name, values.city, values.address, values.phone],
          );
          const id = inserted.rows[0].id;
          await audit(tx, {
            agencyId, actorId: req.user.id,
            action: "branch.created", entity: "branch", entityId: id,
          });
          return id;
        });
      } catch (error) {
        if (isBranchNameConflict(error)) throw BRANCH_NAME_CONFLICT;
        throw error;
      }
      const branch = await loadOwnBranch(db, agencyId, createdId);
      res.status(201).json({ branch: toBranch(branch) });
    }),
  );

  // PATCH /api/agences/succursales/:id — partial update of my branch.
  router.patch(
    "/succursales/:id",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgencyOwner(req);
      const current = await loadOwnBranch(db, agencyId, req.params.id);
      const values = validateBranchBody(req.body ?? {}, current);
      await checkBranchNameFree(db, agencyId, values.name, current.id);

      try {
        await db.transaction(async (tx) => {
          await tx.query(
            `update branches set name = $2, city = $3, address = $4, phone = $5
             where id = $1 and agency_id = $6`,
            [
              current.id, values.name, values.city,
              values.address, values.phone, agencyId,
            ],
          );
          await audit(tx, {
            agencyId, actorId: req.user.id,
            action: "branch.updated", entity: "branch", entityId: current.id,
          });
        });
      } catch (error) {
        if (isBranchNameConflict(error)) throw BRANCH_NAME_CONFLICT;
        throw error;
      }
      const branch = await loadOwnBranch(db, agencyId, current.id);
      res.json({ branch: toBranch(branch) });
    }),
  );

  // DELETE /api/agences/succursales/:id — refused while a vehicle
  // is assigned or any reservation (past or future) references the
  // branch: the agency reassigns first, nothing is orphaned.
  router.delete(
    "/succursales/:id",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgencyOwner(req);
      const current = await loadOwnBranch(db, agencyId, req.params.id);

      const usage = await db.query(
        `select
           (select count(*)::int from vehicles
             where branch_id = $1 and deleted_at is null) as vehicles,
           (select count(*)::int from reservations
             where pickup_branch_id = $1 or return_branch_id = $1)
             as reservations`,
        [current.id],
      );
      const { vehicles, reservations } = usage.rows[0];
      if (vehicles > 0 || reservations > 0) {
        throw new ApiError(
          409,
          `Cette succursale est encore utilisée (${vehicles} véhicule(s), ${reservations} réservation(s)) : réaffectez-les à une autre succursale avant de la supprimer.`,
        );
      }

      await db.transaction(async (tx) => {
        await audit(tx, {
          agencyId, actorId: req.user.id,
          action: "branch.deleted", entity: "branch", entityId: current.id,
        });
        await tx.query(
          "delete from branches where id = $1 and agency_id = $2",
          [current.id, agencyId],
        );
      });
      res.json({ deleted: true, id: current.id });
    }),
  );

  return router;
}
