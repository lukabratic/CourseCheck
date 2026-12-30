import { NextResponse } from "next/server";
import { z } from "zod";
import { analyzeGpxXml } from "@/lib/pipelines/gpx";

const gpxAnalyzeSchema = z.object({
  gpxXml: z.string().min(40).max(5_000_000),
  distanceCategory: z
    .enum(["marathon", "half_marathon", "10k", "5k", "ultra", "other"])
    .optional(),
  avgStartTempF: z.number().min(0).max(110).optional(),
  avgHumidityPct: z.number().min(0).max(100).optional(),
  isUsatfCertified: z.boolean().optional(),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = gpxAnalyzeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid GPX payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const analysis = analyzeGpxXml(parsed.data.gpxXml, {
      distanceCategory: parsed.data.distanceCategory,
      avgStartTempF: parsed.data.avgStartTempF,
      avgHumidityPct: parsed.data.avgHumidityPct,
      isUsatfCertified: parsed.data.isUsatfCertified,
    });
    return NextResponse.json({ analysis });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to parse GPX file" },
      { status: 422 }
    );
  }
}
