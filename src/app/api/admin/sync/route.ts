import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import {
  raceEditions,
  raceEvents,
  raceSeries,
  raceWeatherProfiles,
} from "@/db/schema";
import { geocodeUsCity } from "@/lib/geo";
import { computePrScore } from "@/lib/pipelines/gpx";
import { fetchRunSignupRaces, type NormalizedRunSignupRace } from "@/lib/pipelines/runsignup";
import { fetchHistoricalRaceWeather } from "@/lib/pipelines/weather";

const adminSyncSchema = z.object({
  states: z.string().trim().min(2).max(40), // e.g. "GA,TN,VA"
  limit: z.number().int().min(1).max(30).default(15),
  withWeather: z.boolean().default(true),
});

export async function POST(request: Request) {
  const db = getDb();
  if (!db) {
    return NextResponse.json({ error: "DATABASE_URL is not configured." }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = adminSyncSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter comma-separated 2-letter states (e.g. GA,TN,VA) and limit 1–30." },
      { status: 400 }
    );
  }

  const statesList = parsed.data.states
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter((s) => s.length === 2);

  if (statesList.length === 0) {
    return NextResponse.json({ error: "No valid 2-letter state codes provided." }, { status: 400 });
  }

  const today = new Date().toISOString().slice(0, 10);
  const byState: NormalizedRunSignupRace[][] = [];

  for (const st of statesList) {
    const batch = await fetchRunSignupRaces({
      apiKey: process.env.RUNSIGNUP_API_KEY,
      apiSecret: process.env.RUNSIGNUP_API_SECRET,
      affiliateToken: process.env.RUNSIGNUP_AFFILIATE_TOKEN,
      state: st,
      startDate: today,
      page: 1,
      resultsPerPage: 100,
      onlyHalfAndFull: true,
    });
    byState.push(batch);
  }

  // Round-robin pick evenly across states
  const picked: NormalizedRunSignupRace[] = [];
  const seen = new Set<string>();
  let depth = 0;
  while (picked.length < parsed.data.limit) {
    let added = false;
    for (const bucket of byState) {
      const item = bucket[depth];
      if (!item) continue;
      added = true;
      if (!seen.has(item.slug)) {
        seen.add(item.slug);
        picked.push(item);
        if (picked.length >= parsed.data.limit) break;
      }
    }
    if (!added) break;
    depth++;
  }

  let upserted = 0;
  for (const race of picked) {
    const coords = await geocodeUsCity(race.city, race.state);
    const weather = parsed.data.withWeather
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

    const prScore = computePrScore({
      distanceMiles: primaryEv?.distanceMiles || 13.1,
      totalGainFt: primaryEv?.distanceCategory === "marathon" ? 450 : 225,
      netChangeFt: 0,
      avgStartTempF: weather?.avgStartTempF ?? 50,
      avgHumidityPct: weather?.avgHumidityPct ?? 65,
      isUsatfCertified: false,
    });

    const summaryText =
      race.descriptionExcerpt ||
      `Official RunSignup listing in ${race.city}, ${race.state}. Upload a GPX track or suggest logistics notes to enrich this page.`;
    const taglineText = race.descriptionExcerpt
      ? race.descriptionExcerpt.slice(0, 145) + (race.descriptionExcerpt.length > 145 ? "…" : "")
      : `${race.city}, ${race.state} race synced live from RunSignup.`;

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
        prScore,
      })
      .onConflictDoUpdate({
        target: raceSeries.slug,
        set: {
          name: race.name,
          latitude: coords.lat,
          longitude: coords.lng,
          heroTagline: taglineText,
          courseSummary: summaryText,
          prScore,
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
          prScore,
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
  }

  return NextResponse.json({
    upserted,
    states: statesList,
    races: picked.map((r) => ({ name: r.name, city: r.city, state: r.state, slug: r.slug })),
  });
}
