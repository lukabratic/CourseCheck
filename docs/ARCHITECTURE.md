# CourseCheck — Product & Technical Architecture

CourseCheck is a **Running Race Finder, Pre-Race Scouting Report, and Amateur PR/Review Hub** designed to beat both the data-maintenance trap and the review cold-start problem.

---

## 1. Core Architectural Pillars

### A. Canonical Series vs. Annual Editions
Most race directories lose historical reviews and course maps when a race creates a new registration ID each year. CourseCheck separates:

```
race_series (canonical entity: slug, location, reviews, course GPX, historical weather)
  ├── race_editions (2025, 2026, 2027 dates, registration URL, affiliate URL, RunSignup race_id)
  │     └── race_events (Full Marathon, Half Marathon, 10K, 5K: elevation, cutoff, PR score)
  ├── race_courses (curated or crowdsourced GPX route GeoJSON + mile-by-mile elevation profile)
  ├── race_weather_profiles (5–10 year historical race-day start/finish temp, humidity, rain %)
  ├── reviews (half-star 0.5–5.0 ratings, Heart/Like, Re-run flag, + 5-dimension logistics)
  ├── user_race_states (Letterboxd-style per-runner Ran / Liked / Bucket List / Half-Star / Top 4 Favs)
  ├── race_lists + race_list_items (ranked or unranked curated community lists with progress %)
  └── race_edit_suggestions (wiki-style community edits & new race submissions)
```

### B. 3-Layer Data Acquisition & Maintenance
1. **RunSignup Public API + Affiliate Monetization (`src/lib/pipelines/runsignup.ts`)**
   - Pulls active US races via `GET https://api.runsignup.com/rest/races?format=json`.
   - Automatically appends `aflt_token` to registration URLs (RunSignup pays 15% of processing fees on conversions).
   - Deduplicates recurring races onto `race_series` using normalized name + city + state keys while updating annual `race_editions`.
2. **Curated Flagship Top 100 Half & Full Marathons (`src/data/seed-races.ts`)**
   - Covers major races not hosted on RunSignup (Chicago, Boston, NYC, CIM, Big Sur, Grandma's, etc.) with rich course GPX, logistics notes, and historical weather.
3. **Crowdsourced GPX Flywheel + Wiki Edits (`src/lib/pipelines/gpx.ts`)**
   - Runners upload `.gpx` exports from Garmin/Strava/Apple Watch when logging a race or review.
   - The analyzer strips private timestamps/HR data, smooths GPS altitude noise, extracts GeoJSON + mile-by-mile elevation splits, measures "Watch Tax" (actual GPS distance vs. advertised), and computes the **CourseCheck PR Score (0–100)**.
   - Community members can submit missing races or suggest corrections (parking, shuttles, cutoffs, course changes) into `race_edit_suggestions`.

### C. Zero-Review Value (Solving Cold Start)
Even with zero user reviews, every race page delivers immediate scouting utility:
- **Interactive Course Map & Elevation Profile** (MapLibre GL JS + synchronized SVG profile chart)
- **Historical Race-Day Weather** via Open-Meteo Archive API (`src/lib/pipelines/weather.ts`)
- **CourseCheck PR Score (0–100)** combining net elevation change, climb per mile, historical start temperature/humidity, and USATF/BQ certification.

---

## 2. Stack & Key Decisions

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| Framework | Next.js 15 (App Router, TypeScript) | SSR/ISR for SEO on long-tail race queries (*"flat fall half marathon midwest"*) |
| Styling | Tailwind CSS v4 | Fast editorial UI with high-contrast data density |
| Database | PostgreSQL 16 + PostGIS + Drizzle ORM | Native geographic radius & bounding-box queries, type-safe SQL migrations |
| Maps | MapLibre GL JS | Open-source vector/raster maps without Mapbox per-load billing risk |
| Data Fallback | Dual-mode repository (`src/lib/races-repository.ts`) | Uses PostgreSQL when `DATABASE_URL` is configured; seamlessly serves curated seed data locally with zero setup |

---

## 3. CourseCheck PR Score Formula (0–100)

Implemented in `src/lib/pipelines/gpx.ts` and shared across ingestion and live GPX analysis:
- **Base:** 78 points
- **Elevation Gain Penalty:** Up to `-32` pts scaled by feet of climb per mile (`gainPerMile`)
- **Net Elevation Adjustment:** Downhill bonus up to `+12` pts (capped so extreme quads-shredding descents plateau); uphill net penalty up to `-15` pts
- **Historical Race-Day Weather:** Optimal start temp `42°F–54°F` earns `+8` pts; warm/humid starts (`>62°F` or high dew point) incur penalties up to `-16` pts
- **Certification Bonus:** `+4` pts for USATF-certified / BQ-eligible courses

---

## 4. Roadmap

- **Phase 1 & Phase 2 (Implemented):** Canonical `Series → Editions → Events` schema + PostGIS setup, live Drizzle PostgreSQL repository with zero-config seed fallback, authenticated RunSignup API sync (legacy + API Caller Registration + v2 headers) with charity/virtual noise filtering, Open-Meteo geocoding & 5-year historical weather enrichment, GPX privacy-scrubbing analyzer & crowdsourced GPX attach-to-race persistence (`POST /api/races/[slug]/gpx`), Letterboxd-style half-star ratings, histograms, Ran/Like/Bucket List/Four Favorites/Diary persistence (`/api/me/state`, `/api/me/diary`), Postgres-backed Curated & Custom Community Lists (`/api/lists`), Public Runner Profiles (`/runners/[handle]`), Signed HTTP-only session Auth (`/api/auth/*`), Strava OAuth2 & 1-click race activity auto-matcher (`/api/strava/*`), Smart PR Race Matcher (`/pr-finder`), Metro Hub + Radius search, and Community Wiki Race Submission (`/submit-race`).
- **Phase 3 (Admin & Director Ops Implemented):** Operations console (`/admin`) with live PostgreSQL stats, Wiki Edit moderation queue (auto-applies approved edits to `race_series`), Race Director Claim portal (`race_director_claims` + Verified Director badge on `/races/[slug]`), browser-triggered RunSignup state sync, and crowdsourced GPX upload audit. Next: production deployment (Vercel + managed PostGIS), scheduled nightly RunSignup cron sync, and multi-runner GPX median consensus aggregation.
