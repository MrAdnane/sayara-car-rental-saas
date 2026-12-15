// API tests: the real Express app against a real PostgreSQL
// (PGlite, Postgres compiled to WebAssembly) with the real schema
// and seed. This proves auth, tenant isolation and availability
// rules without needing a hosted database.
//
// Run from the repo root: npm run test:api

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
const LOGAN = "10000000-0000-4000-8000-000000000001";
const CLIO = "10000000-0000-4000-8000-000000000002";
const ACCENT = "10000000-0000-4000-8000-000000000003";

let pg;
let db;
let server;
let baseUrl;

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
  return { status: response.status, data };
}

function iso(daysFromNow, hour = 9) {
  const date = new Date();
  date.setDate(date.getDate() + daysFromNow);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
}

function searchPath(params = {}) {
  const search = new URLSearchParams({
    depart: iso(10),
    retour: iso(13),
    ...params,
  });
  return `/api/vehicules?${search}`;
}

async function insertUser(email, role, agencyId = null) {
  const hash = await bcrypt.hash("motdepasse-test", 4);
  const { rows } = await db.query(
    `insert into users (full_name, email, password_hash, role)
     values ($1, $2, $3, $4) returning id`,
    [email, email, hash, role],
  );
  if (agencyId) {
    await db.query(
      "insert into agency_members (agency_id, user_id, role) values ($1, $2, 'owner')",
      [agencyId, rows[0].id],
    );
  }
  return rows[0].id;
}

async function login(email) {
  const { status, data } = await request("POST", "/api/auth/login", {
    body: { email, password: "motdepasse-test" },
  });
  assert.equal(status, 200, `login ${email}`);
  return data.token;
}

let clientToken;
let casaToken;
let saharaToken;
let adminToken;
let clientId;

before(async () => {
  pg = new PGlite({ extensions: { btree_gist } });
  db = pgliteAdapter(pg);
  await pg.exec(await readFile(join(backendDir, "db/schema.sql"), "utf8"));
  const seed = await readFile(join(backendDir, "db/seed.sql"), "utf8");
  await pg.exec(seed);
  await pg.exec(seed); // seed must be safe to re-run

  await insertUser("casa@test.ma", "agency_owner", CASA);
  await insertUser("sahara@test.ma", "agency_owner", SAHARA);
  await insertUser("admin@test.ma", "super_admin");

  const app = createApp({
    db,
    jwtSecret: "test-secret-for-local-tests-only-123456",
    clientUrl: "http://localhost:5173",
    bcryptRounds: 4,
    // This suite registers/books far more than a human from one IP;
    // rate limiting itself is tested in v11-priority2.test.js.
    rateLimits: false,
  });
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  casaToken = await login("casa@test.ma");
  saharaToken = await login("sahara@test.ma");
  adminToken = await login("admin@test.ma");
});

after(async () => {
  server.close();
  await pg.close();
});

describe("health and docs", () => {
  it("GET /api/health answers ok", async () => {
    const { status, data } = await request("GET", "/api/health");
    assert.equal(status, 200);
    assert.equal(data.status, "ok");
  });

  it("serves the OpenAPI document and Swagger UI", async () => {
    const doc = await request("GET", "/api/openapi.json");
    assert.equal(doc.status, 200);
    assert.ok(doc.data.paths["/api/vehicules"]);
    const ui = await fetch(`${baseUrl}/api/docs/`);
    assert.equal(ui.status, 200);
  });

  it("unknown API route is a French 404", async () => {
    const { status, data } = await request("GET", "/api/inconnu");
    assert.equal(status, 404);
    assert.match(data.error, /introuvable/);
  });
});

describe("auth", () => {
  it("registers a client and ignores a role sent in the body", async () => {
    const { status, data } = await request("POST", "/api/auth/register", {
      body: {
        full_name: "Yasmine Alaoui",
        email: "Yasmine@Test.ma",
        password: "motdepasse-test",
        phone: "0612345678",
        role: "super_admin",
      },
    });
    assert.equal(status, 201);
    assert.equal(data.user.role, "client");
    assert.equal(data.user.email, "yasmine@test.ma");
    assert.ok(data.token);
    clientToken = data.token;
    clientId = data.user.id;
  });

  it("rejects a duplicate e-mail", async () => {
    const { status } = await request("POST", "/api/auth/register", {
      body: {
        full_name: "Autre Personne",
        email: "yasmine@test.ma",
        password: "motdepasse-test",
      },
    });
    assert.equal(status, 409);
  });

  it("rejects invalid registration data", async () => {
    const { status } = await request("POST", "/api/auth/register", {
      body: { full_name: "Y", email: "pas-un-email", password: "court" },
    });
    assert.equal(status, 400);
  });

  it("rejects a wrong password with a generic message", async () => {
    const { status, data } = await request("POST", "/api/auth/login", {
      body: { email: "yasmine@test.ma", password: "mauvais-mot-de-passe" },
    });
    assert.equal(status, 401);
    assert.match(data.error, /incorrect/);
  });

  it("GET /api/auth/me needs a token and returns the profile", async () => {
    const anonymous = await request("GET", "/api/auth/me");
    assert.equal(anonymous.status, 401);

    const { status, data } = await request("GET", "/api/auth/me", {
      token: clientToken,
    });
    assert.equal(status, 200);
    assert.equal(data.user.email, "yasmine@test.ma");
    assert.equal(data.membership, null);
  });
});

describe("public catalogue", () => {
  it("lists the 15 seeded vehicles, cheapest first, no plate numbers", async () => {
    const { status, data } = await request("GET", searchPath());
    assert.equal(status, 200);
    assert.equal(data.vehicles.length, 15);
    assert.equal(data.vehicles[0].model, "Picanto");
    assert.ok(!("plate_number" in data.vehicles[0]));
    assert.deepEqual(data.cities, ["Agadir", "Casablanca", "Marrakech"]);
  });

  it("filters by city, price and seats", async () => {
    const agadir = await request("GET", searchPath({ ville: "Agadir" }));
    assert.equal(agadir.data.vehicles.length, 5);
    assert.ok(agadir.data.vehicles.every((v) => v.city === "Agadir"));

    const cheap = await request("GET", searchPath({ "prix-max": "300" }));
    assert.ok(cheap.data.vehicles.every((v) => v.daily_price <= 300));

    const sevenSeats = await request("GET", searchPath({ places: "7" }));
    assert.deepEqual(
      sevenSeats.data.vehicles.map((v) => v.model),
      ["Jogger"],
    );
  });

  it("rejects invalid dates and filters", async () => {
    const backwards = await request(
      "GET",
      `/api/vehicules?depart=${iso(13)}&retour=${iso(10)}`,
    );
    assert.equal(backwards.status, 400);
    const badFilter = await request("GET", searchPath({ boite: "semi" }));
    assert.equal(badFilter.status, 400);
  });

  it("vehicle detail returns conditions and availability", async () => {
    const { status, data } = await request(
      "GET",
      `/api/vehicules/${LOGAN}?depart=${iso(10)}&retour=${iso(13)}`,
    );
    assert.equal(status, 200);
    assert.equal(data.vehicle.model, "Logan");
    assert.equal(data.vehicle.min_driver_age, 21);
    assert.equal(data.available, true);

    const missing = await request(
      "GET",
      `/api/vehicules/99999999-9999-4999-8999-999999999999?depart=${iso(10)}&retour=${iso(13)}`,
    );
    assert.equal(missing.status, 404);
  });
});

describe("availability rules", () => {
  it("a confirmed reservation hides the vehicle, buffer included", async () => {
    await db.query(
      `insert into reservations
         (agency_id, vehicle_id, client_id, starts_at, ends_at, status,
          daily_price_snapshot, total_price)
       values ($1, $2, $3, $4, $5, 'confirmed', 1, 1)`,
      [CASA, LOGAN, clientId, iso(10), iso(13)],
    );

    // Server-side pricing overwrote the fake 1 MAD price: 3 days x 250.
    const priced = await db.query(
      "select total_price from reservations where vehicle_id = $1",
      [LOGAN],
    );
    assert.equal(Number(priced.rows[0].total_price), 750);

    const during = await request("GET", searchPath());
    assert.ok(!during.data.vehicles.some((v) => v.vehicle_id === LOGAN));

    // One hour after return: still inside the 120-minute buffer.
    const buffered = await request(
      "GET",
      `/api/vehicules?depart=${iso(13, 10)}&retour=${iso(15)}`,
    );
    assert.ok(!buffered.data.vehicles.some((v) => v.vehicle_id === LOGAN));

    // Three hours after return: buffer over, vehicle is back.
    const free = await request(
      "GET",
      `/api/vehicules?depart=${iso(13, 12)}&retour=${iso(15)}`,
    );
    assert.ok(free.data.vehicles.some((v) => v.vehicle_id === LOGAN));
  });

  it("the exclusion constraint rejects an overlapping reservation", async () => {
    await assert.rejects(
      db.query(
        `insert into reservations
           (agency_id, vehicle_id, client_id, starts_at, ends_at, status,
            daily_price_snapshot, total_price)
         values ($1, $2, $3, $4, $5, 'confirmed', 250, 750)`,
        [CASA, LOGAN, clientId, iso(11), iso(12)],
      ),
      /reservations_no_overlap|exclusion/i,
    );
  });

  it("maintenance and expired documents hide vehicles", async () => {
    await db.query(
      `insert into maintenance_blocks (vehicle_id, starts_at, ends_at, reason)
       values ($1, $2, $3, 'Vidange')`,
      [CLIO, iso(10), iso(13)],
    );
    await db.query(
      `update vehicle_documents set expires_at = current_date - 1
       where vehicle_id = $1 and type = 'insurance'`,
      [ACCENT],
    );

    const { data } = await request("GET", searchPath());
    const ids = data.vehicles.map((v) => v.vehicle_id);
    assert.ok(!ids.includes(CLIO));
    assert.ok(!ids.includes(ACCENT));
  });

  it("an expired pending hold does not block", async () => {
    const { rows } = await db.query(
      `insert into reservations
         (agency_id, vehicle_id, client_id, starts_at, ends_at, status,
          daily_price_snapshot, total_price)
       values ($1, $2, $3, $4, $5, 'pending', 300, 900)
       returning id`,
      [CASA, CLIO, clientId, iso(20), iso(22)],
    );
    await db.query(
      "update reservations set hold_expires_at = now() - interval '1 hour' where id = $1",
      [rows[0].id],
    );

    const { data } = await request(
      "GET",
      `/api/vehicules?depart=${iso(20)}&retour=${iso(22)}`,
    );
    assert.ok(data.vehicles.some((v) => v.vehicle_id === CLIO));
  });
});

