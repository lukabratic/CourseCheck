import { fetchRunSignupRaces } from "../src/lib/pipelines/runsignup";
import { getDb, closeDb } from "../src/db";
import { raceSeries, raceEditions, raceEvents } from "../src/db/schema";

/**
 * CLI ingestion worker for RunSignup's Public Races API.
 * Usage:
 *   npm run sync:runsignup -- --state=MI --pages=2
 *   RUNSIGNUP_AFFILIATE_TOKEN=YOUR_TOKEN npm run sync:runsignup
 */
async function main() {
  const args = process.argv.slice(2);
  const stateArg = args.find((a) => a.startsWith("--state="))?.split("=")[1];
  const pagesArg = Number.parseInt(
    args.find((a) => a.startsWith("--pages="))?.split("=")[1] ?? "1",
    10
  );

  const today = new Date().toISOString().slice(0, 10);
  const affiliateToken = process.env.RUNSIGNUP_AFFILIATE_TOKEN;
  const apiKey = process.env.RUNSIGNUP_API_KEY;
  const apiSecret = process.env.RUNSIGNUP_API_SECRET;

  console.log(
    `[CourseCheck] Syncing RunSignup Half & Full Marathons (state=${stateArg ?? "ALL"}, pages=${pagesArg})...`
  );

  const allNormalized = [];
  for (let page = 1; page <= pagesArg; page++) {
    const batch = await fetchRunSignupRaces({
      apiKey,
      apiSecret,
      affiliateToken,
      state: stateArg,
      startDate: today,
      page,
      resultsPerPage: 100,
      onlyHalfAndFull: true,
    });
    allNormalized.push(...batch);
    console.log(`  Page ${page}: found ${batch.length} Half/Full Marathon listings`);
  }

  const db = getDb();
  if (!db) {
    console.log(
      `\n[Dry Run] DATABASE_URL is not configured. Sample normalized records (${Math.min(
        3,
        allNormalized.length
      )} of ${allNormalized.length}):`
    );
    console.log(JSON.stringify(allNormalized.slice(0, 3), null, 2));
    return;
  }

  let upserted = 0;
  for (const race of allNormalized) {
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
        latitude: 39.8283, // Enriched via geocoder / GPX pipeline in Stage 2
        longitude: -98.5795,
        externalSource: "runsignup",
        externalSeriesKey: race.externalSeriesKey,
        websiteUrl: race.registrationUrl,
        heroTagline: `${race.city}, ${race.state} road race synced live from RunSignup.`,
      })
      .onConflictDoUpdate({
        target: raceSeries.slug,
        set: {
          name: race.name,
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
          startTimeLocal: ev.startTimeLocal,
        })
        .onConflictDoNothing();
    }

    upserted++;
  }

  console.log(`[CourseCheck] Upserted ${upserted} RunSignup race series into PostgreSQL.`);
  await closeDb();
}

main().catch((err) => {
  console.error("[CourseCheck] Sync failed:", err);
  process.exit(1);
});
