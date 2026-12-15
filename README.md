# Sayara — Location multi-agences au Maroc

Sayara (from سيارة, "car") is a multi-agency car rental platform for
Morocco: several rental agencies share one platform, each agency
manages its own fleet and reservations in a private space, and
clients book across agencies with a single account.

This is Project 3 of my portfolio, finished as **v1.1.0** (all
eleven phases built and tested locally; Phase 11 added real vehicle
photos with an agency upload gallery, maintenance history with
oil-change due alerts, agency client files, a printable
invoice/contract, and rate limiting — see `docs/PHASE11.md`). I built it database first, in
phases, because the hard part of a SaaS is not the screens — it is
proving that one agency can never see another agency's data.

> **Live demo:** not deployed yet. Deployment is prepared (one
> Vercel project, see `docs/DEPLOYMENT.md`) but no live link is
> claimed until it is pushed, deployed and verified. Demo agencies
> and vehicles are fictional and labelled as such; payment happens
> at the agency, never online.

## Stack

- **Frontend:** React + Vite + TypeScript + Tailwind CSS v4
  (semantic design tokens), react-router-dom, Fontsource (Inter,
  bundled locally). FR/EN interface (French default, toggle
  persisted), light/dark theme (dark default, toggle persisted).
- **Backend:** Node + Express REST API (`backend/`, plain
  JavaScript), JWT auth, bcrypt password hashing, hand-written
  OpenAPI document, Swagger UI at `/api/docs`.
- **Database:** PostgreSQL (Neon free tier or local PostgreSQL),
  18 tables, demo seed of 3 fictional agencies / 15 vehicles, MAD.
- **Tests:** Vitest + Node's test runner with PGlite (real
  PostgreSQL in WebAssembly, incl. `btree_gist`), test-only deps.

The project started on Supabase (Phases 1–3); I migrated it to
Node/Express + PostgreSQL because that is the stack I studied in
vocational training and can explain line by line. Schema,
anti-overlap constraint, pricing trigger, seed and frontend design
carried over; tenant isolation moved from Row Level Security into
the API code, covered by explicit API tests (`docs/BACKEND.md`).

## What exists, by space

**Public site** — dark premium landing (generated night hero stored
locally at three sizes, working search card into the catalogue,
categories row, hand-drawn Casablanca–Marrakech–Agadir route map,
no invented statistics or testimonials); public catalogue with date
search and shareable URL filters, real buffer-aware availability
(excluding maintenance, expired documents, suspended agencies);
vehicle detail with a photo gallery, rental conditions and price
estimate, then the booking form; seeded vehicles carry a real
same-model/generation photograph (Wikimedia Commons, served
same-origin from `public/cars/`, credited in
`docs/PHOTO-CREDITS.md` and linked from the footer and the vehicle
page — illustration of the model, not the fictional agency car); registration/login with return-to-vehicle (new
accounts are always clients — a role in the request body is
ignored); a clearly-labelled demonstration preview when the API is
down, never presented as live availability; polished FR/EN 404 and
an error boundary with a reload button instead of a blank page.

**Client space** — my reservations (strict transitions,
cancellation), a printable invoice/contract per reservation (print
stylesheet: black on white whatever the screen theme), derived
in-app notifications, read-only inspections
and payments with balance due, editable profile + password change
(current password checked, e-mail not editable), and a "become an
agency" request (born `pending`, super-admin approval only).

**Agency space** — permission matrix (agents run the day-to-day;
only the owner changes settings, branches, categories, team,
name/city). Overview counts, derived notifications, fleet document
alerts; week planning on Africa/Casablanca days with today+7
pickups/returns; 30-day reports (completed revenue, confirmed
upcoming kept separate, occupancy over published active vehicles —
real SQL aggregates verified against the tables by tests); fleet
management (create/edit/publish/delete, born unpublished, delete
protection, document dates, maintenance blocks, maintenance
history — completed work with next-due km/date feeding vidange due
alerts in the fleet panel and notifications, distinct from future
unavailability blocks — photo gallery upload: max 8 photos,
browser-resized to ≤1600px and ≤600 KB stored, JPEG/PNG/WebP
verified by magic bytes server-side, primary photo mirrored to the
catalogue, reorder and delete-with-fallback, photo-by-URL and SVG
silhouette fallback kept, plates visible only to the owning agency
and on the two parties' printable document); client files derived
from my agency's reservations only (search, detail, totals — no
account activation: client accounts belong to the platform);
categories; reservation inbox (confirm/refuse, pickup/return via
inspection form, manual payments with balance, printable
document); branches (duplicate
names refused, delete protection); team (add an existing client as
agent by e-mail, branch assignments, removal demotes to client);
settings effective on the next booking; agency profile. The
sidebar groups sections (Pilotage / Activité / Mon agence); agents
never see a dead owner-only section.

**Super-admin space** — aggregated platform totals only (never
client documents or reservation details), agency approval /
suspension; approval promotes the owner in the same transaction.