describe("agency onboarding and tenant isolation", () => {
  let newAgencyId;

  it("a client requests an agency: born pending, body agency_id ignored", async () => {
    const { status, data } = await request("POST", "/api/agences/demande", {
      token: clientToken,
      body: {
        name: "Atlas Location",
        city: "Tanger",
        phone: "0661234567",
        agency_id: SAHARA,
        status: "approved",
      },
    });
    assert.equal(status, 201);
    assert.equal(data.agency.status, "pending");
    assert.notEqual(data.agency.id, SAHARA);
    newAgencyId = data.agency.id;
  });

  it("a second agency request is blocked", async () => {
    const { status } = await request("POST", "/api/agences/demande", {
      token: clientToken,
      body: { name: "Autre Agence", city: "Rabat", phone: "0661234567" },
    });
    assert.equal(status, 409);
  });

  it("the owner cannot approve their own agency", async () => {
    const { status } = await request(
      "PATCH",
      `/api/admin/agences/${newAgencyId}/statut`,
      { token: clientToken, body: { status: "approved" } },
    );
    assert.equal(status, 403);
  });

  it("each owner sees only their own agency and counters", async () => {
    const casa = await request("GET", "/api/agences/moi", { token: casaToken });
    assert.equal(casa.status, 200);
    assert.equal(casa.data.agency.id, CASA);
    assert.equal(casa.data.counts.vehicles, 5);

    const sahara = await request("GET", "/api/agences/moi", {
      token: saharaToken,
    });
    assert.equal(sahara.data.agency.id, SAHARA);
    assert.equal(sahara.data.counts.vehicles, 5);
  });

  it("agency owners and clients cannot use admin endpoints", async () => {
    for (const token of [casaToken, saharaToken, clientToken]) {
      const stats = await request("GET", "/api/admin/stats", { token });
      assert.equal(stats.status, 403);
      const agencies = await request("GET", "/api/admin/agences", { token });
      assert.equal(agencies.status, 403);
    }
    // Casa owner trying to suspend Sahara through the admin route.
    const attack = await request(
      "PATCH",
      `/api/admin/agences/${SAHARA}/statut`,
      { token: casaToken, body: { status: "suspended" } },
    );
    assert.equal(attack.status, 403);
  });

  it("super admin approves: owner is promoted to agency_owner", async () => {
    const { status, data } = await request(
      "PATCH",
      `/api/admin/agences/${newAgencyId}/statut`,
      { token: adminToken, body: { status: "approved" } },
    );
    assert.equal(status, 200);
    assert.equal(data.agency.status, "approved");

    const me = await request("GET", "/api/auth/me", { token: clientToken });
    assert.equal(me.data.user.role, "agency_owner");
    assert.equal(me.data.membership.agency.id, newAgencyId);
  });

  it("super admin stats are aggregated and suspending hides an agency", async () => {
    const stats = await request("GET", "/api/admin/stats", {
      token: adminToken,
    });
    assert.equal(stats.status, 200);
    assert.equal(stats.data.stats.total_agencies, 4);
    assert.equal(stats.data.stats.total_vehicles, 15);

    await request("PATCH", `/api/admin/agences/${SAHARA}/statut`, {
      token: adminToken,
      body: { status: "suspended" },
    });
    const hidden = await request("GET", searchPath({ ville: "Agadir" }));
    assert.equal(hidden.data.vehicles.length, 0);

    // Restore for any later test / cleanliness.
    await request("PATCH", `/api/admin/agences/${SAHARA}/statut`, {
      token: adminToken,
      body: { status: "approved" },
    });
    const back = await request("GET", searchPath({ ville: "Agadir" }));
    assert.equal(back.data.vehicles.length, 5);
  });
});

describe("reservations (Phase 4)", () => {
  const PICANTO = "10000000-0000-4000-8000-000000000006"; // Sahara, auto-confirm
  const SANDERO = "10000000-0000-4000-8000-000000000007"; // Sahara
  const DUSTER = "10000000-0000-4000-8000-000000000004"; // Casa, manual
  let aminaToken;
  let omarToken;
  let aminaId;
  let loganReservationId;

  async function registerClient(email, name) {
    const { status, data } = await request("POST", "/api/auth/register", {
      body: { full_name: name, email, password: "motdepasse-test" },
    });
    assert.equal(status, 201, `register ${email}`);
    return data;
  }

  function book(token, vehicleId, start, end, extra = {}) {
    return request("POST", "/api/reservations", {
      token,
      body: {
        vehicle_id: vehicleId,
        starts_at: start,
        ends_at: end,
        ...extra,
      },
    });
  }

  function patchStatus(token, id, status, extra = {}) {
    return request("PATCH", `/api/reservations/${id}/statut`, {
      token,
      body: { status, ...extra },
    });
  }

  it("manual agency: pending request, hold set, body fakes ignored", async () => {
    const amina = await registerClient("amina@test.ma", "Amina Benali");
    aminaToken = amina.token;
    aminaId = amina.user.id;
    const omar = await registerClient("omar@test.ma", "Omar El Fassi");
    omarToken = omar.token;

    const { status, data } = await book(aminaToken, LOGAN, iso(40), iso(43), {
      agency_id: SAHARA,
      client_id: "99999999-9999-4999-8999-999999999999",
      total_price: 1,
      status: "confirmed",
    });
    assert.equal(status, 201);
    const r = data.reservation;
    loganReservationId = r.id;
    assert.equal(r.status, "pending");
    assert.equal(r.agency.id, CASA);
    assert.equal(r.client.id, aminaId);
    assert.equal(r.total_price, 750); // 3 days x 250, server-side
    assert.equal(r.deposit, 5000);
    assert.equal(r.payment_status, "unpaid");
    assert.ok(new Date(r.hold_expires_at) > new Date());
    assert.equal(r.vehicle.model, "Logan");
  });

  it("overlapping and buffer-window bookings are rejected with 409", async () => {
    const overlap = await book(omarToken, LOGAN, iso(41), iso(42));
    assert.equal(overlap.status, 409);
    assert.match(overlap.data.error, /vient d'être réservé/);

    // Return is day 43 at 9h; Casa buffer is 120 min, so 10h is too soon.
    const buffered = await book(omarToken, LOGAN, iso(43, 10), iso(45));
    assert.equal(buffered.status, 409);
  });

  it("auto-confirm agency: booking is confirmed immediately", async () => {
    const { status, data } = await book(aminaToken, PICANTO, iso(40), iso(42));
    assert.equal(status, 201);
    assert.equal(data.reservation.status, "confirmed");
    assert.equal(data.reservation.hold_expires_at, null);
    assert.equal(data.reservation.total_price, 440); // 2 days x 220
  });

  it("maintenance and expired-document vehicles cannot be booked", async () => {
    await db.query(
      `insert into maintenance_blocks (vehicle_id, starts_at, ends_at, reason)
       values ($1, $2, $3, 'Révision')`,
      [DUSTER, iso(40), iso(43)],
    );
    const maintenance = await book(aminaToken, DUSTER, iso(40), iso(43));
    assert.equal(maintenance.status, 409);
    assert.match(maintenance.data.error, /entretien/);

    // Accent insurance was expired in the availability suite above.
    const expiredDoc = await book(aminaToken, ACCENT, iso(40), iso(43));
    assert.equal(expiredDoc.status, 409);
    assert.match(expiredDoc.data.error, /assurance/);
  });

  it("only clients can book; invalid dates are rejected", async () => {
    const owner = await book(casaToken, CLIO, iso(40), iso(42));
    assert.equal(owner.status, 403);

    const backwards = await book(aminaToken, CLIO, iso(42), iso(40));
    assert.equal(backwards.status, 400);
    const past = await book(aminaToken, CLIO, iso(-2), iso(2));
    assert.equal(past.status, 400);
  });

  it("client sees only own reservations; agency sees only its own", async () => {
    const mine = await request("GET", "/api/reservations/moi", {
      token: aminaToken,
    });
    assert.equal(mine.status, 200);
    assert.equal(mine.data.reservations.length, 2);
    assert.ok(mine.data.reservations.every((r) => r.client.id === aminaId));

    const omars = await request("GET", "/api/reservations/moi", {
      token: omarToken,
    });
    assert.equal(omars.data.reservations.length, 0);

    const casa = await request("GET", "/api/agences/reservations", {
      token: casaToken,
    });
    assert.equal(casa.status, 200);
    const pending = casa.data.reservations.find(
      (r) => r.id === loganReservationId,
    );
    assert.ok(pending);
    assert.equal(pending.client.full_name, "Amina Benali");
    // Pending requests come first in the inbox.
    assert.equal(casa.data.reservations[0].status, "pending");

    const sahara = await request("GET", "/api/agences/reservations", {
      token: saharaToken,
    });
    assert.ok(
      !sahara.data.reservations.some((r) => r.id === loganReservationId),
    );

    const filtered = await request(
      "GET",
      "/api/agences/reservations?statut=pending",
      { token: casaToken },
    );
    assert.ok(
      filtered.data.reservations.every((r) => r.status === "pending"),
    );
    const badFilter = await request(
      "GET",
      "/api/agences/reservations?statut=nimporte",
      { token: casaToken },
    );
    assert.equal(badFilter.status, 400);
  });

  it("cross-agency and wrong-actor status changes are refused", async () => {
    // Sahara owner touching a Casa reservation: 404, no existence leak.
    const cross = await patchStatus(saharaToken, loganReservationId, "confirmed");
    assert.equal(cross.status, 404);
    // Omar (another client) cancelling Amina's reservation: 404.
    const otherClient = await patchStatus(
      omarToken,
      loganReservationId,
      "cancelled_client",
    );
    assert.equal(otherClient.status, 404);
    // Amina confirming her own request: right reservation, wrong actor.
    const selfConfirm = await patchStatus(
      aminaToken,
      loganReservationId,
      "confirmed",
    );
    assert.equal(selfConfirm.status, 403);
    // Impossible jump pending -> completed, even for the agency.
    const jump = await patchStatus(casaToken, loganReservationId, "completed");
    assert.equal(jump.status, 409);
  });

  it("agency confirms, client cancels inside the free window, vehicle frees", async () => {
    const confirmed = await patchStatus(casaToken, loganReservationId, "confirmed");
    assert.equal(confirmed.status, 200);
    assert.equal(confirmed.data.reservation.status, "confirmed");

    const cancelled = await patchStatus(
      aminaToken,
      loganReservationId,
      "cancelled_client",
    );
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.data.reservation.cancellation.within_free_window, true);

    // The same dates are bookable again by someone else.
    const rebooked = await book(omarToken, LOGAN, iso(40), iso(43));
    assert.equal(rebooked.status, 201);
    loganReservationId = rebooked.data.reservation.id;
  });

  it("agency rejection frees the vehicle", async () => {
    const rejected = await patchStatus(casaToken, loganReservationId, "rejected");
    assert.equal(rejected.status, 200);
    assert.equal(rejected.data.reservation.status, "rejected");

    const rebooked = await book(aminaToken, LOGAN, iso(40), iso(43));
    assert.equal(rebooked.status, 201);
    loganReservationId = rebooked.data.reservation.id;
  });

  it("an expired hold is listed expired and frees the vehicle", async () => {
    await db.query(
      "update reservations set hold_expires_at = now() - interval '1 hour' where id = $1",
      [loganReservationId],
    );
    const mine = await request("GET", "/api/reservations/moi", {
      token: aminaToken,
    });
    const expired = mine.data.reservations.find(
      (r) => r.id === loganReservationId,
    );
    assert.equal(expired.status, "expired");

    const rebooked = await book(omarToken, LOGAN, iso(40), iso(43));
    assert.equal(rebooked.status, 201);
  });

  it("late client cancellation is allowed but flagged outside free window", async () => {
    // Sahara free cancellation is 48h; pickup tomorrow is inside it.
    const { status, data } = await book(aminaToken, SANDERO, iso(1), iso(3));
    assert.equal(status, 201);
    assert.equal(data.reservation.status, "confirmed"); // Sahara auto-confirm

    const cancelled = await patchStatus(
      aminaToken,
      data.reservation.id,
      "cancelled_client",
    );
    assert.equal(cancelled.status, 200);
    assert.equal(
      cancelled.data.reservation.cancellation.within_free_window,
      false,
    );
  });

  it("pickup then return: in_progress then completed, too-early refused", async () => {
    const soon = new Date(Date.now() + 2 * 3_600_000).toISOString();
    const later = new Date(Date.now() + 50 * 3_600_000).toISOString();
    const { status, data } = await book(omarToken, PICANTO, soon, later);
    assert.equal(status, 201);
    const id = data.reservation.id;

    // Phase 9: pickup and return require their inspection in the
    // same request; without it the status does not move.
    const noInspection = await patchStatus(saharaToken, id, "in_progress");
    assert.equal(noInspection.status, 400);
    assert.match(noInspection.data.error, /kilométrage/);

    const started = await patchStatus(saharaToken, id, "in_progress", {
      inspection: { odometer_km: 72400, fuel_level: "full", notes: "" },
    });
    assert.equal(started.status, 200);
    assert.equal(started.data.reservation.status, "in_progress");
    assert.equal(
      started.data.reservation.inspections.pickup.odometer_km,
      72400,
    );

    const completed = await patchStatus(saharaToken, id, "completed", {
      inspection: { odometer_km: 72650, fuel_level: "three_quarters" },
    });
    assert.equal(completed.status, 200);
    assert.equal(completed.data.reservation.status, "completed");
    assert.equal(
      completed.data.reservation.inspections.return.odometer_km,
      72650,
    );

    const again = await patchStatus(saharaToken, id, "cancelled_agency");
    assert.equal(again.status, 409);

    // A confirmed reservation far in the future cannot start today.
    const mine = await request("GET", "/api/reservations/moi", {
      token: aminaToken,
    });
    const future = mine.data.reservations.find(
      (r) => r.status === "confirmed" && r.vehicle.model === "Picanto",
    );
    const tooEarly = await patchStatus(saharaToken, future.id, "in_progress");
    assert.equal(tooEarly.status, 409);
  });
});

