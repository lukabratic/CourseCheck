import { advertisedMilesForCategory, haversineMeters } from "@/lib/pipelines/gpx";
import type { DistanceCategory, RaceScoutingReport, StravaRaceCandidate } from "@/lib/types";

export interface StravaActivityRaw {
  id: number | string;
  name: string;
  type: string;
  sport_type?: string;
  workout_type?: number | null; // 1 === Race in Strava API
  start_date_local: string;
  distance: number; // meters
  moving_time: number; // seconds
  elapsed_time?: number;
  total_elevation_gain: number; // meters
  start_latlng?: [number, number] | null;
  location_city?: string | null;
  location_state?: string | null;
}

const METERS_TO_MILES = 0.000621371;
const METERS_TO_FEET = 3.28084;

export function isStravaOAuthConfigured(): boolean {
  return Boolean(process.env.STRAVA_CLIENT_ID && process.env.STRAVA_CLIENT_SECRET);
}

export function buildStravaAuthorizeUrl(stateToken: string): string {
  const clientId = process.env.STRAVA_CLIENT_ID ?? "";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const redirectUri = `${appUrl.replace(/\/$/, "")}/api/strava/callback`;

  const url = new URL("https://www.strava.com/oauth/authorize");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("approval_prompt", "auto");
  url.searchParams.set("scope", "read,activity:read_all");
  url.searchParams.set("state", stateToken);
  return url.toString();
}

export async function exchangeStravaCode(code: string): Promise<{
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  athlete: { id: number; firstname?: string; lastname?: string; city?: string; state?: string };
}> {
  const res = await fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.STRAVA_CLIENT_ID,
      client_secret: process.env.STRAVA_CLIENT_SECRET,
      code,
      grant_type: "authorization_code",
    }),
  });

  if (!res.ok) {
    throw new Error(`Strava token exchange failed (${res.status})`);
  }

  const data = (await res.json()) as {
    access_token: string;
    refresh_token: string;
    expires_at: number;
    athlete: { id: number; firstname?: string; lastname?: string; city?: string; state?: string };
  };

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: data.expires_at,
    athlete: data.athlete,
  };
}

export function inferDistanceCategoryFromMiles(miles: number): DistanceCategory {
  if (miles >= 28.5) return "ultra";
  if (miles >= 24.8 && miles <= 28.4) return "marathon";
  if (miles >= 12.2 && miles <= 14.2) return "half_marathon";
  if (miles >= 5.8 && miles <= 6.7) return "10k";
  if (miles >= 2.8 && miles <= 3.5) return "5k";
  return "other";
}

/**
 * Matches a raw Strava running activity against CourseCheck's canonical Race Series
 * using start coordinates (<= 25 miles) or normalized race name + distance match.
 */
export function matchStravaActivityToRace(
  activity: StravaActivityRaw,
  races: RaceScoutingReport[]
): StravaRaceCandidate {
  const distanceMiles = Number((activity.distance * METERS_TO_MILES).toFixed(2));
  const elevationGainFt = Math.round(activity.total_elevation_gain * METERS_TO_FEET);
  const inferredCategory = inferDistanceCategoryFromMiles(distanceMiles);
  const advertised = advertisedMilesForCategory(inferredCategory);
  const watchTaxMiles =
    inferredCategory !== "other" ? Number((distanceMiles - advertised).toFixed(2)) : undefined;

  const startLat = activity.start_latlng?.[0];
  const startLng = activity.start_latlng?.[1];
  const normalizedName = activity.name.toLowerCase();

  let bestMatch: RaceScoutingReport | undefined;

  for (const race of races) {
    const raceSupportsDistance =
      inferredCategory === "other" ||
      race.events.some((ev) => ev.distanceCategory === inferredCategory);
    if (!raceSupportsDistance) continue;

    // 1. Geographic proximity match (within 25 miles of race start)
    if (typeof startLat === "number" && typeof startLng === "number") {
      const distMeters = haversineMeters(startLat, startLng, race.latitude, race.longitude);
      if (distMeters <= 40234) {
        bestMatch = race;
        break;
      }
    }

    // 2. Fallback title keyword match (city or flagship race keyword)
    const cityHit = normalizedName.includes(race.city.toLowerCase());
    const coreKeyword = race.slug.split("-")[0];
    const keywordHit = coreKeyword.length >= 4 && normalizedName.includes(coreKeyword);
    if (cityHit || keywordHit) {
      bestMatch = race;
      break;
    }
  }

  return {
    stravaActivityId: String(activity.id),
    name: activity.name,
    startDate: activity.start_date_local.slice(0, 10),
    distanceMiles,
    movingTimeSec: activity.moving_time,
    elevationGainFt,
    city: activity.location_city ?? bestMatch?.city,
    state: activity.location_state ?? bestMatch?.state,
    startLat,
    startLng,
    inferredCategory,
    matchedRaceSlug: bestMatch?.slug,
    matchedRaceName: bestMatch?.name,
    watchTaxMiles,
    hasGpxStream: true,
  };
}

