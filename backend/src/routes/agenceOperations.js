// Agency operations (Phase 8, Block A): planning calendar, honest
// reports and derived in-app notifications.
//
// Rules that matter here:
// - Same isolation as everywhere: the agency scope comes from
//   req.user.agency_id (loaded from agency_members by the auth
//   middleware), never from the query string or body. A client
//   calling the agency endpoints gets 403.
// - Everything is computed at read time from reservations, vehicles
//   and documents. There is no notifications table, no read/unread
//   state and no e-mail: an item exists exactly while the fact that
//   creates it is true (a pending request, an expiring document...).
// - Days are Africa/Casablanca days: reservations are stored as
//   timestamptz, but "pickup today" means today in Morocco, whatever
//   timezone the server runs in. The SQL below converts with
//   `at time zone 'Africa/Casablanca'` instead of trusting the
//   database session timezone.
// - Report windows are defined once, here, and documented in
//   docs/PHASE8.md: last 30 days for demand/revenue, next 30 days
//   for confirmed upcoming amount and occupancy.

import { Router } from "express";
import { ApiError, asyncHandler } from "../utils/http.js";
import { loadMaintenanceDueItems } from "./maintenanceRecords.js";
import { casablancaDateKey } from "../utils/maintenance.js";

const TIME_ZONE = "Africa/Casablanca";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// Widest planning window the API serves (inclusive days).
const MAX_PLANNING_DAYS = 31;
// Same warning horizon as the fleet alerts (Phase 5).
const EXPIRY_ALERT_DAYS = 30;
const REPORT_WINDOW_DAYS = 30;
const CLIENT_RECENT_DAYS = 7;

