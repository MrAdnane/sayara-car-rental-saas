// Agency fleet management (Phase 5): an agency manages its own
// vehicles, document expiry dates and maintenance blocks.
//
// Rules that matter here:
// - The agency scope always comes from req.user.agency_id, loaded by
//   the auth middleware from agency_members. An agency_id sent in
//   the body is ignored on purpose.
// - A vehicle of another agency is answered 404 on every verb, so
//   the API does not reveal it exists (same rule as reservations).
// - Photos: a gallery of uploaded images (data URIs in
//   vehicle_photos, max 8, 600 KB each) plus the photo-by-URL field.
//   The primary gallery photo is mirrored into vehicles.photo_url,
//   so catalogue/fleet lists carry only the primary photo and the
//   gallery data URIs are only sent by the detail/gallery endpoints.
//   No photo_url means the catalogue shows the silhouette.
// - A vehicle with reservations can never be hard-deleted (the
//   history must stay readable); unpublish it instead.
// - Overlapping maintenance blocks on the same vehicle are refused,
//   and a block cannot cover an active reservation.

import { Router } from "express";
import { ApiError, asyncHandler } from "../utils/http.js";
import { isUuid } from "../utils/validation.js";
import { loadMaintenanceDueItems } from "./maintenanceRecords.js";
import { casablancaDateKey } from "../utils/maintenance.js";
import {
  MAX_PHOTO_BYTES,
  MAX_PHOTOS_PER_VEHICLE,
  validatePhotoDataUri,
  validatePhotoUrl,
} from "../utils/photos.js";

const TRANSMISSIONS = ["manual", "automatic"];
const FUELS = ["petrol", "diesel", "hybrid", "electric"];
const VEHICLE_STATUSES = ["active", "maintenance", "out_of_service"];
const DOCUMENT_TYPES = ["insurance", "technical_inspection"];
const EXPIRY_ALERT_DAYS = 30;
// Moroccan plates look like 48291-A-6; stay permissive for other
// formats but refuse free text.
const PLATE_RE = /^[A-Z0-9][A-Z0-9-]{2,14}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function requireAgency(req) {
  if (!req.user.agency_id) {
    throw new ApiError(403, "Aucune agence rattachée à votre compte.");
  }
  return req.user.agency_id;
}

async function audit(db, { agencyId, actorId, action, vehicleId }) {
  await db.query(
    `insert into audit_logs (agency_id, actor_id, action, entity, entity_id)
     values ($1, $2, $3, 'vehicle', $4)`,
    [agencyId, actorId, action, vehicleId],
  );
}

/** Whole days from today until a YYYY-MM-DD date (negative = past). */
function daysUntil(dateValue) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${String(dateValue).slice(0, 10)}T00:00:00`);
  return Math.round((target - today) / 86_400_000);
}

function documentSummary(expiresAt) {
  if (!expiresAt) {
    return { expires_at: null, status: "missing", days_remaining: null };
  }
  // pg returns date columns as strings, PGlite as Date objects:
  // normalize both to YYYY-MM-DD for the API.
  // Format from local components, not toISOString(): pg parses a date
  // column as local midnight, and in Morocco (UTC+1) the UTC conversion
  // would shift the expiry one day earlier.
  const isoDate =
    expiresAt instanceof Date
      ? [
          expiresAt.getFullYear(),
          String(expiresAt.getMonth() + 1).padStart(2, "0"),
          String(expiresAt.getDate()).padStart(2, "0"),
        ].join("-")
      : String(expiresAt).slice(0, 10);
  const days = daysUntil(isoDate);
  const status = days < 0 ? "expired" : days <= EXPIRY_ALERT_DAYS ? "expiring" : "ok";
  return { expires_at: isoDate, status, days_remaining: days };
}

const FLEET_SELECT = `
  select v.id, v.agency_id, v.branch_id, v.category_id,
         v.brand, v.model, v.year, v.plate_number,
         v.transmission, v.fuel, v.seats, v.mileage_km, v.photo_url,
         v.daily_price, v.deposit, v.status, v.published,
         v.created_at, v.updated_at,
         b.name as branch_name, b.city as branch_city,
         c.name as category_name,
         (select d.expires_at from vehicle_documents d
           where d.vehicle_id = v.id and d.type = 'insurance')
           as insurance_expires_at,
         (select d.expires_at from vehicle_documents d
           where d.vehicle_id = v.id and d.type = 'technical_inspection')
           as technical_inspection_expires_at,
         (select count(*)::int from reservations r
           where r.vehicle_id = v.id) as reservations_total,
         (select count(*)::int from reservations r
           where r.vehicle_id = v.id
             and r.status in ('pending', 'confirmed', 'in_progress'))
           as reservations_active
  from vehicles v
  left join branches b on b.id = v.branch_id
  left join categories c on c.id = v.category_id
