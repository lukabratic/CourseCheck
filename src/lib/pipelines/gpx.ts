import type { CourseGeoJson, DistanceCategory, ElevationPoint } from "@/lib/types";

export interface GpxTrackPoint {
  lat: number;
  lng: number;
  eleMeters: number;
}

export interface GpxAnalysisResult {
  pointCount: number;
  measuredMiles: number;
  advertisedMiles: number;
  watchTaxMiles: number;
  totalGainFt: number;
  totalLossFt: number;
  netChangeFt: number;
  maxGradePct: number;
  gainPerMileFt: number;
  prScore: number;
  difficultyLabel: "Pancake Flat" | "Fast & Gently Rolling" | "Honest Rollers" | "Challenging Climb";
  privacySanitized: boolean;
  geojson: CourseGeoJson;
  elevationProfile: ElevationPoint[];
}

const METERS_TO_FEET = 3.28084;
const METERS_TO_MILES = 0.000621371;

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Computes CourseCheck's objective PR-Friendliness Score (0-100).
 * Balances climb per mile, net elevation change, historical race-day start weather,
 * and USATF/BQ certification.
 */
export function computePrScore(params: {
  distanceMiles: number;
  totalGainFt: number;
  netChangeFt: number;
  avgStartTempF?: number;
  avgHumidityPct?: number;
  isUsatfCertified?: boolean;
}): number {
  const miles = Math.max(params.distanceMiles, 1);
  const gainPerMile = params.totalGainFt / miles;

  // Base score starts at 78
  let score = 78;

  // Climb penalty: 0 ft/mi -> +6 bonus, 20 ft/mi -> -4, 60 ft/mi -> -24, 100+ ft/mi -> -36
  if (gainPerMile <= 12) {
    score += Math.round((12 - gainPerMile) * 0.5);
  } else {
    score -= Math.min(36, Math.round((gainPerMile - 12) * 0.45));
  }

  // Net elevation bonus/penalty (moderate net downhill is fastest; extreme downhill shreds quads)
  const netPerMile = params.netChangeFt / miles;
  if (netPerMile < -5) {
    // Net downhill bonus capped at +10
    score += Math.min(10, Math.round(Math.abs(netPerMile) * 0.25));
  } else if (netPerMile > 5) {
    // Net uphill penalty
    score -= Math.min(16, Math.round(netPerMile * 0.35));
  }

  // Historical weather factor
  if (typeof params.avgStartTempF === "number") {
    const t = params.avgStartTempF;
    if (t >= 40 && t <= 53) {
      score += 6;
    } else if (t > 53 && t <= 60) {
      score += 2;
    } else if (t > 60) {
      score -= Math.min(16, Math.round((t - 60) * 0.9));
    } else if (t < 36) {
      score -= Math.min(6, Math.round((36 - t) * 0.5));
    }
  }

  if (typeof params.avgHumidityPct === "number" && params.avgHumidityPct > 78) {
    score -= Math.min(6, Math.round((params.avgHumidityPct - 78) * 0.35));
  }

  if (params.isUsatfCertified) {
    score += 4;
  }

  return Math.max(20, Math.min(99, Math.round(score)));
}

export function advertisedMilesForCategory(category: DistanceCategory): number {
  switch (category) {
    case "marathon":
      return 26.2;
    case "half_marathon":
      return 13.1;
    case "10k":
      return 6.21;
    case "5k":
      return 3.11;
    case "ultra":
      return 31.07;
    default:
      return 13.1;
  }
}

/**
 * Parses GPX XML text, stripping all timestamps/HR/cadence/author fields
 * so crowdsourced runner uploads remain privacy-safe.
 */
