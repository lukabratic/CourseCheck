import { NextResponse } from "next/server";
import { z } from "zod";
import { analyzeGpxXml } from "@/lib/pipelines/gpx";
import { submitCommunityRace } from "@/lib/races-repository";

const submitRaceSchema = z.object({
  name: z.string().trim().min(3).max(100),
  city: z.string().trim().min(2).max(60),
  state: z.string().trim().length(2),
  raceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  distanceCategory: z.enum(["marathon", "half_marathon", "10k", "5k"]),
  websiteUrl: z.string().url(),
  isBqQualifier: z.boolean().default(false),
  isUsatfCertified: z.boolean().default(false),
  surfaceType: z.enum(["road", "trail", "mixed"]).default("road"),
  courseShape: z.enum(["loop", "point_to_point", "out_and_back"]).default("loop"),
  elevationGainFt: z.number().int().min(0).max(15000),
  netElevationFt: z.number().int().min(-6000).max(6000),
  avgStartTempF: z.number().int().min(10).max(95).default(48),
  parkingNotes: z.string().trim().min(5).max(500),
  courseSummary: z.string().trim().min(10).max(1000),
  latitude: z.number().min(18).max(72),
  longitude: z.number().min(-170).max(-65),
  gpxXml: z.string().optional(),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = submitRaceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please check required fields.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  let gpxExtras:
    | {
        geojson: ReturnType<typeof analyzeGpxXml>["geojson"];
        elevationProfile: ReturnType<typeof analyzeGpxXml>["elevationProfile"];
        measuredMiles: number;
        elevationGainFt: number;
        netElevationFt: number;
      }
    | undefined;

  if (parsed.data.gpxXml && parsed.data.gpxXml.trim().length > 40) {
    try {
      const analyzed = analyzeGpxXml(parsed.data.gpxXml, {
        distanceCategory: parsed.data.distanceCategory,
        avgStartTempF: parsed.data.avgStartTempF,
        isUsatfCertified: parsed.data.isUsatfCertified,
      });
      gpxExtras = {
        geojson: analyzed.geojson,
        elevationProfile: analyzed.elevationProfile,
        measuredMiles: analyzed.measuredMiles,
        elevationGainFt: analyzed.totalGainFt,
        netElevationFt: analyzed.netChangeFt,
      };
    } catch {
      // ignore invalid optional GPX
    }
  }

  const created = await submitCommunityRace({
    ...parsed.data,
    ...(gpxExtras
      ? {
          geojson: gpxExtras.geojson,
          elevationProfile: gpxExtras.elevationProfile,
          measuredMiles: gpxExtras.measuredMiles,
          elevationGainFt: gpxExtras.elevationGainFt,
          netElevationFt: gpxExtras.netElevationFt,
        }
      : {}),
  });

  return NextResponse.json({ race: created }, { status: 201 });
}
