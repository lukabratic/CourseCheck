import { loadLocalEnv } from "./load-env";
import { geocodeUsCity, US_STATE_NAMES } from "../src/lib/geo";
import {
  fetchRunSignupRaces,
  stripHtmlToExcerpt,
  type NormalizedRunSignupRace,
} from "../src/lib/pipelines/runsignup";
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

/**
 * CLI ingestion worker for RunSignup's Public Races API + 50-state Geocoding & Weather.
 *
 * Usage examples:
 *   npm run sync:runsignup -- --states=NC,GA,VA --per-state=12 --with-weather
 *   npm run sync:all-states                  (all 50 states + DC, 6 clean Half/Full races/state)
 *   npm run sync:runsignup -- --all-states --per-state=8 --with-weather
 */
async function main() {
  const args = process.argv.slice(2);
  const allStatesFlag = args.includes("--all-states");
  const singleState = args.find((a) => a.startsWith("--state="))?.split("=")[1];
  const multiStates = args.find((a) => a.startsWith("--states="))?.split("=")[1];

  const statesList: Array<string | undefined> = allStatesFlag
    ? Object.keys(US_STATE_NAMES)
    : multiStates
    ? multiStates.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean)
    : singleState
    ? [singleState.trim().toUpperCase()]
    : [undefined];

  const pagesArg = Number.parseInt(
    args.find((a) => a.startsWith("--pages="))?.split("=")[1] ?? "1",
    10
  );
  const perStateArg = Number.parseInt(
    args.find((a) => a.startsWith("--per-state="))?.split("=")[1] ?? "0",
    10
  );
  const limitArg = Number.parseInt(
    args.find((a) => a.startsWith("--limit="))?.split("=")[1] ??
      (perStateArg > 0 ? String(perStateArg * statesList.length) : "60"),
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
    }, states=${allStatesFlag ? `ALL_${statesList.length}` : statesList.join(",")}, limit=${limitArg}, withWeather=${withWeather})...`
  );

  const byState: NormalizedRunSignupRace[][] = [];
  for (const st of statesList) {
    const stateBucket: NormalizedRunSignupRace[] = [];
    for (let page = 1; page <= pagesArg; page++) {
      try {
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
        stateBucket.push(...batch);
      } catch (err) {
        console.warn(`  [${st ?? "ALL"}] Page ${page} skipped:`, err instanceof Error ? err.message : err);
      }
    }
    const capped = perStateArg > 0 ? stateBucket.slice(0, perStateArg) : stateBucket;
    byState.push(capped);
    if (!allStatesFlag || capped.length > 0) {
      console.log(`  [${st ?? "ALL"}] kept ${capped.length} clean Half/Full listings`);
    }
  }

  // Round-robin interleave across states so --limit distributes evenly across every requested state
  const trimmed: NormalizedRunSignupRace[] = [];
  const seenSlugs = new Set<string>();
  let depth = 0;
  while (trimmed.length < limitArg) {
    let addedAtDepth = false;
    for (const bucket of byState) {
      const item = bucket[depth];
      if (!item) continue;
      addedAtDepth = true;
      if (!seenSlugs.has(item.slug)) {
        seenSlugs.add(item.slug);
        trimmed.push(item);
        if (trimmed.length >= limitArg) break;
      }
    }
    if (!addedAtDepth) break;
    depth++;
  }

  const db = getDb();
  if (!db) {
    console.log(`[Dry Run] DATABASE_URL not set. Found ${trimmed.length} clean races.`);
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
      `Upcoming ${race.city}, ${race.state} race synced from RunSignup. Upload a GPX track or leave the first review to help fellow runners scout this course.`;
    const taglineText = race.descriptionExcerpt
      ? stripHtmlToExcerpt(race.descriptionExcerpt, 165)
      : `${race.city}, ${race.state} Half/Full Marathon synced from RunSignup.`;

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
        parkingNotes:
          "No community parking notes yet — click 'Suggest Wiki Edit' if you've run this race!",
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
          sampleYears: Math.max(weather.sampleYears, 5),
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
    if (upserted % 15 === 0 || upserted === trimmed.length) {
      console.log(
        `  [${upserted}/${trimmed.length}] Upserted ${race.name} (${race.city}, ${race.state})${
          weather ? ` · ${weather.avgStartTempF}°F start` : ""
        }`
      );
    }
  }

  console.log(`[CourseCheck] Upserted ${upserted} clean RunSignup races into PostgreSQL.`);
  await closeDb();
}

main().catch((err) => {
  console.error("[CourseCheck] Sync failed:", err);
  process.exit(1);
});
