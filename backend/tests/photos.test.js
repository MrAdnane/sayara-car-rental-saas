// v1.1 vehicle photos: seeded local photos, gallery upload rules
// (magic bytes, size, count, primary mirror, delete fallback),
// tenant isolation, and the idempotent migration simulated from a
// pre-v1.1 database. Real Express app + real Postgres (PGlite),
// same harness shape as api.test.js.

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
let casaToken;
let saharaToken;
let agentToken;
let clientToken;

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

function iso(daysFromNow) {
  const date = new Date();
  date.setDate(date.getDate() + daysFromNow);
  date.setHours(9, 0, 0, 0);
  return date.toISOString();
}

const cataloguePath = () =>
  `/api/vehicules?depart=${iso(10)}&retour=${iso(13)}`;
const detailPath = (id) =>
  `/api/vehicules/${id}?depart=${iso(10)}&retour=${iso(13)}`;

// Minimal byte strings with correct magic bytes (the API validates
// magic + declared type, it does not decode the image).
function dataUri(type, fillByte = 0x11, extraBytes = 64) {
  let header;
  if (type === "jpeg") header = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
  else if (type === "png")
    header = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  else
    header = Buffer.concat([
      Buffer.from("RIFF"),
      Buffer.from([0x24, 0, 0, 0]),
      Buffer.from("WEBP"),
    ]);
  const buffer = Buffer.concat([
    header,
    Buffer.alloc(extraBytes, fillByte),
  ]);
  return `data:image/${type};base64,${buffer.toString("base64")}`;
}

async function insertUser(email, role, agencyId = null, memberRole = "owner") {
  const hash = await bcrypt.hash("motdepasse-test", 4);
  const { rows } = await db.query(
    `insert into users (full_name, email, password_hash, role)
     values ($1, $2, $3, $4) returning id`,
    [email, email, hash, role],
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
  return login.data.token;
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
    // This suite registers/books far more than a human from one IP;
    // rate limiting itself is tested in v11-priority2.test.js.
    rateLimits: false,
  });
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  casaToken = await insertUser("casa-photos@test.ma", "agency_owner", CASA);
  saharaToken = await insertUser("sahara-photos@test.ma", "agency_owner", SAHARA);
  agentToken = await insertUser("agent-photos@test.ma", "agent", CASA, "agent");
  clientToken = await insertUser("client-photos@test.ma", "client");
});

after(async () => {
  server.close();
  await pg.close();
});

describe("seeded photos", () => {
  it("catalogue carries the 15 local seeded photos, no gallery payload", async () => {
    const { status, data } = await request("GET", cataloguePath());
    assert.equal(status, 200);
    assert.equal(data.vehicles.length, 15);
    for (const vehicle of data.vehicles) {
      assert.match(vehicle.photo_url, /^\/cars\/[a-z0-9-]+\.webp$/);
      assert.ok(!("photos" in vehicle), "list must not carry the gallery");
    }
    const logan = data.vehicles.find((v) => v.vehicle_id === LOGAN);
    assert.equal(logan.photo_url, "/cars/dacia-logan.webp");
  });

  it("detail returns an empty gallery before any upload", async () => {
    const { status, data } = await request("GET", detailPath(LOGAN));
    assert.equal(status, 200);
    assert.equal(data.vehicle.photo_url, "/cars/dacia-logan.webp");
    assert.deepEqual(data.photos, []);
  });
});

