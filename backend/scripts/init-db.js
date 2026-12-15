#!/usr/bin/env node
// Initialise or update a PostgreSQL database.
//
// Usage (from the repo root):  npm run db:init
// Needs DATABASE_URL in backend/.env. Safe to re-run, including on
// the existing Neon database: the schema is only created on an empty
// database, the Phase 5 migration is idempotent (adds the mileage /
// photo columns if missing, rebuilds the public view, deletes
// nothing), the v1.1 photo migration is idempotent (relaxes the
// photo_url check, adds the gallery primary flag, backfills the
// seeded local photos only where photo_url is still empty, creates
// the maintenance_records history table if missing), and the
// seed only inserts rows that do not exist yet.
// Users, agencies, vehicles and reservations are preserved.

import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { createDb } from "../src/db.js";

const backendDir = join(dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: join(backendDir, ".env"), quiet: true });

if (!process.env.DATABASE_URL) {
  console.error(
    "DATABASE_URL manquante : définissez-la dans backend/.env " +
      "(copiez backend/.env.example).",
  );
  process.exit(1);
}

const db = createDb(process.env.DATABASE_URL);

try {
  const existing = await db.query(
    `select 1 from information_schema.tables
     where table_schema = 'public' and table_name = 'users'`,
  );

  if (existing.rows.length === 0) {
    const schema = await readFile(join(backendDir, "db/schema.sql"), "utf8");
    await db.query(schema);
    console.log("ok - schéma créé (backend/db/schema.sql)");
  } else {
    console.log("ok - schéma déjà présent, on ne le recrée pas");
  }

  const migration = await readFile(
    join(backendDir, "db/phase5-migration.sql"),
    "utf8",
  );
  await db.query(migration);
  console.log("ok - migration Phase 5 (backend/db/phase5-migration.sql)");

  // v1.1 runs before the seed so the seeded local photo paths pass
  // the relaxed check on an existing database, and again after it so
  // a fresh database also gets the backfill guarantee. Idempotent:
  // an agency's own photo is never overwritten.
  const v11 = await readFile(
    join(backendDir, "db/v11-migration.sql"),
    "utf8",
  );
  await db.query(v11);

  const seed = await readFile(join(backendDir, "db/seed.sql"), "utf8");
  await db.query(seed);
  console.log("ok - données de démonstration (backend/db/seed.sql)");

  await db.query(v11);
  console.log(
    "ok - migration v1.1 photos + historique entretien (backend/db/v11-migration.sql)",
  );

  const counts = await db.query(
    `select
       (select count(*)::int from agencies) as agencies,
       (select count(*)::int from vehicles) as vehicles`,
  );
  console.log(
    `Base prête : ${counts.rows[0].agencies} agences, ` +
      `${counts.rows[0].vehicles} véhicules.`,
  );
} catch (error) {
  console.error("Échec de l'initialisation :", error.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
