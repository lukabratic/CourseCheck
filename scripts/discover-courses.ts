import { and, desc, eq } from "drizzle-orm";
import { loadLocalEnv } from "./load-env";
import { closeDb, getDb } from "../src/db";
import {
  raceCourses,
  raceEditions,
  raceEvents,
  raceSeries,
  raceWeatherProfiles,
} from "../src/db/schema";
import { discoverCourseForRace } from "../src/lib/pipelines/course-discovery";

loadLocalEnv();

/**
 * Automated Course Map Discovery Worker:
 * Scans RunSignup-synced races that lack a verified GPX track, queries RunSignup's
 * `GET /rest/race/:id` (RaceJoy GPX/map fields) and official race pages for GPX, KML,
 * Google My Maps, RideWithGPS, or official course map URLs.
 *
 * Usage:
 *   npm run sync:courses -- --limit=40
 *   npm run sync:courses -- --state=NC --limit=20
 */
async function main() {
  const db = getDb();
  if (!db) {
    console.error("Set DATABASE_URL before running sync:courses.");
    process.exit(1);
  }

  const args = process.argv.slice(2);
  const stateArg = args.find((a) => a.startsWith("--state="))?.split("=")[1]?.toUpperCase();
  const limitArg = Number.parseInt(
    args.find((a) => a.startsWith("--limit="))?.split("=")[1] ?? "35",
    10
  );

  const [allSeries, allEditions, allCourses, allWeathers, allEvents] = await Promise.all([
    db.select().from(raceSeries).where(eq(raceSeries.externalSource, "runsignup")),
    db.select().from(raceEditions).orderBy(desc(raceEditions.year)),
    db.select({ seriesId: raceCourses.seriesId, verified: raceCourses.verified }).from(raceCourses),
    db.select().from(raceWeatherProfiles),
    db.select().from(raceEvents),
  ]);

  const mappedIds = new Set(allCourses.filter((c) => c.verified).map((c) => c.seriesId));
  const candidates = allSeries
    .filter((s) => !mappedIds.has(s.id) && (!stateArg || s.state.toUpperCase() === stateArg))
    .slice(0, limitArg);

  console.log(
    `[CourseCheck] Auto-discovering official course maps for ${candidates.length} unmapped RunSignup races${
      stateArg ? ` in ${stateArg}` : ""
    }...`
  );

  let tracksImported = 0;
  let mapLinksFound = 0;

  for (let i = 0; i < candidates.length; i++) {
    const s = candidates[i];
    const ed = allEditions.find((e) => e.seriesId === s.id);
    const weather = allWeathers.find((w) => w.seriesId === s.id);
    const ev = allEvents.find((e) => e.seriesId === s.id);
    const targetCat = ev?.distanceCategory ?? "half_marathon";

    const result = await discoverCourseForRace({
      runsignupRaceId: ed?.runsignupRaceId,
      websiteUrl: s.websiteUrl ?? ed?.registrationUrl,
      distanceCategory: targetCat,
      avgStartTempF: weather?.avgStartTempF ?? 50,
      avgHumidityPct: weather?.avgHumidityPct ?? 65,
      isUsatfCertified: s.isUsatfCertified,
    });

    if (result.officialCourseMapUrl) {
      await db
        .update(raceSeries)
        .set({ officialCourseMapUrl: result.officialCourseMapUrl, updatedAt: new Date() })
        .where(eq(raceSeries.id, s.id));
      mapLinksFound++;
    }

    if (result.analysis) {
      const a = result.analysis;
      await db.insert(raceCourses).values({
        id: `auto-${s.slug}-${Date.now()}`,
        seriesId: s.id,
        distanceCategory: targetCat,
        source: "director",
        geojson: a.geojson,
        elevationProfile: a.elevationProfile,
        totalGainFt: a.totalGainFt,
        totalLossFt: a.totalLossFt,
        netChangeFt: a.netChangeFt,
        maxGradePct: a.maxGradePct,
        measuredMiles: a.measuredMiles,
        verified: true,
        uploadedBy: `auto:${result.sourceKind ?? "web"}`,
      });

      const startPt = a.elevationProfile[0];
      await db
        .update(raceSeries)
        .set({
          prScore: a.prScore,
          ...(startPt ? { latitude: startPt.lat, longitude: startPt.lng } : {}),
          updatedAt: new Date(),
        })
        .where(eq(raceSeries.id, s.id));

      await db
        .update(raceEvents)
        .set({
          elevationGainFt: a.totalGainFt,
          elevationLossFt: a.totalLossFt,
          netElevationFt: a.netChangeFt,
          maxGradePct: a.maxGradePct,
          avgWatchDistanceMi: a.measuredMiles,
          prScore: a.prScore,
        })
        .where(and(eq(raceEvents.seriesId, s.id), eq(raceEvents.distanceCategory, targetCat)));

      tracksImported++;
      console.log(
        `  [TRACK ${tracksImported}] ${s.name} (${s.state}) via ${result.sourceKind} -> ${a.measuredMiles} mi, +${a.totalGainFt} ft`
      );
    } else if (result.officialCourseMapUrl) {
      console.log(`  [LINK]  ${s.name} (${s.state}) -> ${result.officialCourseMapUrl}`);
    }
  }

  console.log(
    `[CourseCheck] Discovery complete: ${tracksImported} full GPX/KML tracks imported, ${mapLinksFound} official course map links saved.`
  );
  await closeDb();
}

main().catch((err) => {
  console.error("[CourseCheck] Course discovery failed:", err);
  process.exit(1);
});
