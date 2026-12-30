import {
  analyzeTrackPoints,
  enrichTrackElevationsIfMissing,
  parseGpxTrackPoints,
  parseKmlTrackPoints,
  type GpxAnalysisResult,
  type GpxTrackPoint,
} from "@/lib/pipelines/gpx";
import type { DistanceCategory } from "@/lib/types";

export interface CourseDiscoveryResult {
  analysis?: GpxAnalysisResult;
  sourceKind?: "gpx" | "kml" | "google_my_maps" | "ridewithgps" | "racejoy_gpx";
  sourceUrl?: string;
  officialCourseMapUrl?: string;
}

/**
 * Converts Google My Maps viewer URLs to their public KML download URL.
 * Example: https://www.google.com/maps/d/viewer?mid=1ABC... -> .../kml?mid=1ABC...&forcekml=1
 */
export function toGoogleMyMapsKmlUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (!u.hostname.includes("google.com") || !u.pathname.includes("/maps/d/")) {
      return null;
    }
    const mid = u.searchParams.get("mid");
    if (!mid) return null;
    return `https://www.google.com/maps/d/kml?mid=${encodeURIComponent(mid)}&forcekml=1`;
  } catch {
    return null;
  }
}

/**
 * Extracts RideWithGPS route ID from URLs like https://ridewithgps.com/routes/41234567
 */
export function extractRideWithGpsRouteId(url: string): string | null {
  const m = /ridewithgps\.com\/(?:routes|trips)\/(\d+)/i.exec(url);
  return m ? m[1] : null;
}

async function safeFetchText(url: string, timeoutMs = 8000): Promise<string | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": "CourseCheckBot/1.0 (+https://coursecheck.run)",
        Accept: "text/html,application/xml,application/json,text/xml,*/*",
      },
      redirect: "follow",
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Imports a course directly from a GPX URL, KML URL, Google My Maps URL, or RideWithGPS URL.
 * Automatically enriches 2D KMLs with real DEM elevations via Open-Meteo Elevation API.
 */
export async function importCourseFromUrl(
  inputUrl: string,
  options?: {
    distanceCategory?: DistanceCategory;
    avgStartTempF?: number;
    avgHumidityPct?: number;
    isUsatfCertified?: boolean;
  }
): Promise<CourseDiscoveryResult> {
  const url = inputUrl.trim();

  // 1. RideWithGPS JSON track
  const rwgpsId = extractRideWithGpsRouteId(url);
  if (rwgpsId) {
    const raw = await safeFetchText(`https://ridewithgps.com/routes/${rwgpsId}.json`);
    if (raw) {
      try {
        const json = JSON.parse(raw) as {
          track_points?: Array<{ x?: number; y?: number; e?: number }>;
        };
        const pts: GpxTrackPoint[] = (json.track_points ?? [])
          .filter((p) => typeof p.x === "number" && typeof p.y === "number")
          .map((p) => ({
            lat: p.y!,
            lng: p.x!,
            eleMeters: typeof p.e === "number" ? p.e : 0,
          }));
        if (pts.length >= 4) {
          const enriched = await enrichTrackElevationsIfMissing(pts);
          return {
            analysis: analyzeTrackPoints(enriched, options),
            sourceKind: "ridewithgps",
            sourceUrl: url,
            officialCourseMapUrl: url,
          };
        }
      } catch {
        // fall through
      }
    }
    return { officialCourseMapUrl: url };
  }

  // 2. Google My Maps -> public KML export
  const gMapsKml = toGoogleMyMapsKmlUrl(url);
  if (gMapsKml) {
    const kmlText = await safeFetchText(gMapsKml);
    if (kmlText) {
      const pts = parseKmlTrackPoints(kmlText);
      if (pts.length >= 4) {
        const enriched = await enrichTrackElevationsIfMissing(pts);
        return {
          analysis: analyzeTrackPoints(enriched, options),
          sourceKind: "google_my_maps",
          sourceUrl: gMapsKml,
          officialCourseMapUrl: url,
        };
      }
    }
    return { officialCourseMapUrl: url };
  }

  // 3. Direct GPX or KML file URL
  const text = await safeFetchText(url);
  if (text) {
    if (/<trkpt\b/i.test(text)) {
      const pts = parseGpxTrackPoints(text);
      if (pts.length >= 4) {
        const enriched = await enrichTrackElevationsIfMissing(pts);
        return {
          analysis: analyzeTrackPoints(enriched, options),
          sourceKind: "gpx",
          sourceUrl: url,
          officialCourseMapUrl: url,
        };
      }
    }
    if (/<kml\b/i.test(text) || /<coordinates\b/i.test(text)) {
      const pts = parseKmlTrackPoints(text);
      if (pts.length >= 4) {
        const enriched = await enrichTrackElevationsIfMissing(pts);
        return {
          analysis: analyzeTrackPoints(enriched, options),
          sourceKind: "kml",
          sourceUrl: url,
          officialCourseMapUrl: url,
        };
      }
    }
  }

  return { officialCourseMapUrl: url };
}

