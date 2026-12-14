# Sayara — Location multi-agences au Maroc

Sayara (from سيارة, "car") is a multi-agency car rental platform: several
rental agencies share one platform, each agency manages its own vehicles
and reservations, and clients book across agencies with a single account.

This is Project 3 of my portfolio. I am building it in phases, database
first, because the hard part of a SaaS is not the screens — it is proving
that one agency can never see another agency's data.

## Stack

- **Frontend:** React + Vite + TypeScript + Tailwind CSS, react-router-dom,
  Fontsource (Fraunces + Inter, bundled locally — no Google Fonts request).
- **Backend:** Node + Express REST API (`backend/`), JWT auth with bcrypt
  password hashing, Swagger UI at `/api/docs`.
- **Database:** PostgreSQL (Neon free tier or local PostgreSQL).
- PGlite and Vitest are test-only devDependencies.

The project started on Supabase (Phases 1–3). I migrated it to
Node/Express + PostgreSQL because that is the stack I studied in
vocational training and can explain line by line in an interview. The
schema, the anti-overlap constraint, the server-side pricing trigger,
the seed data and the whole frontend design carried over; tenant
isolation moved from Row Level Security into the API code, covered by
explicit API tests. Rationale in `docs/BACKEND.md`.

## Current status: deployment prepared (Phase 6), not yet deployed

**What exists**

- Full PostgreSQL schema (17 tables) in `backend/db/schema.sql`:
  users, agencies, branches, members, vehicles, documents,
  maintenance, client documents, reservations, payments, inspections,
  audit log.
- Anti-overlap guarantee in the database itself (exclusion constraint):
  the same vehicle cannot hold two overlapping active reservations.
- Server-side pricing trigger: a client cannot book at a price they
  invented; totals are computed from the vehicle row.
- Express REST API with documented endpoints (Swagger at `/api/docs`):
  register/login/me (new accounts are always clients, role in the
  request body is ignored), public availability search, agency
  onboarding (born pending, super-admin approval), reservations
  (request, auto/manual confirmation with hold expiry, strict status
  transitions, audit log), agency fleet management (vehicles,
  document expiry dates, maintenance blocks, computed alerts),
  super-admin aggregated stats.
- Tenant isolation in the API: the agency scope always comes from the
  signed-in user's membership in the database, never from the request.
- Demo seed: 3 fictional Moroccan agencies, 15 vehicles, prices in MAD.
- Frontend (French UI): landing page, public catalogue with date
  search, vehicle detail with booking form, registration/login with
  return-to-vehicle, protected routes, client space with "Mes
  réservations", an agency space with fleet alerts, vehicle
  management (add / edit / publish / delete, document dates,
  maintenance blocks) and a reservation inbox (confirm / refuse /
  pickup / return), super-admin aggregated stats.
- Sayara brand: hand-drawn SVG logo (an "S" road with a sand departure
  dot, also the favicon), warm-paper / deep-green / sand palette,
  editorial landing with a Casablanca–Marrakech–Agadir route map.
  Rationale and rules in `docs/DESIGN.md`.
- When the API is not running, the catalogue shows a clearly-labelled
  demonstration preview over the seeded fleet, never presented as
  live availability.
- 44 API tests (real Express app against in-memory PostgreSQL) +
  47 frontend unit tests, all local.

**What does not exist yet**

- **Not deployed yet.** Phase 6 prepares a single Vercel project
  (static frontend + `/api/*` serverless function reusing the same
  Express app, Neon PostgreSQL) — see `docs/DEPLOYMENT.md`. No live
  link is claimed until the deployment is done and verified. The
  development Neon database is seeded (3 agencies, 15 vehicles)
  and the catalogue, login, reservations and fleet management were
  verified in a real browser against the local API.
- No file uploads: a vehicle photo is an image URL the agency
  pastes (validated http/https), with the hand-drawn SVG silhouette
  as fallback. Document scans and client documents do not exist
  yet either — only expiry dates.
- No online payment (payment happens at the agency), no e-mail
  notifications (status and fleet alerts are followed in-app), no
  SaaS billing, no PDF contracts (later phases / out of portfolio
  scope).

## Run locally (Windows / PowerShell)

Requires Node.js. Two terminals: one for the API, one for the frontend.

**1. Create the database.** Either a free Neon project (neon.tech —
copy the connection string, it ends with `?sslmode=require`) or a
local PostgreSQL with an empty database named `sayara`.

**2. Configure and initialise the backend:**

```powershell
cd car-rental-saas-platform
npm install
cd backend
npm install
Copy-Item .env.example .env
# Edit backend/.env: DATABASE_URL=<your connection string>
#                    JWT_SECRET=<long random string, 32+ characters>
cd ..
npm run db:init
```

`db:init` creates the schema on an empty database, applies the
idempotent Phase 5 migration (mileage / photo columns, rebuilt
public view — deletes nothing), re-applies the demo seed, and
prints the agency and vehicle counts. It is safe to re-run,
including on an existing database with real accounts and
reservations; run it once after updating to Phase 5.

**3. Start the API and the frontend:**

```powershell
# Terminal 1
npm run dev:api        # http://localhost:4000, docs at /api/docs

# Terminal 2
npm run dev            # http://localhost:5173
```