`;

async function loadFleet(db, agencyId) {
  const { rows } = await db.query(
    `${FLEET_SELECT}
     where v.agency_id = $1 and v.deleted_at is null
     order by v.published desc, v.brand, v.model, v.year`,
    [agencyId],
  );
  const maintenance = await db.query(
    `select m.id, m.vehicle_id, m.starts_at, m.ends_at, m.reason, m.cost
     from maintenance_blocks m
     join vehicles v on v.id = m.vehicle_id
     where v.agency_id = $1 and v.deleted_at is null
       and m.ends_at > now()
     order by m.starts_at asc`,
    [agencyId],
  );
  const blocksByVehicle = new Map();
  for (const block of maintenance.rows) {
    const list = blocksByVehicle.get(block.vehicle_id) ?? [];
    list.push(toMaintenance(block));
    blocksByVehicle.set(block.vehicle_id, list);
  }
  return rows.map((row) => toVehicle(row, blocksByVehicle.get(row.id) ?? []));
}

function toMaintenance(row) {
  return {
    id: row.id,
    vehicle_id: row.vehicle_id,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    reason: row.reason,
    cost: row.cost === null ? null : Number(row.cost),
  };
}

function toVehicle(row, maintenance = []) {
  return {
    id: row.id,
    agency_id: row.agency_id,
    branch_id: row.branch_id,
    branch_name: row.branch_name,
    branch_city: row.branch_city,
    category_id: row.category_id,
    category_name: row.category_name,
    brand: row.brand,
    model: row.model,
    year: row.year,
    plate_number: row.plate_number,
    transmission: row.transmission,
    fuel: row.fuel,
    seats: row.seats,
    mileage_km: row.mileage_km,
    photo_url: row.photo_url,
    daily_price: Number(row.daily_price),
    deposit: Number(row.deposit),
    status: row.status,
    published: row.published,
    documents: {
      insurance: documentSummary(row.insurance_expires_at),
      technical_inspection: documentSummary(
        row.technical_inspection_expires_at,
      ),
    },
    maintenance,
    reservation_counts: {
      total: row.reservations_total,
      active: row.reservations_active,
    },
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function loadOwnVehicle(db, agencyId, vehicleId) {
  if (!isUuid(vehicleId)) {
    throw new ApiError(404, "Véhicule introuvable.");
  }
  const { rows } = await db.query(
    `${FLEET_SELECT}
     where v.id = $1 and v.agency_id = $2 and v.deleted_at is null`,
    [vehicleId, agencyId],
  );
  if (rows.length === 0) {
    // Another agency's vehicle: do not reveal it exists.
    throw new ApiError(404, "Véhicule introuvable.");
  }
  return rows[0];
}

async function loadOwnVehicleFull(db, agencyId, vehicleId) {
  const row = await loadOwnVehicle(db, agencyId, vehicleId);
  const maintenance = await db.query(
    `select id, vehicle_id, starts_at, ends_at, reason, cost
     from maintenance_blocks
     where vehicle_id = $1 and ends_at > now()
     order by starts_at asc`,
    [vehicleId],
  );
  return toVehicle(row, maintenance.rows.map(toMaintenance));
}

// ---------------------------------------------------------------------
// Validation. `current` is the existing row on PATCH (null on POST):
// fields absent from the body keep their current value, fields sent
// as null clear the optional ones (branch, category, photo).
// ---------------------------------------------------------------------

function textField(body, key, current, message, minLength = 2) {
  const raw = body[key] === undefined ? current : body[key];
  const text = String(raw ?? "").trim();
  if (text.length < minLength || text.length > 80) {
    throw new ApiError(400, message);
  }
  return text;
}

function intField(body, key, current, { min, max, message }) {
  const raw = body[key] === undefined ? current : body[key];
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ApiError(400, message);
  }
  return value;
}

function moneyField(body, key, current, { allowZero, message }) {
  const raw = body[key] === undefined ? current : body[key];
  const value = Number(raw);
  if (
    !Number.isFinite(value) ||
    value > 1_000_000 ||
    (allowZero ? value < 0 : value <= 0)
  ) {
    throw new ApiError(400, message);
  }
  return Math.round(value * 100) / 100;
}

function enumField(body, key, current, allowed, message) {
  const raw = body[key] === undefined ? current : body[key];
  if (!allowed.includes(raw)) throw new ApiError(400, message);
  return raw;
}

function optionalUuidField(body, key, current, message) {
  const raw = body[key] === undefined ? current : body[key];
  if (raw === null || raw === "") return null;
  if (!isUuid(raw)) throw new ApiError(400, message);
  return raw;
}

function photoField(body, current) {
  const raw = body.photo_url === undefined ? current : body.photo_url;
  // http(s) URL, same-origin local path (/cars/...) or uploaded
  // data URI — one shared rule (utils/photos.js).
  return validatePhotoUrl(raw);
}

function plateField(body, current) {
  const raw = body.plate_number === undefined ? current : body.plate_number;
  const plate = String(raw ?? "").trim().toUpperCase().replace(/\s+/g, "-");
  if (!PLATE_RE.test(plate)) {
    throw new ApiError(
      400,
      "Plaque invalide (ex. 48291-A-6 : chiffres, lettres et tirets).",
    );
  }
  return plate;
}

/** Optional document date: undefined = untouched, null = remove. */
function documentDateField(body, key) {
  if (body[key] === undefined) return undefined;
  if (body[key] === null || body[key] === "") return null;
  const value = String(body[key]).slice(0, 10);
  if (!DATE_RE.test(value) || Number.isNaN(new Date(`${value}T00:00:00`).getTime())) {
    throw new ApiError(400, "Date d'expiration de document invalide.");
  }
  return value;
}

function validateVehicleBody(body, current = null) {
  const currentYear = new Date().getFullYear();
  const published =
    body.published === undefined
      ? (current?.published ?? false)
      : body.published;
  if (typeof published !== "boolean") {
    throw new ApiError(400, "Le champ « publié » doit être vrai ou faux.");
  }
  return {
    brand: textField(body, "brand", current?.brand, "Indiquez la marque du véhicule."),
    model: textField(body, "model", current?.model, "Indiquez le modèle du véhicule."),
    year: intField(body, "year", current?.year, {
      min: 1990,
      max: currentYear + 1,
      message: `L'année doit être entre 1990 et ${currentYear + 1}.`,
    }),
    plate_number: plateField(body, current?.plate_number),
    branch_id: optionalUuidField(
      body, "branch_id", current?.branch_id, "Agence de rattachement invalide.",
    ),
    category_id: optionalUuidField(
      body, "category_id", current?.category_id, "Catégorie invalide.",
    ),
    transmission: enumField(
      body, "transmission", current?.transmission, TRANSMISSIONS,
      "Boîte de vitesses invalide (manuelle ou automatique).",
    ),
    fuel: enumField(
      body, "fuel", current?.fuel, FUELS,
      "Carburant invalide (essence, diesel, hybride ou électrique).",
    ),
    seats: intField(body, "seats", current?.seats ?? 5, {
      min: 2, max: 12, message: "Le nombre de places doit être entre 2 et 12.",
    }),
    mileage_km: intField(body, "mileage_km", current?.mileage_km ?? 0, {
      min: 0, max: 2_000_000,
      message: "Le kilométrage doit être un nombre positif.",
    }),
    photo_url: photoField(body, current?.photo_url ?? null),
    daily_price: moneyField(body, "daily_price", current?.daily_price, {
      allowZero: false,
      message: "Le prix par jour doit être supérieur à 0 MAD.",
    }),
    deposit: moneyField(body, "deposit", current?.deposit ?? 0, {
      allowZero: true,
      message: "La caution ne peut pas être négative.",
    }),
    status: enumField(
      body, "status", current?.status ?? "active", VEHICLE_STATUSES,
      "Statut du véhicule invalide.",
    ),
    published,
    insurance_expires_at: documentDateField(body, "insurance_expires_at"),
    technical_inspection_expires_at: documentDateField(
      body, "technical_inspection_expires_at",
    ),
  };
}

