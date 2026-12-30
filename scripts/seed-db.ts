import { loadLocalEnv } from "./load-env";
import { SEED_RACES } from "../src/data/seed-races";
import { SEED_LISTS } from "../src/data/seed-lists";
import { getDb, closeDb } from "../src/db";
import {
  raceSeries,
  raceEditions,
  raceEvents,
  raceCourses,
  raceWeatherProfiles,
  reviews,
  raceLists,
  raceListItems,
} from "../src/db/schema";

loadLocalEnv();

async function main() {
  const db = getDb();
  if (!db) {
    console.error("Set DATABASE_URL in .env or .env.local before running `npm run db:seed`.");
    process.exit(1);
  }

  console.log(`[CourseCheck] Seeding ${SEED_RACES.length} curated flagship US races...`);

  const seriesIdBySlug = new Map<string, string>();

  for (const race of SEED_RACES) {
    seriesIdBySlug.set(race.slug, race.id);

    await db
      .insert(raceSeries)
      .values({
        id: race.id,
        slug: race.slug,
        name: race.name,
        city: race.city,
        state: race.state,
        country: "US",
        latitude: race.latitude,
        longitude: race.longitude,
        surfaceType: race.surfaceType,
        courseShape: race.courseShape,
        isBqQualifier: race.isBqQualifier,
        isUsatfCertified: race.isUsatfCertified,
        isCuratedTop100: race.isCuratedTop100,
        externalSource: race.externalSource,
        websiteUrl: race.websiteUrl,
        heroTagline: race.heroTagline,
        courseSummary: race.courseSummary,
        parkingNotes: race.parkingNotes,
        shuttleNotes: race.shuttleNotes,
        portaPottyNotes: race.portaPottyNotes,
        aidStationNotes: race.aidStationNotes,
        medalSwagNotes: race.medalSwagNotes,
        prScore: race.prScore,
        overallRating: race.overallRating,
        reviewCount: race.reviewCount,
      })
      .onConflictDoNothing();

    const editionId = `ed-${race.slug}-${race.nextEdition.year}`;
    await db
      .insert(raceEditions)
      .values({
        id: editionId,
        seriesId: race.id,
        year: race.nextEdition.year,
        raceDate: race.nextEdition.raceDate,
        registrationUrl: race.nextEdition.registrationUrl,
        affiliateUrl: race.nextEdition.affiliateUrl,
        priceMinUsd: race.nextEdition.priceMinUsd,
        priceMaxUsd: race.nextEdition.priceMaxUsd,
        estimatedFinishers: race.nextEdition.estimatedFinishers,
        runsignupRaceId: race.nextEdition.runsignupRaceId,
        status: race.nextEdition.status,
      })
      .onConflictDoNothing();

    for (const ev of race.events) {
      await db
        .insert(raceEvents)
        .values({
          id: ev.id,
          editionId,
          seriesId: race.id,
          name: ev.name,
          distanceCategory: ev.distanceCategory,
          distanceMiles: ev.distanceMiles,
          startTimeLocal: ev.startTimeLocal,
          cutoffMinutes: ev.cutoffMinutes,
          elevationGainFt: ev.elevationGainFt,
          elevationLossFt: ev.elevationLossFt,
          netElevationFt: ev.netElevationFt,
          maxGradePct: ev.maxGradePct,
          avgWatchDistanceMi: ev.avgWatchDistanceMi,
          prScore: ev.prScore,
        })
        .onConflictDoNothing();
    }

    await db
      .insert(raceCourses)
      .values({
        id: race.course.id,
        seriesId: race.id,
        distanceCategory: race.course.distanceCategory,
        source: race.course.source,
        geojson: race.course.geojson,
        elevationProfile: race.course.elevationProfile,
        totalGainFt: race.course.totalGainFt,
        totalLossFt: race.course.totalLossFt,
        netChangeFt: race.course.netChangeFt,
        maxGradePct: race.course.maxGradePct,
        measuredMiles: race.course.measuredMiles,
        verified: race.course.verified,
      })
      .onConflictDoNothing();

    await db
      .insert(raceWeatherProfiles)
      .values({
        seriesId: race.id,
        sampleYears: race.weather.sampleYears,
        avgStartTempF: race.weather.avgStartTempF,
        avgFinishTempF: race.weather.avgFinishTempF,
        avgHumidityPct: race.weather.avgHumidityPct,
        precipChancePct: race.weather.precipChancePct,
        avgWindMph: race.weather.avgWindMph,
        heatRisk: race.weather.heatRisk,
      })
      .onConflictDoNothing();

    for (const rev of race.reviews) {
      await db
        .insert(reviews)
        .values({
          id: rev.id,
          seriesId: race.id,
          editionYear: rev.editionYear,
          distanceCategory: rev.distanceCategory,
          runnerName: rev.runnerName,
          runnerLocation: rev.runnerLocation,
          finishTimeSec: rev.finishTimeSec,
          wasPr: rev.wasPr,
          wouldRunAgain: rev.wouldRunAgain,
          likedRace: rev.likedRace ?? true,
          isRerun: rev.isRerun ?? false,
          likesCount: rev.likesCount ?? 0,
          ratingOverall: rev.ratingOverall,
          ratingCourseTruth: rev.ratingCourseTruth,
          ratingCrowdSupport: rev.ratingCrowdSupport,
          ratingLogistics: rev.ratingLogistics,
          ratingAidStations: rev.ratingAidStations,
          ratingSwagMedal: rev.ratingSwagMedal,
          watchDistanceMi: rev.watchDistanceMi,
          headline: rev.headline,
          pros: rev.pros,
          cons: rev.cons,
          raceMorningTip: rev.raceMorningTip,
        })
        .onConflictDoNothing();
    }
  }

  console.log(`[CourseCheck] Seeding ${SEED_LISTS.length} curated community lists...`);

  for (const list of SEED_LISTS) {
    await db
      .insert(raceLists)
      .values({
        id: list.id,
        slug: list.slug,
        title: list.title,
        description: list.description,
        curatorName: list.curatorName,
        curatorHandle: list.curatorHandle,
        isRanked: list.isRanked,
        tags: list.tags,
        likesCount: list.likesCount,
      })
      .onConflictDoNothing();

    for (let idx = 0; idx < list.items.length; idx++) {
      const item = list.items[idx];
      const seriesId = seriesIdBySlug.get(item.raceSlug);
      if (!seriesId) continue;

      await db
        .insert(raceListItems)
        .values({
          id: `${list.id}-item-${idx}`,
          listId: list.id,
          seriesId,
          position: idx,
          curatorNote: item.curatorNote ?? null,
        })
        .onConflictDoNothing();
    }
  }

  console.log("[CourseCheck] Seed complete.");
  await closeDb();
}

main().catch((err) => {
  console.error("[CourseCheck] Seed failed:", err);
  process.exit(1);
});