const ALL_STATUSES = [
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

function requireAgency(req) {
  if (!req.user.agency_id) {
    throw new ApiError(403, "Aucune agence rattachée à votre compte.");
  }
  return req.user.agency_id;
}

// Same lazy expiry as the reservation routes: a pending hold past
// its deadline is expired before we count or list anything, so the
// planning, the report and the notifications never show a dead
// request as still waiting. No background job needed.
async function expireStaleHolds(db) {
  await db.query("select expire_reservation_holds()");
}

// Start of today in Morocco, as a timestamptz expression.
// (now() at time zone ...) is the local wall-clock time; ::date is
// the local calendar day; ::timestamp at time zone ... turns that
// local midnight back into an instant.
const TODAY_START_SQL = `((now() at time zone '${TIME_ZONE}')::date::timestamp at time zone '${TIME_ZONE}')`;

function dayStartSql(offsetDays) {
  return `(((now() at time zone '${TIME_ZONE}')::date + ${offsetDays})::timestamp at time zone '${TIME_ZONE}')`;
}

/** "2026-12-15" for an instant, in the agency timezone. */
function localDateKey(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const byType = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${byType.year}-${byType.month}-${byType.day}`;
}

/** Add whole days to a YYYY-MM-DD key (calendar arithmetic, no DST). */
function addDaysToKey(key, days) {
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

function isRealDateKey(key) {
  if (!DATE_RE.test(key)) return false;
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Validate ?from&to for the planning. Both are optional: the
 * default window is today (Casablanca) + 6 days, i.e. one week.
 * Giving only one end anchors a 7-day window on it.
 */
function parsePlanningWindow(query) {
  const today = localDateKey(new Date());
  let from = query.from === undefined ? null : String(query.from);
  let to = query.to === undefined ? null : String(query.to);
  if (from !== null && !isRealDateKey(from)) {
    throw new ApiError(400, "Date de début du planning invalide (AAAA-MM-JJ).");
  }
  if (to !== null && !isRealDateKey(to)) {
    throw new ApiError(400, "Date de fin du planning invalide (AAAA-MM-JJ).");
  }
  if (from === null && to === null) {
    from = today;
    to = addDaysToKey(today, 6);
  } else if (from === null) {
    from = addDaysToKey(to, -6);
  } else if (to === null) {
    to = addDaysToKey(from, 6);
  }
  if (to < from) {
    throw new ApiError(
      400,
      "La date de fin du planning doit être après la date de début.",
    );
  }
  const days =
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000 +
    1;
  if (days > MAX_PLANNING_DAYS) {
    throw new ApiError(
      400,
      `La période du planning est limitée à ${MAX_PLANNING_DAYS} jours.`,
    );
  }
  return { from, to };
}

const PLANNING_SELECT = `
  select r.id, r.status, r.starts_at, r.ends_at, r.total_price,
         r.hold_expires_at, r.created_at,
         v.id as vehicle_id, v.brand, v.model, v.plate_number,
         u.id as client_id, u.full_name as client_name,
         u.phone as client_phone,
         pb.name as pickup_branch_name, rb.name as return_branch_name
  from reservations r
  join vehicles v on v.id = r.vehicle_id
  join users u on u.id = r.client_id
  left join branches pb on pb.id = r.pickup_branch_id
  left join branches rb on rb.id = r.return_branch_id
`;

function toPlanningReservation(row) {
  return {
    id: row.id,
    status: row.status,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    total_price: Number(row.total_price),
    hold_expires_at: row.hold_expires_at,
    created_at: row.created_at,
    vehicle: {
      id: row.vehicle_id,
      brand: row.brand,
      model: row.model,
      // The owning agency's private view, like the fleet screen.
      plate_number: row.plate_number,
    },
    client: {
      id: row.client_id,
      full_name: row.client_name,
      phone: row.client_phone,
    },
    pickup_branch_name: row.pickup_branch_name,
    return_branch_name: row.return_branch_name,
  };
}

function round2(value) {
  return Math.round(Number(value) * 100) / 100;
}

export function createAgenceOperationsRouter({ db, requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  // GET /api/agences/planning?from=AAAA-MM-JJ&to=AAAA-MM-JJ
  // My reservations overlapping the window (real rentals only:
  // pending, confirmed, in progress, completed — refused/cancelled/
  // expired requests are not planning), plus the pickups and
  // returns of today + 7 days, whatever window was asked for.
  router.get(
    "/planning",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      const { from, to } = parsePlanningWindow(req.query);
      await expireStaleHolds(db);

      const windowRows = await db.query(
        `${PLANNING_SELECT}
         where r.agency_id = $1
           and r.status in ('pending', 'confirmed', 'in_progress', 'completed')
           and r.starts_at < (($3::date + 1)::timestamp at time zone '${TIME_ZONE}')
           and r.ends_at > ($2::date::timestamp at time zone '${TIME_ZONE}')
         order by r.starts_at asc, r.created_at asc
         limit 500`,
        [agencyId, from, to],
      );

      // Today + 7 days inclusive = [today 00:00, today+8 00:00)
      // in Casablanca. The flags say which list each row belongs
      // to; a rental can be in both (pickup and return this week).
      const upcomingRows = await db.query(
        `${PLANNING_SELECT.replace(
          "select r.id,",
          `select r.id,
         (r.starts_at >= ${TODAY_START_SQL}
           and r.starts_at < ${dayStartSql(8)}) as pickup_in_window,
         (r.ends_at >= ${TODAY_START_SQL}
           and r.ends_at < ${dayStartSql(8)}) as return_in_window,`,
        )}
         where r.agency_id = $1
           and r.status in ('pending', 'confirmed', 'in_progress')
           and r.starts_at < ${dayStartSql(8)}
           and r.ends_at > ${TODAY_START_SQL}
         order by r.starts_at asc, r.created_at asc
         limit 500`,
        [agencyId],
      );

      const pickups = upcomingRows.rows
        .filter(
          (row) =>
            row.pickup_in_window &&
            (row.status === "pending" || row.status === "confirmed"),
        )
        .map(toPlanningReservation);
      const returns = upcomingRows.rows
        .filter(
          (row) =>
            row.return_in_window &&
            (row.status === "confirmed" || row.status === "in_progress"),
        )
        .sort((a, b) => new Date(a.ends_at) - new Date(b.ends_at))
        .map(toPlanningReservation);

      res.json({
        from,
        to,
        timezone: TIME_ZONE,
        reservations: windowRows.rows.map(toPlanningReservation),
        upcoming: { pickups, returns },
      });
    }),
  );

  // GET /api/agences/rapports — every figure computed from my
  // agency's rows only. Definitions (docs/PHASE8.md):
  // - by status: requests created in the last 30 days;
  // - completed revenue: rentals completed with a return in the
  //   last 30 days (sum of the snapshotted total_price);
  // - confirmed upcoming: confirmed pickups in the next 30 days,
  //   labelled separately — that money is not earned yet;
  // - occupancy: booked vehicle-days (confirmed + in progress,
  //   pending excluded) overlapping the next 30 days, over
  //   published active vehicles x 30. Null rate when the agency
  //   has no published active vehicle (no honest denominator).
  router.get(
    "/rapports",
    asyncHandler(async (req, res) => {
      const agencyId = requireAgency(req);
      await expireStaleHolds(db);
      const window = `interval '${REPORT_WINDOW_DAYS} days'`;

      const agency = await db.query(
        "select currency from agencies where id = $1 and deleted_at is null",
        [agencyId],
      );

      const byStatus = await db.query(
        `select status, count(*)::int as total
         from reservations
         where agency_id = $1 and created_at >= now() - ${window}
         group by status`,
        [agencyId],
      );
      const byStatusLast30d = Object.fromEntries(
        ALL_STATUSES.map((status) => [status, 0]),
      );
      for (const row of byStatus.rows) {
        byStatusLast30d[row.status] = row.total;
      }

      const completed = await db.query(
        `select count(*)::int as rentals,
                coalesce(sum(total_price), 0) as revenue
         from reservations
         where agency_id = $1 and status = 'completed'
           and ends_at >= now() - ${window} and ends_at <= now()`,
        [agencyId],
      );

      const confirmedUpcoming = await db.query(
        `select count(*)::int as rentals,
                coalesce(sum(total_price), 0) as amount
         from reservations
         where agency_id = $1 and status = 'confirmed'
           and starts_at >= now() and starts_at < now() + ${window}`,
        [agencyId],
      );

      const occupancy = await db.query(
        `select
           (select count(*)::int from vehicles
             where agency_id = $1 and published and status = 'active'
               and deleted_at is null) as published_active_vehicles,
           coalesce((
             select sum(
               extract(epoch from
                 least(r.ends_at, now() + ${window})
                 - greatest(r.starts_at, now())) / 86400
             )
             from reservations r
             join vehicles v on v.id = r.vehicle_id
             where r.agency_id = $1
               and r.status in ('confirmed', 'in_progress')
               and v.published and v.status = 'active'
               and v.deleted_at is null
               and r.starts_at < now() + ${window}
               and r.ends_at > now()
           ), 0) as booked_vehicle_days`,
        [agencyId],
      );
      const publishedActive = occupancy.rows[0].published_active_vehicles;
      const bookedDays = round2(occupancy.rows[0].booked_vehicle_days);
      const availableDays = publishedActive * REPORT_WINDOW_DAYS;

      const topVehicles = await db.query(
        `select v.id as vehicle_id, v.brand, v.model, v.plate_number,
                count(*)::int as completed_rentals,
                coalesce(sum(r.total_price), 0) as revenue
         from reservations r
         join vehicles v on v.id = r.vehicle_id
         where r.agency_id = $1 and r.status = 'completed'
           and r.ends_at >= now() - ${window} and r.ends_at <= now()
         group by v.id, v.brand, v.model, v.plate_number
         order by completed_rentals desc, revenue desc, v.brand, v.model
         limit 5`,
        [agencyId],
      );

      const pending = await db.query(
        `select count(*)::int as total,
                min(created_at) as oldest_created_at,
                extract(epoch from now() - min(created_at)) / 3600
                  as oldest_age_hours
         from reservations
         where agency_id = $1 and status = 'pending'`,
        [agencyId],
      );

      res.json({
        report: {
          generated_at: new Date().toISOString(),
          currency: agency.rows[0]?.currency ?? "MAD",
          window_days: REPORT_WINDOW_DAYS,
          by_status_last_30d: byStatusLast30d,
          completed_last_30d: {
            rentals: completed.rows[0].rentals,
            revenue: round2(completed.rows[0].revenue),
          },
          confirmed_upcoming_next_30d: {
            rentals: confirmedUpcoming.rows[0].rentals,
            amount: round2(confirmedUpcoming.rows[0].amount),
          },
          occupancy_next_30d: {
            published_active_vehicles: publishedActive,
            booked_vehicle_days: bookedDays,
            available_vehicle_days: availableDays,
            rate:
              availableDays > 0
                ? Math.round((bookedDays / availableDays) * 10_000) / 10_000
                : null,
          },
          top_vehicles_last_30d: topVehicles.rows.map((row) => ({
            vehicle_id: row.vehicle_id,
            brand: row.brand,
            model: row.model,
            plate_number: row.plate_number,
            completed_rentals: row.completed_rentals,
            revenue: round2(row.revenue),
          })),
          pending: {
            count: pending.rows[0].total,
            oldest_created_at: pending.rows[0].oldest_created_at,
            oldest_age_hours:
              pending.rows[0].oldest_age_hours === null
                ? null
                : Math.round(Number(pending.rows[0].oldest_age_hours) * 10) /
                  10,
          },
        },
      });
    }),
  );

  return router;
}

// ---------------------------------------------------------------------
// Notifications: derived at read time, role-aware, no table.
// ---------------------------------------------------------------------

/** pg returns date columns as strings, PGlite as Date objects. */
function normalizeDate(value) {
  if (!value) return null;
  if (value instanceof Date) {
    return [
      value.getFullYear(),
      String(value.getMonth() + 1).padStart(2, "0"),
      String(value.getDate()).padStart(2, "0"),
    ].join("-");
  }
  return String(value).slice(0, 10);
}

async function agencyNotifications(db, agencyId) {
  const pending = await db.query(
    `${PLANNING_SELECT}
     where r.agency_id = $1 and r.status = 'pending'
     order by r.created_at asc`,
    [agencyId],
  );

  // Document warnings with the same 30-day horizon as the fleet
  // alerts (Phase 5), but counted in Casablanca days.
  const documents = await db.query(
    `select v.id as vehicle_id, v.brand, v.model, v.plate_number,
            t.type as document_type, d.expires_at,
            (d.expires_at
              - (now() at time zone '${TIME_ZONE}')::date)
              as days_remaining
     from vehicles v
     cross join (values
       ('insurance'::vehicle_document_type),
       ('technical_inspection'::vehicle_document_type)
     ) as t(type)
     left join vehicle_documents d
       on d.vehicle_id = v.id and d.type = t.type
     where v.agency_id = $1 and v.deleted_at is null
     order by v.brand, v.model, t.type`,
    [agencyId],
  );

  const pickupsToday = await db.query(
    `${PLANNING_SELECT}
     where r.agency_id = $1 and r.status = 'confirmed'
       and r.starts_at >= ${TODAY_START_SQL}
       and r.starts_at < ${dayStartSql(1)}
     order by r.starts_at asc`,
    [agencyId],
  );

  const documentItems = { expired: [], missing: [], expiring: [] };
  for (const row of documents.rows) {
    const days =
      row.days_remaining === null ? null : Number(row.days_remaining);
    const kind =
      days === null
        ? "missing"
        : days < 0
          ? "expired"
          : days <= EXPIRY_ALERT_DAYS
            ? "expiring"
            : null;
    if (!kind) continue;
    documentItems[kind].push({
      id: `document_${kind}:${row.vehicle_id}:${row.document_type}`,
      type: `document_${kind}`,
      vehicle_id: row.vehicle_id,
      vehicle_name: `${row.brand} ${row.model}`,
      plate_number: row.plate_number,
      document_type: row.document_type,
      expires_at: normalizeDate(row.expires_at),
      days_remaining: days,
    });
  }

  // Maintenance history due soon / overdue (v1.1): same computed
  // items as the fleet alerts panel, so both screens agree.
  const maintenanceItems = (
    await loadMaintenanceDueItems(db, agencyId, casablancaDateKey())
  ).map((item) => ({
    ...item,
    id: `${item.type}:${item.record_id}`,
  }));

  // Order is an operations choice: today's pickups first (the
  // client is coming), then requests waiting for an answer, then
  // document problems by severity, then maintenance due.
  return [
    ...pickupsToday.rows.map((row) => ({
      id: `pickup_today:${row.id}`,
      type: "pickup_today",
      reservation_id: row.id,
      vehicle_name: `${row.brand} ${row.model}`,
      plate_number: row.plate_number,
      client_name: row.client_name,
      starts_at: row.starts_at,
      ends_at: row.ends_at,
    })),
    ...pending.rows.map((row) => ({
      id: `pending_reservation:${row.id}`,
      type: "pending_reservation",
      reservation_id: row.id,
      vehicle_name: `${row.brand} ${row.model}`,
      plate_number: row.plate_number,
      client_name: row.client_name,
      starts_at: row.starts_at,
      ends_at: row.ends_at,
      created_at: row.created_at,
      hold_expires_at: row.hold_expires_at,
    })),
    ...documentItems.expired,
    ...documentItems.missing,
    ...documentItems.expiring,
    ...maintenanceItems,
  ];
}

async function clientNotifications(db, clientId) {
  const { rows } = await db.query(
    `select r.id, r.status, r.starts_at, r.ends_at, r.updated_at,
            v.brand, v.model, a.name as agency_name,
            (r.status in ('confirmed', 'rejected')
              and r.updated_at >= now() - interval '${CLIENT_RECENT_DAYS} days')
              as is_recent,
            (r.status = 'confirmed'
              and r.starts_at >= ${dayStartSql(1)}
              and r.starts_at < ${dayStartSql(2)}) as is_pickup_tomorrow
     from reservations r
     join vehicles v on v.id = r.vehicle_id
     join agencies a on a.id = r.agency_id
     where r.client_id = $1
       and (
         (r.status in ('confirmed', 'rejected')
           and r.updated_at >= now() - interval '${CLIENT_RECENT_DAYS} days')
         or (r.status = 'confirmed'
           and r.starts_at >= ${dayStartSql(1)}
           and r.starts_at < ${dayStartSql(2)})
       )
     order by r.updated_at desc`,
    [clientId],
  );

  const pickups = [];
  const recent = [];
  for (const row of rows) {
    const base = {
      reservation_id: row.id,
      vehicle_name: `${row.brand} ${row.model}`,
      agency_name: row.agency_name,
      starts_at: row.starts_at,
      ends_at: row.ends_at,
      updated_at: row.updated_at,
    };
    if (row.is_pickup_tomorrow) {
      pickups.push({
        ...base,
        id: `pickup_tomorrow:${row.id}`,
        type: "pickup_tomorrow",
      });
    }
    if (row.is_recent) {
      recent.push({
        ...base,
        id: `reservation_${row.status}:${row.id}`,
        type: `reservation_${row.status}`,
      });
    }
  }
  return [...pickups, ...recent];
}

export function createNotificationsRouter({ db, requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  // GET /api/notifications — what needs my attention, derived from
  // the current data. Agency members: today's pickups, pending
  // requests, document warnings, maintenance due soon/overdue.
  // Clients: a confirmation/refusal
  // from the last 7 days, a pickup tomorrow. Super admin: agency
  // requests waiting for approval. No e-mail, no read state: the
  // list is recomputed on every call.
  router.get(
    "/",
    asyncHandler(async (req, res) => {
      let notifications = [];
      if (req.user.role === "super_admin") {
        const { rows } = await db.query(
          `select count(*)::int as total from agencies
           where status = 'pending' and deleted_at is null`,
        );
        if (rows[0].total > 0) {
          notifications = [
            {
              id: "agency_requests_pending",
              type: "agency_requests_pending",
              count: rows[0].total,
            },
          ];
        }
      } else if (req.user.role === "client") {
        await expireStaleHolds(db);
        notifications = await clientNotifications(db, req.user.id);
      } else if (req.user.agency_id) {
        await expireStaleHolds(db);
        notifications = await agencyNotifications(db, req.user.agency_id);
      }
      // An agency role with no agency attached gets an honest
      // empty list, like the agency home screen's explanation.
      res.json({ notifications, count: notifications.length });
    }),
  );

  return router;
}
