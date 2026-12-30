import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { raceCourses, raceEvents, raceSeries } from "@/db/schema";
import { getServerSession } from "@/lib/auth";
import {
  analyzeTrackPoints,
  enrichTrackElevationsIfMissing,
  parseGpxTrackPoints,
  parseKmlTrackPoints,
  type GpxAnalysisResult,
} from "@/lib/pipelines/gpx";
import {
  discoverCourseForRace,
  importCourseFromUrl,
} from "@/lib/pipelines/course-discovery";
import { getRaceBySlug } from "@/lib/races-repository";

const attachCourseSchema = z.object({
  gpxXml: z.string().min(40).max(6_000_000).optional(),
  courseUrl: z.string().url().optional(),
  autoDiscover: z.boolean().optional(),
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

  const parsed = attachCourseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Provide a GPX/KML file, course URL, or autoDiscover flag." },
      { status: 400 }
    );
  }

  const targetCategory =
    parsed.data.distanceCategory ?? race.events[0]?.distanceCategory ?? "half_marathon";

  const analyzeOpts = {
    distanceCategory: targetCategory,
    avgStartTempF: race.weather.avgStartTempF,
    avgHumidityPct: race.weather.avgHumidityPct,
    isUsatfCertified: race.isUsatfCertified,
  };

  let analysis: GpxAnalysisResult | undefined;
  let officialCourseMapUrl: string | undefined;
  let discoveryStatus = "uploaded";

  try {
    if (parsed.data.autoDiscover) {
      const discovered = await discoverCourseForRace({
        runsignupRaceId: race.nextEdition.runsignupRaceId,
        websiteUrl: race.websiteUrl || race.nextEdition.registrationUrl,
        ...analyzeOpts,
      });
      analysis = discovered.analysis;
      officialCourseMapUrl = discovered.officialCourseMapUrl;
      discoveryStatus = analysis
        ? `auto_imported_${discovered.sourceKind ?? "track"}`
        : officialCourseMapUrl
        ? "found_official_link_only"
        : "not_found";
    } else if (parsed.data.courseUrl) {
      const imported = await importCourseFromUrl(parsed.data.courseUrl, analyzeOpts);
      analysis = imported.analysis;
      officialCourseMapUrl = imported.officialCourseMapUrl ?? parsed.data.courseUrl;
      discoveryStatus = analysis
        ? `url_imported_${imported.sourceKind ?? "track"}`
        : "saved_official_link_only";
    } else if (parsed.data.gpxXml) {
      const xml = parsed.data.gpxXml;
      const pts = /<kml\b/i.test(xml) || /<coordinates\b/i.test(xml)
        ? parseKmlTrackPoints(xml)
        : parseGpxTrackPoints(xml);
      if (pts.length < 2) {
        return NextResponse.json(
          { error: "File must contain at least 2 valid GPX <trkpt> or KML <coordinates> points." },
          { status: 422 }
        );
      }
      const enriched = await enrichTrackElevationsIfMissing(pts);
      analysis = analyzeTrackPoints(enriched, analyzeOpts);
    } else {
      return NextResponse.json({ error: "Nothing to import." }, { status: 400 });
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unable to process course file/URL" },
      { status: 422 }
    );
  }

  const session = await getServerSession();
  const db = getDb();
  let persisted = false;

  if (db) {
    if (officialCourseMapUrl) {
      await db
        .update(raceSeries)
        .set({ officialCourseMapUrl, updatedAt: new Date() })
        .where(eq(raceSeries.id, race.id));
      persisted = true;
    }

    if (analysis) {
      const courseId = `gpx-${race.slug}-${Date.now()}`;
      await db.insert(raceCourses).values({
        id: courseId,
        seriesId: race.id,
        distanceCategory: targetCategory,
        source: parsed.data.autoDiscover ? "director" : "user_gpx",
        geojson: analysis.geojson,
        elevationProfile: analysis.elevationProfile,
        totalGainFt: analysis.totalGainFt,
        totalLossFt: analysis.totalLossFt,
        netChangeFt: analysis.netChangeFt,
        maxGradePct: analysis.maxGradePct,
        measuredMiles: analysis.measuredMiles,
        verified: true,
        uploadedBy: session
          ? `@${session.handle}`
          : parsed.data.autoDiscover
          ? "auto-discovery"
          : "community",
      });

      const startPt = analysis.elevationProfile[0];
      await db
        .update(raceSeries)
        .set({
          prScore: analysis.prScore,
          ...(officialCourseMapUrl ? { officialCourseMapUrl } : {}),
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
  }

  const updatedRace = await getRaceBySlug(slug);
  return NextResponse.json(
    {
      persisted,
      discoveryStatus,
      officialCourseMapUrl,
      analysis,
      race: updatedRace ?? race,
    },
    { status: 201 }
  );
}
