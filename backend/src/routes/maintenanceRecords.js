// Maintenance history (v1.1): completed work per vehicle and the
// next-due alerts derived from it.
//
// Rules that matter here:
// - Same isolation as the fleet: the agency scope comes from
//   req.user.agency_id (agency_members), a vehicle of another
//   agency is 404 on every verb, a client with no agency is 403.
//   Owner and agent both operate the fleet, so both manage records.
// - A record is PAST work. It never blocks the catalogue — that is
//   maintenance_blocks (future periods), a separate feature in
//   agenceVehicules.js. The UI labels the two sections differently.
// - Only the latest record of each type per vehicle can be due
//   (see utils/maintenance.js): recording a new vidange silences
//   the previous vidange alert by construction.
// - Recording work at a higher odometer than the fleet figure
//   raises vehicles.mileage_km (it only ever moves forward, same
//   rule as the return inspection), so km-due alerts stay honest.

import { Router } from "express";
import { ApiError, asyncHandler } from "../utils/http.js";
import { isUuid } from "../utils/validation.js";
import {
  MAINTENANCE_DUE_DAYS,
  MAINTENANCE_DUE_KM,
  casablancaDateKey,
  maintenanceDue,
  normalizeDateKey,
  validateMaintenanceRecord,
} from "../utils/maintenance.js";

function requireAgency(req) {
  if (!req.user.agency_id) {
    throw new ApiError(403, "Aucune agence rattachée à votre compte.");
  }
  return req.user.agency_id;
}

async function loadOwnVehicle(db, agencyId, vehicleId) {
  if (!isUuid(vehicleId)) throw new ApiError(404, "Véhicule introuvable.");
  const { rows } = await db.query(
    `select id, brand, model, plate_number, mileage_km
     from vehicles
     where id = $1 and agency_id = $2 and deleted_at is null`,
    [vehicleId, agencyId],
  );
  if (rows.length === 0) throw new ApiError(404, "Véhicule introuvable.");
  return rows[0];
}

const RECORD_SELECT = `
  select id, vehicle_id, service_date, type, odometer_km, provider,
         cost, notes, next_due_km, next_due_date, created_at, updated_at
  from maintenance_records
`;

function toRecord(row, { vehicleMileageKm, isLatestForType, todayKey }) {
  const record = {
    id: row.id,
    vehicle_id: row.vehicle_id,
    service_date: normalizeDateKey(row.service_date),
    type: row.type,
    odometer_km: row.odometer_km,
    provider: row.provider,
    cost: row.cost === null ? null : Number(row.cost),
    notes: row.notes,
    next_due_km: row.next_due_km,
    next_due_date: normalizeDateKey(row.next_due_date),
    created_at: row.created_at,
    updated_at: row.updated_at,
    is_latest_for_type: isLatestForType,
  };
  // A superseded record is history only: its next-due no longer
  // means anything, so it reports "superseded" instead of a due
  // state that would look like an alert.
  record.due = isLatestForType
    ? maintenanceDue(record, vehicleMileageKm, todayKey)
    : { status: "superseded", km_remaining: null, days_remaining: null };
  return record;
}

/** All records of one vehicle, newest first, due state attached. */
async function loadRecords(db, vehicle, todayKey) {
  const { rows } = await db.query(
    `${RECORD_SELECT}
     where vehicle_id = $1
     order by service_date desc, created_at desc`,
    [vehicle.id],
  );
  const seenTypes = new Set();
  return rows.map((row) => {
    const isLatestForType = !seenTypes.has(row.type);
    seenTypes.add(row.type);
    return toRecord(row, {
      vehicleMileageKm: vehicle.mileage_km,
      isLatestForType,
      todayKey,
    });
  });
}

async function audit(db, { agencyId, actorId, action, recordId }) {
  await db.query(
    `insert into audit_logs (agency_id, actor_id, action, entity, entity_id)
     values ($1, $2, $3, 'maintenance_record', $4)`,
    [agencyId, actorId, action, recordId],
  );
}