## Architecture and the four rules that matter

```text
React SPA (static Vite build) ── same origin in production: /api/*
Express API ── JWT middleware reloads role + agency from the DB on
               every request; the token carries only the user id
PostgreSQL ── exclusion constraint, pricing trigger, 18 tables
```

1. **Tenant isolation:** the agency scope of every query comes from
   the signed-in user's membership row, never from the request.
   Another agency's vehicle/reservation answers 404 (existence not
   leaked); admin routes answer 403 to non-admins. Cross-agency
   leak tests cover planning, reports and notifications.
2. **Anti-overlap:** two active reservations cannot overlap on the
   same vehicle — a PostgreSQL exclusion constraint, not a
   check-then-insert race. Pending holds expire; the buffer
   between rentals is part of availability.
3. **Pricing snapshot:** totals are computed server-side from the
   vehicle row (trigger + API recomputation); an invented client
   price is overwritten and later price changes do not rewrite
   existing reservations.
4. **Payment balance:** money is received at the agency and
   recorded by hand; balance = total − received, in cents, row
   locked while recording, overpayment refused (409), payments
   only on confirmed / in-progress / completed reservations. No
   refunds: there is no cancellation-fee policy yet, and inventing
   one silently would be worse than saying so.

Status changes and agency-management actions are audit-logged.

## Tests

```powershell
npm test           # frontend unit tests + API tests
npm run test:unit  # Vitest only
npm run test:api   # Express API against in-memory PostgreSQL
npm run build      # typecheck + production build
```

**125 frontend unit tests + 116 API tests, all green**
(`TZ=Africa/Casablanca`): FR/EN dictionary parity, hero search URL,
theme resolution, form validation, Casablanca calendar bucketing,
payment/inspection money logic, error-boundary strings, photo
rules, maintenance due thresholds, document/client helpers; and the
real Express app against real PostgreSQL for isolation,
anti-overlap, pricing, the permission matrix, reports verified
against the tables, the photo gallery (upload, primary, reorder,
delete fallback), maintenance history and due alerts, client files,
the printable document (super admin excluded), rate limiting
(French 429), the v1.1 migration rerun without data loss, and
OpenAPI endpoint coverage (44 paths). PGlite is not a
hosted database — the Neon/local run below is the real check.

## Run locally (Windows / PowerShell)

**1. Database:** a free Neon project (copy the connection string,
ends with `?sslmode=require`) or local PostgreSQL with an empty
database named `sayara`.

**2. Configure and initialise:**

```powershell
cd car-rental-saas-platform
npm install
cd backend
npm install
Copy-Item .env.example .env
# Edit backend/.env: DATABASE_URL=<your connection string>
#                    JWT_SECRET=<long random string, 32+ chars>
cd ..
npm run db:init
```

`db:init` creates the schema, applies the idempotent Phase 5 and
v1.1 migrations (photo gallery columns + seeded-photo backfill that
never overwrites an agency's own photo + `maintenance_records`
table; deletes nothing), re-applies the demo seed and prints
counts. Safe to re-run on an existing database — but run it **once**
when updating an existing database to v1.1, before or right after
deploying the new code (migration first is safest; see
`docs/DEPLOYMENT.md`).

**3. Start API and frontend (two terminals):**

```powershell
npm run dev:api   # http://localhost:4000, docs at /api/docs
npm run dev       # http://localhost:5173
```

Dev frontend calls `http://localhost:4000` by default
(`VITE_API_URL` in a root `.env` only if your API runs elsewhere).
Production builds call `/api/*` on the same origin — never set
`VITE_API_URL` on Vercel. Without the API you get the landing, the
labelled demo catalogue and a clear "API non démarrée" screen.

**4. Optional demo accounts** (client, Casablanca and Agadir
owners, super admin). Passwords come only from your terminal
environment — choose your own, never commit them; none are
published in this repo:

```powershell
$env:DEMO_CLIENT_PASSWORD="<choose your own>"
$env:DEMO_CASA_OWNER_PASSWORD="<choose your own>"
$env:DEMO_AGADIR_OWNER_PASSWORD="<choose your own>"
$env:DEMO_SUPER_ADMIN_PASSWORD="<choose your own>"
npm run demo:users -- --dry-run   # preview, creates nothing
npm run demo:users                # create / update the accounts
```

Demo e-mails default to fictional `@demo.example.com` addresses.

## Deployment (prepared, not done yet)

One Vercel project from the repo root: Vite build as static files
plus `api/index.js` (serverless function reusing the same Express
app for `/api/*`, rewrites + SPA fallback in `vercel.json`), Neon
PostgreSQL with the **pooled** connection string, fresh production
`JWT_SECRET`. Env vars: `DATABASE_URL` (pooled), `JWT_SECRET`
(fresh, ≠ local), `NODE_ENV=production`, `CLIENT_URL` (final
Vercel URL). No `PORT`, no `VITE_API_URL`. The seeded photos in
`public/cars/` ship as static files with the build — nothing to
configure. Before deploying v1.1 over an existing database, run
`npm run db:init` **once** against Neon (idempotent v1.1 migration,
deletes nothing; safest before the push). Guide and verification
checklist: `docs/DEPLOYMENT.md`. This section will carry the
verified live link once it exists.

