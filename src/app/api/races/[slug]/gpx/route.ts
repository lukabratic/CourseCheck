import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { raceCourses, raceEvents, raceSeries } from "@/db/schema";
import { getServerSession } from "@/lib/auth";
import { analyzeGpxXml } from "@/lib/pipelines/gpx";
import { getRaceBySlug } from "@/lib/races-repository";

const attachGpxSchema = z.object({
  gpxXml: z.string().min(40).max(6_000_000),
  distanceCategory: z
    .enum(["marathon", "half_marathon", "10k", "5k", "ultra", "other"])
    .optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const race = await getRaceBySlug(slug);
  if (!race) {
    return NextResponse.json({ error: "Race not found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = attachGpxSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid GPX payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const targetCategory =
    parsed.data.distanceCategory ?? race.events[0]?.distanceCategory ?? "half_marathon";

  let analysis: ReturnType<typeof analyzeGpxXml>;
  try {
    analysis = analyzeGpxXml(parsed.data.gpxXml, {
      distanceCategory: targetCategory,
      avgStartTempF: race.weather.avgStartTempF,
      avgHumidityPct: race.weather.avgHumidityPct,
      isUsatfCertified: race.isUsatfCertified,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unable to parse GPX file" },
      { status: 422 }
    );
  }

  const session = await getServerSession();
  const db = getDb();
  let persisted = false;

  if (db) {
    const courseId = `gpx-${race.slug}-${Date.now()}`;
    await db.insert(raceCourses).values({
      id: courseId,
      seriesId: race.id,
      distanceCategory: targetCategory,
      source: "user_gpx",
      geojson: analysis.geojson,
      elevationProfile: analysis.elevationProfile,
      totalGainFt: analysis.totalGainFt,
      totalLossFt: analysis.totalLossFt,
      netChangeFt: analysis.netChangeFt,
      maxGradePct: analysis.maxGradePct,
      measuredMiles: analysis.measuredMiles,
      verified: true,
      uploadedBy: session ? `@${session.handle}` : "community",
    });

    // Update matching event metrics + series PR score & start coordinates from real GPX
    const startPt = analysis.elevationProfile[0];
    await db
      .update(raceSeries)
      .set({
        prScore: analysis.prScore,
        ...(startPt ? { latitude: startPt.lat, longitude: startPt.lng } : {}),
        updatedAt: new Date(),
      })
      .where(eq(raceSeries.id, race.id));

    await db
      .update(raceEvents)
      .set({
        elevationGainFt: analysis.totalGainFt,
        elevationLossFt: analysis.totalLossFt,
        netElevationFt: analysis.netChangeFt,
        maxGradePct: analysis.maxGradePct,
        avgWatchDistanceMi: analysis.measuredMiles,
        prScore: analysis.prScore,
      })
      .where(
        and(
          eq(raceEvents.seriesId, race.id),
          eq(raceEvents.distanceCategory, targetCategory)
        )
      );

    persisted = true;
  }

  const updatedRace = await getRaceBySlug(slug);
  return NextResponse.json(
    {
      persisted,
      analysis,
      race: updatedRace ?? race,
    },
    { status: 201 }
  );
}
