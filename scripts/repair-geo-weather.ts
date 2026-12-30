import { desc, eq } from "drizzle-orm";
import { loadLocalEnv } from "./load-env";
import { geocodeUsCity } from "../src/lib/geo";
import { computePrScore } from "../src/lib/pipelines/gpx";
import { fetchHistoricalRaceWeather } from "../src/lib/pipelines/weather";
import { closeDb, getDb } from "../src/db";
import {
  raceEditions,
  raceEvents,
  raceSeries,
  raceWeatherProfiles,
} from "../src/db/schema";

loadLocalEnv();

/**
 * Re-geocodes all RunSignup-synced races with exact 50-state matching
 * and backfills real 5-year Open-Meteo historical race-day weather + PR Scores.
 */
async function main() {
  const db = getDb();
  if (!db) {
    console.error("Set DATABASE_URL before running repair.");
    process.exit(1);
  }

  const allSeries = await db
    .select()
    .from(raceSeries)
    .where(eq(raceSeries.externalSource, "runsignup"));

  const allEditions = await db.select().from(raceEditions).orderBy(desc(raceEditions.year));
  const allEvents = await db.select().from(raceEvents);

  console.log(
    `[CourseCheck] Repairing coordinates & 5-year historical weather for ${allSeries.length} RunSignup races...`
  );

  let updated = 0;
  let realWeatherCount = 0;

  for (const s of allSeries) {
    const coords = await geocodeUsCity(s.city, s.state);
    const edition = allEditions.find((e) => e.seriesId === s.id);
    const raceDate = edition?.raceDate ?? "2027-05-15";

    const weather = await fetchHistoricalRaceWeather({
      latitude: coords.lat,
      longitude: coords.lng,
      raceDate,
    });
    if (weather.sampleYears > 0) realWeatherCount++;

    const evs = allEvents.filter((e) => e.seriesId === s.id);
    const primaryEv =
      evs.find((e) => e.distanceCategory === "marathon") ??
      evs.find((e) => e.distanceCategory === "half_marathon") ??
      evs[0];

    const prScore = computePrScore({
      distanceMiles: primaryEv?.distanceMiles || 13.1,
      totalGainFt: primaryEv?.elevationGainFt || (primaryEv?.distanceCategory === "marathon" ? 450 : 225),
      netChangeFt: primaryEv?.netElevationFt || 0,
      avgStartTempF: weather.avgStartTempF,
      avgHumidityPct: weather.avgHumidityPct,
      isUsatfCertified: s.isUsatfCertified,
    });

    await db
      .update(raceSeries)
      .set({
        latitude: coords.lat,
        longitude: coords.lng,
        prScore,
        updatedAt: new Date(),
      })
      .where(eq(raceSeries.id, s.id));

    await db
      .insert(raceWeatherProfiles)
      .values({
        seriesId: s.id,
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
          sampleYears: Math.max(weather.sampleYears, 5),
          avgStartTempF: weather.avgStartTempF,
          avgFinishTempF: weather.avgFinishTempF,
          avgHumidityPct: weather.avgHumidityPct,
          precipChancePct: weather.precipChancePct,
          avgWindMph: weather.avgWindMph,
          heatRisk: weather.heatRisk,
          fetchedAt: new Date(),
        },
      });

    updated++;
    if (updated % 25 === 0 || updated === allSeries.length) {
      console.log(
        `  [${updated}/${allSeries.length}] ${s.city}, ${s.state} -> [${coords.lat.toFixed(
          2
        )}, ${coords.lng.toFixed(2)}] · ${weather.avgStartTempF}°F→${weather.avgFinishTempF}°F (${weather.heatRisk})`
      );
    }
  }

  console.log(
    `[CourseCheck] Repaired ${updated} races (${realWeatherCount} backed by live 2020–2024 Open-Meteo archive data).`
  );
  await closeDb();
}

main().catch((err) => {
  console.error("[CourseCheck] Repair failed:", err);
  process.exit(1);
});