/**
 * Due items for one agency: the latest record of each type per
 * vehicle whose next-due is overdue or within the threshold.
 * Shared by the fleet alerts (agenceVehicules.js) and the agency
 * notifications (agenceOperations.js) so both always agree.
 * Sorted overdue first, then by urgency (days, then km).
 */
export async function loadMaintenanceDueItems(db, agencyId, todayKey) {
  const { rows } = await db.query(
    `select distinct on (r.vehicle_id, r.type)
            r.id, r.vehicle_id, r.service_date, r.type, r.odometer_km,
            r.provider, r.cost, r.notes, r.next_due_km, r.next_due_date,
            r.created_at, r.updated_at,
            v.brand, v.model, v.plate_number, v.mileage_km
     from maintenance_records r
     join vehicles v on v.id = r.vehicle_id
     where v.agency_id = $1 and v.deleted_at is null
       and (r.next_due_km is not null or r.next_due_date is not null)
     order by r.vehicle_id, r.type, r.service_date desc, r.created_at desc`,
    [agencyId],
  );
  const items = [];
  for (const row of rows) {
    const due = maintenanceDue(row, row.mileage_km, todayKey);
    if (due.status !== "overdue" && due.status !== "due_soon") continue;
    items.push({
      type:
        due.status === "overdue"
          ? "maintenance_overdue"
          : "maintenance_due_soon",
      record_id: row.id,
      vehicle_id: row.vehicle_id,
      vehicle_name: `${row.brand} ${row.model}`,
      plate_number: row.plate_number,
      maintenance_type: row.type,
      service_date: normalizeDateKey(row.service_date),
      next_due_km: row.next_due_km,
      next_due_date: normalizeDateKey(row.next_due_date),
      vehicle_mileage_km: row.mileage_km,
      km_remaining: due.km_remaining,
      days_remaining: due.days_remaining,
    });
  }
  const severity = { maintenance_overdue: 0, maintenance_due_soon: 1 };
  items.sort(
    (a, b) =>
      severity[a.type] - severity[b.type] ||
      (a.days_remaining ?? Number.MAX_SAFE_INTEGER) -
        (b.days_remaining ?? Number.MAX_SAFE_INTEGER) ||
      (a.km_remaining ?? Number.MAX_SAFE_INTEGER) -
        (b.km_remaining ?? Number.MAX_SAFE_INTEGER) ||
      a.vehicle_name.localeCompare(b.vehicle_name),
  );
  return items;
}

