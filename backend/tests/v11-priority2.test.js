// v1.1 Priority 2 API tests: maintenance history + due alerts,
// agency client files, printable document data, rate limiting.
// Real Express app + real PostgreSQL (PGlite), same harness shape
// as api.test.js. The register limiter is tightened to 3/hour so
// the 429 path is exercised; login/booking limits are raised so
// the rest of the suite is not throttled (their defaults are
// unit-tested in v11-utils.test.js).

import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { createApp } from "../src/app.js";

const backendDir = join(dirname(fileURLToPath(import.meta.url)), "..");

const CASA = "a0000000-0000-4000-8000-000000000001";
const SAHARA = "a0000000-0000-4000-8000-000000000002";
const LOGAN = "10000000-0000-4000-8000-000000000001"; // Casa, 68 500 km
const CLIO = "10000000-0000-4000-8000-000000000002"; // Casa
const PICANTO = "10000000-0000-4000-8000-000000000006"; // Sahara

let pg;
let db;
let server;
let baseUrl;
let casaToken;
let saharaToken;
let agentToken;
let adminToken;
let sharedToken;
let sharedId;
let saharaOnlyId;
let casaConfirmedId;

function pgliteAdapter(instance) {
  return {
    query: (text, params) => instance.query(text, params),
    async transaction(callback) {
      await instance.query("begin");
      try {
        const result = await callback({
          query: (text, params) => instance.query(text, params),
        });
        await instance.query("commit");
        return result;
      } catch (error) {
        await instance.query("rollback");
        throw error;
      }
    },
  };
}

async function request(method, path, { body, token } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => null);
  return { status: response.status, data, headers: response.headers };
}

function iso(daysFromNow, hour = 9) {
  const date = new Date();
  date.setDate(date.getDate() + daysFromNow);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
}