async function checkBranchAndCategory(db, agencyId, values) {
  if (values.branch_id) {
    const branch = await db.query(
      "select id from branches where id = $1 and agency_id = $2",
      [values.branch_id, agencyId],
    );
    if (branch.rows.length === 0) {
      throw new ApiError(400, "Cette agence de rattachement n'est pas la vôtre.");
    }
  }
  if (values.category_id) {
    const category = await db.query(
      "select id from categories where id = $1 and agency_id = $2",
      [values.category_id, agencyId],
    );
    if (category.rows.length === 0) {
      throw new ApiError(400, "Cette catégorie n'appartient pas à votre agence.");
    }
  }
}

async function upsertDocuments(tx, vehicleId, values) {
  const entries = [
    ["insurance", values.insurance_expires_at],
    ["technical_inspection", values.technical_inspection_expires_at],
  ];
  for (const [type, expiresAt] of entries) {
    if (expiresAt === undefined) continue;
    if (expiresAt === null) {
      await tx.query(
        "delete from vehicle_documents where vehicle_id = $1 and type = $2",
        [vehicleId, type],
      );
    } else {
      await tx.query(
        `insert into vehicle_documents (vehicle_id, type, expires_at)
         values ($1, $2, $3)
         on conflict (vehicle_id, type)
         do update set expires_at = excluded.expires_at`,
        [vehicleId, type, expiresAt],
      );
    }
  }
}