/**
 * Extracts candidate course URLs (GPX, KML, Google My Maps, RideWithGPS, PlotARoute, MapMyRun,
 * Strava Routes, or official course PDFs/pages) from a race webpage's HTML.
 */
export function extractCourseLinksFromHtml(html: string, baseUrl: string): {
  importableUrls: string[];
  officialMapUrl?: string;
} {
  const importable = new Set<string>();
  let officialMapUrl: string | undefined;

  const hrefRegex = /(?:href|src)=["']([^"']+)["']/gi;
  let m: RegExpExecArray | null;

  while ((m = hrefRegex.exec(html)) !== null) {
    const rawLink = m[1].trim().replace(/&amp;/g, "&");
    if (!rawLink || rawLink.startsWith("#") || rawLink.startsWith("javascript:")) continue;

    let abs: string;
    try {
      abs = new URL(rawLink, baseUrl).toString();
    } catch {
      continue;
    }

    if (
      /\.gpx(\?|$)/i.test(abs) ||
      /\.kml(\?|$)/i.test(abs) ||
      /google\.com\/maps\/d\//i.test(abs) ||
      /ridewithgps\.com\/routes\/\d+/i.test(abs)
    ) {
      importable.add(abs);
      if (!officialMapUrl) officialMapUrl = abs;
      continue;
    }

    if (
      !officialMapUrl &&
      (/plotaroute\.com\/route\//i.test(abs) ||
        /mapmyrun\.com\/routes\//i.test(abs) ||
        /strava\.com\/routes\//i.test(abs) ||
        /certifiedroadraces\.com\/certificate/i.test(abs) ||
        /course[-_]?map/i.test(abs) ||
        /\/course(\/|$|\?)/i.test(abs))
    ) {
      officialMapUrl = abs;
    }
  }

  return {
    importableUrls: Array.from(importable),
    officialMapUrl,
  };
}

/**
 * Fetches RunSignup's detailed `GET /rest/race/:race_id` endpoint to inspect
 * RaceJoy GPX/map fields and external race website URL, then attempts automatic
 * GPX/KML/Google My Maps/RideWithGPS course extraction!
 */