export function parseGpxTrackPoints(gpxXml: string): GpxTrackPoint[] {
  const points: GpxTrackPoint[] = [];
  // Matches both <trkpt lat="..." lon="...">...<ele>...</ele>...</trkpt> and self-closing or reversed attr order
  const trkptRegex = /<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/gi;
  let match: RegExpExecArray | null;

  while ((match = trkptRegex.exec(gpxXml)) !== null) {
    const attrs = match[1];
    const body = match[2];

    const latMatch = /\blat=["']([^"']+)["']/i.exec(attrs);
    const lonMatch = /\blon=["']([^"']+)["']/i.exec(attrs);
    if (!latMatch || !lonMatch) continue;

    const lat = Number.parseFloat(latMatch[1]);
    const lng = Number.parseFloat(lonMatch[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const eleMatch = /<ele>\s*([^<\s]+)\s*<\/ele>/i.exec(body);
    const eleMeters = eleMatch ? Number.parseFloat(eleMatch[1]) : 0;

    points.push({
      lat,
      lng,
      eleMeters: Number.isFinite(eleMeters) ? eleMeters : 0,
    });
  }

  return points;
}

/**
 * Moving-average elevation smoother to dampen barometric/GPS altitude jitter.
 */
function smoothElevations(points: GpxTrackPoint[], windowRadius = 2): number[] {
  return points.map((_, idx) => {
    let sum = 0;
    let count = 0;
    for (let j = Math.max(0, idx - windowRadius); j <= Math.min(points.length - 1, idx + windowRadius); j++) {
      sum += points[j].eleMeters;
      count++;
    }
    return sum / Math.max(count, 1);
  });
}

/**
 * Parses KML `<coordinates>lng,lat[,ele] ...</coordinates>` (including Google My Maps exports)
 * choosing the longest LineString track in the document.
 */
export function parseKmlTrackPoints(kmlXml: string): GpxTrackPoint[] {
  const coordBlocks = Array.from(kmlXml.matchAll(/<coordinates[^>]*>([\s\S]*?)<\/coordinates>/gi));
  let bestTrack: GpxTrackPoint[] = [];

  for (const match of coordBlocks) {
    const rawTokens = match[1].trim().split(/\s+/);
    const pts: GpxTrackPoint[] = [];
    for (const token of rawTokens) {
      const parts = token.split(",");
      if (parts.length < 2) continue;
      const lng = Number.parseFloat(parts[0]);
      const lat = Number.parseFloat(parts[1]);
      const ele = parts[2] ? Number.parseFloat(parts[2]) : 0;
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        pts.push({ lat, lng, eleMeters: Number.isFinite(ele) ? ele : 0 });
      }
    }
    if (pts.length > bestTrack.length) {
      bestTrack = pts;
    }
  }

  return bestTrack;
}

/**
 * Enriches a 2D track (e.g. from Google My Maps KML with ele=0) using Open-Meteo's
 * free Elevation API in a single batched request (up to 90 sampled points).
 */
export async function enrichTrackElevationsIfMissing(
  points: GpxTrackPoint[]
): Promise<GpxTrackPoint[]> {
  if (points.length < 2) return points;
  const hasRealElevation = points.some((p) => Math.abs(p.eleMeters) > 0.5);
  if (hasRealElevation) return points;

  const sampleCount = Math.min(85, points.length);
  const step = (points.length - 1) / Math.max(1, sampleCount - 1);
  const sampledIndices: number[] = [];
  for (let i = 0; i < sampleCount; i++) {
    sampledIndices.push(Math.min(points.length - 1, Math.round(i * step)));
  }

  const lats = sampledIndices.map((idx) => points[idx].lat.toFixed(5)).join(",");
  const lngs = sampledIndices.map((idx) => points[idx].lng.toFixed(5)).join(",");

  try {
    const res = await fetch(
      `https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lngs}`
    );
    if (!res.ok) return points;
    const data = (await res.json()) as { elevation?: number[] };
    const eles = data.elevation;
    if (!Array.isArray(eles) || eles.length !== sampledIndices.length) return points;

    // Return the sampled points with real DEM elevations
    return sampledIndices.map((idx, i) => ({
      lat: points[idx].lat,
      lng: points[idx].lng,
      eleMeters: Number.isFinite(eles[i]) ? eles[i] : 0,
    }));
  } catch {
    return points;
  }
}

export function analyzeTrackPoints(
  rawPoints: GpxTrackPoint[],
  options?: {
    distanceCategory?: DistanceCategory;
    avgStartTempF?: number;
    avgHumidityPct?: number;
    isUsatfCertified?: boolean;
  }
): GpxAnalysisResult {
  if (rawPoints.length < 2) {
    throw new Error("Course track must contain at least 2 valid coordinate points.");
  }

  const smoothedEleMeters = smoothElevations(rawPoints, rawPoints.length > 20 ? 2 : 1);

  let cumulativeMeters = 0;
  let totalGainMeters = 0;
  let totalLossMeters = 0;
  let maxGradePct = 0;

  const cumulativeMilesArr: number[] = [0];
  const gradesArr: number[] = [0];

  for (let i = 1; i < rawPoints.length; i++) {
    const segDist = haversineMeters(
      rawPoints[i - 1].lat,
      rawPoints[i - 1].lng,
      rawPoints[i].lat,
      rawPoints[i].lng
    );
    cumulativeMeters += segDist;
    cumulativeMilesArr.push(cumulativeMeters * METERS_TO_MILES);

    const dEle = smoothedEleMeters[i] - smoothedEleMeters[i - 1];
    if (dEle > 0.4) {
      totalGainMeters += dEle;
    } else if (dEle < -0.4) {
      totalLossMeters += Math.abs(dEle);
    }

    const gradePct = segDist >= 15 ? (dEle / segDist) * 100 : 0;
    const clampedGrade = Math.max(-25, Math.min(25, gradePct));
    gradesArr.push(clampedGrade);
    if (Math.abs(clampedGrade) > maxGradePct) {
      maxGradePct = Math.abs(clampedGrade);
    }
  }

  const measuredMiles = Number((cumulativeMeters * METERS_TO_MILES).toFixed(2));
  const inferredCategory: DistanceCategory =
    options?.distanceCategory ??
    (measuredMiles > 20 ? "marathon" : measuredMiles > 9 ? "half_marathon" : measuredMiles > 4.5 ? "10k" : "5k");
  const advertisedMiles = advertisedMilesForCategory(inferredCategory);
  const watchTaxMiles = Number((measuredMiles - advertisedMiles).toFixed(2));

  const totalGainFt = Math.round(totalGainMeters * METERS_TO_FEET);
  const totalLossFt = Math.round(totalLossMeters * METERS_TO_FEET);
  const netChangeFt = Math.round(
    (smoothedEleMeters[smoothedEleMeters.length - 1] - smoothedEleMeters[0]) * METERS_TO_FEET
  );
  const gainPerMileFt = Number((totalGainFt / Math.max(measuredMiles, 0.5)).toFixed(1));

  const targetSamples = Math.min(60, rawPoints.length);
  const step = (rawPoints.length - 1) / Math.max(1, targetSamples - 1);
  const elevationProfile: ElevationPoint[] = [];
  for (let s = 0; s < targetSamples; s++) {
    const idx = Math.min(rawPoints.length - 1, Math.round(s * step));
    elevationProfile.push({
      mile: Number(cumulativeMilesArr[idx].toFixed(2)),
      elevationFt: Math.round(smoothedEleMeters[idx] * METERS_TO_FEET),
      gradePct: Number(gradesArr[idx].toFixed(1)),
      lat: Number(rawPoints[idx].lat.toFixed(5)),
      lng: Number(rawPoints[idx].lng.toFixed(5)),
    });
  }

  const geoSamples = Math.min(250, rawPoints.length);
  const geoStep = (rawPoints.length - 1) / Math.max(1, geoSamples - 1);
  const coordinates: [number, number][] = [];
  for (let s = 0; s < geoSamples; s++) {
    const idx = Math.min(rawPoints.length - 1, Math.round(s * geoStep));
    coordinates.push([Number(rawPoints[idx].lng.toFixed(5)), Number(rawPoints[idx].lat.toFixed(5))]);
  }

  const prScore = computePrScore({
    distanceMiles: measuredMiles,
    totalGainFt,
    netChangeFt,
    avgStartTempF: options?.avgStartTempF ?? 49,
    avgHumidityPct: options?.avgHumidityPct ?? 60,
    isUsatfCertified: options?.isUsatfCertified ?? true,
  });

  const difficultyLabel =
    gainPerMileFt < 15
      ? "Pancake Flat"
      : gainPerMileFt < 35
      ? "Fast & Gently Rolling"
      : gainPerMileFt < 65
      ? "Honest Rollers"
      : "Challenging Climb";

  return {
    pointCount: rawPoints.length,
    measuredMiles,
    advertisedMiles,
    watchTaxMiles,
    totalGainFt,
    totalLossFt,
    netChangeFt,
    maxGradePct: Number(maxGradePct.toFixed(1)),
    gainPerMileFt,
    prScore,
    difficultyLabel,
    privacySanitized: true,
    geojson: {
      type: "LineString",
      coordinates,
    },
    elevationProfile,
  };
}

export function analyzeGpxXml(
  gpxXml: string,
  options?: {
    distanceCategory?: DistanceCategory;
    avgStartTempF?: number;
    avgHumidityPct?: number;
    isUsatfCertified?: boolean;
  }
): GpxAnalysisResult {
  const rawPoints = parseGpxTrackPoints(gpxXml);
  if (rawPoints.length < 2) {
    throw new Error("GPX file must contain at least 2 valid <trkpt> points.");
  }
  return analyzeTrackPoints(rawPoints, options);
}

/**
 * Generates a realistic sample GPX string (Bayshore-style Michigan lakeside half marathon)
 * so users can test the GPX Lab with a single click.
 */
export function generateSampleHalfMarathonGpx(): string {
  const startLat = 44.7631;
  const startLng = -85.6206;
  const points: string[] = [];
  const totalPts = 66; // ~0.2 miles per point -> ~13.22 mi ("watch tax" +0.12 mi)

  for (let i = 0; i <= totalPts; i++) {
    const progress = i / totalPts;
    // Out-and-back along Old Mission Peninsula
    const leg = progress <= 0.5 ? progress * 2 : (1 - progress) * 2;
    const lat = startLat + leg * 0.0955;
    const lng = startLng + leg * 0.015 + Math.sin(progress * Math.PI * 4) * 0.0018;
    // Subtle rolling lakeside profile in meters (~185m - 196m)
    const ele = 186 + Math.sin(progress * Math.PI * 6) * 4.2 + (progress > 0.35 && progress < 0.65 ? 5.5 : 0);
    points.push(
      `      <trkpt lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}"><ele>${ele.toFixed(1)}</ele><time>2026-05-23T11:${String(
        Math.floor((i * 1.6) % 60)
      ).padStart(2, "0")}:00Z</time></trkpt>`
    );
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Garmin Forerunner 965">
  <metadata><name>Bayshore Half Marathon — Sample Runner GPX</name></metadata>
  <trk>
    <name>Bayshore Half 2026</name>
    <trkseg>
${points.join("\n")}
    </trkseg>
  </trk>
</gpx>`;
}