function dateOnly(daysFromNow) {
  const date = new Date();
  date.setDate(date.getDate() + daysFromNow);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

async function insertUser({ email, name, phone = null, role, agencyId = null, memberRole = "owner" }) {
  const hash = await bcrypt.hash("motdepasse-test", 4);
  const { rows } = await db.query(
    `insert into users (full_name, email, password_hash, phone, role)
     values ($1, $2, $3, $4, $5) returning id`,
    [name, email, hash, phone, role],
  );
  if (agencyId) {
    await db.query(
      "insert into agency_members (agency_id, user_id, role) values ($1, $2, $3)",
      [agencyId, rows[0].id, memberRole],
    );
  }
  const login = await request("POST", "/api/auth/login", {
    body: { email, password: "motdepasse-test" },
  });
  assert.equal(login.status, 200, `login ${email}`);
  return { id: rows[0].id, token: login.data.token };
}

/** Direct reservation insert; the pricing trigger sets the money. */
async function insertReservation({ agencyId, vehicleId, clientId, start, end, status }) {
  const { rows } = await db.query(
    `insert into reservations
       (agency_id, vehicle_id, client_id, starts_at, ends_at, status,
        daily_price_snapshot, total_price, payment_status)
     values ($1, $2, $3, $4, $5, $6, 1, 1, 'unpaid')
     returning id, total_price`,
    [agencyId, vehicleId, clientId, iso(start), iso(end), status],
  );
  return rows[0];
}

before(async () => {
  pg = new PGlite({ extensions: { btree_gist } });
  db = pgliteAdapter(pg);
  await pg.exec(await readFile(join(backendDir, "db/schema.sql"), "utf8"));
  await pg.exec(await readFile(join(backendDir, "db/seed.sql"), "utf8"));

  const app = createApp({
    db,
    jwtSecret: "test-secret-for-local-tests-only-123456",
    clientUrl: "http://localhost:5173",
    bcryptRounds: 4,
    rateLimits: {
      login: { limit: 100, windowMs: 60_000 },
      loginIp: { limit: 100, windowMs: 60_000 },
      register: { limit: 3, windowMs: 60 * 60_000 },
      booking: { limit: 100, windowMs: 60_000 },
    },
  });
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  casaToken = (await insertUser({
    email: "casa-p2@test.ma", name: "Casa Owner",
    role: "agency_owner", agencyId: CASA,
  })).token;
  saharaToken = (await insertUser({
    email: "sahara-p2@test.ma", name: "Sahara Owner",
    role: "agency_owner", agencyId: SAHARA,
  })).token;
  agentToken = (await insertUser({
    email: "agent-p2@test.ma", name: "Casa Agent",
    role: "agent", agencyId: CASA, memberRole: "agent",
  })).token;
  adminToken = (await insertUser({
    email: "admin-p2@test.ma", name: "Admin", role: "super_admin",
  })).token;

  // One client shared by both agencies, one Sahara-only client.
  const shared = await insertUser({
    email: "shared@test.ma", name: "Shared Client",
    phone: "0612345678", role: "client",
  });
  sharedId = shared.id;
  sharedToken = shared.token;
  saharaOnlyId = (await insertUser({
    email: "sahara-only@test.ma", name: "Sahara Only", role: "client",
  })).id;

  // Shared client: Casa completed 3 d x 250 = 750, Casa confirmed
  // 2 d x 300 = 600, Sahara completed 2 d x 220 = 440.
  await insertReservation({
    agencyId: CASA, vehicleId: LOGAN, clientId: sharedId,
    start: -20, end: -17, status: "completed",
  });
  const confirmed = await insertReservation({
    agencyId: CASA, vehicleId: CLIO, clientId: sharedId,
    start: 10, end: 12, status: "confirmed",
  });
  casaConfirmedId = confirmed.id;
  await insertReservation({
    agencyId: SAHARA, vehicleId: PICANTO, clientId: sharedId,
    start: -10, end: -8, status: "completed",
  });
  await insertReservation({
    agencyId: SAHARA, vehicleId: PICANTO, clientId: saharaOnlyId,
    start: -5, end: -4, status: "completed",
  });
});

after(async () => {
  server.close();
  await pg.close();
});

describe("maintenance history and due alerts", () => {
  let oilRecordId;
  let brakesRecordId;
  const historyPath = `/api/agences/vehicules/${LOGAN}/historique-entretien`;

  it("records a vidange due soon by km and brakes overdue by date", async () => {
    const oil = await request("POST", historyPath, {
      token: casaToken,
      body: {
        service_date: dateOnly(-30),
        type: "oil_change",
        odometer_km: 68000,
        provider: "Garage Atlas",
        cost: 450,
        next_due_km: 69000, // mileage 68 500 -> 500 km left
      },
    });
    assert.equal(oil.status, 201);
    oilRecordId = oil.data.record.id;
    assert.equal(oil.data.record.due.status, "due_soon");
    assert.equal(oil.data.record.due.km_remaining, 500);
    assert.equal(oil.data.record.is_latest_for_type, true);

    const brakes = await request("POST", historyPath, {
      token: agentToken, // agents operate the fleet too
      body: {
        service_date: dateOnly(-60),
        type: "brakes",
        odometer_km: 67000,
        cost: 900,
        next_due_date: dateOnly(-1),
      },
    });
    assert.equal(brakes.status, 201);
    brakesRecordId = brakes.data.record.id;
    assert.equal(brakes.data.record.due.status, "overdue");
    assert.equal(brakes.data.record.due.days_remaining, -1);
  });

  it("fleet alerts and notifications carry both, overdue first, own agency only", async () => {
    const alerts = await request("GET", "/api/agences/alertes", {
      token: casaToken,
    });
    const mine = alerts.data.alerts.filter((a) => a.vehicle_id === LOGAN);
    const overdue = mine.find((a) => a.type === "maintenance_overdue");
    const dueSoon = mine.find((a) => a.type === "maintenance_due_soon");
    assert.ok(overdue, "brakes overdue alert");
    assert.equal(overdue.maintenance_type, "brakes");
    assert.ok(dueSoon, "vidange due-soon alert");
    assert.equal(dueSoon.maintenance_type, "oil_change");
    assert.equal(dueSoon.km_remaining, 500);
    assert.ok(
      alerts.data.alerts.indexOf(overdue) <
        alerts.data.alerts.indexOf(dueSoon),
      "overdue sorts before due soon",
    );

    const notifications = await request("GET", "/api/notifications", {
      token: casaToken,
    });
    const types = notifications.data.notifications.map((n) => n.type);
    assert.ok(types.includes("maintenance_overdue"));
    assert.ok(types.includes("maintenance_due_soon"));

    const saharaAlerts = await request("GET", "/api/agences/alertes", {
      token: saharaToken,
    });
    assert.ok(
      !saharaAlerts.data.alerts.some((a) => a.vehicle_id === LOGAN),
      "Sahara never sees Casa maintenance",
    );
    const saharaNotifs = await request("GET", "/api/notifications", {
      token: saharaToken,
    });
    assert.ok(
      !saharaNotifs.data.notifications.some(
        (n) => n.vehicle_id === LOGAN,
      ),
    );
  });

  it("validation refuses future dates and incoherent next-due", async () => {
    const base = {
      service_date: dateOnly(-1),
      type: "tires",
      odometer_km: 68500,
    };
    const badBodies = [
      { ...base, service_date: dateOnly(1) },
      { ...base, type: "vidange" },
      { ...base, odometer_km: -5 },
      { ...base, cost: -1 },
      { ...base, next_due_km: 68500 },
      { ...base, next_due_date: dateOnly(-1) },
    ];
    for (const body of badBodies) {
      const { status } = await request("POST", historyPath, {
        token: casaToken,
        body,
      });
      assert.equal(status, 400, JSON.stringify(body));
    }
  });

  it("cross-agency is 404 on every verb, client is 403", async () => {
    for (const [method, path, body] of [
      ["GET", historyPath, undefined],
      ["POST", historyPath, {
        service_date: dateOnly(-1), type: "other", odometer_km: 1,
      }],
      ["PATCH", `${historyPath}/${oilRecordId}`, { cost: 1 }],
      ["DELETE", `${historyPath}/${oilRecordId}`, undefined],
    ]) {
      const cross = await request(method, path, { token: saharaToken, body });
      assert.equal(cross.status, 404, `${method} cross-agency`);
      const client = await request(method, path, { token: sharedToken, body });
      assert.equal(client.status, 403, `${method} client`);
    }
  });

  it("a newer vidange supersedes the old alert and raises mileage", async () => {
    const created = await request("POST", historyPath, {
      token: casaToken,
      body: {
        service_date: dateOnly(0),
        type: "oil_change",
        odometer_km: 69000,
        provider: "Garage Atlas",
        cost: 460,
        next_due_km: 79000,
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.vehicle_mileage_km, 69000);
    const old = created.data.records.find((r) => r.id === oilRecordId);
    assert.equal(old.is_latest_for_type, false);
    assert.equal(old.due.status, "superseded");

    const alerts = await request("GET", "/api/agences/alertes", {
      token: casaToken,
    });
    assert.ok(
      !alerts.data.alerts.some(
        (a) =>
          a.type === "maintenance_due_soon" &&
          a.maintenance_type === "oil_change",
      ),
      "superseded vidange no longer alerts",
    );
  });

  it("edit clears the overdue state, delete removes, both audited", async () => {
    const edited = await request(
      "PATCH",
      `${historyPath}/${brakesRecordId}`,
      {
        token: casaToken,
        body: { next_due_date: dateOnly(90), cost: null },
      },
    );
    assert.equal(edited.status, 200);
    assert.equal(edited.data.record.due.status, "ok");
    assert.equal(edited.data.record.cost, null);

    const deleted = await request(
      "DELETE",
      `${historyPath}/${brakesRecordId}`,
      { token: casaToken },
    );
    assert.equal(deleted.status, 200);
    const again = await request(
      "DELETE",
      `${historyPath}/${brakesRecordId}`,
      { token: casaToken },
    );
    assert.equal(again.status, 404);

    const { rows } = await db.query(
      `select action from audit_logs
       where entity = 'maintenance_record' order by created_at`,
    );
    const actions = rows.map((row) => row.action);
    assert.ok(actions.includes("maintenance_record.created"));
    assert.ok(actions.includes("maintenance_record.updated"));
    assert.ok(actions.includes("maintenance_record.deleted"));
  });
});

describe("agency client files", () => {
  it("lists my clients with my-agency aggregates only", async () => {
    const casa = await request("GET", "/api/agences/clients", {
      token: casaToken,
    });
    assert.equal(casa.status, 200);
    assert.equal(casa.data.clients.length, 1);
    const shared = casa.data.clients[0];
    assert.equal(shared.id, sharedId);
    assert.equal(shared.reservations_count, 2);
    assert.equal(shared.completed_count, 1);
    assert.equal(shared.total_spent_completed, 750); // not Sahara's 440
    assert.ok(shared.last_reservation_starts_at);

    const sahara = await request("GET", "/api/agences/clients", {
      token: saharaToken,
    });
    assert.equal(sahara.data.clients.length, 2);
    const saharaShared = sahara.data.clients.find((c) => c.id === sharedId);
    assert.equal(saharaShared.reservations_count, 1);
    assert.equal(saharaShared.total_spent_completed, 440);
  });

  it("searches by name, e-mail and phone; % stays literal", async () => {
    for (const q of ["shared", "shared@test", "0612345"]) {
      const { data } = await request(
        "GET",
        `/api/agences/clients?q=${encodeURIComponent(q)}`,
        { token: casaToken },
      );
      assert.equal(data.clients.length, 1, q);
    }
    const none = await request("GET", "/api/agences/clients?q=%25", {
      token: casaToken,
    });
    assert.equal(none.data.clients.length, 0);
    const otherAgencyName = await request(
      "GET",
      "/api/agences/clients?q=Sahara%20Only",
      { token: casaToken },
    );
    assert.equal(otherAgencyName.data.clients.length, 0);
  });

  it("detail lists only reservations with my agency; cross client is 404", async () => {
    const detail = await request("GET", `/api/agences/clients/${sharedId}`, {
      token: casaToken,
    });
    assert.equal(detail.status, 200);
    assert.equal(detail.data.reservations.length, 2);
    assert.ok(
      detail.data.reservations.every((r) => r.agency.id === CASA),
    );

    const cross = await request(
      "GET",
      `/api/agences/clients/${saharaOnlyId}`,
      { token: casaToken },
    );
    assert.equal(cross.status, 404);

    const client = await request("GET", "/api/agences/clients", {
      token: sharedToken,
    });
    assert.equal(client.status, 403);
    const clientDetail = await request(
      "GET",
      `/api/agences/clients/${sharedId}`,
      { token: sharedToken },
    );
    assert.equal(clientDetail.status, 403);
  });
});

describe("printable document data", () => {
  it("client owner and owning agency get the full document", async () => {
    // One option (total 600 -> 700), one payment of 200, one
    // pickup inspection: the document must carry all of it.
    await db.query(
      "insert into reservation_options (reservation_id, name, price) values ($1, 'GPS', 100)",
      [casaConfirmedId],
    );
    await db.query(
      `insert into payments (agency_id, reservation_id, amount, method, status, paid_at)
       values ($1, $2, 200, 'cash', 'paid', now())`,
      [CASA, casaConfirmedId],
    );
    await db.query(
      `insert into inspections (reservation_id, type, odometer_km, fuel_level, notes)
       values ($1, 'pickup', 41200, 'full', '')`,
      [casaConfirmedId],
    );

    for (const token of [sharedToken, casaToken, agentToken]) {
      const { status, data } = await request(
        "GET",
        `/api/reservations/${casaConfirmedId}/document`,
        { token },
      );
      assert.equal(status, 200);
      const doc = data.document;
      assert.equal(doc.reservation.vehicle.plate_number, "51734-B-6");
      assert.equal(doc.reservation.total_price, 700);
      assert.equal(doc.reservation.paid_total, 200);
      assert.equal(doc.reservation.balance_due, 500);
      assert.equal(doc.reservation.inspections.pickup.odometer_km, 41200);
      assert.deepEqual(doc.options, [{ name: "GPS", price: 100 }]);
      assert.equal(doc.conditions.source, "current_agency_settings");
      assert.equal(doc.conditions.min_driver_age, 21);
    }
  });

  it("other agency, other client and super admin get 404", async () => {
    const otherClient = await insertUser({
      email: "other-p2@test.ma", name: "Other Client", role: "client",
    });
    for (const token of [saharaToken, otherClient.token, adminToken]) {
      const { status } = await request(
        "GET",
        `/api/reservations/${casaConfirmedId}/document`,
        { token },
      );
      assert.equal(status, 404);
    }
    const anonymous = await request(
      "GET",
      `/api/reservations/${casaConfirmedId}/document`,
    );
    assert.equal(anonymous.status, 401);
  });
});

describe("rate limiting and OpenAPI", () => {
  it("register is capped with a French 429 and Retry-After", async () => {
    for (let i = 1; i <= 3; i += 1) {
      const { status, headers } = await request(
        "POST",
        "/api/auth/register",
        {
          body: {
            full_name: `Rate Limit ${i}`,
            email: `rate-${i}@test.ma`,
            password: "motdepasse-test",
          },
        },
      );
      assert.equal(status, 201);
      assert.equal(headers.get("ratelimit-limit"), "3");
    }
    const refused = await request("POST", "/api/auth/register", {
      body: {
        full_name: "Rate Limit 4",
        email: "rate-4@test.ma",
        password: "motdepasse-test",
      },
    });
    assert.equal(refused.status, 429);
    assert.match(refused.data.error, /Trop de créations de compte/);
    assert.match(refused.data.error, /Réessayez dans/);
    assert.ok(Number(refused.headers.get("retry-after")) > 0);
    assert.equal(refused.headers.get("ratelimit-remaining"), "0");
  });

  it("OpenAPI documents the Priority 2 endpoints and 429s", async () => {
    const { data } = await request("GET", "/api/openapi.json");
    for (const path of [
      "/api/agences/vehicules/{id}/historique-entretien",
      "/api/agences/vehicules/{id}/historique-entretien/{recordId}",
      "/api/agences/clients",
      "/api/agences/clients/{clientId}",
      "/api/reservations/{id}/document",
    ]) {
      assert.ok(data.paths[path], path);
    }
    assert.ok(data.paths["/api/auth/login"].post.responses[429]);
    assert.ok(data.paths["/api/auth/register"].post.responses[429]);
    assert.ok(data.paths["/api/reservations"].post.responses[429]);
  });

  it("v1.1 migration recreates maintenance_records and reruns safely", async () => {
    await db.query("drop table maintenance_records");
    const migration = await readFile(
      join(backendDir, "db/v11-migration.sql"),
      "utf8",
    );
    await pg.exec(migration);
    await pg.exec(migration); // idempotent
    const { rows } = await db.query(
      "select count(*)::int as total from maintenance_records",
    );
    assert.equal(rows[0].total, 0);
  });
});
