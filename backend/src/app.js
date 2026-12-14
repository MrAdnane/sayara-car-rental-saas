// Express application factory.
//
// createApp receives its dependencies (database, JWT secret, allowed
// frontend origin) instead of reading the environment itself. That is
// what lets the tests run the real API against an in-memory Postgres
// (PGlite) with the same query(text, params) shape as the pg pool.

import express from "express";
import cors from "cors";
import { ApiError } from "./utils/http.js";
import { createRequireAuth } from "./middleware/auth.js";
import { createAuthRouter } from "./routes/auth.js";
import { createVehiculesRouter } from "./routes/vehicules.js";
import { createAgencesRouter } from "./routes/agences.js";
import { createAdminRouter } from "./routes/admin.js";
import { createReservationsRouter } from "./routes/reservations.js";
import { createAgenceVehiculesRouter } from "./routes/agenceVehicules.js";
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
  // Behind Vercel's proxy, req.protocol/host come from the forwarded
  // headers; locally this changes nothing.
  app.set("trust proxy", 1);

  // Only the frontend origin may call the API from a browser.
  // Requests without an Origin header (curl, tests) are allowed.
  // In production the frontend and the API share one origin (one
  // Vercel project), and browsers still send Origin on POST: the
  // API's own origin is therefore always allowed, CLIENT_URL covers
  // the split local setup (5173 -> 4000) and any future split host.
  app.use((req, res, next) => {
    const ownOrigin = `${req.protocol}://${req.get("host")}`;
    cors({
      origin(origin, callback) {
        if (!origin || origin === clientUrl || origin === ownOrigin) {
          return callback(null, true);
        }
        return callback(new ApiError(403, "Origine non autorisée."));
      },
    })(req, res, next);
  });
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
  // Fleet management shares the /api/agences prefix; mounted second
  // so unknown paths still fall through to the French 404 below.
  app.use("/api/agences", createAgenceVehiculesRouter({ db, requireAuth }));
  app.use("/api/admin", createAdminRouter({ db, requireAuth }));
  app.use(
    "/api/reservations",
    createReservationsRouter({ db, requireAuth }),
  );

  app.get("/api/openapi.json", (_req, res) => res.json(openApiDocument));
  // Swagger UI page. The UI assets come from a pinned CDN instead of
  // swagger-ui-express: that package serves static files from
  // node_modules, which a Vercel serverless bundle does not reliably
  // include. The spec itself is ours (/api/openapi.json, always
  // available); only the viewer needs internet, like any docs page.
  app.get("/api/docs", (_req, res) => {
    res.type("html").send(`<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Sayara API — documentation</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.36.0/swagger-ui.css" />
</head>
<body>
<div id="swagger-ui"></div>
<script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.36.0/swagger-ui-bundle.js"></script>
<script>
  window.onload = () => {
    window.ui = SwaggerUIBundle({ url: "/api/openapi.json", dom_id: "#swagger-ui" });
  };
</script>
</body>
</html>`);
  });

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
