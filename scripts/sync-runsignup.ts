import { loadLocalEnv } from "./load-env";
import { fetchRunSignupRaces, type NormalizedRunSignupRace } from "../src/lib/pipelines/runsignup";
import { fetchHistoricalRaceWeather } from "../src/lib/pipelines/weather";
import { computePrScore } from "../src/lib/pipelines/gpx";
import { getDb, closeDb } from "../src/db";
import {
  raceSeries,
  raceEditions,
  raceEvents,
  raceWeatherProfiles,
} from "../src/db/schema";

loadLocalEnv();

const geocodeCache = new Map<string, { lat: number; lng: number }>();

/**
 * Free, no-API-key geocoding via Open-Meteo Geocoding API so synced RunSignup races
 * land at their accurate real city coordinates on the MapLibre map.
 */
async function geocodeUsCity(city: string, state: string): Promise<{ lat: number; lng: number }> {
  const key = `${city.toLowerCase().trim()},${state.toUpperCase().trim()}`;
  const cached = geocodeCache.get(key);
  if (cached) return cached;

  try {
    const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
    url.searchParams.set("name", city);
    url.searchParams.set("count", "8");
    url.searchParams.set("language", "en");
    url.searchParams.set("format", "json");
    url.searchParams.set("countryCode", "US");

    const res = await fetch(url.toString());
    if (res.ok) {
      const data = (await res.json()) as {
        results?: Array<{
          latitude: number;
          longitude: number;
          admin1?: string;
          admin1_code?: string;
        }>;
      };

      const match =
        data.results?.find(
          (r) =>
            r.admin1_code?.toUpperCase() === state.toUpperCase() ||
            r.admin1?.toLowerCase().startsWith(state.toLowerCase())
        ) ?? data.results?.[0];

      if (match) {
        const coords = { lat: match.latitude, lng: match.longitude };
        geocodeCache.set(key, coords);
        return coords;
      }
    }
  } catch {
    // fallback below
  }

  return { lat: 39.8283, lng: -98.5795 };
}

/**
 * CLI ingestion worker for RunSignup's Public Races API + Open-Meteo Geocoding & Weather.
 *
 * Usage examples:
 *   npm run sync:runsignup -- --states=MI,IL --pages=1 --with-weather
 *   npm run sync:runsignup -- --state=TX --pages=2 --limit=25
 */
