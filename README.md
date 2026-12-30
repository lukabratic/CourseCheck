# CourseCheck

**Running Race Finder, Pre-Race Scouting Report & Amateur PR Hub** built with Next.js 15, TypeScript, Tailwind CSS, MapLibre GL, and PostgreSQL + PostGIS (Drizzle ORM).

## Quick Start (Zero-Config Demo Mode)

Works immediately out of the box with 12 curated flagship US Half & Full Marathons, Letterboxd-style half-star ratings, rating histograms, curated/custom race lists, interactive MapLibre maps, GPX elevation analysis, structured reviews, and PR Passport / Race Diary tracking:

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Full Production Setup (PostgreSQL + PostGIS + RunSignup API)

1. Copy `.env.example` to `.env.local` and set `DATABASE_URL` plus your RunSignup API & Affiliate credentials:
   ```bash
   cp .env.example .env.local
   ```
2. Start local PostgreSQL + PostGIS:
   ```bash
   docker compose up -d
   ```
3. Push the Drizzle schema and seed the flagship Top 100 base:
   ```bash
   npm run db:push
   npm run db:seed
   ```
4. Sync live US races from RunSignup's Public API (automatically injects your `aflt_token` affiliate links):
   ```bash
   npm run sync:runsignup -- --state=MI --pages=2
   ```

## Scripts

- `npm run dev` — Start local dev server (`/` Finder, `/pr-finder` Matcher, `/lists` Lists, `/gpx-lab` GPX Lab, `/passport` PR Passport, `/submit-race` Wiki, `/admin` Ops Console)
- `npm run db:repair-geo` — Re-geocode RunSignup races (50-state strict) and backfill 5-year Open-Meteo weather
- `npm run typecheck` — TypeScript strict check
- `npm test` — Run unit tests for GPX elevation analyzer, PR Score formula, RunSignup normalizer, and weather classifier
- `npm run build` — Production build

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full system design, data model, and phased roadmap.