describe("agency fleet management (Phase 5)", () => {
  const CASA_BRANCH = "30000000-0000-4000-8000-000000000001";
  const CASA_CATEGORY = "20000000-0000-4000-8000-000000000001";
  const SAHARA_BRANCH = "30000000-0000-4000-8000-000000000003";
  let vehicleId;
  let spareVehicleId;

  function dateOnly(daysFromNow) {
    const date = new Date();
    date.setDate(date.getDate() + daysFromNow);
    return date.toISOString().slice(0, 10);
  }

  function vehicleBody(extra = {}) {
    return {
      brand: "Renault",
      model: "Express",
      year: 2024,
      plate_number: "73120-B-6",
      branch_id: CASA_BRANCH,
      category_id: CASA_CATEGORY,
      transmission: "manual",
      fuel: "diesel",
      seats: 5,
      mileage_km: 32100,
      photo_url: "https://example.com/express.jpg",
      daily_price: 280,
      deposit: 6000,
      insurance_expires_at: dateOnly(200),
      technical_inspection_expires_at: dateOnly(180),
      ...extra,
    };
  }

  async function catalogueIds() {
    const { data } = await request(
      "GET",
      `/api/vehicules?depart=${iso(60)}&retour=${iso(63)}`,
    );
    return data.vehicles;
  }

  it("creates a vehicle in my agency, body agency_id ignored, born unpublished", async () => {
    const { status, data } = await request("POST", "/api/agences/vehicules", {
      token: casaToken,
      body: vehicleBody({ agency_id: SAHARA }),
    });
    assert.equal(status, 201);
    vehicleId = data.vehicle.id;
    assert.equal(data.vehicle.agency_id, CASA);
    assert.equal(data.vehicle.published, false);
    assert.equal(data.vehicle.plate_number, "73120-B-6");
    assert.equal(data.vehicle.documents.insurance.status, "ok");
    assert.equal(data.vehicle.reservation_counts.total, 0);

    // Unpublished: invisible in the public catalogue.
    const vehicles = await catalogueIds();
    assert.ok(!vehicles.some((v) => v.vehicle_id === vehicleId));

    // But present in my fleet, with branches/categories for the form.
    const fleet = await request("GET", "/api/agences/vehicules", {
      token: casaToken,
    });
    assert.equal(fleet.status, 200);
    assert.ok(fleet.data.vehicles.some((v) => v.id === vehicleId));
    assert.ok(fleet.data.branches.length >= 2);
    assert.ok(fleet.data.categories.length >= 1);

    // Sahara's fleet does not contain Casa's vehicle.
    const saharaFleet = await request("GET", "/api/agences/vehicules", {
      token: saharaToken,
    });
    assert.ok(!saharaFleet.data.vehicles.some((v) => v.id === vehicleId));
  });

  it("publishing puts it in the catalogue, without plate, with photo and mileage", async () => {
    const { status, data } = await request(
      "PATCH",
      `/api/agences/vehicules/${vehicleId}`,
      { token: casaToken, body: { published: true } },
    );
    assert.equal(status, 200);
    assert.equal(data.vehicle.published, true);

    const vehicles = await catalogueIds();
    const found = vehicles.find((v) => v.vehicle_id === vehicleId);
    assert.ok(found, "published vehicle in catalogue");
    assert.ok(!("plate_number" in found));
    assert.equal(found.photo_url, "https://example.com/express.jpg");
    assert.equal(found.mileage_km, 32100);
  });

  it("duplicate plate in my agency is a French 409; invalid fields are 400", async () => {
    const duplicate = await request("POST", "/api/agences/vehicules", {
      token: casaToken,
      body: vehicleBody({ model: "Autre" }),
    });
    assert.equal(duplicate.status, 409);
    assert.match(duplicate.data.error, /plaque/);

    const invalid = await request("POST", "/api/agences/vehicules", {
      token: casaToken,
      body: vehicleBody({
        plate_number: "99999-Z-9",
        year: 1980,
        daily_price: 0,
        photo_url: "javascript:alert(1)",
        branch_id: SAHARA_BRANCH,
      }),
    });
    assert.equal(invalid.status, 400);

    const foreignBranch = await request("POST", "/api/agences/vehicules", {
      token: casaToken,
      body: vehicleBody({
        plate_number: "99998-Z-9",
        branch_id: SAHARA_BRANCH,
      }),
    });
    assert.equal(foreignBranch.status, 400);
    assert.match(foreignBranch.data.error, /rattachement/);
  });

  it("cross-agency patch, delete, documents and maintenance are 404", async () => {
    const patch = await request("PATCH", `/api/agences/vehicules/${vehicleId}`, {
      token: saharaToken,
      body: { daily_price: 1 },
    });
    assert.equal(patch.status, 404);
    const del = await request("DELETE", `/api/agences/vehicules/${vehicleId}`, {
      token: saharaToken,
    });
    assert.equal(del.status, 404);
    const docs = await request(
      "PUT",
      `/api/agences/vehicules/${vehicleId}/documents`,
      { token: saharaToken, body: { insurance_expires_at: dateOnly(-1) } },
    );
    assert.equal(docs.status, 404);
    const maintenance = await request(
      "POST",
      `/api/agences/vehicules/${vehicleId}/maintenance`,
      {
        token: saharaToken,
        body: { starts_at: iso(60), ends_at: iso(61), reason: "Sabotage" },
      },
    );
    assert.equal(maintenance.status, 404);

    // Price untouched by the attack.
    const fleet = await request("GET", "/api/agences/vehicules", {
      token: casaToken,
    });
    const mine = fleet.data.vehicles.find((v) => v.id === vehicleId);
    assert.equal(mine.daily_price, 280);
  });

  it("expired insurance via the documents endpoint hides it from the catalogue", async () => {
    const expired = await request(
      "PUT",
      `/api/agences/vehicules/${vehicleId}/documents`,
      { token: casaToken, body: { insurance_expires_at: dateOnly(-1) } },
    );
    assert.equal(expired.status, 200);
    assert.equal(expired.data.vehicle.documents.insurance.status, "expired");
    assert.ok(!(await catalogueIds()).some((v) => v.vehicle_id === vehicleId));

    const restored = await request(
      "PUT",
      `/api/agences/vehicules/${vehicleId}/documents`,
      { token: casaToken, body: { insurance_expires_at: dateOnly(200) } },
    );
    assert.equal(restored.data.vehicle.documents.insurance.status, "ok");
    assert.ok((await catalogueIds()).some((v) => v.vehicle_id === vehicleId));
  });

  it("a maintenance block hides it, overlaps are refused, removal restores", async () => {
    const created = await request(
      "POST",
      `/api/agences/vehicules/${vehicleId}/maintenance`,
      {
        token: casaToken,
        body: {
          starts_at: iso(60),
          ends_at: iso(63),
          reason: "Vidange et pneus",
          cost: 900,
        },
      },
    );
    assert.equal(created.status, 201);
    const blockId = created.data.maintenance.id;
    assert.ok(!(await catalogueIds()).some((v) => v.vehicle_id === vehicleId));

    const overlap = await request(
      "POST",
      `/api/agences/vehicules/${vehicleId}/maintenance`,
      {
        token: casaToken,
        body: { starts_at: iso(61), ends_at: iso(62), reason: "Autre" },
      },
    );
    assert.equal(overlap.status, 409);

    const removed = await request(
      "DELETE",
      `/api/agences/vehicules/${vehicleId}/maintenance/${blockId}`,
      { token: casaToken },
    );
    assert.equal(removed.status, 200);
    assert.ok((await catalogueIds()).some((v) => v.vehicle_id === vehicleId));
  });

  it("price change keeps the existing reservation snapshot; delete with history is 409", async () => {
    const registered = await request("POST", "/api/auth/register", {
      body: {
        full_name: "Sara Idrissi",
        email: "sara@test.ma",
        password: "motdepasse-test",
      },
    });
    assert.equal(registered.status, 201);
    const saraToken = registered.data.token;

    const booked = await request("POST", "/api/reservations", {
      token: saraToken,
      body: { vehicle_id: vehicleId, starts_at: iso(60), ends_at: iso(63) },
    });
    assert.equal(booked.status, 201);
    assert.equal(booked.data.reservation.total_price, 840); // 3 x 280

    const repriced = await request(
      "PATCH",
      `/api/agences/vehicules/${vehicleId}`,
      { token: casaToken, body: { daily_price: 350 } },
    );
    assert.equal(repriced.status, 200);
    assert.equal(repriced.data.vehicle.daily_price, 350);

    const mine = await request("GET", "/api/reservations/moi", {
      token: saraToken,
    });
    const reservation = mine.data.reservations.find(
      (r) => r.vehicle.id === vehicleId,
    );
    assert.equal(reservation.total_price, 840);
    assert.equal(reservation.daily_price_snapshot, 280);

    const del = await request("DELETE", `/api/agences/vehicules/${vehicleId}`, {
      token: casaToken,
    });
    assert.equal(del.status, 409);
    assert.match(del.data.error, /Dépubliez/);
  });

  it("delete without reservations works; alerts list the fleet warnings", async () => {
    const created = await request("POST", "/api/agences/vehicules", {
      token: casaToken,
      body: vehicleBody({
        plate_number: "73121-B-6",
        model: "Kangoo",
        insurance_expires_at: dateOnly(10),
        technical_inspection_expires_at: null,
      }),
    });
    assert.equal(created.status, 201);
    spareVehicleId = created.data.vehicle.id;

    const alerts = await request("GET", "/api/agences/alertes", {
      token: casaToken,
    });
    assert.equal(alerts.status, 200);
    const mine = alerts.data.alerts.filter(
      (a) => a.vehicle_id === spareVehicleId,
    );
    const types = mine.map((a) => `${a.type}:${a.document_type ?? ""}`);
    assert.ok(types.includes("document_expiring:insurance"));
    assert.ok(types.includes("document_missing:technical_inspection"));
    assert.ok(mine.some((a) => a.type === "vehicle_unpublished"));

    // Sahara alerts never mention Casa vehicles.
    const saharaAlerts = await request("GET", "/api/agences/alertes", {
      token: saharaToken,
    });
    assert.ok(
      !saharaAlerts.data.alerts.some((a) => a.vehicle_id === spareVehicleId),
    );

    const del = await request(
      "DELETE",
      `/api/agences/vehicules/${spareVehicleId}`,
      { token: casaToken },
    );
    assert.equal(del.status, 200);
    const fleet = await request("GET", "/api/agences/vehicules", {
      token: casaToken,
    });
    assert.ok(!fleet.data.vehicles.some((v) => v.id === spareVehicleId));
  });

  it("clients without an agency cannot use fleet endpoints", async () => {
    const registered = await request("POST", "/api/auth/register", {
      body: {
        full_name: "Client Simple",
        email: "client-simple@test.ma",
        password: "motdepasse-test",
      },
    });
    const token = registered.data.token;
    const fleet = await request("GET", "/api/agences/vehicules", { token });
    assert.equal(fleet.status, 403);
    const alerts = await request("GET", "/api/agences/alertes", { token });
    assert.equal(alerts.status, 403);
  });
});

