# Sayara — design

Sayara (سيارة) keeps its name, its hand-drawn S-road logo and its
backend. The visual language changed in December 2026 at Adnane's
request: he preferred the premium dark look of his Atlas Fleet
(Lovable) prototype, so Sayara borrowed that direction — deep navy,
a night hero, FR/EN, a search card, a dark dashboard sidebar —
without copying its assets, and without its empty catalogue: every
screen here is wired to the real Express API and seeded data.

## Borrowed vs kept

**Borrowed from Atlas Fleet (direction, not assets):**

- Deep navy night identity with a full-bleed hero photograph.
- FR/EN language toggle in the header.
- A search card overlapping the hero bottom.
- A categories row and a dark agency-admin sidebar shell.
- Big, confident sans-serif headlines.

**Kept from Sayara:**

- The name, the S-road logo mark and the amber departure dot.
- The Casablanca–Marrakech–Agadir route map (recolored navy).
- Hand-drawn vehicle silhouettes as the no-photo fallback (seeded
  vehicles now carry real credited photos, see below).
- Honest copy: the three demo agencies are labelled as demo, prices
  and deposits are shown before booking, no invented statistics,
  testimonials or user counts anywhere.
- Everything functional: catalogue, reservations, fleet, tests.
  Unlike the prototype, the search card actually searches.

The hero image is generated for this project (premium dark sedan at
night by Moroccan ramparts and palms, navy/amber, no text, logos or
people) and stored locally in `public/` at three sizes
(768/1280/1920 px WebP). No stock photo, no hotlink, no Lovable
asset.

## Palette

| Token | Hex | Use |
|---|---|---|
| `navy` | `#07182E` | header, hero, footer, sidebar (both themes) |
| `navy-2` | `#0B2440` | cards on navy, route-map panel |
| `navy-3` | `#12325A` | chips/hover on navy |
| `blue` | `#2563EB` | primary buttons, focus ring |
| `blue-hover` | `#1D5FD1` | primary-button hover (fixed, both themes) |
| `blue-ink` | `#1D5FD1` | links and prices on content surfaces |
| `blue-pale` | `#DBEAFE` | selection, step numerals, glass |
| `amber` | `#E8A33D` | accent on navy, departure dot, top rules |
| `amber-ink` | `#9A6206` | amber text on white |
| `amber-pale` | `#FBEED3` | soft amber fills |
| `cloud` | `#F5F7FA` | page background |
| `mist` | `#E8EEF6` | photo/silhouette panels, chips |
| `surface` | `#FFFFFF` | cards |
| `heading` | `#07182E` | headings on content surfaces |
| `ink` | `#0C1E33` | body text |
| `muted` | `#4C6076` | secondary text on light |
| `cloud-muted` | `#C7D6E8` | secondary text on navy |
| `line` | `#DCE4EE` | hairlines on light |
| `line-dark` | `#1E3A5C` | hairlines on navy |

