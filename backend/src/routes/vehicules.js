// Public catalogue routes (no account needed).
//
// Availability is checked in SQL, in one query: published + active
// vehicle, approved agency, insurance and technical inspection
// covering the return day, no maintenance overlap, and no active
// reservation overlapping the requested period expanded by the
// agency buffer (cleaning / turnaround time). An expired pending
// hold does not block. Only public fields are selected: no plate
// number, no client data, no reservation dates.

import { Router } from "express";
import { ApiError, asyncHandler } from "../utils/http.js";
import { isUuid, parsePeriod } from "../utils/validation.js";

const PUBLIC_FIELDS = `
  v.id as vehicle_id,
  a.id as agency_id,
  a.name as agency_name,
  a.slug as agency_slug,
  a.currency,
  b.id as branch_id,
  b.name as branch_name,
  coalesce(b.city, a.city) as city,
  c.name as category_name,
  v.brand, v.model, v.year, v.mileage_km, v.photo_url,
  v.transmission, v.fuel, v.seats,
  v.daily_price, v.deposit,
  coalesce(s.included_km_per_day, 250) as included_km_per_day,
  coalesce(s.extra_km_price, 2) as extra_km_price,
  coalesce(s.min_driver_age, 21) as min_driver_age,
  coalesce(s.min_license_years, 2) as min_license_years,
  coalesce(s.cancellation_free_hours, 48) as cancellation_free_hours,
  coalesce(s.auto_confirm, false) as auto_confirm
`;

const PUBLIC_JOINS = `
  from vehicles v
  join agencies a on a.id = v.agency_id
  left join branches b on b.id = v.branch_id
  left join categories c on c.id = v.category_id
  left join agency_settings s on s.agency_id = v.agency_id
  where v.published
    and v.status = 'active'
    and v.deleted_at is null
    and a.status = 'approved'
    and a.deleted_at is null
`;

// $1 = starts_at, $2 = ends_at. Used by search and by detail.
const AVAILABLE_CONDITIONS = `
  and exists (
    select 1 from vehicle_documents d
    where d.vehicle_id = v.id and d.type = 'insurance'
      and d.expires_at >= $2::date
  )
  and exists (
    select 1 from vehicle_documents d
    where d.vehicle_id = v.id and d.type = 'technical_inspection'
      and d.expires_at >= $2::date
  )
  and not exists (
    select 1 from maintenance_blocks m
    where m.vehicle_id = v.id
      and tstzrange(m.starts_at, m.ends_at) && tstzrange($1, $2)
  )
  and not exists (
    select 1 from reservations r
    where r.vehicle_id = v.id
      and r.status in ('pending', 'confirmed', 'in_progress')
      and not (
        r.status = 'pending'
        and r.hold_expires_at is not null
        and r.hold_expires_at < now()
      )
      and tstzrange(
            r.starts_at - make_interval(mins => coalesce(s.buffer_minutes, 120)),
            r.ends_at + make_interval(mins => coalesce(s.buffer_minutes, 120))
          ) && tstzrange($1, $2)
  )
`;

function toVehicle(row) {
  // pg returns numeric as number already (see db.js); PGlite in tests
  // may return strings, so normalize here for both.
  return {
    ...row,
    daily_price: Number(row.daily_price),
    deposit: Number(row.deposit),
    extra_km_price: Number(row.extra_km_price),
  };
}

function parseFilters(query) {
  const transmission = query.boite || null;
  const fuel = query.carburant || null;
  if (transmission && !["manual", "automatic"].includes(transmission)) {
    throw new ApiError(400, "Filtre boîte de vitesses inconnu.");
  }
  if (fuel && !["petrol", "diesel", "hybrid", "electric"].includes(fuel)) {
    throw new ApiError(400, "Filtre carburant inconnu.");
  }
  const minSeats = query.places ? Number(query.places) : null;
  if (minSeats !== null && (!Number.isInteger(minSeats) || minSeats < 1 || minSeats > 12)) {
    throw new ApiError(400, "Filtre places invalide.");
  }
  const maxPrice = query["prix-max"] ? Number(query["prix-max"]) : null;
  if (maxPrice !== null && (!Number.isFinite(maxPrice) || maxPrice <= 0)) {
    throw new ApiError(400, "Prix maximum invalide.");
  }
  return {
    city: query.ville?.trim() || null,
    category: query.categorie?.trim() || null,
    transmission,
    fuel,
    minSeats,
    maxPrice,
    sortDesc: query.tri === "prix-desc",
  };
}

export function createVehiculesRouter({ db }) {
  const router = Router();

  // GET /api/vehicules?depart=...&retour=...&ville=Agadir&...
  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const { startsAt, endsAt } = parsePeriod(req.query.depart, req.query.retour);
      const f = parseFilters(req.query);

      const { rows } = await db.query(
        `select ${PUBLIC_FIELDS} ${PUBLIC_JOINS} ${AVAILABLE_CONDITIONS}
           and ($3::text is null or lower(coalesce(b.city, a.city)) = lower($3))
           and ($4::text is null or lower(c.name) = lower($4))
           and ($5::text is null or v.transmission = $5)
           and ($6::text is null or v.fuel = $6)
           and ($7::int is null or v.seats >= $7)
           and ($8::numeric is null or v.daily_price <= $8)
         order by v.daily_price ${f.sortDesc ? "desc" : "asc"}, v.brand, v.model`,
        [
          startsAt.toISOString(),
          endsAt.toISOString(),
          f.city,
          f.category,
          f.transmission,
          f.fuel,
          f.minSeats,
          f.maxPrice,
        ],
      );

      // Filter options come from the whole public catalogue, not only
      // from vehicles free on these dates.
      const options = await db.query(
        "select distinct city, category_name from public_vehicles",
      );
      const cities = [...new Set(options.rows.map((r) => r.city))].sort();
      const categories = [
        ...new Set(options.rows.map((r) => r.category_name).filter(Boolean)),
      ].sort();

      res.json({ vehicles: rows.map(toVehicle), cities, categories });
    }),
  );

  // GET /api/vehicules/:id?depart=...&retour=...
  router.get(
    "/:id",
    asyncHandler(async (req, res) => {
      if (!isUuid(req.params.id)) {
        throw new ApiError(404, "Véhicule introuvable.");
      }
      const { startsAt, endsAt } = parsePeriod(req.query.depart, req.query.retour);

      const detail = await db.query(
        "select * from public_vehicles where vehicle_id = $1",
        [req.params.id],
      );
      if (detail.rows.length === 0) {
        throw new ApiError(404, "Véhicule introuvable.");
      }

      const free = await db.query(
        `select v.id ${PUBLIC_JOINS} ${AVAILABLE_CONDITIONS} and v.id = $3`,
        [startsAt.toISOString(), endsAt.toISOString(), req.params.id],
      );

      // Gallery for the detail page only (max 8 photos, 600 KB
      // each, enforced on upload). The catalogue list above never
      // carries gallery data URIs — only the primary photo_url.
      const gallery = await db.query(
        `select id, storage_path as url, sort_order, is_primary
         from vehicle_photos
         where vehicle_id = $1
         order by is_primary desc, sort_order asc, created_at asc`,
        [req.params.id],
      );

      res.json({
        vehicle: toVehicle(detail.rows[0]),
        available: free.rows.length > 0,
        photos: gallery.rows,
      });
    }),
  );

  return router;
}