export async function discoverCourseForRace(params: {
  runsignupRaceId?: number | null;
  websiteUrl?: string | null;
  distanceCategory?: DistanceCategory;
  avgStartTempF?: number;
  avgHumidityPct?: number;
  isUsatfCertified?: boolean;
}): Promise<CourseDiscoveryResult> {
  const candidateImportUrls: string[] = [];
  const pagesToScan: string[] = [];
  let bestOfficialMapUrl: string | undefined;

  if (params.websiteUrl) {
    pagesToScan.push(params.websiteUrl);
  }

  // 1. Check RunSignup Get Race API for RaceJoy course files / external maps
  if (params.runsignupRaceId) {
    const apiKey = process.env.RUNSIGNUP_API_KEY?.trim();
    const apiSecret = process.env.RUNSIGNUP_API_SECRET?.trim();
    const base = `https://api.runsignup.com/rest/race/${params.runsignupRaceId}?format=json`;

    const headers: Record<string, string> = { Accept: "application/json" };
    let url = base;
    if (apiKey && apiSecret) {
      url = `${base}&rsu_api_reg=${encodeURIComponent(apiKey)}`;
      headers["X-RSU-API-REG-SECRET"] = apiSecret;
    }

    try {
      const res = await fetch(url, { headers });
      if (res.ok) {
        const data = (await res.json()) as {
          race?: {
            url?: string;
            external_race_url?: string;
            racejoy_uploaded_file_url?: string;
            racejoy_external_map_url?: string;
            description?: string;
          };
        };

        const r = data.race;
        if (r?.racejoy_uploaded_file_url) {
          candidateImportUrls.push(r.racejoy_uploaded_file_url);
          bestOfficialMapUrl = r.racejoy_uploaded_file_url;
        }
        if (r?.racejoy_external_map_url) {
          candidateImportUrls.push(r.racejoy_external_map_url);
          if (!bestOfficialMapUrl) bestOfficialMapUrl = r.racejoy_external_map_url;
        }
        if (r?.description) {
          const fromDesc = extractCourseLinksFromHtml(r.description, r.url ?? "https://runsignup.com");
          candidateImportUrls.push(...fromDesc.importableUrls);
          if (!bestOfficialMapUrl && fromDesc.officialMapUrl) {
            bestOfficialMapUrl = fromDesc.officialMapUrl;
          }
        }
        if (r?.external_race_url && !pagesToScan.includes(r.external_race_url)) {
          pagesToScan.unshift(r.external_race_url);
        }
        if (r?.url && !pagesToScan.includes(r.url)) {
          pagesToScan.push(r.url);
        }
      }
    } catch {
      // continue to webpage scan
    }
  }

  // 2. Scan up to 2 official race pages + 1 hop onto a discovered /course-map subpage
  const scannedPages = new Set<string>();
  const followUpCoursePages: string[] = [];

  for (const pageUrl of pagesToScan.slice(0, 2)) {
    scannedPages.add(pageUrl);
    const html = await safeFetchText(pageUrl, 6000);
    if (!html) continue;
    const found = extractCourseLinksFromHtml(html, pageUrl);
    for (const u of found.importableUrls) {
      if (!candidateImportUrls.includes(u)) candidateImportUrls.push(u);
    }
    if (found.officialMapUrl) {
      if (!bestOfficialMapUrl) bestOfficialMapUrl = found.officialMapUrl;
      if (
        !scannedPages.has(found.officialMapUrl) &&
        !/\.(pdf|png|jpg|jpeg|gpx|kml)(\?|$)/i.test(found.officialMapUrl) &&
        /(course|map)/i.test(found.officialMapUrl)
      ) {
        followUpCoursePages.push(found.officialMapUrl);
      }
    }
  }

  // 1-hop follow into the race's dedicated /course-map subpage if no GPX/KML was found on homepage
  if (candidateImportUrls.length === 0 && followUpCoursePages.length > 0) {
    const subUrl = followUpCoursePages[0];
    const subHtml = await safeFetchText(subUrl, 6000);
    if (subHtml) {
      const subFound = extractCourseLinksFromHtml(subHtml, subUrl);
      for (const u of subFound.importableUrls) {
        if (!candidateImportUrls.includes(u)) candidateImportUrls.push(u);
      }
      if (subFound.officialMapUrl) {
        bestOfficialMapUrl = subFound.officialMapUrl;
      }
    }
  }

  // 3. Try importing each discovered machine-readable course URL
  for (const candidate of candidateImportUrls.slice(0, 4)) {
    const imported = await importCourseFromUrl(candidate, {
      distanceCategory: params.distanceCategory,
      avgStartTempF: params.avgStartTempF,
      avgHumidityPct: params.avgHumidityPct,
      isUsatfCertified: params.isUsatfCertified,
    });
    if (imported.analysis) {
      return {
        ...imported,
        officialCourseMapUrl: imported.officialCourseMapUrl ?? bestOfficialMapUrl ?? candidate,
      };
    }
  }

  return {
    officialCourseMapUrl: bestOfficialMapUrl,
  };
}