Amber echoes Moroccan night lights (the hero's rampart lamps) and
the original Sayara sand accent; it is an accent, never a body-text
colour on white (that is `amber-ink`).

### Contrast (WCAG ratios, computed)

- White on navy: 17.8:1 · cloud-muted on navy: 12.1:1
- Amber on navy: 8.3:1 · navy on amber: 8.3:1
- White on blue (buttons): 5.2:1 · white on blue-ink: 5.8:1
- Ink on cloud: 15.7:1 · muted on cloud: 6.0:1 · muted on white: 6.5:1
- Blue-ink on white: 5.8:1 · amber-ink on white: 5.1:1
- White on navy-2: 15.7:1

All text pairs pass AA. Hero copy sits over a navy scrim (darkest on
the left, where the text is) so it stays AA over the photograph.

## Dark mode (v0.9.0)

Dark is the **default** theme — Adnane asked for it because the white
surfaces hurt his eyes, and the identity is already a night palette.
The sun/moon toggle (one per screen: public header, dashboard
account block, protected-route shell; auth pages reuse the public
header) switches to light, and the choice persists in
`localStorage` (`sayara-theme`). An inline script in `index.html`
sets `data-theme` on `<html>` before first paint, so there is no
flash of the wrong theme; `color-scheme` follows so native date
pickers, selects and scrollbars darken too. Theme logic is a pure
function in `src/lib/theme.ts` (unit-tested), state in
`src/theme/ThemeContext.tsx`.

Implementation is token-based, not a filter: components use semantic
tokens (`cloud`, `surface`, `mist`, `heading`, `ink`, `muted`,
`line`, `blue-ink`, `amber-ink`, danger/success/warning), and
`[data-theme="dark"]` in `src/index.css` redefines them. Brand
tokens (`navy`, `blue`, `amber`, `cloud-muted`, `line-dark`) never
change, so header, hero, footer and sidebar stay navy in both
themes. Two traps this avoids: headings use `heading`, not `navy`
(a surface colour), and button hover uses fixed `blue-hover`, not
`blue-ink` (which lightens for links and would fail under white
button text). The white `btnOnDark` button stays white with navy
text in both themes. Inputs sit on `cloud` so they read as inset
wells inside cards in both themes. Shadows collapse to one soft
black shadow in dark; hairlines do the separating.

Dark palette (deep navy, never pure black):

| Token | Dark hex | Role |
|---|---|---|
| `cloud` | `#050F1D` | page, one step darker than the sidebar |
| `surface` | `#0B2440` | cards |
| `mist` | `#102C4C` | photo/silhouette panels, chips, sections |
| `heading` | `#F5F7FA` | headings |
| `ink` | `#E8EFF8` | body text |
| `muted` | `#A9BED4` | secondary text |
| `line` | `#2C5282` | hairlines |
| `blue-ink` | `#7DB0FF` | links and prices |
| `amber-ink` | `#F0B45C` | amber text (eyebrows, hold notices) |
| `danger` / `danger-bg` | `#F3A49D` / `#3D1A20` | errors |
| `success` / `success-bg` | `#8FD6A4` / `#143626` | success |
| `warning-bg` | `#3D2C10` | warnings (text is `ink`) |

Dark contrast (WCAG ratios, computed): ink on cloud 16.6:1, on
surface 13.5:1, on mist 12.2:1 · heading on cloud 17.9:1, on
surface 14.6:1 · muted on cloud 10.1:1, on surface 8.2:1, on mist
7.4:1 · amber-ink on surface 8.5:1 · blue-ink on cloud 8.7:1, on
surface 7.1:1, on mist 6.4:1 · white on blue 5.2:1, on blue-hover
5.8:1 · danger on danger-bg 7.8:1 · success on success-bg 7.8:1 ·
ink on warning-bg 11.6:1. All text pairs pass AA.

The switch animates colours for 250ms via a `.theme-transition`
class the provider adds only during the toggle (no animation on
first load); `prefers-reduced-motion` disables it.

## Typography

Inter Variable only, bundled locally via Fontsource (no network
font request): extrabold tight-tracked headlines, regular body,
uppercase micro-labels with wide tracking for eyebrows. The earlier
Fraunces serif was dropped with the redesign — the Atlas-inspired
direction is a confident sans throughout, and one family keeps the
bundle smaller. `font-display` and `font-sans` both resolve to Inter.

## Logo

Unchanged mark: one thick stroke folding into an "S" road, amber
dot at the departure point. The road takes `currentColor` (white on
navy, heading colour on content surfaces); the wordmark is Inter
extrabold. The favicon
is the white mark on a navy rounded square with the amber dot —
legible at 16px because the stroke is thick and there is no text.

## Layout rules

- Public pages: dark navy header (logo, nav, theme + FR/EN toggles,
  account), content in the active theme (dark by default), dark
  footer. Catalogue and vehicle detail open
  with a dark band; the filter card overlaps it.
- Hero search card overlaps the hero bottom and navigates to
  `/vehicules?depart=…&retour=…&ville=…` (existing catalogue params).
  Defaults: tomorrow, +3 days. Invalid dates show inline errors in
  the current language and do not navigate.
- Dashboards (client / agency / super-admin): dark navy sidebar on
  desktop with anchor links to sections that exist on the page —
  no dead menu entries. Since Phase 10 the agency sidebar groups
  its sections under three headings — Pilotage (overview,
  notifications, alerts, planning, reports), Activité (fleet,
  categories, reservations, and since v1.1 client files), Mon
  agence (branches, team for the owner only, settings, profile) —
  thirteen sections for the owner, and the nav scrolls on its own
  so the account block (theme + FR/EN toggles, logout) is always
  visible. Client and admin spaces keep a flat list (few sections).
  On mobile a top bar carries the menu button on the right and the
  panel opens from that same right side, groups included.
- Cards use the `surface` token, rounded-2xl, hairline border,
  soft shadow;
  hover lifts catalogue/category cards slightly. Stat cards carry
  an amber top rule.
- Motion is one subtle hero entrance (`rise-in`), disabled under
  `prefers-reduced-motion`, which also removes smooth scrolling.
- Focus is a 2px blue ring with offset everywhere. Touch targets
  are at least 44px (Phase 10 raised the last 36–40px exceptions:
  the FR/EN toggle buttons and the header account buttons; footer
  and mobile-menu links are full-height rows). The 360px header —
  logo, theme toggle, FR/EN toggle, menu button — fits on one line
  (compact logo below the `sm` breakpoint, tight gaps). Layouts
  are checked at 360px: no horizontal scroll, grids collapse to
  one/two columns.
- One control per screen: exactly one theme toggle and one FR/EN
  toggle visible at a time (public header, dashboard account
  block, protected-route shell, or the standalone API-unavailable
  screen). Auth pages reuse the public header and carry no second
  logo or toggle. Responsive desktop/mobile variants are
  alternatives, never both visible.
- Hero focal point: the car sits bottom-right in the photograph,
  so the hero and auth images use `object-position: 72% 82%` /
  `72% 80%` (Phase 10) instead of centre, which cropped the car.
- Category cards use five distinct hand-drawn silhouettes
  (citadine, berline, SUV, utilitaire, and since Phase 10 a low
  prestige coupé instead of reusing the berline). The route-map
  car sits level beside the road; its old 24° tilt read as a
  mistake and was removed rather than "fixed" into a fake tangent.
- Failure screens are designed, not blank: a 404 with a large
  numeral and home/catalogue links, and an error boundary
  (FR/EN message + reload) wrapping the app.

## Vehicle photos, gallery and print (v1.1)

Seeded vehicles carry a real photograph of the same model and
generation (Wikimedia Commons, credited in `docs/PHOTO-CREDITS.md`,
linked from the footer and the vehicle page). The files are local
(`public/cars/*.webp`, about 1200×750, 87–190 KB), cropped to the
16/10 frame the cards already used, so the catalogue keeps one
calm rhythm: photo panel on `mist`, no layout shift, silhouette
only when a vehicle truly has no photo. The detail page says the
seeded photo illustrates the model, not the exact (fictional) car.

Agencies upload their own gallery from the fleet manager (max 8,
browser canvas resize to 1600px, JPEG/PNG/WebP; HEIC refused with a
plain message). The gallery editor shows thumbnails with the
primary marked, reorder controls and named delete confirmation;
the catalogue always shows the primary only, the detail page shows
the gallery with selectable thumbnails. Uploaded photos are stored
as capped data URIs (≤600 KB each) — a documented storage tradeoff,
not a design choice (see `docs/PHASE11.md`).

The printable invoice/contract (`/reservations/:id/document`) is
the one screen designed for paper: a plain document card on screen,
and a print stylesheet that forces black on white whatever the
screen theme, hides header/footer/sidebar and screen-only toolbars
(`.no-print`), drops the card shadow/radius and sets 16mm page
margins. It states honestly that rental conditions are the
agency's current settings and invents no VAT/TTC line.

## FR/EN

French is the default. The header/sidebar toggle switches the whole
interface, persists in `localStorage` (`sayara-lang`), and updates
`<html lang>`. The dictionary lives in `src/lib/i18n.ts` (French is
the source of truth, English mirrors it; key parity, non-empty
values and matching `{placeholders}` are unit-tested). Dates and
numbers use `fr-FR` / `en-GB` formatting. Category names come from
the database in French; known seed categories are translated,
agency-created ones are shown as-is.

One honest limit: **API error messages stay in French** — they come
from the Express API, which is not translated. The UI labels,
validation messages and screens around them are translated.

## Anti-generic rules

- No gradients except the hero photo scrim (contrast, not decoration).
- No glassmorphism, no glow, no icon pack, no emoji in the UI.
- No invented numbers: no "10 000 clients", no ratings, no fake
  testimonials. The only figures shown come from the API or the seed.
- Demo data is always labelled demo; the API-down catalogue preview
  says so in both languages. Seeded vehicle photos are real,
  credited model photos — never presented as the agency's exact car.