function isPlateConflict(error) {
  return (
    error.code === "23505" &&
    String(error.constraint ?? error.message).includes("plate")
  );
}

const PLATE_CONFLICT = new ApiError(
  409,
  "Un véhicule de votre agence porte déjà cette plaque.",
);

export function createAgenceVehiculesRouter({ db, requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  // GET /api/agences/vehicules — my whole fleet, unpublished
  // included, plus my branches/categories for the form selects.
  router.get(
    "/vehicules",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      const [vehicles, branches, categories] = await Promise.all([
        loadFleet(db, agencyId),
        db.query(
          `select id, name, city from branches
           where agency_id = $1 order by name`,
          [agencyId],
        ),
        db.query(
          `select id, name from categories
           where agency_id = $1 order by name`,
          [agencyId],
        ),
      ]);
      res.json({
        vehicles,
        branches: branches.rows,
        categories: categories.rows,
      });
    }),
  );

  // POST /api/agences/vehicules — create in MY agency. Born
  // unpublished unless the form explicitly publishes it: a vehicle
  // without documents in date never reaches the public catalogue
  // anyway (the availability SQL requires both documents).
  router.post(
    "/vehicules",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      const values = validateVehicleBody(req.body ?? {});
      await checkBranchAndCategory(db, agencyId, values);

      let createdId;
      try {
        createdId = await db.transaction(async (tx) => {
          const inserted = await tx.query(
            `insert into vehicles
               (agency_id, branch_id, category_id, brand, model, year,
                plate_number, transmission, fuel, seats, mileage_km,
                photo_url, daily_price, deposit, status, published)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
             returning id`,
            [
              agencyId, values.branch_id, values.category_id, values.brand,
              values.model, values.year, values.plate_number,
              values.transmission, values.fuel, values.seats,
              values.mileage_km, values.photo_url, values.daily_price,
              values.deposit, values.status, values.published,
            ],
          );
          const id = inserted.rows[0].id;
          await upsertDocuments(tx, id, values);
          await audit(tx, {
            agencyId, actorId: req.user.id,
            action: "vehicle.created", vehicleId: id,
          });
          return id;
        });
      } catch (error) {
        if (isPlateConflict(error)) throw PLATE_CONFLICT;
        throw error;
      }

      const vehicle = await loadOwnVehicleFull(db, agencyId, createdId);
      res.status(201).json({ vehicle });
    }),
  );

  // PATCH /api/agences/vehicules/:id — partial update of my vehicle.
  // Price changes only affect future bookings: existing reservations
  // keep their snapshot (guarded in the database, tested).
  router.patch(
    "/vehicules/:id",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      const current = await loadOwnVehicle(db, agencyId, req.params.id);
      const values = validateVehicleBody(req.body ?? {}, current);
      await checkBranchAndCategory(db, agencyId, values);

      try {
        await db.transaction(async (tx) => {
          await tx.query(
            `update vehicles set
               branch_id = $2, category_id = $3, brand = $4, model = $5,
               year = $6, plate_number = $7, transmission = $8, fuel = $9,
               seats = $10, mileage_km = $11, photo_url = $12,
               daily_price = $13, deposit = $14, status = $15,
               published = $16
             where id = $1 and agency_id = $17 and deleted_at is null`,
            [
              current.id, values.branch_id, values.category_id, values.brand,
              values.model, values.year, values.plate_number,
              values.transmission, values.fuel, values.seats,
              values.mileage_km, values.photo_url, values.daily_price,
              values.deposit, values.status, values.published, agencyId,
            ],
          );
          await upsertDocuments(tx, current.id, values);
          if (
            req.body?.photo_url !== undefined &&
            values.photo_url !== current.photo_url
          ) {
            // The agency replaced/cleared the primary photo by URL:
            // the gallery stays, but none of its photos is primary
            // until the agency picks one again in the gallery.
            await tx.query(
              "update vehicle_photos set is_primary = false where vehicle_id = $1",
              [current.id],
            );
          }
          await audit(tx, {
            agencyId, actorId: req.user.id,
            action: "vehicle.updated", vehicleId: current.id,
          });
        });
      } catch (error) {
        if (isPlateConflict(error)) throw PLATE_CONFLICT;
        throw error;
      }

      const vehicle = await loadOwnVehicleFull(db, agencyId, current.id);
      res.json({ vehicle });
    }),
  );

  // DELETE /api/agences/vehicules/:id — hard delete only when the
  // vehicle has no reservation history at all.
  router.delete(
    "/vehicules/:id",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      const current = await loadOwnVehicle(db, agencyId, req.params.id);
      if (current.reservations_total > 0) {
        throw new ApiError(
          409,
          "Ce véhicule a déjà des réservations : il ne peut pas être supprimé. Dépubliez-le pour le retirer du catalogue en gardant l'historique.",
        );
      }
      await db.transaction(async (tx) => {
        await audit(tx, {
          agencyId, actorId: req.user.id,
          action: "vehicle.deleted", vehicleId: current.id,
        });
        // Documents, photos and maintenance blocks cascade.
        await tx.query(
          "delete from vehicles where id = $1 and agency_id = $2",
          [current.id, agencyId],
        );
      });
      res.json({ deleted: true, id: current.id });
    }),
  );

  // PUT /api/agences/vehicules/:id/documents — upsert the insurance
  // and technical-inspection expiry dates. Send null to remove a
  // date. The catalogue reacts immediately (availability SQL).
  router.put(
    "/vehicules/:id/documents",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      const current = await loadOwnVehicle(db, agencyId, req.params.id);
      const body = req.body ?? {};
      const values = {
        insurance_expires_at: documentDateField(body, "insurance_expires_at"),
        technical_inspection_expires_at: documentDateField(
          body, "technical_inspection_expires_at",
        ),
      };
      if (
        values.insurance_expires_at === undefined &&
        values.technical_inspection_expires_at === undefined
      ) {
        throw new ApiError(
          400,
          "Indiquez au moins une date d'expiration (assurance ou contrôle technique).",
        );
      }
      await db.transaction(async (tx) => {
        await upsertDocuments(tx, current.id, values);
        await audit(tx, {
          agencyId, actorId: req.user.id,
          action: "vehicle.documents_updated", vehicleId: current.id,
        });
      });
      const vehicle = await loadOwnVehicleFull(db, agencyId, current.id);
      res.json({ vehicle });
    }),
  );

  // GET /api/agences/vehicules/:id/maintenance — upcoming blocks.
  router.get(
    "/vehicules/:id/maintenance",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      const current = await loadOwnVehicle(db, agencyId, req.params.id);
      const { rows } = await db.query(
        `select id, vehicle_id, starts_at, ends_at, reason, cost
         from maintenance_blocks
         where vehicle_id = $1 and ends_at > now()
         order by starts_at asc`,
        [current.id],
      );
      res.json({ maintenance: rows.map(toMaintenance) });
    }),
  );

  // POST /api/agences/vehicules/:id/maintenance — block a period.
  // Overlapping blocks are refused (one clear period at a time), and
  // a block cannot cover an active reservation.
  router.post(
    "/vehicules/:id/maintenance",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      const current = await loadOwnVehicle(db, agencyId, req.params.id);
      const body = req.body ?? {};
      const startsAt = new Date(body.starts_at);
      const endsAt = new Date(body.ends_at);
      if (
        Number.isNaN(startsAt.getTime()) ||
        Number.isNaN(endsAt.getTime()) ||
        endsAt <= startsAt
      ) {
        throw new ApiError(
          400,
          "La fin de l'entretien doit être après son début.",
        );
      }
      const reason = String(body.reason ?? "").trim();
      if (reason.length < 2 || reason.length > 200) {
        throw new ApiError(400, "Indiquez le motif de l'entretien (ex. vidange).");
      }
      let cost = null;
      if (body.cost !== undefined && body.cost !== null && body.cost !== "") {
        cost = Number(body.cost);
        if (!Number.isFinite(cost) || cost < 0 || cost > 1_000_000) {
          throw new ApiError(400, "Le coût de l'entretien ne peut pas être négatif.");
        }
        cost = Math.round(cost * 100) / 100;
      }

      const conflicts = await db.query(
        `select
           exists (
             select 1 from maintenance_blocks
             where vehicle_id = $1
               and tstzrange(starts_at, ends_at) && tstzrange($2, $3)
           ) as maintenance_overlap,
           exists (
             select 1 from reservations
             where vehicle_id = $1
               and status in ('pending', 'confirmed', 'in_progress')
               and not (status = 'pending' and hold_expires_at < now())
               and tstzrange(starts_at, ends_at) && tstzrange($2, $3)
           ) as reservation_overlap`,
        [current.id, startsAt.toISOString(), endsAt.toISOString()],
      );
      if (conflicts.rows[0].maintenance_overlap) {
        throw new ApiError(
          409,
          "Un entretien est déjà prévu sur cette période pour ce véhicule.",
        );
      }
      if (conflicts.rows[0].reservation_overlap) {
        throw new ApiError(
          409,
          "Une réservation active couvre cette période : annulez-la ou choisissez d'autres dates d'entretien.",
        );
      }

      const block = await db.transaction(async (tx) => {
        const inserted = await tx.query(
          `insert into maintenance_blocks
             (vehicle_id, starts_at, ends_at, reason, cost)
           values ($1, $2, $3, $4, $5)
           returning id, vehicle_id, starts_at, ends_at, reason, cost`,
          [current.id, startsAt.toISOString(), endsAt.toISOString(), reason, cost],
        );
        await audit(tx, {
          agencyId, actorId: req.user.id,
          action: "vehicle.maintenance_created", vehicleId: current.id,
        });
        return inserted.rows[0];
      });
      res.status(201).json({ maintenance: toMaintenance(block) });
    }),
  );

  // DELETE /api/agences/vehicules/:id/maintenance/:blockId
  router.delete(
    "/vehicules/:id/maintenance/:blockId",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      const current = await loadOwnVehicle(db, agencyId, req.params.id);
      if (!isUuid(req.params.blockId)) {
        throw new ApiError(404, "Entretien introuvable.");
      }
      const deleted = await db.transaction(async (tx) => {
        const result = await tx.query(
          `delete from maintenance_blocks
           where id = $1 and vehicle_id = $2 returning id`,
          [req.params.blockId, current.id],
        );
        if (result.rows.length === 0) return false;
        await audit(tx, {
          agencyId, actorId: req.user.id,
          action: "vehicle.maintenance_deleted", vehicleId: current.id,
        });
        return true;
      });
      if (!deleted) throw new ApiError(404, "Entretien introuvable.");
      res.json({ deleted: true, id: req.params.blockId });
    }),
  );

  // -----------------------------------------------------------------
  // Photo gallery (v1.1). Owner and agent both operate the fleet, so
  // both manage photos; a client has no agency (403) and another
  // agency's vehicle is 404, exactly like the rest of the fleet.
  // -----------------------------------------------------------------

  function toPhoto(row) {
    return {
      id: row.id,
      vehicle_id: row.vehicle_id,
      url: row.storage_path,
      sort_order: row.sort_order,
      is_primary: row.is_primary,
      created_at: row.created_at,
    };
  }

  async function loadGallery(dbOrTx, vehicleId) {
    const { rows } = await dbOrTx.query(
      `select id, vehicle_id, storage_path, sort_order, is_primary, created_at
       from vehicle_photos
       where vehicle_id = $1
       order by is_primary desc, sort_order asc, created_at asc`,
      [vehicleId],
    );
    return rows.map(toPhoto);
  }

  function galleryPayload(vehicle, photos) {
    return {
      vehicle_id: vehicle.id,
      photo_url: vehicle.photo_url,
      photos,
      limits: {
        max_photos: MAX_PHOTOS_PER_VEHICLE,
        max_bytes: MAX_PHOTO_BYTES,
      },
    };
  }

  // GET /api/agences/vehicules/:id/photos — my vehicle's gallery.
  router.get(
    "/vehicules/:id/photos",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      const vehicle = await loadOwnVehicle(db, agencyId, req.params.id);
      res.json(galleryPayload(vehicle, await loadGallery(db, vehicle.id)));
    }),
  );

  // POST /api/agences/vehicules/:id/photos — upload one photo as a
  // JSON data URI ({ data_uri, make_primary? }). The browser resizes
  // first; the API re-checks type (magic bytes), size and count.
  // The first gallery photo becomes primary automatically (it
  // replaces the seeded/URL photo in the catalogue); later uploads
  // only become primary when make_primary is true.
  router.post(
    "/vehicules/:id/photos",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      const vehicle = await loadOwnVehicle(db, agencyId, req.params.id);
      const { dataUri } = validatePhotoDataUri(req.body?.data_uri);
      const wantsPrimary = req.body?.make_primary === true;

      const result = await db.transaction(async (tx) => {
        // Lock the vehicle row so two parallel uploads cannot both
        // pass the count check.
        await tx.query("select id from vehicles where id = $1 for update", [
          vehicle.id,
        ]);
        const existing = await tx.query(
          `select count(*)::int as total,
                  coalesce(max(sort_order), -1) as max_sort
           from vehicle_photos where vehicle_id = $1`,
          [vehicle.id],
        );
        if (existing.rows[0].total >= MAX_PHOTOS_PER_VEHICLE) {
          throw new ApiError(
            409,
            `Galerie pleine : ${MAX_PHOTOS_PER_VEHICLE} photos maximum par véhicule. Supprimez-en une avant d'en ajouter.`,
          );
        }
        const makePrimary = wantsPrimary || existing.rows[0].total === 0;
        if (makePrimary) {
          await tx.query(
            "update vehicle_photos set is_primary = false where vehicle_id = $1",
            [vehicle.id],
          );
        }
        const inserted = await tx.query(
          `insert into vehicle_photos
             (vehicle_id, storage_path, sort_order, is_primary)
           values ($1, $2, $3, $4)
           returning id, vehicle_id, storage_path, sort_order, is_primary, created_at`,
          [
            vehicle.id,
            dataUri,
            existing.rows[0].max_sort + 1,
            makePrimary,
          ],
        );
        if (makePrimary) {
          await tx.query(
            "update vehicles set photo_url = $2 where id = $1",
            [vehicle.id, dataUri],
          );
        }
        await audit(tx, {
          agencyId, actorId: req.user.id,
          action: "vehicle.photo_uploaded", vehicleId: vehicle.id,
        });
        return inserted.rows[0];
      });

      const fresh = await loadOwnVehicle(db, agencyId, vehicle.id);
      res.status(201).json({
        photo: toPhoto(result),
        ...galleryPayload(fresh, await loadGallery(db, vehicle.id)),
      });
    }),
  );

  // POST /api/agences/vehicules/:id/photos/:photoId/primary — make
  // this gallery photo the catalogue photo (mirrored to photo_url).
  router.post(
    "/vehicules/:id/photos/:photoId/primary",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      const vehicle = await loadOwnVehicle(db, agencyId, req.params.id);
      if (!isUuid(req.params.photoId)) {
        throw new ApiError(404, "Photo introuvable.");
      }
      const found = await db.transaction(async (tx) => {
        const { rows } = await tx.query(
          "select id, storage_path from vehicle_photos where id = $1 and vehicle_id = $2",
          [req.params.photoId, vehicle.id],
        );
        if (rows.length === 0) return false;
        await tx.query(
          "update vehicle_photos set is_primary = false where vehicle_id = $1",
          [vehicle.id],
        );
        await tx.query(
          "update vehicle_photos set is_primary = true where id = $1",
          [rows[0].id],
        );
        await tx.query("update vehicles set photo_url = $2 where id = $1", [
          vehicle.id,
          rows[0].storage_path,
        ]);
        await audit(tx, {
          agencyId, actorId: req.user.id,
          action: "vehicle.photo_primary", vehicleId: vehicle.id,
        });
        return true;
      });
      if (!found) throw new ApiError(404, "Photo introuvable.");
      const fresh = await loadOwnVehicle(db, agencyId, vehicle.id);
      res.json(galleryPayload(fresh, await loadGallery(db, vehicle.id)));
    }),
  );

  // PUT /api/agences/vehicules/:id/photos/order — reorder the
  // gallery ({ ids: [...] } must list every photo exactly once).
  // Order only affects display; the primary flag does not move.
  router.put(
    "/vehicules/:id/photos/order",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      const vehicle = await loadOwnVehicle(db, agencyId, req.params.id);
      const ids = req.body?.ids;
      if (
        !Array.isArray(ids) ||
        ids.some((id) => !isUuid(id)) ||
        new Set(ids).size !== ids.length
      ) {
        throw new ApiError(400, "Ordre des photos invalide.");
      }
      await db.transaction(async (tx) => {
        const { rows } = await tx.query(
          "select id from vehicle_photos where vehicle_id = $1",
          [vehicle.id],
        );
        const known = new Set(rows.map((row) => row.id));
        if (ids.length !== known.size || ids.some((id) => !known.has(id))) {
          throw new ApiError(
            400,
            "L'ordre doit lister toutes les photos du véhicule, une fois chacune.",
          );
        }
        for (const [index, id] of ids.entries()) {
          await tx.query(
            "update vehicle_photos set sort_order = $2 where id = $1",
            [id, index],
          );
        }
        await audit(tx, {
          agencyId, actorId: req.user.id,
          action: "vehicle.photos_reordered", vehicleId: vehicle.id,
        });
      });
      res.json(galleryPayload(vehicle, await loadGallery(db, vehicle.id)));
    }),
  );

  // DELETE /api/agences/vehicules/:id/photos/:photoId — deleting the
  // primary promotes the next gallery photo (sort order); deleting
  // the last one clears photo_url (silhouette in the catalogue).
  router.delete(
    "/vehicules/:id/photos/:photoId",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      const vehicle = await loadOwnVehicle(db, agencyId, req.params.id);
      if (!isUuid(req.params.photoId)) {
        throw new ApiError(404, "Photo introuvable.");
      }
      const deleted = await db.transaction(async (tx) => {
        const { rows } = await tx.query(
          "delete from vehicle_photos where id = $1 and vehicle_id = $2 returning id, is_primary",
          [req.params.photoId, vehicle.id],
        );
        if (rows.length === 0) return false;
        if (rows[0].is_primary) {
          const next = await tx.query(
            `select id, storage_path from vehicle_photos
             where vehicle_id = $1
             order by sort_order asc, created_at asc limit 1`,
            [vehicle.id],
          );
          if (next.rows.length > 0) {
            await tx.query(
              "update vehicle_photos set is_primary = true where id = $1",
              [next.rows[0].id],
            );
            await tx.query(
              "update vehicles set photo_url = $2 where id = $1",
              [vehicle.id, next.rows[0].storage_path],
            );
          } else {
            await tx.query(
              "update vehicles set photo_url = null where id = $1",
              [vehicle.id],
            );
          }
        }
        await audit(tx, {
          agencyId, actorId: req.user.id,
          action: "vehicle.photo_deleted", vehicleId: vehicle.id,
        });
        return true;
      });
      if (!deleted) throw new ApiError(404, "Photo introuvable.");
      const fresh = await loadOwnVehicle(db, agencyId, vehicle.id);
      res.json({
        deleted: true,
        id: req.params.photoId,
        ...galleryPayload(fresh, await loadGallery(db, vehicle.id)),
      });
    }),
  );

  // GET /api/agences/alertes — computed warnings for my fleet:
  // expired / expiring (≤30 days) / missing documents, maintenance
  // history due soon or overdue (v1.1, latest record per type),
  // unpublished vehicles, active or upcoming maintenance blocks.
  // No e-mail is sent; the agency sees them in its home screen.
  router.get(
    "/alertes",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      const vehicles = await loadFleet(db, agencyId);
      const alerts = [];

      for (const vehicle of vehicles) {
        const base = {
          vehicle_id: vehicle.id,
          vehicle_name: `${vehicle.brand} ${vehicle.model}`,
          plate_number: vehicle.plate_number,
        };
        for (const type of DOCUMENT_TYPES) {
          const doc = vehicle.documents[type];
          if (doc.status === "ok") continue;
          alerts.push({
            ...base,
            type: `document_${doc.status}`,
            document_type: type,
            expires_at: doc.expires_at,
            days_remaining: doc.days_remaining,
          });
        }
        if (!vehicle.published) {
          alerts.push({ ...base, type: "vehicle_unpublished" });
        }
        for (const block of vehicle.maintenance) {
          const startsInDays = Math.ceil(
            (new Date(block.starts_at) - Date.now()) / 86_400_000,
          );
          if (startsInDays <= EXPIRY_ALERT_DAYS) {
            alerts.push({
              ...base,
              type: "maintenance_upcoming",
              maintenance_id: block.id,
              starts_at: block.starts_at,
              ends_at: block.ends_at,
              reason: block.reason,
            });
          }
        }
      }

      // Completed-maintenance due alerts (v1.1): overdue vidange
      // and friends, from the history records — not the blocks.
      alerts.push(
        ...(await loadMaintenanceDueItems(db, agencyId, casablancaDateKey())),
      );

      const severity = {
        document_expired: 0,
        maintenance_overdue: 1,
        document_missing: 2,
        document_expiring: 3,
        maintenance_due_soon: 4,
        maintenance_upcoming: 5,
        vehicle_unpublished: 6,
      };
      alerts.sort(
        (a, b) =>
          severity[a.type] - severity[b.type] ||
          (a.days_remaining ?? 9999) - (b.days_remaining ?? 9999) ||
          (a.km_remaining ?? 999999) - (b.km_remaining ?? 999999) ||
          a.vehicle_name.localeCompare(b.vehicle_name),
      );
      res.json({ alerts });
    }),
  );

  return router;
}