describe("agency settings and branches (Phase 7)", () => {
  const CASA_CENTRE = "30000000-0000-4000-8000-000000000001";
  const TROC = "10000000-0000-4000-8000-000000000005"; // Casa
  const DUSTER7 = "10000000-0000-4000-8000-000000000004"; // Casa
  let phase7ClientToken;
  let testBranchId;

  it("each agency reads only its own settings; clients get 403", async () => {
    const registered = await request("POST", "/api/auth/register", {
      body: {
        full_name: "Client Phase Sept",
        email: "client-phase7@test.ma",
        password: "motdepasse-test",
      },
    });
    assert.equal(registered.status, 201);
    phase7ClientToken = registered.data.token;

    const casa = await request("GET", "/api/agences/parametres", {
      token: casaToken,
    });
    assert.equal(casa.status, 200);
    assert.equal(casa.data.settings.agency_id, CASA);
    assert.equal(casa.data.settings.auto_confirm, false);
    assert.equal(casa.data.settings.buffer_minutes, 120);

    const sahara = await request("GET", "/api/agences/parametres", {
      token: saharaToken,
    });
    assert.equal(sahara.data.settings.agency_id, SAHARA);
    assert.equal(sahara.data.settings.auto_confirm, true);

    for (const [method, path] of [
      ["GET", "/api/agences/parametres"],
      ["PATCH", "/api/agences/parametres"],
      ["GET", "/api/agences/succursales"],
      ["POST", "/api/agences/succursales"],
      ["PATCH", `/api/agences/succursales/${CASA_CENTRE}`],
      ["DELETE", `/api/agences/succursales/${CASA_CENTRE}`],
    ]) {
      const denied = await request(method, path, {
        token: phase7ClientToken,
        body: method === "GET" || method === "DELETE" ? undefined : {},
      });
      assert.equal(denied.status, 403, `${method} ${path}`);
    }
  });

  it("patching settings ignores body agency_id and never touches the other agency", async () => {
    const patched = await request("PATCH", "/api/agences/parametres", {
      token: casaToken,
      body: { agency_id: SAHARA, min_driver_age: 22 },
    });
    assert.equal(patched.status, 200);
    assert.equal(patched.data.settings.agency_id, CASA);
    assert.equal(patched.data.settings.min_driver_age, 22);

    const sahara = await request("GET", "/api/agences/parametres", {
      token: saharaToken,
    });
    assert.equal(sahara.data.settings.min_driver_age, 21);

    // Restore the seeded value for the tests that follow.
    const restored = await request("PATCH", "/api/agences/parametres", {
      token: casaToken,
      body: { min_driver_age: 21 },
    });
    assert.equal(restored.data.settings.min_driver_age, 21);
  });

  it("settings validation enforces bounds and strict types", async () => {
    const invalidBodies = [
      { buffer_minutes: -1 },
      { buffer_minutes: 1441 },
      { hold_expiry_hours: 0 },
      { hold_expiry_hours: 169 },
      { cancellation_free_hours: 721 },
      { included_km_per_day: 2001 },
      { extra_km_price: 100.01 },
      { deposit_default: -5 },
      { deposit_default: 100001 },
      { min_driver_age: 17 },
      { min_license_years: 51 },
      { min_driver_age: 21.5 },
      { hold_expiry_hours: "24" },
      { auto_confirm: "oui" },
      {},
      { champ_inconnu: 1 },
    ];
    for (const body of invalidBodies) {
      const rejected = await request("PATCH", "/api/agences/parametres", {
        token: casaToken,
        body,
      });
      assert.equal(rejected.status, 400, JSON.stringify(body));
    }
    // Nothing was written by the rejected patches.
    const casa = await request("GET", "/api/agences/parametres", {
      token: casaToken,
    });
    assert.equal(casa.data.settings.buffer_minutes, 120);
    assert.equal(casa.data.settings.auto_confirm, false);
  });

  it("flipping auto_confirm and buffer changes the next booking and catalogue", async () => {
    // Manual agency: the booking waits for the agency (pending).
    const pending = await request("POST", "/api/reservations", {
      token: phase7ClientToken,
      body: { vehicle_id: TROC, starts_at: iso(200), ends_at: iso(202) },
    });
    assert.equal(pending.status, 201);
    assert.equal(pending.data.reservation.status, "pending");
    const cancelled = await request(
      "PATCH",
      `/api/reservations/${pending.data.reservation.id}/statut`,
      { token: phase7ClientToken, body: { status: "cancelled_client" } },
    );
    assert.equal(cancelled.status, 200);

    const flipped = await request("PATCH", "/api/agences/parametres", {
      token: casaToken,
      body: { auto_confirm: true },
    });
    assert.equal(flipped.data.settings.auto_confirm, true);

    // Same agency, next booking: confirmed immediately, no hold.
    const confirmed = await request("POST", "/api/reservations", {
      token: phase7ClientToken,
      body: { vehicle_id: CLIO, starts_at: iso(200), ends_at: iso(202) },
    });
    assert.equal(confirmed.status, 201);
    assert.equal(confirmed.data.reservation.status, "confirmed");
    assert.equal(confirmed.data.reservation.hold_expires_at, null);

    // Buffer 120 min: a search starting 1h after the return hides
    // the Clio; buffer 0 makes it visible again.
    const search = new URLSearchParams({
      depart: iso(202, 10),
      retour: iso(204, 10),
    });
    const buffered = await request("GET", `/api/vehicules?${search}`);
    assert.ok(
      !buffered.data.vehicles.some((v) => v.vehicle_id === CLIO),
      "Clio hidden by the 120-minute buffer",
    );
    await request("PATCH", "/api/agences/parametres", {
      token: casaToken,
      body: { buffer_minutes: 0 },
    });
    const unbuffered = await request("GET", `/api/vehicules?${search}`);
    assert.ok(
      unbuffered.data.vehicles.some((v) => v.vehicle_id === CLIO),
      "Clio visible with a zero buffer",
    );

    // Restore seeded settings.
    const restored = await request("PATCH", "/api/agences/parametres", {
      token: casaToken,
      body: { auto_confirm: false, buffer_minutes: 120 },
    });
    assert.equal(restored.data.settings.auto_confirm, false);
    assert.equal(restored.data.settings.buffer_minutes, 120);
  });

  it("branches: own list with counts, create, duplicate name 409, same name elsewhere allowed", async () => {
    const casa = await request("GET", "/api/agences/succursales", {
      token: casaToken,
    });
    assert.equal(casa.status, 200);
    const centre = casa.data.branches.find((b) => b.id === CASA_CENTRE);
    assert.ok(centre);
    assert.ok(centre.vehicles_count >= 1);
    assert.equal(typeof centre.upcoming_reservations_count, "number");

    const sahara = await request("GET", "/api/agences/succursales", {
      token: saharaToken,
    });
    assert.ok(!sahara.data.branches.some((b) => b.id === CASA_CENTRE));

    const created = await request("POST", "/api/agences/succursales", {
      token: casaToken,
      body: {
        name: "Casa Wheels - Test",
        city: "Casablanca",
        address: "Rue de test",
        phone: "06 12 34 56 78",
        agency_id: SAHARA, // ignored: branch lands in Casa
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.branch.agency_id, CASA);
    assert.equal(created.data.branch.phone, "0612345678");
    assert.equal(created.data.branch.vehicles_count, 0);
    testBranchId = created.data.branch.id;

    const duplicate = await request("POST", "/api/agences/succursales", {
      token: casaToken,
      body: { name: "casa wheels - test", city: "Casablanca" },
    });
    assert.equal(duplicate.status, 409);

    // The same name in another agency is allowed.
    const elsewhere = await request("POST", "/api/agences/succursales", {
      token: saharaToken,
      body: { name: "Casa Wheels - Test", city: "Agadir" },
    });
    assert.equal(elsewhere.status, 201);
    const removed = await request(
      "DELETE",
      `/api/agences/succursales/${elsewhere.data.branch.id}`,
      { token: saharaToken },
    );
    assert.equal(removed.status, 200);

    const invalid = await request("POST", "/api/agences/succursales", {
      token: casaToken,
      body: { name: "X", city: "", phone: "123" },
    });
    assert.equal(invalid.status, 400);
  });

  it("branches: cross-agency patch/delete are 404, own patch works", async () => {
    const crossPatch = await request(
      "PATCH",
      `/api/agences/succursales/${testBranchId}`,
      { token: saharaToken, body: { city: "Agadir" } },
    );
    assert.equal(crossPatch.status, 404);
    const crossDelete = await request(
      "DELETE",
      `/api/agences/succursales/${testBranchId}`,
      { token: saharaToken },
    );
    assert.equal(crossDelete.status, 404);

    const patched = await request(
      "PATCH",
      `/api/agences/succursales/${testBranchId}`,
      { token: casaToken, body: { city: "Mohammedia", phone: null } },
    );
    assert.equal(patched.status, 200);
    assert.equal(patched.data.branch.city, "Mohammedia");
    assert.equal(patched.data.branch.phone, null);
    assert.equal(patched.data.branch.name, "Casa Wheels - Test");
  });

  it("branch delete protection: vehicles or reservations block with 409", async () => {
    // Seeded branch: vehicles assigned (and reservations reference it).
    const seeded = await request(
      "DELETE",
      `/api/agences/succursales/${CASA_CENTRE}`,
      { token: casaToken },
    );
    assert.equal(seeded.status, 409);
    assert.match(seeded.data.error, /réaffectez/);

    // Reservation reference alone (no vehicle assigned) also blocks,
    // even after the reservation is cancelled: history stays intact.
    const booked = await request("POST", "/api/reservations", {
      token: phase7ClientToken,
      body: {
        vehicle_id: DUSTER7,
        starts_at: iso(210),
        ends_at: iso(212),
        pickup_branch_id: testBranchId,
        return_branch_id: testBranchId,
      },
    });
    assert.equal(booked.status, 201);
    await request(
      "PATCH",
      `/api/reservations/${booked.data.reservation.id}/statut`,
      { token: phase7ClientToken, body: { status: "cancelled_client" } },
    );
    const blocked = await request(
      "DELETE",
      `/api/agences/succursales/${testBranchId}`,
      { token: casaToken },
    );
    assert.equal(blocked.status, 409);
    assert.match(blocked.data.error, /1 réservation/);

    // A truly unused branch deletes cleanly.
    const spare = await request("POST", "/api/agences/succursales", {
      token: casaToken,
      body: { name: "Casa Wheels - Éphémère", city: "Casablanca" },
    });
    assert.equal(spare.status, 201);
    const deleted = await request(
      "DELETE",
      `/api/agences/succursales/${spare.data.branch.id}`,
      { token: casaToken },
    );
    assert.equal(deleted.status, 200);
    const list = await request("GET", "/api/agences/succursales", {
      token: casaToken,
    });
    assert.ok(!list.data.branches.some((b) => b.id === spare.data.branch.id));
  });

  it("settings and branch changes are audit-logged", async () => {
    const { rows } = await db.query(
      `select action, count(*)::int as total from audit_logs
       where agency_id = $1
         and action in ('settings.updated', 'branch.created',
                        'branch.updated', 'branch.deleted')
       group by action`,
      [CASA],
    );
    const byAction = Object.fromEntries(rows.map((r) => [r.action, r.total]));
    assert.ok(byAction["settings.updated"] >= 1);
    assert.ok(byAction["branch.created"] >= 1);
    assert.ok(byAction["branch.updated"] >= 1);
    assert.ok(byAction["branch.deleted"] >= 1);
  });
});

describe("agency operations (Phase 8)", () => {
  // Fresh agencies so the report maths is exact, whatever earlier
  // suites created. Reservations are inserted directly (the pricing
  // trigger still computes totals from the vehicle price).
  let opsA; // report + planning maths
  let opsB; // isolation neighbour
  let opsC; // notifications
  let opsAToken;
  let opsBToken;
  let opsCToken;
  let opsClientToken;
  const ids = {};

  async function insertAgency(slug, name) {
    const { rows } = await db.query(
      `insert into agencies (name, slug, city, status)
       values ($1, $2, 'Casablanca', 'approved') returning id`,
      [name, slug],
    );
    await db.query(
      "insert into agency_settings (agency_id) values ($1)",
      [rows[0].id],
    );
    return rows[0].id;
  }

  async function insertVehicle(agencyId, plate, price, options = {}) {
    const { rows } = await db.query(
      `insert into vehicles
         (agency_id, brand, model, year, plate_number, transmission,
          fuel, daily_price, deposit, status, published)
       values ($1, 'Dacia', 'Logan', 2023, $2, 'manual', 'diesel',
               $3, 5000, $4, $5)
       returning id`,
      [
        agencyId,
        plate,
        price,
        options.status ?? "active",
        options.published ?? true,
      ],
    );
    const vehicleId = rows[0].id;
    // Document expiry offsets in Casablanca days; null = no row
    // (missing document).
    for (const [type, offset] of [
      ["insurance", "insurance" in options ? options.insurance : 300],
      [
        "technical_inspection",
        "technical" in options ? options.technical : 300,
      ],
    ]) {
      if (offset === null) continue;
      await db.query(
        `insert into vehicle_documents (vehicle_id, type, expires_at)
         values ($1, $2,
           (now() at time zone 'Africa/Casablanca')::date + $3::int)`,
        [vehicleId, type, offset],
      );
    }
    return vehicleId;
  }

  // starts/ends/created/updated are trusted SQL interval
  // expressions written in this file, e.g. "now() - interval '5 days'".
  async function insertReservation({
    agencyId,
    vehicleId,
    clientId,
    status,
    starts,
    ends,
    created = "now() - interval '1 day'",
    updated = "now()",
  }) {
    const { rows } = await db.query(
      `insert into reservations
         (agency_id, vehicle_id, client_id, starts_at, ends_at, status,
          daily_price_snapshot, total_price, created_at, updated_at)
       values ($1, $2, $3, ${starts}, ${ends}, $4, 1, 1, ${created}, ${updated})
       returning id`,
      [agencyId, vehicleId, clientId, status],
    );
    return rows[0].id;
  }

  const casaDay = (offsetDays, hour) =>
    `(((now() at time zone 'Africa/Casablanca')::date + ${offsetDays})::timestamp
      at time zone 'Africa/Casablanca') + interval '${hour} hours'`;

  function casaKey(date) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Casablanca",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  }

  it("sets up three isolated agencies with known reservations", async () => {
    opsA = await insertAgency("ops-a-test", "Ops A Test");
    opsB = await insertAgency("ops-b-test", "Ops B Test");
    opsC = await insertAgency("ops-c-test", "Ops C Test");
    await insertUser("ops-a@test.ma", "agency_owner", opsA);
    await insertUser("ops-b@test.ma", "agency_owner", opsB);
    await insertUser("ops-c@test.ma", "agency_owner", opsC);
    const client1 = await insertUser("ops-client1@test.ma", "client");
    const client2 = await insertUser("ops-client2@test.ma", "client");
    const client3 = await insertUser("ops-client3@test.ma", "client");
    opsAToken = await login("ops-a@test.ma");
    opsBToken = await login("ops-b@test.ma");
    opsCToken = await login("ops-c@test.ma");
    opsClientToken = await login("ops-client2@test.ma");

    // Agency A: 2 published active vehicles (occupancy denominator),
    // one unpublished, one published but in maintenance.
    const v1 = await insertVehicle(opsA, "OPS-A-1", 300);
    const v2 = await insertVehicle(opsA, "OPS-A-2", 200, { insurance: 10 });
    await insertVehicle(opsA, "OPS-A-3", 100, {
      published: false,
      insurance: null,
      technical: null,
    });
    await insertVehicle(opsA, "OPS-A-4", 100, { status: "maintenance" });
    ids.v1 = v1;

    const base = { agencyId: opsA, clientId: client1 };
    ids.completedRecent = await insertReservation({
      ...base, vehicleId: v1, status: "completed",
      starts: "now() - interval '5 days'", ends: "now() - interval '3 days'",
      created: "now() - interval '6 days'",
    }); // 2 days x 300 = 600
    ids.completedRecent2 = await insertReservation({
      ...base, vehicleId: v1, status: "completed",
      starts: "now() - interval '10 days'", ends: "now() - interval '9 days'",
      created: "now() - interval '11 days'",
    }); // 1 day x 300 = 300
    ids.completedOld = await insertReservation({
      ...base, vehicleId: v2, status: "completed",
      starts: "now() - interval '40 days'", ends: "now() - interval '38 days'",
      created: "now() - interval '41 days'",
    }); // outside every 30-day window
    ids.confirmedUpcoming = await insertReservation({
      ...base, vehicleId: v1, status: "confirmed",
      starts: "now() + interval '2 days'", ends: "now() + interval '5 days'",
    }); // 3 days x 300 = 900, occupancy 3 vehicle-days
    ids.inProgress = await insertReservation({
      ...base, vehicleId: v2, status: "in_progress",
      starts: "now() - interval '1 day'", ends: "now() + interval '2 days'",
      created: "now() - interval '2 days'",
    }); // occupancy overlap with next 30 days: 2 vehicle-days
    ids.pendingA = await insertReservation({
      ...base, vehicleId: v2, status: "pending",
      starts: "now() + interval '3 days'", ends: "now() + interval '4 days'",
      created: "now() - interval '5 hours'",
    });
    ids.rejectedA = await insertReservation({
      ...base, vehicleId: v1, status: "rejected",
      starts: "now() + interval '6 days'", ends: "now() + interval '7 days'",
      created: "now() - interval '2 days'",
      updated: "now() - interval '1 hour'",
    });
    // A pending hold whose deadline already passed: the operations
    // endpoints must expire it before counting.
    ids.stalePending = await insertReservation({
      ...base, vehicleId: v1, status: "pending",
      starts: "now() + interval '10 days'", ends: "now() + interval '11 days'",
      created: "now() - interval '2 days'",
    });
    await db.query(
      `update reservations set hold_expires_at = now() - interval '1 hour'
       where id = $1`,
      [ids.stalePending],
    );

    // Agency B: its own completed + pending, nothing of A's.
    const w1 = await insertVehicle(opsB, "OPS-B-1", 500);
    ids.completedB = await insertReservation({
      agencyId: opsB, vehicleId: w1, clientId: client1, status: "completed",
      starts: "now() - interval '2 days'", ends: "now() - interval '1 day'",
      created: "now() - interval '3 days'",
    }); // 500
    ids.pendingB = await insertReservation({
      agencyId: opsB, vehicleId: w1, clientId: client1, status: "pending",
      starts: "now() + interval '4 days'", ends: "now() + interval '5 days'",
    });

    // Agency C: notification facts — pickup today, a pending
    // request, one expiring + one missing + one expired document.
    const c1 = await insertVehicle(opsC, "OPS-C-1", 250, {
      insurance: 10,
      technical: null,
    });
    const c2 = await insertVehicle(opsC, "OPS-C-2", 250, { insurance: -2 });
    const c3 = await insertVehicle(opsC, "OPS-C-3", 250);
    ids.pickupToday = await insertReservation({
      agencyId: opsC, vehicleId: c1, clientId: client3, status: "confirmed",
      starts: casaDay(0, 9), ends: `${casaDay(0, 9)} + interval '2 days'`,
    });
    ids.pendingC = await insertReservation({
      agencyId: opsC, vehicleId: c1, clientId: client3, status: "pending",
      starts: "now() + interval '5 days'", ends: "now() + interval '6 days'",
    });
    void c2;

    // Client 2: confirmed tomorrow (also recently confirmed), a
    // recent refusal, and an old confirmation that must not appear.
    ids.clientConfirmedTomorrow = await insertReservation({
      agencyId: opsC, vehicleId: c3, clientId: client2, status: "confirmed",
      starts: casaDay(1, 9), ends: `${casaDay(1, 9)} + interval '2 days'`,
      created: "now() - interval '2 days'",
      updated: "now() - interval '1 hour'",
    });
    ids.clientRejected = await insertReservation({
      agencyId: opsC, vehicleId: c3, clientId: client2, status: "rejected",
      starts: "now() + interval '9 days'", ends: "now() + interval '10 days'",
      created: "now() - interval '3 days'",
      updated: "now() - interval '2 hours'",
    });
    ids.clientOldConfirmed = await insertReservation({
      agencyId: opsC, vehicleId: c3, clientId: client2, status: "confirmed",
      starts: "now() + interval '20 days'", ends: "now() + interval '22 days'",
      created: "now() - interval '12 days'",
      updated: "now() - interval '10 days'",
    });
    // Another client's recent confirmation: never in client 2's list.
    ids.otherClientConfirmed = await insertReservation({
      agencyId: opsC, vehicleId: c3, clientId: client3, status: "confirmed",
      starts: "now() + interval '12 days'", ends: "now() + interval '13 days'",
      updated: "now() - interval '30 minutes'",
    });
  });

  it("planning returns my overlapping rentals and today+7 pickups/returns", async () => {
    const from = casaKey(new Date(Date.now() - 14 * 86_400_000));
    const to = casaKey(new Date(Date.now() + 7 * 86_400_000));
    const { status, data } = await request(
      "GET",
      `/api/agences/planning?from=${from}&to=${to}`,
      { token: opsAToken },
    );
    assert.equal(status, 200);
    assert.equal(data.timezone, "Africa/Casablanca");
    const planned = data.reservations.map((r) => r.id);
    for (const id of [
      ids.completedRecent,
      ids.completedRecent2,
      ids.confirmedUpcoming,
      ids.inProgress,
      ids.pendingA,
    ]) {
      assert.ok(planned.includes(id), `planning includes ${id}`);
    }
    // Refused, expired-hold and out-of-window rentals are not planning.
    for (const id of [ids.rejectedA, ids.stalePending, ids.completedOld, ids.pendingB]) {
      assert.ok(!planned.includes(id), `planning excludes ${id}`);
    }
    const sample = data.reservations.find((r) => r.id === ids.pendingA);
    assert.equal(sample.vehicle.plate_number, "OPS-A-2");
    assert.ok(sample.client.full_name);
    assert.deepEqual(
      data.upcoming.pickups.map((r) => r.id),
      [ids.confirmedUpcoming, ids.pendingA],
    );
    assert.deepEqual(
      data.upcoming.returns.map((r) => r.id),
      [ids.inProgress, ids.confirmedUpcoming],
    );
  });

  it("planning validates the window and refuses clients", async () => {
    for (const path of [
      "/api/agences/planning?from=15-12-2026&to=2026-12-20",
      "/api/agences/planning?from=2026-02-30&to=2026-03-02",
      "/api/agences/planning?from=2026-12-20&to=2026-12-15",
      "/api/agences/planning?from=2026-12-01&to=2027-01-15", // 46 days
    ]) {
      const { status, data } = await request("GET", path, { token: opsAToken });
      assert.equal(status, 400, path);
      assert.ok(data.error, path);
    }
    // Exactly 31 days is allowed; defaults are today..today+6.
    const ok = await request(
      "GET",
      "/api/agences/planning?from=2026-12-01&to=2026-12-31",
      { token: opsAToken },
    );
    assert.equal(ok.status, 200);
    const fallback = await request("GET", "/api/agences/planning", {
      token: opsAToken,
    });
    assert.equal(fallback.status, 200);
    assert.equal(fallback.data.from, casaKey(new Date()));

    for (const path of ["/api/agences/planning", "/api/agences/rapports"]) {
      const asClient = await request("GET", path, { token: opsClientToken });
      assert.equal(asClient.status, 403, path);
      const anonymous = await request("GET", path);
      assert.equal(anonymous.status, 401, path);
    }
  });

  it("reports compute the exact 30-day figures for my agency", async () => {
    const { status, data } = await request("GET", "/api/agences/rapports", {
      token: opsAToken,
    });
    assert.equal(status, 200);
    const report = data.report;
    assert.equal(report.window_days, 30);
    assert.deepEqual(report.by_status_last_30d, {
      pending: 1,
      confirmed: 1,
      in_progress: 1,
      completed: 2,
      rejected: 1,
      cancelled_client: 0,
      cancelled_agency: 0,
      expired: 1, // the stale hold, expired by the endpoint
      no_show: 0,
    });
    assert.deepEqual(report.completed_last_30d, { rentals: 2, revenue: 900 });
    assert.deepEqual(report.confirmed_upcoming_next_30d, {
      rentals: 1,
      amount: 900,
    });
    // Booked: 3 (confirmed) + 2 (in-progress overlap) = 5
    // vehicle-days over 2 published active vehicles x 30.
    assert.equal(report.occupancy_next_30d.published_active_vehicles, 2);
    assert.equal(report.occupancy_next_30d.booked_vehicle_days, 5);
    assert.equal(report.occupancy_next_30d.available_vehicle_days, 60);
    assert.equal(report.occupancy_next_30d.rate, 0.0833);
    assert.equal(report.top_vehicles_last_30d.length, 1);
    assert.equal(report.top_vehicles_last_30d[0].vehicle_id, ids.v1);
    assert.equal(report.top_vehicles_last_30d[0].completed_rentals, 2);
    assert.equal(report.top_vehicles_last_30d[0].revenue, 900);
    assert.equal(report.pending.count, 1);
    assert.ok(report.pending.oldest_created_at);
    assert.ok(
      report.pending.oldest_age_hours >= 4.9 &&
        report.pending.oldest_age_hours <= 5.5,
      `oldest pending age ${report.pending.oldest_age_hours}h`,
    );
  });

  it("agency B planning, report and notifications never leak agency A", async () => {
    const planning = await request("GET", "/api/agences/planning", {
      token: opsBToken,
    });
    assert.equal(planning.status, 200);
    assert.deepEqual(
      planning.data.reservations.map((r) => r.id),
      [ids.pendingB],
    );

    const { data } = await request("GET", "/api/agences/rapports", {
      token: opsBToken,
    });
    assert.deepEqual(data.report.completed_last_30d, {
      rentals: 1,
      revenue: 500,
    });
    assert.equal(data.report.pending.count, 1);
    assert.equal(data.report.by_status_last_30d.completed, 1);

    const notifications = await request("GET", "/api/notifications", {
      token: opsBToken,
    });
    assert.equal(notifications.status, 200);
    assert.deepEqual(
      notifications.data.notifications.map((n) => n.type),
      ["pending_reservation"],
    );
    assert.equal(
      notifications.data.notifications[0].reservation_id,
      ids.pendingB,
    );
  });

  it("agency notifications derive pickups, pending and document warnings", async () => {
    const { status, data } = await request("GET", "/api/notifications", {
      token: opsCToken,
    });
    assert.equal(status, 200);
    assert.equal(data.count, data.notifications.length);
    assert.deepEqual(
      data.notifications.map((n) => n.type),
      [
        "pickup_today",
        "pending_reservation",
        "document_expired",
        "document_missing",
        "document_expiring",
      ],
    );
    assert.equal(data.notifications[0].reservation_id, ids.pickupToday);
    assert.equal(data.notifications[1].reservation_id, ids.pendingC);
    const expiring = data.notifications[4];
    assert.equal(expiring.document_type, "insurance");
    assert.equal(expiring.days_remaining, 10);
    const missing = data.notifications[3];
    assert.equal(missing.document_type, "technical_inspection");
    assert.equal(missing.expires_at, null);
  });

  it("client notifications are only their own recent answers and tomorrow pickup", async () => {
    const { status, data } = await request("GET", "/api/notifications", {
      token: opsClientToken,
    });
    assert.equal(status, 200);
    assert.deepEqual(
      data.notifications.map((n) => n.type),
      ["pickup_tomorrow", "reservation_confirmed", "reservation_rejected"],
    );
    assert.equal(
      data.notifications[0].reservation_id,
      ids.clientConfirmedTomorrow,
    );
    assert.equal(data.notifications[2].reservation_id, ids.clientRejected);
    assert.ok(
      !data.notifications.some(
        (n) => n.reservation_id === ids.otherClientConfirmed,
      ),
    );
    assert.ok(
      !data.notifications.some(
        (n) => n.reservation_id === ids.clientOldConfirmed,
      ),
    );

    const anonymous = await request("GET", "/api/notifications");
    assert.equal(anonymous.status, 401);
  });

  it("super-admin notifications count pending agency requests; stats stay real", async () => {
    await db.query(
      `insert into agencies (name, slug, city, status)
       values ('Ops Pending Test', 'ops-pending-test', 'Tinghir', 'pending')`,
    );
    const { rows } = await db.query(
      `select count(*)::int as total from agencies
       where status = 'pending' and deleted_at is null`,
    );
    const { status, data } = await request("GET", "/api/notifications", {
      token: adminToken,
    });
    assert.equal(status, 200);
    assert.deepEqual(data.notifications, [
      {
        id: "agency_requests_pending",
        type: "agency_requests_pending",
        count: rows[0].total,
      },
    ]);

    // Every admin stat is a real aggregate: totals match the tables.
    const stats = await request("GET", "/api/admin/stats", {
      token: adminToken,
    });
    const totals = await db.query(
      `select
         (select count(*)::int from agencies where deleted_at is null)
           as total_agencies,
         (select count(*)::int from vehicles where deleted_at is null)
           as total_vehicles,
         (select count(*)::int from reservations) as total_reservations,
         (select count(*)::int from reservations where status = 'completed')
           as completed_reservations,
         (select coalesce(sum(total_price), 0) from reservations
           where status = 'completed') as completed_revenue`,
    );
    assert.equal(stats.data.stats.total_agencies, totals.rows[0].total_agencies);
    assert.equal(stats.data.stats.total_vehicles, totals.rows[0].total_vehicles);
    assert.equal(
      stats.data.stats.total_reservations,
      totals.rows[0].total_reservations,
    );
    assert.equal(
      stats.data.stats.completed_reservations,
      totals.rows[0].completed_reservations,
    );
    assert.equal(
      stats.data.stats.completed_revenue,
      Number(totals.rows[0].completed_revenue),
    );
  });

  it("OpenAPI documents the Phase 8 endpoints", async () => {
    const { status, data } = await request("GET", "/api/openapi.json");
    assert.equal(status, 200);
    assert.ok(data.paths["/api/agences/planning"]);
    assert.ok(data.paths["/api/agences/rapports"]);
    assert.ok(data.paths["/api/notifications"]);
  });
});

describe("rental operations, team, categories, profiles (Phase 9)", () => {
  // Fresh agency so balances and counts are exact, whatever earlier
  // suites created. Vehicle: 300 MAD/day, mileage 50 000 km.
  let agencyId;
  let branchId;
  let vehicleId;
  let vehicle2Id;
  let ownerToken;
  let clientToken9;
  let clientId9;
  let agentToken;
  let agentId;
  let reservationId; // 2 days x 300 = 600 MAD
  let categoryId;

  const CASA_BRANCH = "30000000-0000-4000-8000-000000000001";

  function patchStatus9(token, id, status, extra = {}) {
    return request("PATCH", `/api/reservations/${id}/statut`, {
      token,
      body: { status, ...extra },
    });
  }

  it("sets up a fresh agency, owner, client and a confirmed booking", async () => {
    const agency = await db.query(
      `insert into agencies (name, slug, city, status)
       values ('Phase Neuf Location', 'phase9-test', 'Casablanca', 'approved')
       returning id`,
    );
    agencyId = agency.rows[0].id;
    await db.query("insert into agency_settings (agency_id) values ($1)", [
      agencyId,
    ]);
    const branch = await db.query(
      `insert into branches (agency_id, name, city)
       values ($1, 'Phase Neuf - Centre', 'Casablanca') returning id`,
      [agencyId],
    );
    branchId = branch.rows[0].id;

    async function insertVehicle9(plate, price) {
      const { rows } = await db.query(
        `insert into vehicles
           (agency_id, branch_id, brand, model, year, plate_number,
            transmission, fuel, mileage_km, daily_price, deposit,
            status, published)
         values ($1, $2, 'Dacia', 'Logan', 2023, $3, 'manual', 'diesel',
                 50000, $4, 5000, 'active', true)
         returning id`,
        [agencyId, branchId, plate, price],
      );
      for (const type of ["insurance", "technical_inspection"]) {
        await db.query(
          `insert into vehicle_documents (vehicle_id, type, expires_at)
           values ($1, $2, current_date + 300)`,
          [rows[0].id, type],
        );
      }
      return rows[0].id;
    }
    vehicleId = await insertVehicle9("P9-001", 300);
    vehicle2Id = await insertVehicle9("P9-002", 200);

    await insertUser("phase9-owner@test.ma", "agency_owner", agencyId);
    ownerToken = await login("phase9-owner@test.ma");

    const registered = await request("POST", "/api/auth/register", {
      body: {
        full_name: "Client Phase Neuf",
        email: "phase9-client@test.ma",
        password: "motdepasse-test",
      },
    });
    assert.equal(registered.status, 201);
    clientToken9 = registered.data.token;
    clientId9 = registered.data.user.id;

    const soon = new Date(Date.now() + 2 * 3_600_000).toISOString();
    const later = new Date(Date.now() + 50 * 3_600_000).toISOString();
    const booked = await request("POST", "/api/reservations", {
      token: clientToken9,
      body: { vehicle_id: vehicleId, starts_at: soon, ends_at: later },
    });
    assert.equal(booked.status, 201);
    reservationId = booked.data.reservation.id;
    assert.equal(booked.data.reservation.total_price, 600);
    assert.equal(booked.data.reservation.balance_due, 600);
    assert.deepEqual(booked.data.reservation.payments, []);
    assert.equal(booked.data.reservation.inspections.pickup, null);
  });

  it("payments: pending refuses, partial then full, overpayment refused", async () => {
    // Pending request: no money before the agency accepts.
    const tooEarly = await request(
      "POST",
      `/api/reservations/${reservationId}/paiements`,
      { token: ownerToken, body: { amount: 100, method: "cash" } },
    );
    assert.equal(tooEarly.status, 409);

    const confirmed = await patchStatus9(ownerToken, reservationId, "confirmed");
    assert.equal(confirmed.status, 200);

    // Invalid amount / method / future date are French 400s.
    const tomorrow = new Date(Date.now() + 2 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    for (const body of [
      { amount: 0, method: "cash" },
      { amount: -50, method: "cash" },
      { amount: "250", method: "cash" },
      { amount: 250, method: "paypal" },
      { amount: 250, method: "cash", paid_at: tomorrow },
      { amount: 250, method: "cash", paid_at: "2026-02-30" },
    ]) {
      const rejected = await request(
        "POST",
        `/api/reservations/${reservationId}/paiements`,
        { token: ownerToken, body },
      );
      assert.equal(rejected.status, 400, JSON.stringify(body));
    }

    // Partial payment: deposit_paid means partially paid, the
    // caution (5000) never counts toward the 600 total.
    const partial = await request(
      "POST",
      `/api/reservations/${reservationId}/paiements`,
      { token: ownerToken, body: { amount: 250, method: "cash" } },
    );
    assert.equal(partial.status, 201);
    assert.equal(partial.data.payment_status, "deposit_paid");
    assert.equal(partial.data.paid_total, 250);
    assert.equal(partial.data.balance_due, 350);
    assert.equal(partial.data.payments.length, 1);

    // Overpayment is refused with the balance named.
    const over = await request(
      "POST",
      `/api/reservations/${reservationId}/paiements`,
      { token: ownerToken, body: { amount: 351, method: "cash" } },
    );
    assert.equal(over.status, 409);
    assert.match(over.data.error, /350/);

    // The client reads their own balance; writing is 403; another
    // agency and another client get 404 (no existence leak).
    const mine = await request(
      "GET",
      `/api/reservations/${reservationId}/paiements`,
      { token: clientToken9 },
    );
    assert.equal(mine.status, 200);
    assert.equal(mine.data.balance_due, 350);
    const clientWrite = await request(
      "POST",
      `/api/reservations/${reservationId}/paiements`,
      { token: clientToken9, body: { amount: 10, method: "cash" } },
    );
    assert.equal(clientWrite.status, 403);
    const crossAgency = await request(
      "GET",
      `/api/reservations/${reservationId}/paiements`,
      { token: saharaToken },
    );
    assert.equal(crossAgency.status, 404);
    const crossWrite = await request(
      "POST",
      `/api/reservations/${reservationId}/paiements`,
      { token: saharaToken, body: { amount: 10, method: "cash" } },
    );
    assert.equal(crossWrite.status, 404);

    // Settle the balance with a past payment date.
    const yesterday = new Date(Date.now() - 86_400_000)
      .toISOString()
      .slice(0, 10);
    const settled = await request(
      "POST",
      `/api/reservations/${reservationId}/paiements`,
      {
        token: ownerToken,
        body: { amount: 350, method: "bank_transfer", paid_at: yesterday },
      },
    );
    assert.equal(settled.status, 201);
    assert.equal(settled.data.payment_status, "paid");
    assert.equal(settled.data.balance_due, 0);
    assert.equal(settled.data.payments.length, 2);

    const extra = await request(
      "POST",
      `/api/reservations/${reservationId}/paiements`,
      { token: ownerToken, body: { amount: 1, method: "cash" } },
    );
    assert.equal(extra.status, 409);
    assert.match(extra.data.error, /déjà entièrement payée/);

    // The client's list carries the same facts.
    const list = await request("GET", "/api/reservations/moi", {
      token: clientToken9,
    });
    const listed = list.data.reservations.find((r) => r.id === reservationId);
    assert.equal(listed.payment_status, "paid");
    assert.equal(listed.paid_total, 600);
    assert.equal(listed.balance_due, 0);
    assert.equal(listed.payments.length, 2);
  });

  it("payments are refused on closed statuses without a fee policy", async () => {
    for (const status of [
      "rejected",
      "cancelled_client",
      "cancelled_agency",
      "expired",
      "no_show",
    ]) {
      const { rows } = await db.query(
        `insert into reservations
           (agency_id, vehicle_id, client_id, starts_at, ends_at, status,
            daily_price_snapshot, total_price)
         values ($1, $2, $3, now() + interval '100 days',
                 now() + interval '102 days', $4, 1, 1)
         returning id`,
        [agencyId, vehicleId, clientId9, status],
      );
      const refused = await request(
        "POST",
        `/api/reservations/${rows[0].id}/paiements`,
        { token: ownerToken, body: { amount: 10, method: "cash" } },
      );
      assert.equal(refused.status, 409, status);
    }
  });

  it("inspections: required at pickup/return, odometer rule, mileage follows", async () => {
    // Missing or invalid inspection: the status does not move.
    const missing = await patchStatus9(ownerToken, reservationId, "in_progress");
    assert.equal(missing.status, 400);
    const badFuel = await patchStatus9(ownerToken, reservationId, "in_progress", {
      inspection: { odometer_km: 50000, fuel_level: "plein" },
    });
    assert.equal(badFuel.status, 400);
    const badKm = await patchStatus9(ownerToken, reservationId, "in_progress", {
      inspection: { odometer_km: 50000.5, fuel_level: "full" },
    });
    assert.equal(badKm.status, 400);

    const started = await patchStatus9(ownerToken, reservationId, "in_progress", {
      inspection: { odometer_km: 50000, fuel_level: "full", notes: "RAS" },
    });
    assert.equal(started.status, 200);
    assert.equal(started.data.reservation.inspections.pickup.odometer_km, 50000);
    assert.equal(started.data.reservation.inspections.pickup.notes, "RAS");

    // Client reads, cannot write; another agency gets 404.
    const read = await request(
      "GET",
      `/api/reservations/${reservationId}/inspections`,
      { token: clientToken9 },
    );
    assert.equal(read.status, 200);
    assert.equal(read.data.inspections.pickup.fuel_level, "full");
    assert.equal(read.data.inspections.return, null);
    const clientWrite = await request(
      "PUT",
      `/api/reservations/${reservationId}/inspections/pickup`,
      {
        token: clientToken9,
        body: { odometer_km: 1, fuel_level: "empty" },
      },
    );
    assert.equal(clientWrite.status, 403);
    const cross = await request(
      "PUT",
      `/api/reservations/${reservationId}/inspections/pickup`,
      {
        token: saharaToken,
        body: { odometer_km: 1, fuel_level: "empty" },
      },
    );
    assert.equal(cross.status, 404);

    // The agency corrects the pickup reading; the return inspection
    // cannot be recorded before the rental closes.
    const corrected = await request(
      "PUT",
      `/api/reservations/${reservationId}/inspections/pickup`,
      {
        token: ownerToken,
        body: { odometer_km: 50100, fuel_level: "full", notes: "Corrigé" },
      },
    );
    assert.equal(corrected.status, 200);
    assert.equal(corrected.data.inspection.odometer_km, 50100);
    const earlyReturn = await request(
      "PUT",
      `/api/reservations/${reservationId}/inspections/return`,
      {
        token: ownerToken,
        body: { odometer_km: 50300, fuel_level: "half" },
      },
    );
    assert.equal(earlyReturn.status, 409);

    // Return below the (corrected) pickup: refused, still in progress.
    const lower = await patchStatus9(ownerToken, reservationId, "completed", {
      inspection: { odometer_km: 50050, fuel_level: "half" },
    });
    assert.equal(lower.status, 400);
    assert.match(lower.data.error, /inférieur/);
    const stillRunning = await request("GET", "/api/agences/reservations", {
      token: ownerToken,
    });
    assert.equal(
      stillRunning.data.reservations.find((r) => r.id === reservationId)
        .status,
      "in_progress",
    );

    const completed = await patchStatus9(ownerToken, reservationId, "completed", {
      inspection: { odometer_km: 50300, fuel_level: "half" },
    });
    assert.equal(completed.status, 200);
    assert.equal(completed.data.reservation.inspections.return.odometer_km, 50300);

    // The vehicle's mileage followed the return reading.
    const fleet = await request("GET", "/api/agences/vehicules", {
      token: ownerToken,
    });
    assert.equal(
      fleet.data.vehicles.find((v) => v.id === vehicleId).mileage_km,
      50300,
    );

    // Corrections keep the odometer rule in both directions.
    const badCorrection = await request(
      "PUT",
      `/api/reservations/${reservationId}/inspections/pickup`,
      {
        token: ownerToken,
        body: { odometer_km: 50400, fuel_level: "full" },
      },
    );
    assert.equal(badCorrection.status, 400);
  });

  it("team: owner adds an existing client as agent, refusals are French", async () => {
    const candidate = await request("POST", "/api/auth/register", {
      body: {
        full_name: "Agent Phase Neuf",
        email: "phase9-agent@test.ma",
        password: "motdepasse-test",
      },
    });
    assert.equal(candidate.status, 201);
    agentId = candidate.data.user.id;

    // Refusals before the happy path.
    const unknown = await request("POST", "/api/agences/equipe", {
      token: ownerToken,
      body: { email: "personne@test.ma" },
    });
    assert.equal(unknown.status, 404);
    const badEmail = await request("POST", "/api/agences/equipe", {
      token: ownerToken,
      body: { email: "pas-un-email" },
    });
    assert.equal(badEmail.status, 400);
    const otherOwner = await request("POST", "/api/agences/equipe", {
      token: ownerToken,
      body: { email: "sahara@test.ma" },
    });
    assert.equal(otherOwner.status, 409);
    const superAdmin = await request("POST", "/api/agences/equipe", {
      token: ownerToken,
      body: { email: "admin@test.ma" },
    });
    assert.equal(superAdmin.status, 409);
    const foreignBranch = await request("POST", "/api/agences/equipe", {
      token: ownerToken,
      body: { email: "phase9-agent@test.ma", branch_ids: [CASA_BRANCH] },
    });
    assert.equal(foreignBranch.status, 400);

    const added = await request("POST", "/api/agences/equipe", {
      token: ownerToken,
      body: { email: "Phase9-Agent@Test.ma", branch_ids: [branchId] },
    });
    assert.equal(added.status, 201);
    assert.equal(added.data.member.role, "agent");
    assert.equal(added.data.member.platform_role, "agent");
    assert.deepEqual(
      added.data.member.branches.map((b) => b.id),
      [branchId],
    );

    // Already a member (mine, then attempted by another agency).
    const again = await request("POST", "/api/agences/equipe", {
      token: ownerToken,
      body: { email: "phase9-agent@test.ma" },
    });
    assert.equal(again.status, 409);
    const poach = await request("POST", "/api/agences/equipe", {
      token: saharaToken,
      body: { email: "phase9-agent@test.ma" },
    });
    assert.equal(poach.status, 409);

    agentToken = await login("phase9-agent@test.ma");
    const me = await request("GET", "/api/auth/me", { token: agentToken });
    assert.equal(me.data.user.role, "agent");
    assert.equal(me.data.membership.agency_id, agencyId);
    assert.equal(me.data.membership.role, "agent");

    // The team list is owner-only, for agents and clients alike.
    for (const token of [agentToken, clientToken9]) {
      const denied = await request("GET", "/api/agences/equipe", { token });
      assert.equal(denied.status, 403);
    }
    const team = await request("GET", "/api/agences/equipe", {
      token: ownerToken,
    });
    assert.equal(team.status, 200);
    assert.equal(team.data.members.length, 2);
    assert.equal(team.data.members[0].role, "owner");
  });

  it("permission matrix: agents operate, only the owner changes the agency", async () => {
    // Agent writes on settings / branches / categories / agency
    // profile / team are refused...
    const deniedWrites = [
      ["PATCH", "/api/agences/parametres", { buffer_minutes: 60 }],
      ["POST", "/api/agences/succursales", { name: "Agent Branch", city: "Agadir" }],
      ["PATCH", `/api/agences/succursales/${branchId}`, { city: "Agadir" }],
      ["DELETE", `/api/agences/succursales/${branchId}`, undefined],
      ["POST", "/api/agences/categories", { name: "Agent Cat" }],
      ["PATCH", "/api/agences/moi", { name: "Agent Rename" }],
      ["POST", "/api/agences/equipe", { email: "phase9-client@test.ma" }],
      ["PATCH", `/api/agences/equipe/${agentId}`, { branch_ids: [] }],
      ["DELETE", `/api/agences/equipe/${agentId}`, undefined],
    ];
    for (const [method, path, body] of deniedWrites) {
      const denied = await request(method, path, { token: agentToken, body });
      assert.equal(denied.status, 403, `${method} ${path}`);
      assert.match(denied.data.error, /propriétaire/);
    }

    // ...but reads stay open.
    for (const path of [
      "/api/agences/parametres",
      "/api/agences/succursales",
      "/api/agences/categories",
      "/api/agences/planning",
      "/api/agences/rapports",
      "/api/agences/vehicules",
      "/api/agences/reservations",
    ]) {
      const allowed = await request("GET", path, { token: agentToken });
      assert.equal(allowed.status, 200, `GET ${path}`);
    }

    // The agent operates: confirms a pending booking...
    const booked = await request("POST", "/api/reservations", {
      token: clientToken9,
      body: { vehicle_id: vehicle2Id, starts_at: iso(10), ends_at: iso(12) },
    });
    assert.equal(booked.status, 201);
    assert.equal(booked.data.reservation.status, "pending");
    const confirmedByAgent = await patchStatus9(
      agentToken,
      booked.data.reservation.id,
      "confirmed",
    );
    assert.equal(confirmedByAgent.status, 200);
    // ...records a payment on it (2 days x 200 = 400)...
    const paidByAgent = await request(
      "POST",
      `/api/reservations/${booked.data.reservation.id}/paiements`,
      { token: agentToken, body: { amount: 400, method: "card_on_site" } },
    );
    assert.equal(paidByAgent.status, 201);
    assert.equal(paidByAgent.data.payment_status, "paid");
    const cancelled = await patchStatus9(
      clientToken9,
      booked.data.reservation.id,
      "cancelled_client",
    );
    assert.equal(cancelled.status, 200);

    // ...and manages the fleet (create + delete an unused vehicle).
    const created = await request("POST", "/api/agences/vehicules", {
      token: agentToken,
      body: {
        brand: "Renault",
        model: "Express",
        year: 2022,
        plate_number: "P9-AGENT-1",
        branch_id: null,
        category_id: null,
        transmission: "manual",
        fuel: "diesel",
        daily_price: 280,
      },
    });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    const removed = await request(
      "DELETE",
      `/api/agences/vehicules/${created.data.vehicle.id}`,
      { token: agentToken },
    );
    assert.equal(removed.status, 200);

    // The owner still writes settings.
    const ownerPatch = await request("PATCH", "/api/agences/parametres", {
      token: ownerToken,
      body: { buffer_minutes: 120 },
    });
    assert.equal(ownerPatch.status, 200);
  });

  it("team branch assignments: owner replaces, owner row refused, cross 404", async () => {
    const cleared = await request("PATCH", `/api/agences/equipe/${agentId}`, {
      token: ownerToken,
      body: { branch_ids: [] },
    });
    assert.equal(cleared.status, 200);
    assert.deepEqual(cleared.data.member.branches, []);

    const restored = await request("PATCH", `/api/agences/equipe/${agentId}`, {
      token: ownerToken,
      body: { branch_ids: [branchId, branchId] },
    });
    assert.equal(restored.status, 200);
    assert.equal(restored.data.member.branches.length, 1);

    const foreign = await request("PATCH", `/api/agences/equipe/${agentId}`, {
      token: ownerToken,
      body: { branch_ids: [CASA_BRANCH] },
    });
    assert.equal(foreign.status, 400);

    const me = await request("GET", "/api/auth/me", { token: ownerToken });
    const ownerRow = await request(
      "PATCH",
      `/api/agences/equipe/${me.data.user.id}`,
      { token: ownerToken, body: { branch_ids: [] } },
    );
    assert.equal(ownerRow.status, 409);

    const cross = await request(
      "PATCH",
      `/api/agences/equipe/${agentId}`,
      { token: saharaToken, body: { branch_ids: [] } },
    );
    assert.equal(cross.status, 404);
  });

  it("categories: CRUD, duplicate 409, delete protection, catalogue filter", async () => {
    const created = await request("POST", "/api/agences/categories", {
      token: ownerToken,
      body: { name: "Familiale" },
    });
    assert.equal(created.status, 201);
    categoryId = created.data.category.id;
    assert.equal(created.data.category.vehicles_count, 0);

    const duplicate = await request("POST", "/api/agences/categories", {
      token: ownerToken,
      body: { name: "familiale" },
    });
    assert.equal(duplicate.status, 409);

    // The same name in another agency is fine.
    const elsewhere = await request("POST", "/api/agences/categories", {
      token: saharaToken,
      body: { name: "Familiale" },
    });
    assert.equal(elsewhere.status, 201);
    await request(
      "DELETE",
      `/api/agences/categories/${elsewhere.data.category.id}`,
      { token: saharaToken },
    );

    // Cross-agency rename/delete are 404.
    const crossPatch = await request(
      "PATCH",
      `/api/agences/categories/${categoryId}`,
      { token: saharaToken, body: { name: "Volée" } },
    );
    assert.equal(crossPatch.status, 404);
    const crossDelete = await request(
      "DELETE",
      `/api/agences/categories/${categoryId}`,
      { token: saharaToken },
    );
    assert.equal(crossDelete.status, 404);

    const renamed = await request(
      "PATCH",
      `/api/agences/categories/${categoryId}`,
      { token: ownerToken, body: { name: "Familiale Plus" } },
    );
    assert.equal(renamed.status, 200);
    assert.equal(renamed.data.category.name, "Familiale Plus");

    // The new category is offered by the fleet endpoint (vehicle
    // form select source)...
    const fleet = await request("GET", "/api/agences/vehicules", {
      token: ownerToken,
    });
    assert.ok(fleet.data.categories.some((c) => c.id === categoryId));

    // ...assign it to the vehicle, and deletion is then refused.
    const assigned = await request(
      "PATCH",
      `/api/agences/vehicules/${vehicleId}`,
      { token: ownerToken, body: { category_id: categoryId } },
    );
    assert.equal(assigned.status, 200);
    assert.equal(assigned.data.vehicle.category_name, "Familiale Plus");
    const blocked = await request(
      "DELETE",
      `/api/agences/categories/${categoryId}`,
      { token: ownerToken },
    );
    assert.equal(blocked.status, 409);
    assert.match(blocked.data.error, /1 véhicule/);

    // The public catalogue filter matches categories by name across
    // agencies, and the renamed category is listed once used.
    const search = new URLSearchParams({
      depart: iso(30),
      retour: iso(32),
      categorie: "Familiale Plus",
    });
    const catalogue = await request("GET", `/api/vehicules?${search}`);
    assert.equal(catalogue.status, 200);
    assert.ok(
      catalogue.data.vehicles.some((v) => v.vehicle_id === vehicleId),
    );
    assert.ok(catalogue.data.categories.includes("Familiale Plus"));

    // Unassign, then deletion works.
    await request("PATCH", `/api/agences/vehicules/${vehicleId}`, {
      token: ownerToken,
      body: { category_id: null },
    });
    const deleted = await request(
      "DELETE",
      `/api/agences/categories/${categoryId}`,
      { token: ownerToken },
    );
    assert.equal(deleted.status, 200);
  });

  it("profiles: client edits name/phone, password change is checked", async () => {
    const patched = await request("PATCH", "/api/auth/me", {
      token: clientToken9,
      body: {
        full_name: "Client Renommé",
        phone: "06 12 34 56 78",
        role: "super_admin", // ignored
        email: "autre@test.ma", // ignored: login identity
      },
    });
    assert.equal(patched.status, 200);
    assert.equal(patched.data.user.full_name, "Client Renommé");
    assert.equal(patched.data.user.phone, "0612345678");
    assert.equal(patched.data.user.role, "client");
    assert.equal(patched.data.user.email, "phase9-client@test.ma");

    const badPhone = await request("PATCH", "/api/auth/me", {
      token: clientToken9,
      body: { phone: "12345" },
    });
    assert.equal(badPhone.status, 400);
    const empty = await request("PATCH", "/api/auth/me", {
      token: clientToken9,
      body: {},
    });
    assert.equal(empty.status, 400);
    const cleared = await request("PATCH", "/api/auth/me", {
      token: clientToken9,
      body: { phone: null },
    });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.data.user.phone, null);

    const wrongCurrent = await request("POST", "/api/auth/change-password", {
      token: clientToken9,
      body: {
        current_password: "pas-le-bon",
        new_password: "nouveau-mot-de-passe",
      },
    });
    assert.equal(wrongCurrent.status, 400);
    assert.match(wrongCurrent.data.error, /actuel incorrect/);
    const shortNew = await request("POST", "/api/auth/change-password", {
      token: clientToken9,
      body: { current_password: "motdepasse-test", new_password: "court" },
    });
    assert.equal(shortNew.status, 400);
    const sameNew = await request("POST", "/api/auth/change-password", {
      token: clientToken9,
      body: {
        current_password: "motdepasse-test",
        new_password: "motdepasse-test",
      },
    });
    assert.equal(sameNew.status, 400);

    const changed = await request("POST", "/api/auth/change-password", {
      token: clientToken9,
      body: {
        current_password: "motdepasse-test",
        new_password: "nouveau-mot-de-passe",
      },
    });
    assert.equal(changed.status, 200);

    const oldLogin = await request("POST", "/api/auth/login", {
      body: { email: "phase9-client@test.ma", password: "motdepasse-test" },
    });
    assert.equal(oldLogin.status, 401);
    const newLogin = await request("POST", "/api/auth/login", {
      body: {
        email: "phase9-client@test.ma",
        password: "nouveau-mot-de-passe",
      },
    });
    assert.equal(newLogin.status, 200);
    clientToken9 = newLogin.data.token;
  });

  it("agency profile: owner renames, slug stable, catalogue follows", async () => {
    const before = await request("GET", "/api/agences/moi", {
      token: ownerToken,
    });
    assert.equal(before.data.agency.slug, "phase9-test");

    const empty = await request("PATCH", "/api/agences/moi", {
      token: ownerToken,
      body: {},
    });
    assert.equal(empty.status, 400);

    const renamed = await request("PATCH", "/api/agences/moi", {
      token: ownerToken,
      body: { name: "Phase Neuf Renommée", city: "Mohammedia", slug: "autre" },
    });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.data.agency.name, "Phase Neuf Renommée");
    assert.equal(renamed.data.agency.city, "Mohammedia");
    assert.equal(renamed.data.agency.slug, "phase9-test");

    const search = new URLSearchParams({ depart: iso(30), retour: iso(32) });
    const catalogue = await request("GET", `/api/vehicules?${search}`);
    const vehicle = catalogue.data.vehicles.find(
      (v) => v.vehicle_id === vehicleId,
    );
    assert.ok(vehicle);
    assert.equal(vehicle.agency_name, "Phase Neuf Renommée");
  });

  it("team removal demotes the agent back to client and clears branches", async () => {
    const me = await request("GET", "/api/auth/me", { token: ownerToken });
    const removeSelf = await request(
      "DELETE",
      `/api/agences/equipe/${me.data.user.id}`,
      { token: ownerToken },
    );
    assert.equal(removeSelf.status, 409);

    const cross = await request("DELETE", `/api/agences/equipe/${agentId}`, {
      token: saharaToken,
    });
    assert.equal(cross.status, 404);

    const removed = await request("DELETE", `/api/agences/equipe/${agentId}`, {
      token: ownerToken,
    });
    assert.equal(removed.status, 200);

    const { rows } = await db.query(
      `select
         (select count(*)::int from agent_branches where user_id = $1)
           as branches,
         (select count(*)::int from agency_members where user_id = $1)
           as memberships`,
      [agentId],
    );
    assert.equal(rows[0].branches, 0);
    assert.equal(rows[0].memberships, 0);

    const demotedToken = await login("phase9-agent@test.ma");
    const demoted = await request("GET", "/api/auth/me", {
      token: demotedToken,
    });
    assert.equal(demoted.data.user.role, "client");
    assert.equal(demoted.data.membership, null);

    const again = await request("DELETE", `/api/agences/equipe/${agentId}`, {
      token: ownerToken,
    });
    assert.equal(again.status, 404);
  });

  it("phase 9 actions are audit-logged", async () => {
    const { rows } = await db.query(
      `select action, count(*)::int as total from audit_logs
       where agency_id = $1
         and action in ('payment.recorded', 'inspection.pickup_recorded',
                        'inspection.pickup_updated',
                        'inspection.return_recorded', 'team.member_added',
                        'team.branches_updated', 'team.member_removed',
                        'category.created', 'category.updated',
                        'category.deleted', 'agency.updated')
       group by action`,
      [agencyId],
    );
    const byAction = Object.fromEntries(rows.map((r) => [r.action, r.total]));
    for (const action of [
      "payment.recorded",
      "inspection.pickup_recorded",
      "inspection.pickup_updated",
      "inspection.return_recorded",
      "team.member_added",
      "team.branches_updated",
      "team.member_removed",
      "category.created",
      "category.updated",
      "category.deleted",
      "agency.updated",
    ]) {
      assert.ok(byAction[action] >= 1, action);
    }
  });

  it("OpenAPI documents the Phase 9 endpoints", async () => {
    const { status, data } = await request("GET", "/api/openapi.json");
    assert.equal(status, 200);
    for (const path of [
      "/api/reservations/{id}/inspections",
      "/api/reservations/{id}/inspections/{type}",
      "/api/reservations/{id}/paiements",
      "/api/agences/equipe",
      "/api/agences/equipe/{userId}",
      "/api/agences/categories",
      "/api/agences/categories/{id}",
      "/api/auth/change-password",
    ]) {
      assert.ok(data.paths[path], path);
    }
    assert.ok(data.paths["/api/auth/me"].patch);
    assert.ok(data.paths["/api/agences/moi"].patch);
    assert.ok(
      data.paths["/api/reservations/{id}/statut"].patch.requestBody.content[
        "application/json"
      ].schema.properties.inspection,
    );
  });
});
