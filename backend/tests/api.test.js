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

  function patchStatus(token, id, status) {
    return request("PATCH", `/api/reservations/${id}/statut`, {
      token,
      body: { status },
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

    const started = await patchStatus(saharaToken, id, "in_progress");
    assert.equal(started.status, 200);
    assert.equal(started.data.reservation.status, "in_progress");

    const completed = await patchStatus(saharaToken, id, "completed");
    assert.equal(completed.status, 200);
    assert.equal(completed.data.reservation.status, "completed");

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