## Honest limits — what v1.1.0 deliberately does not do

- **No online payment:** money is received at the agency and
  recorded by hand. A provider needs refund/cancellation-fee
  policies and legal/fiscal setup in Morocco — a business
  decision, not a snippet. The balance logic is ready for one.
- **No e-mail/SMS notifications:** notifications are derived
  in-app at read time (no table, nothing stale). Sending needs a
  provider, sender reputation and consent handling; faking
  "sent" would be dishonest.
- **No client document upload / private storage:** only vehicle
  document *expiry dates* exist. Licence/ID scans mean private
  storage, access control and data-protection duties — never data
  URIs in the database, which is acceptable for a car photo and not
  for an identity document. The super admin never sees client
  documents, including the printable reservation document (404).
- **No SaaS billing/subscriptions:** agencies are onboarded
  manually (request → approval). Charging needs plans, invoicing
  and the same payment decision; approval is the honest manual
  version.
- **Vehicle photos:** seeded cars show a credited Wikimedia Commons
  photo of the same model/generation (`docs/PHOTO-CREDITS.md`);
  agencies upload their own gallery (max 8, browser-resized,
  ≤600 KB stored each, HEIC refused) or paste an http/https photo
  URL. SVG silhouette when there is no photo. Uploads are stored as
  data URIs in PostgreSQL — no external storage provider in this
  scope; the caps contain the growth, and the honest production
  step is object storage + CDN with only URLs in the database
  (`docs/PHASE11.md`).
- **Printable document, not a legal PDF:** invoice/contract page
  with a print stylesheet (save as PDF from the browser). Prices
  are the booking snapshot; conditions are the agency's *current*
  settings and labelled as such; no VAT/TTC claim is invented.
- **Rate limiting is per instance:** login 10/15 min per IP+e-mail
  (+30/15 min per IP), register 5/hour per IP, booking 20/hour per
  client, French 429. Counters are in memory, so on serverless each
  instance counts separately and resets on cold start — a global
  limit needs a shared store.
- **No 2FA, no Maps/geolocation** (billed API key), **no loyalty
  programme** invented without a real business rule.
- **API errors stay in French** (UI around them is FR/EN); **no
  e-mail confirmation / password reset** — registration logs
  straight in, an assumed MVP choice.

## Security notes

`backend/.env` (`DATABASE_URL`, `JWT_SECRET`) is gitignored, never
commit or paste it; `.env.example` files hold placeholders only.
Passwords are bcrypt hashes; registration ignores any sent role;
the JWT carries only the user id and role/agency are reloaded from
the DB per request, so approval/suspension/demotion apply
immediately. Agencies are born `pending` and cannot self-approve.
Plates never appear in the public catalogue — only in the owning
agency's space and on the printable document sent to the two
parties of a reservation. Login/register/booking are rate-limited
with a French 429 (per-instance counters, see limits above). Demo passwords live
only in the terminal of whoever runs the script — rotate before
any public demo.

## Demo data defaults

Minimum driver age 21 (23 Marrakech), licence ≥ 2 years (3
Marrakech), free cancellation to 48h before pickup (72h
Marrakech), 250 km/day included (200–300 by agency), extra km
1.50–3 MAD, 120–180 min buffer, pending holds expire after 24h
(12h Marrakech). All names, plates and phone numbers are fictional.

## Project layout

```text
public/   logo.svg, favicon.svg, hero-night-*.webp (768/1280/1920),
          cars/*.webp (15 credited seeded-vehicle photos)
api/      index.js — Vercel serverless entry, same Express app
vercel.json  build, function and rewrite rules (SPA fallback)
src/      auth/ components/ i18n/ theme/ lib/ (+ unit tests) pages/
backend/  src/ (server, app, db, middleware, routes, openapi)
          db/ (schema.sql, seed.sql)  scripts/  tests/
docs/     BACKEND, DESIGN, DEPLOYMENT, PHOTO-CREDITS, PHASE1–5, PHASE7–11
```

## How it was built

Phase 1 database · 2 auth/roles · 3 catalogue · 4 reservations ·
5 fleet · 6 deployment preparation · redesign v0.8.0 (dark
identity + FR/EN, inspired by my Atlas Fleet prototype) · dark
mode v0.9.0 · 7 settings/branches v0.10.0 · 8 planning/reports/
notifications · 9 inspections/payments/team/categories/profiles ·
10 final design & quality pass (v1.0.0) · 11 real photos + upload
gallery, maintenance history, client files, printable document,
rate limiting (**v1.1.0**). Each phase has its
doc in `docs/`; remaining: one `db:init` against Neon, deployment,
then the portfolio card
with the verified live link.