export async function fetchStravaRaceCandidates(
  accessToken: string,
  races: RaceScoutingReport[]
): Promise<StravaRaceCandidate[]> {
  const res = await fetch(
    "https://www.strava.com/api/v3/athlete/activities?per_page=60",
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error(`Strava activities fetch failed (${res.status})`);
  }

  const rawList = (await res.json()) as StravaActivityRaw[];
  const runRaces = rawList.filter((act) => {
    const isRun = act.type === "Run" || act.sport_type === "Run";
    if (!isRun) return false;
    const isTaggedRace = act.workout_type === 1;
    const miles = act.distance * METERS_TO_MILES;
    const isStandardRaceDist = inferDistanceCategoryFromMiles(miles) !== "other";
    return isTaggedRace || (isStandardRaceDist && /marathon|half|10k|5k|race/i.test(act.name));
  });

  return runRaces.map((act) => matchStravaActivityToRace(act, races));
}

/**
 * Realistic sample Strava race activities used when STRAVA_CLIENT_ID is not yet configured,
 * allowing runners to test the full 1-click Strava -> Diary/PR/GPX match workflow locally.
 */
export function getDemoStravaRaceCandidates(races: RaceScoutingReport[]): StravaRaceCandidate[] {
  const sampleRaw: StravaActivityRaw[] = [
    {
      id: 14920188211,
      name: "Bank of America Chicago Marathon 2026 — Sub-3:10 Breakthrough!",
      type: "Run",
      workout_type: 1,
      start_date_local: "2026-10-11T07:30:00Z",
      distance: 42744, // 26.56 mi (classic Chicago Loop GPS watch tax)
      moving_time: 11342, // 3:09:02
      total_elevation_gain: 78,
      start_latlng: [41.8762, -87.6241],
      location_city: "Chicago",
      location_state: "IL",
    },
    {
      id: 14311904402,
      name: "Eugene Half Marathon — Hayward Field Finish",
      type: "Run",
      workout_type: 1,
      start_date_local: "2026-04-26T07:00:00Z",
      distance: 21210, // 13.18 mi
      moving_time: 5265, // 1:27:45
      total_elevation_gain: 56,
      start_latlng: [44.0425, -123.071],
      location_city: "Eugene",
      location_state: "OR",
    },
    {
      id: 13880421910,
      name: "Aramco Houston Half Marathon 2026",
      type: "Run",
      workout_type: 1,
      start_date_local: "2026-01-18T07:00:00Z",
      distance: 21260, // 13.21 mi
      moving_time: 5390, // 1:29:50
      total_elevation_gain: 27,
      start_latlng: [29.7521, -95.358],
      location_city: "Houston",
      location_state: "TX",
    },
  ];

  return sampleRaw.map((raw) => matchStravaActivityToRace(raw, races));
}