async function main() {
  const args = process.argv.slice(2);
  const singleState = args.find((a) => a.startsWith("--state="))?.split("=")[1];
  const multiStates = args.find((a) => a.startsWith("--states="))?.split("=")[1];
  const statesList = multiStates
    ? multiStates.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean)
    : singleState
    ? [singleState.trim().toUpperCase()]
    : [undefined];

  const pagesArg = Number.parseInt(
    args.find((a) => a.startsWith("--pages="))?.split("=")[1] ?? "1",
    10
  );
  const limitArg = Number.parseInt(
    args.find((a) => a.startsWith("--limit="))?.split("=")[1] ?? "40",
    10
  );
  const withWeather = args.includes("--with-weather");

  const today = new Date().toISOString().slice(0, 10);
  const affiliateToken = process.env.RUNSIGNUP_AFFILIATE_TOKEN;
  const apiKey = process.env.RUNSIGNUP_API_KEY;
  const apiSecret = process.env.RUNSIGNUP_API_SECRET;

  console.log(
    `[CourseCheck] Syncing RunSignup Half & Full Marathons (auth=${
      apiKey && apiSecret ? "API_KEY" : "PUBLIC"
    }, states=${statesList.join(",")}, pages=${pagesArg}, limit=${limitArg}, withWeather=${withWeather})...`
  );

  const allNormalized: NormalizedRunSignupRace[] = [];
  for (const st of statesList) {
    for (let page = 1; page <= pagesArg; page++) {
      const batch = await fetchRunSignupRaces({
        apiKey,
        apiSecret,
        affiliateToken,
        state: st,
        startDate: today,
        page,
        resultsPerPage: 100,
        onlyHalfAndFull: true,
      });
      allNormalized.push(...batch);
      console.log(`  [${st ?? "ALL"}] Page ${page}: found ${batch.length} Half/Full listings`);
    }
  }

  const trimmed = allNormalized.slice(0, limitArg);
  const db = getDb();

  if (!db) {
    console.log(
      `\n[Dry Run] DATABASE_URL is not configured in .env. Previewing ${Math.min(
        5,
        trimmed.length
      )} of ${trimmed.length} real RunSignup races:`
    );
    for (const r of trimmed.slice(0, 5)) {
      const coords = await geocodeUsCity(r.city, r.state);
      console.log(
        `  - ${r.name} (${r.city}, ${r.state}) · ${r.raceDate} · [${coords.lat.toFixed(
          3
        )}, ${coords.lng.toFixed(3)}] · ${r.events
          .filter((e) => e.distanceCategory === "marathon" || e.distanceCategory === "half_marathon")
          .map((e) => e.name)
          .join(", ")}`
      );
    }
    return;
  }

  let upserted = 0;
  for (const race of trimmed) {
    const coords = await geocodeUsCity(race.city, race.state);
    const weather = withWeather
      ? await fetchHistoricalRaceWeather({
          latitude: coords.lat,
          longitude: coords.lng,
          raceDate: race.raceDate,
          yearsBack: 5,
        }).catch(() => null)
      : null;

    const primaryEv =
      race.events.find((e) => e.distanceCategory === "marathon") ??
      race.events.find((e) => e.distanceCategory === "half_marathon") ??
      race.events[0];

    const estimatedPrScore = computePrScore({
      distanceMiles: primaryEv?.distanceMiles || 13.1,
      totalGainFt: primaryEv?.distanceCategory === "marathon" ? 450 : 225,
      netChangeFt: 0,
      avgStartTempF: weather?.avgStartTempF ?? 50,
      avgHumidityPct: weather?.avgHumidityPct ?? 65,
      isUsatfCertified: false,
    });

    const summaryText =
      race.descriptionExcerpt ||
      `Official RunSignup listing in ${race.city}, ${race.state}. Help the community by uploading a GPX track or logging parking & aid-station notes.`;
    const taglineText =
      race.descriptionExcerpt
        ? race.descriptionExcerpt.slice(0, 145) + (race.descriptionExcerpt.length > 145 ? "…" : "")
        : `${race.city}, ${race.state} race synced live from RunSignup — upload your GPX to unlock full elevation intelligence.`;

    const seriesId = `rsu-series-${race.slug}`;
    await db
      .insert(raceSeries)
      .values({
        id: seriesId,
        slug: race.slug,
        name: race.name,
        city: race.city,
        state: race.state,
        country: race.country,
        latitude: coords.lat,
        longitude: coords.lng,
        externalSource: "runsignup",
        externalSeriesKey: race.externalSeriesKey,
        websiteUrl: race.registrationUrl,
        heroTagline: taglineText,
        courseSummary: summaryText,
        parkingNotes: "No community parking notes yet — click 'Suggest Wiki Edit' if you've run this race!",
        prScore: estimatedPrScore,
      })
      .onConflictDoUpdate({
        target: raceSeries.slug,
        set: {
          name: race.name,
          latitude: coords.lat,
          longitude: coords.lng,
          heroTagline: taglineText,
          courseSummary: summaryText,
          prScore: estimatedPrScore,
          updatedAt: new Date(),
        },
      });

    const editionId = `rsu-ed-${race.runsignupRaceId}-${race.year}`;
    await db
      .insert(raceEditions)
      .values({
        id: editionId,
        seriesId,
        year: race.year,
        raceDate: race.raceDate,
        registrationUrl: race.registrationUrl,
        affiliateUrl: race.affiliateUrl,
        priceMinUsd: race.priceMinUsd,
        priceMaxUsd: race.priceMaxUsd,
        runsignupRaceId: race.runsignupRaceId,
        status: "open",
        lastSyncedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [raceEditions.seriesId, raceEditions.year],
        set: {
          raceDate: race.raceDate,
          affiliateUrl: race.affiliateUrl,
          priceMinUsd: race.priceMinUsd,
          priceMaxUsd: race.priceMaxUsd,
          lastSyncedAt: new Date(),
        },
      });

    for (let idx = 0; idx < race.events.length; idx++) {
      const ev = race.events[idx];
      if (ev.distanceCategory !== "marathon" && ev.distanceCategory !== "half_marathon") continue;
      await db
        .insert(raceEvents)
        .values({
          id: `rsu-ev-${race.runsignupRaceId}-${idx}`,
          editionId,
          seriesId,
          name: ev.name,
          distanceCategory: ev.distanceCategory,
          distanceMiles: ev.distanceMiles,
          startTimeLocal: ev.startTimeLocal ?? "07:30",
          cutoffMinutes: ev.distanceCategory === "marathon" ? 390 : 240,
          prScore: estimatedPrScore,
        })
        .onConflictDoNothing();
    }

    if (weather) {
      await db
        .insert(raceWeatherProfiles)
        .values({
          seriesId,
          sampleYears: weather.sampleYears,
          avgStartTempF: weather.avgStartTempF,
          avgFinishTempF: weather.avgFinishTempF,
          avgHumidityPct: weather.avgHumidityPct,
          precipChancePct: weather.precipChancePct,
          avgWindMph: weather.avgWindMph,
          heatRisk: weather.heatRisk,
        })
        .onConflictDoUpdate({
          target: raceWeatherProfiles.seriesId,
          set: {
            avgStartTempF: weather.avgStartTempF,
            avgFinishTempF: weather.avgFinishTempF,
            avgHumidityPct: weather.avgHumidityPct,
            precipChancePct: weather.precipChancePct,
            avgWindMph: weather.avgWindMph,
            heatRisk: weather.heatRisk,
            fetchedAt: new Date(),
          },
        });
    }

    upserted++;
  }

  console.log(`[CourseCheck] Upserted ${upserted} real RunSignup races into PostgreSQL.`);
  await closeDb();
}

main().catch((err) => {
  console.error("[CourseCheck] Sync failed:", err);
  process.exit(1);
});
