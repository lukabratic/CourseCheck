import { distanceMilesBetween, findMetroHub } from "@/lib/geo";
import type { DistanceCategory, RaceScoutingReport } from "@/lib/types";

export interface PrMatcherPreferences {
  distance: DistanceCategory;
  season: "any" | "spring" | "summer" | "fall" | "winter";
  bqRequired: boolean;
  maxStartTempF: number;
  crowdVibe: "any" | "electric" | "quiet";
  preferNetDownhill: boolean;
  homeHubKey?: string;
  maxTravelMiles?: number; // 0 or undefined = nationwide flight ok
}

export interface PrMatchResult {
  race: RaceScoutingReport;
  matchScore: number; // 0 - 100
  travelMiles?: number;
  reasons: string[];
  caveats: string[];
}

function getSeasonFromDate(isoDate: string): "spring" | "summer" | "fall" | "winter" {
  const month = Number.parseInt(isoDate.slice(5, 7), 10);
  if (month >= 3 && month <= 5) return "spring";
  if (month >= 6 && month <= 8) return "summer";
  if (month >= 9 && month <= 11) return "fall";
  return "winter";
}

export function matchPrRaces(
  races: RaceScoutingReport[],
  prefs: PrMatcherPreferences
): PrMatchResult[] {
  const hub = findMetroHub(prefs.homeHubKey);

  const candidates = races.filter((race) => {
    const hasDist = race.events.some((e) => e.distanceCategory === prefs.distance);
    if (!hasDist) return false;
    if (prefs.bqRequired && !race.isBqQualifier) return false;
    return true;
  });

  const scored: PrMatchResult[] = candidates.map((race) => {
    const ev =
      race.events.find((e) => e.distanceCategory === prefs.distance) ?? race.events[0];
    const reasons: string[] = [];
    const caveats: string[] = [];

    // Start from the event's objective PR Score (weighted 60%)
    let score = ev.prScore * 0.62 + 22;

    // 1. Season alignment
    const raceSeason = getSeasonFromDate(race.nextEdition.raceDate);
    if (prefs.season !== "any") {
      if (raceSeason === prefs.season) {
        score += 12;
        reasons.push(`Fits your ${prefs.season} racing window (${race.nextEdition.raceDate})`);
      } else {
        score -= 18;
        caveats.push(`Scheduled in ${raceSeason} rather than ${prefs.season}`);
      }
    }

    // 2. Historical weather check
    if (race.weather.avgStartTempF <= prefs.maxStartTempF) {
      score += 8;
      reasons.push(
        `Cool ${race.weather.avgStartTempF}°F historical start (${race.weather.heatRisk})`
      );
    } else {
      const over = race.weather.avgStartTempF - prefs.maxStartTempF;
      score -= Math.min(18, over * 1.5);
      caveats.push(
        `Typical start (${race.weather.avgStartTempF}°F) runs warmer than your ${prefs.maxStartTempF}°F target`
      );
    }

    // 3. Elevation & downhill preference
    if (ev.elevationGainFt <= 360) {
      reasons.push(`Very flat course (+${ev.elevationGainFt} ft total climb)`);
    } else if (ev.netElevationFt <= -100) {
      reasons.push(`Net downhill advantage (${ev.netElevationFt} ft net drop)`);
    } else if (ev.elevationGainFt >= 900) {
      caveats.push(`Hilly profile (+${ev.elevationGainFt} ft climb) may slow PR splits`);
    }

    if (prefs.preferNetDownhill && ev.netElevationFt <= -90) {
      score += 7;
    }

    // 4. Crowd & logistics vibe
    if (prefs.crowdVibe === "electric") {
      if (race.dimensionAverages.crowdSupport >= 4.5) {
        score += 7;
        reasons.push(`Electric crowd energy (${race.dimensionAverages.crowdSupport}/5)`);
      } else {
        score -= 6;
        caveats.push(`Quieter rural/scenic stretches (${race.dimensionAverages.crowdSupport}/5 crowds)`);
      }
    } else if (prefs.crowdVibe === "quiet") {
      if (race.nextEdition.estimatedFinishers <= 10000 && race.dimensionAverages.logistics >= 4.5) {
        score += 8;
        reasons.push(
          `Zero-stress logistics (${race.dimensionAverages.logistics}/5 · ${race.nextEdition.estimatedFinishers.toLocaleString()} finishers)`
        );
      } else if (race.nextEdition.estimatedFinishers > 20000) {
        score -= 7;
        caveats.push("Large big-city field requires early corral arrival");
      }
    }

    // 5. Travel distance from chosen metro hub
    let travelMiles: number | undefined;
    if (hub) {
      travelMiles = distanceMilesBetween(hub.lat, hub.lng, race.latitude, race.longitude);
      if (prefs.maxTravelMiles && prefs.maxTravelMiles > 0) {
        if (travelMiles <= prefs.maxTravelMiles) {
          score += 8;
          reasons.push(`Within range: ${travelMiles.toLocaleString()} mi from ${hub.label}`);
        } else {
          score -= Math.min(26, Math.round((travelMiles - prefs.maxTravelMiles) / 80));
          caveats.push(`${travelMiles.toLocaleString()} mi from ${hub.label} (flight/road trip)`);
        }
      } else if (travelMiles <= 350) {
        score += 4;
        reasons.push(`Drivable (${travelMiles} mi from ${hub.label})`);
      }
    }

    if (race.isBqQualifier && prefs.bqRequired) {
      reasons.push("USATF-certified Boston Qualifier");
    }

    return {
      race,
      matchScore: Math.max(15, Math.min(99, Math.round(score))),
      travelMiles,
      reasons: reasons.slice(0, 4),
      caveats: caveats.slice(0, 2),
    };
  });

  return scored.sort((a, b) => b.matchScore - a.matchScore);
}
