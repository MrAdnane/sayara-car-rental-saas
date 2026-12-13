// Express application factory.
//
// createApp receives its dependencies (database, JWT secret, allowed
// frontend origin) instead of reading the environment itself. That is
// what lets the tests run the real API against an in-memory Postgres
// (PGlite) with the same query(text, params) shape as the pg pool.

import express from "express";
import cors from "cors";
import swaggerUi from "swagger-ui-express";
import { ApiError } from "./utils/http.js";
import { createRequireAuth } from "./middleware/auth.js";
import { createAuthRouter } from "./routes/auth.js";
import { createVehiculesRouter } from "./routes/vehicules.js";
import { createAgencesRouter } from "./routes/agences.js";
import { createAdminRouter } from "./routes/admin.js";
import { createReservationsRouter } from "./routes/reservations.js";
import { openApiDocument } from "./openapi.js";

export function createApp({
  db,
  jwtSecret,
  clientUrl = "http://localhost:5173",
  bcryptRounds = 12,
}) {
  if (!db) throw new Error("createApp: db is required");
  if (!jwtSecret) throw new Error("createApp: jwtSecret is required");

  const app = express();
  app.disable("x-powered-by");

  // Only the frontend origin may call the API from a browser.
  // Requests without an Origin header (curl, tests) are allowed.
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || origin === clientUrl) return callback(null, true);
        return callback(new ApiError(403, "Origine non autorisée."));
      },
    }),
  );
  app.use(express.json({ limit: "100kb" }));

  const requireAuth = createRequireAuth({ db, jwtSecret });

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", service: "sayara-api" });
  });
  app.use(
    "/api/auth",
    createAuthRouter({ db, jwtSecret, bcryptRounds, requireAuth }),
  );
  app.use("/api/vehicules", createVehiculesRouter({ db }));
  app.use("/api/agences", createAgencesRouter({ db, requireAuth }));
  app.use("/api/admin", createAdminRouter({ db, requireAuth }));
  app.use(
    "/api/reservations",
    createReservationsRouter({ db, requireAuth }),
  );

  app.get("/api/openapi.json", (_req, res) => res.json(openApiDocument));
  app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openApiDocument));

  app.use("/api", (_req, _res, next) => {
    next(new ApiError(404, "Route introuvable."));
  });

  // Central error handler: ApiError messages are safe to show, every
  // other error becomes a generic 500 (details stay in server logs).
  app.use((error, _req, res, _next) => {
    if (error instanceof ApiError) {
      return res.status(error.status).json({ error: error.message });
    }
    if (error.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Corps JSON invalide." });
    }
    if (error.type === "entity.too.large") {
      return res.status(413).json({ error: "Requête trop volumineuse." });
    }
    console.error(error);
    return res
      .status(500)
      .json({ error: "Erreur interne du serveur. Réessayez plus tard." });
  });

  return app;
}
