import { NextRequest, NextResponse } from "next/server";
import { getDataSourceMode, listRaces } from "@/lib/races-repository";
import type { DistanceCategory, RaceFilterParams } from "@/lib/types";

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;

  const filters: RaceFilterParams = {
    query: sp.get("q") ?? undefined,
    distance: (sp.get("distance") as DistanceCategory | "all") ?? "all",
    region: sp.get("region") ?? undefined,
    state: sp.get("state") ?? undefined,
    month: sp.get("month") ? Number.parseInt(sp.get("month")!, 10) : undefined,
    bqOnly: sp.get("bq") === "true",
    maxGainFt: sp.get("maxGain") ? Number.parseInt(sp.get("maxGain")!, 10) : undefined,
    minPrScore: sp.get("minPr") ? Number.parseInt(sp.get("minPr")!, 10) : undefined,
    maxStartTempF: sp.get("maxTemp") ? Number.parseInt(sp.get("maxTemp")!, 10) : undefined,
    nearLat: sp.get("nearLat") ? Number.parseFloat(sp.get("nearLat")!) : undefined,
    nearLng: sp.get("nearLng") ? Number.parseFloat(sp.get("nearLng")!) : undefined,
    radiusMiles: sp.get("radiusMiles") ? Number.parseInt(sp.get("radiusMiles")!, 10) : undefined,
    sort: (sp.get("sort") as RaceFilterParams["sort"]) ?? "pr_score",
  };

  const races = await listRaces(filters);
  return NextResponse.json({
    mode: getDataSourceMode(),
    count: races.length,
    races,
  });
}