describe("gallery upload", () => {
  let firstPhotoId;
  let secondPhotoId;
  const firstUri = dataUri("png", 0x21);
  const secondUri = dataUri("jpeg", 0x22);

  it("first upload becomes primary and is mirrored to catalogue + detail", async () => {
    const { status, data } = await request(
      "POST",
      `/api/agences/vehicules/${LOGAN}/photos`,
      { token: casaToken, body: { data_uri: firstUri } },
    );
    assert.equal(status, 201);
    firstPhotoId = data.photo.id;
    assert.equal(data.photo.is_primary, true);
    assert.equal(data.photo_url, firstUri);
    assert.equal(data.limits.max_photos, 8);
    assert.equal(data.limits.max_bytes, 600 * 1024);

    const catalogue = await request("GET", cataloguePath());
    const logan = catalogue.data.vehicles.find((v) => v.vehicle_id === LOGAN);
    assert.equal(logan.photo_url, firstUri);

    const detail = await request("GET", detailPath(LOGAN));
    assert.equal(detail.data.vehicle.photo_url, firstUri);
    assert.equal(detail.data.photos.length, 1);
    assert.equal(detail.data.photos[0].url, firstUri);
    assert.equal(detail.data.photos[0].is_primary, true);
  });

  it("later uploads are not primary unless asked; set-primary mirrors", async () => {
    const upload = await request(
      "POST",
      `/api/agences/vehicules/${LOGAN}/photos`,
      { token: casaToken, body: { data_uri: secondUri } },
    );
    assert.equal(upload.status, 201);
    secondPhotoId = upload.data.photo.id;
    assert.equal(upload.data.photo.is_primary, false);
    assert.equal(upload.data.photo_url, firstUri);

    const primary = await request(
      "POST",
      `/api/agences/vehicules/${LOGAN}/photos/${secondPhotoId}/primary`,
      { token: casaToken, body: {} },
    );
    assert.equal(primary.status, 200);
    assert.equal(primary.data.photo_url, secondUri);
    assert.equal(
      primary.data.photos.find((p) => p.id === secondPhotoId).is_primary,
      true,
    );
    assert.equal(
      primary.data.photos.find((p) => p.id === firstPhotoId).is_primary,
      false,
    );

    const detail = await request("GET", detailPath(LOGAN));
    assert.equal(detail.data.vehicle.photo_url, secondUri);
    assert.equal(detail.data.photos.length, 2);
  });

  it("reorder accepts the full id list and rejects partial lists", async () => {
    const bad = await request(
      "PUT",
      `/api/agences/vehicules/${LOGAN}/photos/order`,
      { token: casaToken, body: { ids: [firstPhotoId] } },
    );
    assert.equal(bad.status, 400);

    const ok = await request(
      "PUT",
      `/api/agences/vehicules/${LOGAN}/photos/order`,
      { token: casaToken, body: { ids: [secondPhotoId, firstPhotoId] } },
    );
    assert.equal(ok.status, 200);
    const byId = Object.fromEntries(ok.data.photos.map((p) => [p.id, p]));
    assert.equal(byId[secondPhotoId].sort_order, 0);
    assert.equal(byId[firstPhotoId].sort_order, 1);
  });

  it("deleting the primary promotes the next photo, then clears to null", async () => {
    const deleted = await request(
      "DELETE",
      `/api/agences/vehicules/${LOGAN}/photos/${secondPhotoId}`,
      { token: casaToken },
    );
    assert.equal(deleted.status, 200);
    assert.equal(deleted.data.photo_url, firstUri);
    assert.equal(deleted.data.photos[0].is_primary, true);

    const last = await request(
      "DELETE",
      `/api/agences/vehicules/${LOGAN}/photos/${firstPhotoId}`,
      { token: casaToken },
    );
    assert.equal(last.status, 200);
    assert.equal(last.data.photo_url, null);
    assert.deepEqual(last.data.photos, []);
  });

  it("an agent of the agency can upload (fleet permissions)", async () => {
    const { status, data } = await request(
      "POST",
      `/api/agences/vehicules/${CLIO}/photos`,
      { token: agentToken, body: { data_uri: dataUri("webp", 0x23) } },
    );
    assert.equal(status, 201);
    assert.equal(data.photo.is_primary, true);
  });
});

