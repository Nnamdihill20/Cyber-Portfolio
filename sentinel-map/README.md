# Sentinel Map (scaffold)

A community transparency map of **public, fixed infrastructure** —
automatic license plate reader (ALPR) cameras and enforcement/government
facilities — plus **anonymous, area-based reports of enforcement activity**.

This project deliberately does **not** track, identify, or locate specific
individuals (on duty or off duty). See [`docs/LEGAL.md`](docs/LEGAL.md) for
why that line is drawn and kept.

## Layers

| Layer | What it is | How it's populated |
|---|---|---|
| **A — ALPR cameras** | Fixed/mobile license plate readers, multi-vendor (Flock, Motorola/Vigilant, Genetec, Rekor, Neology, ELSAG, Jenoptik, ...) | Bulk import from public datasets (DeFlock, EFF Atlas of Surveillance) + community submission |
| **B — Activity reports** | "Enforcement activity reported near X", decaying after a few hours, corroboration-weighted | Anonymous community submission only |
| **C — Facilities** | Police/sheriff stations, ICE field offices, detention facilities, immigration courts, CBP offices | Bulk import from public government directories (ICE locator, EOIR, TRAC, OSM) |

See [`docs/DATA_SOURCES.md`](docs/DATA_SOURCES.md) for exact sourcing per
layer, [`docs/MODERATION.md`](docs/MODERATION.md) for anti-abuse design,
[`docs/SECURITY.md`](docs/SECURITY.md) for the application security posture
(what's hardened, what's mitigated, and what's intentionally not built
given this app has no accounts or sessions), and
[`docs/SITE_POLISH.md`](docs/SITE_POLISH.md) for the pre-launch checklist
(privacy/terms pages, SEO basics, mobile responsiveness, and what was
deliberately left out - cookie consent and analytics - and why).

The map centers on the visitor's real location via browser geolocation
(falls back to a fixed default if denied/unavailable). The search radius
starts at whatever's visible on screen on first load, so the initial view
isn't an arbitrary fixed number - after that it's entirely controlled by
the sidebar slider. Panning or zooming only recenters the query; it never
changes the radius you've set.

A **satellite/street toggle** (bottom-right on the map) switches basemaps
without losing any of the plotted pins. Zero counts for cameras/facilities
in your area almost always means no data has been imported there yet (see
`docs/DATA_SOURCES.md`), not a bug — the sample CSVs are placeholders, not
real coverage. For ALPR cameras specifically, prefer
`npm run seed:cameras:osm <minLat> <minLon> <maxLat> <maxLon>` in
`packages/api` over the sample CSV - it pulls real, current camera data
straight from OpenStreetMap (DeFlock's own data source) for any area, live.
Both OSM seed scripts (`seed:police`, `seed:cameras:osm`) default to the
public `overpass-api.de` instance, which permanently bans some IPs/networks
outright (no retry fixes that) - if you see "You are permanently banned"
instead of real data, set `OVERPASS_URL` to a different public mirror, e.g.
`OVERPASS_URL=https://overpass.kumi.systems/api/interpreter npm run seed:police -- 41.6 -87.9 42.1 -87.5`
(PowerShell: `$env:OVERPASS_URL="..."` on its own line first). If every public
mirror you try is down, rate-limited, or blocked from your network at once,
run the same query at [overpass-turbo.eu](https://overpass-turbo.eu) in a
regular browser instead, export the result as "raw OSM data" (not GeoJSON -
that's the Overpass JSON format these scripts already parse), and import
that file directly with no network call at all:
`npm run seed:police -- --file path/to/export.json` (same flag for
`seed:cameras:osm`).

To seed all 50 states instead of one bounding box, use
`npm run seed:police:nationwide` / `npm run seed:cameras:nationwide` in
`packages/api` - one Overpass query per state with a pause between each
(see `seed/import-nationwide.ts` for the full usage, including `--only
IL,WI` to retry just a few states and `--delay-ms` to change the pause).
This can take 15-30+ minutes; it prints progress per state and a summary
of any that failed at the end, with the exact command to retry just those.

Alongside the map: a **know-your-rights** panel (state + language selector)
and a **legal aid directory** (nearest-first, plus statewide/national
hotlines), both reachable from the sidebar. Activity reports can also be
**flagged as inaccurate** from their map popup — a report hit repeatedly
is hidden pending review rather than deleted outright, and a moderator can
review every flagged report (not just hidden ones) at **`/admin`** — see
below for how to create an admin login.

## Structure

```
sentinel-map/
├── packages/
│   ├── api/     Express + TypeScript + Prisma backend
│   └── web/     Vite + React + MapLibre GL frontend
├── docs/
└── docker-compose.yml   Postgres (PostGIS-ready) for local dev
```

## Quickstart (local dev)

```bash
# 1. Database
cd sentinel-map
docker compose up -d

# 2. API
cd packages/api
cp .env.example .env
npm install
npx prisma migrate dev --name init
npm run seed:legal-aid:sample    # loads the sample/placeholder legal aid CSV
npm run seed:kyr                 # loads the general know-your-rights content
npm run create-admin -- --username you --password 'a real passphrase, 12+ chars'

# Real camera/facility data for the area you want to see on the map - pick a
# bounding box (minLat minLon maxLat maxLon). Example below is Chicago; see
# docs/DATA_SOURCES.md for sourcing details. Skipping this step is why a
# fresh clone shows an empty map: seed:facilities:sample only loads
# placeholder rows (literally lat/lon 0,0 - see the warning in that file),
# never real coverage, and cameras have no sample data at all.
npm run seed:police -- 41.6 -87.9 42.1 -87.5        # facilities: police/sheriff from OSM
npm run seed:cameras:osm -- 41.6 -87.9 42.1 -87.5   # ALPR cameras from OSM (DeFlock's own source)

npm run dev                       # http://localhost:4000

# 3. Web
cd ../web
npm install
npm run dev                       # http://localhost:5173, moderation dashboard at /admin
```

## Status

Built: the three map layers, layer-toggle UI, community submission for
cameras and reports, corroboration merging, per-reporter rate limiting,
community flagging on reports, a know-your-rights panel (with an English/
Spanish federal-level entry seeded), a legal-aid directory, and a
login-gated `/admin` dashboard for reviewing and restoring/purging flagged
reports.

Also built: a privacy policy and terms page (`/privacy`, `/terms`), basic
SEO/meta tags, a favicon, robots.txt/sitemap.xml, a custom 404, and a
mobile-responsive layout - see `docs/SITE_POLISH.md`.

Not yet built: offline bundles, full multi-language coverage beyond the
know-your-rights panel, per-action audit logging for admin actions (see
`docs/MODERATION.md`), and analytics (deliberately - see
`docs/SITE_POLISH.md` on why that one isn't a "not yet").

**Nothing in `seed/data/*.sample.csv` is real data.** Those files are
placeholders showing the expected column shape — replace them with actual
exports from the sources listed in `docs/DATA_SOURCES.md` before relying on
this for anything.