export function createMaintenanceRecordsRouter({ db, requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  // GET /api/agences/vehicules/:id/historique-entretien
  router.get(
    "/vehicules/:id/historique-entretien",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      const vehicle = await loadOwnVehicle(db, agencyId, req.params.id);
      const todayKey = casablancaDateKey();
      res.json({
        vehicle_id: vehicle.id,
        vehicle_mileage_km: vehicle.mileage_km,
        thresholds: { km: MAINTENANCE_DUE_KM, days: MAINTENANCE_DUE_DAYS },
        records: await loadRecords(db, vehicle, todayKey),
      });
    }),
  );

  // POST /api/agences/vehicules/:id/historique-entretien
  router.post(
    "/vehicules/:id/historique-entretien",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      const vehicle = await loadOwnVehicle(db, agencyId, req.params.id);
      const todayKey = casablancaDateKey();
      const values = validateMaintenanceRecord(req.body ?? {}, null, todayKey);

      const createdId = await db.transaction(async (tx) => {
        const inserted = await tx.query(
          `insert into maintenance_records
             (vehicle_id, service_date, type, odometer_km, provider,
              cost, notes, next_due_km, next_due_date, created_by)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           returning id`,
          [
            vehicle.id, values.service_date, values.type,
            values.odometer_km, values.provider, values.cost,
            values.notes, values.next_due_km, values.next_due_date,
            req.user.id,
          ],
        );
        // The fleet mileage only ever moves forward.
        await tx.query(
          `update vehicles set mileage_km = $2
           where id = $1 and mileage_km < $2`,
          [vehicle.id, values.odometer_km],
        );
        await audit(tx, {
          agencyId, actorId: req.user.id,
          action: "maintenance_record.created",
          recordId: inserted.rows[0].id,
        });
        return inserted.rows[0].id;
      });

      const freshVehicle = await loadOwnVehicle(db, agencyId, vehicle.id);
      const records = await loadRecords(db, freshVehicle, todayKey);
      res.status(201).json({
        record: records.find((record) => record.id === createdId),
        records,
        vehicle_mileage_km: freshVehicle.mileage_km,
      });
    }),
  );

  // PATCH /api/agences/vehicules/:id/historique-entretien/:recordId
  // Partial edit: absent fields keep their value, null clears the
  // optional ones. The merged record is re-validated as a whole.
  router.patch(
    "/vehicules/:id/historique-entretien/:recordId",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      const vehicle = await loadOwnVehicle(db, agencyId, req.params.id);
      if (!isUuid(req.params.recordId)) {
        throw new ApiError(404, "Entretien introuvable.");
      }
      const { rows } = await db.query(
        `${RECORD_SELECT} where id = $1 and vehicle_id = $2`,
        [req.params.recordId, vehicle.id],
      );
      if (rows.length === 0) throw new ApiError(404, "Entretien introuvable.");
      const current = {
        ...rows[0],
        service_date: normalizeDateKey(rows[0].service_date),
        next_due_date: normalizeDateKey(rows[0].next_due_date),
        cost: rows[0].cost === null ? null : Number(rows[0].cost),
      };
      const todayKey = casablancaDateKey();
      const values = validateMaintenanceRecord(
        req.body ?? {},
        current,
        todayKey,
      );

      await db.transaction(async (tx) => {
        await tx.query(
          `update maintenance_records set
             service_date = $2, type = $3, odometer_km = $4,
             provider = $5, cost = $6, notes = $7,
             next_due_km = $8, next_due_date = $9
           where id = $1 and vehicle_id = $10`,
          [
            current.id, values.service_date, values.type,
            values.odometer_km, values.provider, values.cost,
            values.notes, values.next_due_km, values.next_due_date,
            vehicle.id,
          ],
        );
        await tx.query(
          `update vehicles set mileage_km = $2
           where id = $1 and mileage_km < $2`,
          [vehicle.id, values.odometer_km],
        );
        await audit(tx, {
          agencyId, actorId: req.user.id,
          action: "maintenance_record.updated",
          recordId: current.id,
        });
      });

      const freshVehicle = await loadOwnVehicle(db, agencyId, vehicle.id);
      const records = await loadRecords(db, freshVehicle, todayKey);
      res.json({
        record: records.find((record) => record.id === current.id),
        records,
        vehicle_mileage_km: freshVehicle.mileage_km,
      });
    }),
  );

  // DELETE /api/agences/vehicules/:id/historique-entretien/:recordId
  router.delete(
    "/vehicules/:id/historique-entretien/:recordId",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      const vehicle = await loadOwnVehicle(db, agencyId, req.params.id);
      if (!isUuid(req.params.recordId)) {
        throw new ApiError(404, "Entretien introuvable.");
      }
      const deleted = await db.transaction(async (tx) => {
        const result = await tx.query(
          `delete from maintenance_records
           where id = $1 and vehicle_id = $2 returning id`,
          [req.params.recordId, vehicle.id],
        );
        if (result.rows.length === 0) return false;
        await audit(tx, {
          agencyId, actorId: req.user.id,
          action: "maintenance_record.deleted",
          recordId: req.params.recordId,
        });
        return true;
      });
      if (!deleted) throw new ApiError(404, "Entretien introuvable.");
      const todayKey = casablancaDateKey();
      res.json({
        deleted: true,
        id: req.params.recordId,
        records: await loadRecords(db, vehicle, todayKey),
      });
    }),
  );

  return router;
}
