#!/usr/bin/env node
// Create (or update) the four demo accounts:
//   - a demo client
//   - the owner of the seeded Casablanca agency (Casa Wheels)
//   - the owner of the seeded Agadir agency (Sahara Drive)
//   - a super admin
//
// Passwords come ONLY from environment variables, never from this
// file, and are stored as bcrypt hashes. The script prints e-mails
// and roles only.
//
// Usage (from the repo root, PowerShell example in README):
//   npm run demo:users -- --dry-run   preview, creates nothing
//   npm run demo:users                create / update the accounts
//
// Required variables: DATABASE_URL, DEMO_CLIENT_PASSWORD,
// DEMO_CASA_OWNER_PASSWORD, DEMO_AGADIR_OWNER_PASSWORD,
// DEMO_SUPER_ADMIN_PASSWORD. Optional e-mail overrides:
// DEMO_CLIENT_EMAIL, DEMO_CASA_OWNER_EMAIL, DEMO_AGADIR_OWNER_EMAIL,
// DEMO_SUPER_ADMIN_EMAIL.

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import { createDb } from "../src/db.js";

const backendDir = join(dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: join(backendDir, ".env"), quiet: true });

const CASA_AGENCY_ID = "a0000000-0000-4000-8000-000000000001";
const SAHARA_AGENCY_ID = "a0000000-0000-4000-8000-000000000002";

const ACCOUNTS = [
  {
    label: "Client démo",
    email: process.env.DEMO_CLIENT_EMAIL ?? "client@demo.example.com",
    passwordVar: "DEMO_CLIENT_PASSWORD",
    fullName: "Client Démo",
    role: "client",
    agencyId: null,
  },
  {
    label: "Propriétaire Casa Wheels",
    email: process.env.DEMO_CASA_OWNER_EMAIL ?? "casa@demo.example.com",
    passwordVar: "DEMO_CASA_OWNER_PASSWORD",
    fullName: "Propriétaire Casa Wheels",
    role: "agency_owner",
    agencyId: CASA_AGENCY_ID,
  },
  {
    label: "Propriétaire Sahara Drive",
    email: process.env.DEMO_AGADIR_OWNER_EMAIL ?? "agadir@demo.example.com",
    passwordVar: "DEMO_AGADIR_OWNER_PASSWORD",
    fullName: "Propriétaire Sahara Drive",
    role: "agency_owner",
    agencyId: SAHARA_AGENCY_ID,
  },
  {
    label: "Super admin",
    email: process.env.DEMO_SUPER_ADMIN_EMAIL ?? "admin@demo.example.com",
    passwordVar: "DEMO_SUPER_ADMIN_PASSWORD",
    fullName: "Super Admin Démo",
    role: "super_admin",
    agencyId: null,
  },
];

const dryRun = process.argv.includes("--dry-run");
const missing = [
  ...(process.env.DATABASE_URL ? [] : ["DATABASE_URL"]),
  ...ACCOUNTS.filter((a) => !process.env[a.passwordVar]).map(
    (a) => a.passwordVar,
  ),
];

console.log("Comptes démo prévus :");
for (const account of ACCOUNTS) {
  console.log(`  - ${account.label} : ${account.email} (${account.role})`);
}

if (dryRun) {
  console.log(
    missing.length
      ? `Dry-run : rien n'a été créé. Variables encore manquantes : ${missing.join(", ")}`
      : "Dry-run : rien n'a été créé. Toutes les variables sont présentes.",
  );
  process.exit(0);
}

if (missing.length > 0) {
  console.error(
    `Variables manquantes : ${missing.join(", ")}. ` +
      "Définissez-les dans votre terminal (jamais dans le repo).",
  );
  process.exit(2);
}

const db = createDb(process.env.DATABASE_URL);

try {
  for (const account of ACCOUNTS) {
    const email = account.email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(process.env[account.passwordVar], 12);

    const { rows } = await db.query(
      `insert into users (full_name, email, password_hash, role)
       values ($1, $2, $3, $4)
       on conflict (lower(email)) do update
         set full_name = excluded.full_name,
             password_hash = excluded.password_hash,
             role = excluded.role
       returning id`,
      [account.fullName, email, passwordHash, account.role],
    );
    const userId = rows[0].id;

    if (account.agencyId) {
      await db.query(
        `insert into agency_members (agency_id, user_id, role)
         values ($1, $2, 'owner')
         on conflict (agency_id, user_id) do update set role = 'owner'`,
        [account.agencyId, userId],
      );
    }
    console.log(`ok - ${account.label} : ${email} (${account.role})`);
  }
  console.log("Comptes démo prêts. Changez ces mots de passe avant toute démo publique.");
} catch (error) {
  console.error("Échec de la création des comptes démo :", error.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