describe("upload validation", () => {
  it("rejects wrong magic bytes, mismatched type and non-images", async () => {
    const cases = [
      // Declared png, jpeg bytes.
      dataUri("jpeg", 0x31).replace("image/jpeg", "image/png"),
      // Declared gif is not an accepted type at all.
      dataUri("png", 0x32).replace("image/png", "image/gif"),
      // Plain text dressed as an image.
      `data:image/png;base64,${Buffer.from("bonjour le monde").toString("base64")}`,
      "https://example.com/car.jpg",
      "",
    ];
    for (const data_uri of cases) {
      const { status, data } = await request(
        "POST",
        `/api/agences/vehicules/${LOGAN}/photos`,
        { token: casaToken, body: { data_uri } },
      );
      assert.equal(status, 400, data_uri.slice(0, 40));
      assert.match(data.error, /Photo invalide/);
    }
  });

  it("rejects a stored photo over 600 KB with a French 413", async () => {
    const big = dataUri("jpeg", 0x41, 610 * 1024);
    const { status, data } = await request(
      "POST",
      `/api/agences/vehicules/${LOGAN}/photos`,
      { token: casaToken, body: { data_uri: big } },
    );
    assert.equal(status, 413);
    assert.match(data.error, /600 Ko/);
  });

  it("rejects a JSON body over the 900kb upload cap with a French 413", async () => {
    const huge = dataUri("jpeg", 0x42, 800 * 1024);
    const { status, data } = await request(
      "POST",
      `/api/agences/vehicules/${LOGAN}/photos`,
      { token: casaToken, body: { data_uri: huge } },
    );
    assert.equal(status, 413);
    assert.match(data.error, /trop volumineuse/);
  });

  it("caps the gallery at 8 photos", async () => {
    for (let i = 0; i < 8; i += 1) {
      const { status } = await request(
        "POST",
        `/api/agences/vehicules/${ACCENT}/photos`,
        { token: casaToken, body: { data_uri: dataUri("png", 0x50 + i) } },
      );
      assert.equal(status, 201, `upload ${i + 1}`);
    }
    const ninth = await request(
      "POST",
      `/api/agences/vehicules/${ACCENT}/photos`,
      { token: casaToken, body: { data_uri: dataUri("png", 0x59) } },
    );
    assert.equal(ninth.status, 409);
    assert.match(ninth.data.error, /8 photos maximum/);
  });
});

describe("photo isolation and photo-by-URL", () => {
  it("another agency gets 404 on list, upload, primary and delete", async () => {
    const gallery = await request("GET", `/api/agences/vehicules/${CLIO}/photos`, {
      token: casaToken,
    });
    const photoId = gallery.data.photos[0].id;

    for (const [method, path, body] of [
      ["GET", `/api/agences/vehicules/${CLIO}/photos`, undefined],
      ["POST", `/api/agences/vehicules/${CLIO}/photos`, { data_uri: dataUri("png", 0x61) }],
      ["POST", `/api/agences/vehicules/${CLIO}/photos/${photoId}/primary`, {}],
      ["PUT", `/api/agences/vehicules/${CLIO}/photos/order`, { ids: [photoId] }],
      ["DELETE", `/api/agences/vehicules/${CLIO}/photos/${photoId}`, undefined],
    ]) {
      const { status } = await request(method, path, {
        token: saharaToken,
        body,
      });
      assert.equal(status, 404, `${method} ${path}`);
    }
  });

  it("a client account gets 403", async () => {
    const list = await request("GET", `/api/agences/vehicules/${CLIO}/photos`, {
      token: clientToken,
    });
    assert.equal(list.status, 403);
    const upload = await request(
      "POST",
      `/api/agences/vehicules/${CLIO}/photos`,
      { token: clientToken, body: { data_uri: dataUri("png", 0x62) } },
    );
    assert.equal(upload.status, 403);
  });

  it("photo-by-URL still works and un-primaries the gallery", async () => {
    const patch = await request("PATCH", `/api/agences/vehicules/${CLIO}`, {
      token: casaToken,
      body: { photo_url: "https://example.com/ma-clio.jpg" },
    });
    assert.equal(patch.status, 200);
    assert.equal(patch.data.vehicle.photo_url, "https://example.com/ma-clio.jpg");

    const gallery = await request("GET", `/api/agences/vehicules/${CLIO}/photos`, {
      token: casaToken,
    });
    assert.equal(gallery.data.photos.length, 1);
    assert.equal(gallery.data.photos[0].is_primary, false);
    assert.equal(gallery.data.photo_url, "https://example.com/ma-clio.jpg");
  });

  it("local paths are accepted, javascript: and //host are refused", async () => {
    const local = await request("PATCH", `/api/agences/vehicules/${CLIO}`, {
      token: casaToken,
      body: { photo_url: "/cars/renault-clio.webp" },
    });
    assert.equal(local.status, 200);
    assert.equal(local.data.vehicle.photo_url, "/cars/renault-clio.webp");

    for (const photo_url of ["javascript:alert(1)", "//evil.example/x.jpg", "ftp://x/y.jpg"]) {
      const { status } = await request("PATCH", `/api/agences/vehicules/${CLIO}`, {
        token: casaToken,
        body: { photo_url },
      });
      assert.equal(status, 400, photo_url);
    }
  });

  it("uploads are audited", async () => {
    const { rows } = await db.query(
      `select action from audit_logs
       where entity = 'vehicle' and action like 'vehicle.photo%'
       order by created_at`,
    );
    const actions = rows.map((row) => row.action);
    assert.ok(actions.includes("vehicle.photo_uploaded"));
    assert.ok(actions.includes("vehicle.photo_primary"));
    assert.ok(actions.includes("vehicle.photo_deleted"));
  });
});

