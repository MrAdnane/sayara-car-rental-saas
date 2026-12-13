// API entry point: load backend/.env, check the required variables,
// then start Express. Run with: npm run dev:api (from the repo root)
// or npm run dev (from backend/).

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { createApp } from "./app.js";
import { createDb } from "./db.js";

const backendDir = join(dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: join(backendDir, ".env"), quiet: true });

const { DATABASE_URL, JWT_SECRET, PORT = "4000", CLIENT_URL } = process.env;

if (!DATABASE_URL || !JWT_SECRET) {
  console.error(
    "Variables manquantes : DATABASE_URL et JWT_SECRET doivent être " +
      "définies dans backend/.env (copiez backend/.env.example).",
  );
  process.exit(1);
}
if (JWT_SECRET.length < 32) {
  console.error(
    "JWT_SECRET est trop court : utilisez une longue chaîne aléatoire " +
      "(32 caractères minimum), différente de tout mot de passe.",
  );
  process.exit(1);
}

const db = createDb(DATABASE_URL);
const app = createApp({
  db,
  jwtSecret: JWT_SECRET,
  clientUrl: CLIENT_URL ?? "http://localhost:5173",
});

app.listen(Number(PORT), () => {
  console.log(`Sayara API sur http://localhost:${PORT} (docs: /api/docs)`);
});