In development the frontend calls `http://localhost:4000` by
default; set `VITE_API_URL` in a root `.env` only if your API runs
elsewhere. A production build calls the API on the same origin
(`/api/*`), which is how the Vercel deployment works — never set
`VITE_API_URL` on Vercel.
Without the API running you will see the landing page, the labelled
demonstration catalogue, and a clear "API non démarrée" screen on the
login pages instead of a crash.

**4. Optional demo accounts** (client, owners of the seeded Casablanca
and Agadir agencies, super admin). Passwords come only from your
terminal environment — choose your own, never commit them:

```powershell
$env:DEMO_CLIENT_PASSWORD = "<choose a password>"
$env:DEMO_CASA_OWNER_PASSWORD = "<choose a password>"
$env:DEMO_AGADIR_OWNER_PASSWORD = "<choose a password>"
$env:DEMO_SUPER_ADMIN_PASSWORD = "<choose a password>"
npm run demo:users -- --dry-run   # preview, creates nothing
npm run demo:users                # create / update the accounts
```

Demo e-mails default to fictional `@demo.example.com` addresses.

**Tests and build:**

```powershell
npm test           # frontend unit tests (47) + API tests (44)
npm run test:unit  # Vitest only
npm run test:api   # Express API against in-memory PostgreSQL (PGlite)
npm run build      # typecheck + production build
```

PGlite is a real PostgreSQL compiled to WebAssembly, including the
`btree_gist` extension the anti-overlap constraint needs. It is not a
hosted database: the Neon/local run above is still the real check.

## Security notes

- `backend/.env` holds `DATABASE_URL` and `JWT_SECRET`. Never commit
  it, never paste it in a chat or screenshot. Both `.env` files are
  gitignored; the `.env.example` files contain names only.
- Passwords are stored only as bcrypt hashes. New accounts are always
  `client`: the API ignores any role sent at registration.
- The JWT only carries the user id. Role and agency are reloaded from
  the database on every request, so approval/suspension applies
  immediately and a forged agency id in a request body does nothing.
- An agency is born `pending` and cannot approve itself; only the
  super admin changes agency status. The super admin sees aggregated
  totals only — no client documents, no reservation details.
- Plate numbers are deliberately not exposed in the public catalogue;
  only the owning agency sees them, in its fleet screen. A vehicle
  of another agency answers 404 on every fleet endpoint.
- Demo passwords exist only in the terminal environment of whoever
  runs the demo script. Rotate them before any public demo.

## Demo data defaults

Seeded agency settings: minimum driver age 21 (23 for the Marrakech
agency), licence held at least 2 years (3 in Marrakech), free
cancellation up to 48h before pickup (72h in Marrakech), 250 km/day
included (200–300 depending on agency), extra km 1.50–3 MAD,
120–180 min buffer between rentals, pending holds expire after 24h
(12h in Marrakech). All agency names, plates and phone numbers are
fictional.

## Project layout

```text
public/
  logo.svg, favicon.svg   Sayara mark (see docs/DESIGN.md)
api/
  index.js       Vercel serverless entry: same Express app, /api/*
vercel.json      build, function and rewrite rules (SPA fallback)
src/
  auth/         session context (JWT in localStorage, /api/auth/me)
  components/   layout, protected routes, shared UI, agency request,
                vehicle silhouettes
  lib/          API client, roles, validation, catalogue logic
                and data access (+ unit tests)
  pages/        landing, catalogue, vehicle detail, login, register,
                role home screens
backend/
  src/
    server.js   entry point: env checks, then listen
    app.js      Express app factory (dependency injection for tests)
    db.js       PostgreSQL pool (pg)
    middleware/ JWT auth + role checks
    routes/     auth, vehicules, agences, agenceVehicules,
                reservations, admin
    openapi.js  hand-written OpenAPI document (Swagger at /api/docs)
  db/
    schema.sql  tables, constraints, pricing trigger, public view
    seed.sql    demo data, safe to re-run
  scripts/      db init, demo accounts (env-only passwords)
  tests/        API tests against in-memory PostgreSQL
docs/
  BACKEND.md    the Express backend explained simply
  PHASE4.md     reservation lifecycle explained simply
  PHASE5.md     agency fleet management explained simply
  DEPLOYMENT.md Vercel deployment step by step (Phase 6)
  PHASE1.md     database phase (Supabase era, see note at top)
  PHASE2.md     auth/roles phase (Supabase era, see note at top)
  PHASE3.md     catalogue phase (Supabase era, see note at top)
  DESIGN.md     brand, logo, palette, type and anti-generic rules
```

## Deployment (prepared, not done yet)

One Vercel project from the repo root: the Vite build as static
files plus `api/index.js`, a serverless function that reuses the
same Express app for `/api/*`, with Neon PostgreSQL (pooled
connection string) and a fresh production `JWT_SECRET`.
`vercel.json` holds the build, function and rewrite rules
(including the SPA fallback). Step-by-step guide, environment
variables and verification checklist: `docs/DEPLOYMENT.md`.
Nothing is deployed yet; this section will carry the verified live
link once it exists.

## Roadmap

Phase 4 (done): reservations end to end. Phase 5 (done): agency
fleet management, document-expiry alerts, maintenance blocks.
Then: deployment, portfolio card.
