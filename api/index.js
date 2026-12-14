// Vercel serverless entry point (Phase 6).
//
// One Vercel project serves everything: the Vite build as static
// files, and this function for every /api/* request (see the
// rewrites in vercel.json). The function reuses the exact same
// Express app as local development (backend/src/app.js) — only the
// way it is started changes: no app.listen(), Vercel calls the
// exported handler per request.
//
// Environment variables come from the Vercel project settings
// (DATABASE_URL, JWT_SECRET, CLIENT_URL), never from a committed
// file. Local development is unchanged: npm run dev:api still runs
// backend/src/server.js on port 4000 with backend/.env.

import { createApp } from "../backend/src/app.js";
import { createDb } from "../backend/src/db.js";

// Built once per warm function instance and reused across requests,
// so the pg pool (max 2 connections, see db.js) is not recreated on
// every call. Neon pooled connection string is still required: many
// function instances can exist at the same time.
let app = null;

function getApp() {
  if (app) return app;

  const { DATABASE_URL, JWT_SECRET, CLIENT_URL } = process.env;
  if (!DATABASE_URL || !JWT_SECRET || JWT_SECRET.length < 32) {
    // Clear French 500 without leaking any value: the variable names
    // are safe to show, their contents never are.
    const missing = !DATABASE_URL
      ? "DATABASE_URL"
      : !JWT_SECRET
        ? "JWT_SECRET"
        : "JWT_SECRET (32 caractères minimum)";
    // Not cached: once the variables are set and redeployed, the
    // next instance builds the real app.
    return (_req, res) => {
      // Plain Node response: this handler runs before Express exists,
      // so no res.status().json() helpers are available.
      res.writeHead(500, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          error:
            `Configuration serveur incomplète : ${missing} doit être ` +
            "définie dans les variables d'environnement Vercel.",
        }),
      );
    };
  }

  const db = createDb(DATABASE_URL, {
    max: 2,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
  app = createApp({
    db,
    jwtSecret: JWT_SECRET,
    // Same origin in production, so CORS is only a safety net here.
    // Set CLIENT_URL to the final Vercel URL after the first deploy.
    clientUrl: CLIENT_URL?.replace(/\/$/, ""),
  });
  return app;
}

export default function handler(req, res) {
  return getApp()(req, res);
}