describe("v1.1 migration from a pre-v1.1 database", () => {
  it("relaxes the check, backfills seeded photos, preserves custom, reruns safely", async () => {
    const old = new PGlite({ extensions: { btree_gist } });
    try {
      await old.exec(await readFile(join(backendDir, "db/schema.sql"), "utf8"));
      await old.exec(await readFile(join(backendDir, "db/seed.sql"), "utf8"));

      // Rewind to pre-v1.1: old photo_url check, no gallery primary
      // columns, seeded photos absent, one agency custom photo.
      await old.exec(`
        update vehicles set photo_url = null;
        update vehicles set photo_url = 'https://example.com/custom-logan.jpg'
          where id = '${LOGAN}';
        alter table vehicles drop constraint vehicles_photo_url_format;
        alter table vehicles add constraint vehicles_photo_url_check
          check (photo_url is null or photo_url ~ '^https?://');
        drop index vehicle_photos_one_primary;
        drop index idx_vehicle_photos_vehicle;
        alter table vehicle_photos drop constraint vehicle_photos_storage_format;
        alter table vehicle_photos drop constraint vehicle_photos_sort_order_nonneg;
        alter table vehicle_photos drop column is_primary;
        alter table vehicle_photos drop column created_at;
      `);

      // An empty-string photo_url (only possible if the old check
      // was bypassed) must also be treated as "no photo".
      await old.exec(`
        alter table vehicles drop constraint vehicles_photo_url_check;
        update vehicles set photo_url = '' where id = '${CLIO}';
      `);

      const migration = await readFile(
        join(backendDir, "db/v11-migration.sql"),
        "utf8",
      );
      await old.exec(migration);
      await old.exec(migration); // rerun must be a safe no-op

      const { rows } = await old.query(
        "select id, photo_url from vehicles order by id",
      );
      assert.equal(rows.length, 15);
      const byId = Object.fromEntries(rows.map((row) => [row.id, row.photo_url]));
      // The agency's own photo survived both runs.
      assert.equal(byId[LOGAN], "https://example.com/custom-logan.jpg");
      // Every other seeded vehicle got its local photo.
      for (const row of rows) {
        if (row.id === LOGAN) continue;
        assert.match(row.photo_url, /^\/cars\/[a-z0-9-]+\.webp$/, row.id);
      }
      assert.equal(byId[CLIO], "/cars/renault-clio.webp");

      // A photo cleared back to null is refilled on the next run; a
      // custom one set in between is still preserved.
      await old.exec(`
        update vehicles set photo_url = null where id = '${CLIO}';
        update vehicles set photo_url = 'https://example.com/custom-accent.jpg'
          where id = '${ACCENT}';
      `);
      await old.exec(migration);
      const after = await old.query(
        "select id, photo_url from vehicles where id in ($1, $2)",
        [CLIO, ACCENT],
      );
      const afterById = Object.fromEntries(
        after.rows.map((row) => [row.id, row.photo_url]),
      );
      assert.equal(afterById[CLIO], "/cars/renault-clio.webp");
      assert.equal(afterById[ACCENT], "https://example.com/custom-accent.jpg");

      // Gallery primary columns exist and the relaxed check accepts
      // a data URI photo_url.
      const columns = await old.query(
        `select column_name from information_schema.columns
         where table_name = 'vehicle_photos'`,
      );
      const names = columns.rows.map((row) => row.column_name);
      assert.ok(names.includes("is_primary"));
      assert.ok(names.includes("created_at"));
      await old.query("update vehicles set photo_url = $1 where id = $2", [
        dataUri("png", 0x71),
        LOGAN,
      ]);
    } finally {
      await old.close();
    }
  });
});
