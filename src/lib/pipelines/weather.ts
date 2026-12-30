import type { HeatRisk, RaceWeatherProfile } from "@/lib/types";

export function classifyHeatRisk(avgStartTempF: number, avgHumidityPct: number): HeatRisk {
  if (avgStartTempF < 38) return "cool";
  if (avgStartTempF <= 53 && avgHumidityPct <= 75) return "ideal";
  if (avgStartTempF <= 61) return "moderate";
  if (avgStartTempF <= 70) return "warm";
  return "hot";
}

interface DailyArchivePayload {
  daily?: {
    time?: string[];
    temperature_2m_min?: Array<number | null>;
    temperature_2m_max?: Array<number | null>;
    precipitation_sum?: Array<number | null>;
    wind_speed_10m_max?: Array<number | null>;
    relative_humidity_2m_mean?: Array<number | null>;
  };
}

// Cache full 5-year daily archive per ~7-mile grid cell so multiple races in the same metro
// reuse a single Open-Meteo Archive request and never hit burst rate limits!
const archiveGridCache = new Map<string, DailyArchivePayload | null>();

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function dayOfYear(month: number, day: number): number {
  const daysInMonth = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let sum = day;
  for (let m = 1; m < month; m++) sum += daysInMonth[m];
  return sum;
}

/**
 * Fetches 5 full years (2020-2024) of historical daily weather in ONE single API request
 * per geographic grid cell, then averages the ±3-day window around the race's calendar date
 * (up to 35 historical race-morning observations!) for smooth, accurate, rate-limit-free climate stats.
 */
export async function fetchHistoricalRaceWeather(params: {
  latitude: number;
  longitude: number;
  raceDate: string; // YYYY-MM-DD
  yearsBack?: number;
}): Promise<RaceWeatherProfile> {
  const gridKey = `${params.latitude.toFixed(1)},${params.longitude.toFixed(1)}`;
  let archive = archiveGridCache.get(gridKey);

  if (archive === undefined) {
    const url = new URL("https://archive-api.open-meteo.com/v1/archive");
    url.searchParams.set("latitude", params.latitude.toFixed(3));
    url.searchParams.set("longitude", params.longitude.toFixed(3));
    url.searchParams.set("start_date", "2020-01-01");
    url.searchParams.set("end_date", "2024-12-31");
    url.searchParams.set(
      "daily",
      "temperature_2m_min,temperature_2m_max,precipitation_sum,wind_speed_10m_max,relative_humidity_2m_mean"
    );
    url.searchParams.set("temperature_unit", "fahrenheit");
    url.searchParams.set("wind_speed_unit", "mph");
    url.searchParams.set("timezone", "auto");

    let payload: DailyArchivePayload | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(url.toString()).catch(() => null);
      if (res && res.ok) {
        payload = (await res.json()) as DailyArchivePayload;
        break;
      }
      if (res?.status === 429) {
        await sleep(1200);
      } else {
        break;
      }
    }

    archiveGridCache.set(gridKey, payload);
    archive = payload;
    // Gentle pacing between distinct geographic grid fetches
    await sleep(150);
  }

  const parts = params.raceDate.split("-");
  const targetMonth = Number.parseInt(parts[1] ?? "10", 10) || 10;
  const targetDay = Number.parseInt(parts[2] ?? "15", 10) || 15;
  const targetDoy = dayOfYear(targetMonth, targetDay);

  const times = archive?.daily?.time ?? [];
  const mins = archive?.daily?.temperature_2m_min ?? [];
  const maxs = archive?.daily?.temperature_2m_max ?? [];
  const precips = archive?.daily?.precipitation_sum ?? [];
  const winds = archive?.daily?.wind_speed_10m_max ?? [];
  const hums = archive?.daily?.relative_humidity_2m_mean ?? [];

  const startTemps: number[] = [];
  const finishTemps: number[] = [];
  const humidities: number[] = [];
  const windArr: number[] = [];
  let rainDays = 0;
  let totalWindowDays = 0;

  for (let i = 0; i < times.length; i++) {
    const [, mStr, dStr] = times[i].split("-");
    const m = Number.parseInt(mStr, 10);
    const d = Number.parseInt(dStr, 10);
    const doy = dayOfYear(m, d);
    const diff = Math.min(Math.abs(doy - targetDoy), 365 - Math.abs(doy - targetDoy));
    if (diff > 3) continue;

    const tMin = mins[i];
    const tMax = maxs[i];
    if (typeof tMin !== "number" || typeof tMax !== "number") continue;

    totalWindowDays++;
    // 7 AM start sits just above overnight low; 11 AM finish sits ~60% toward daily high
    startTemps.push(tMin + 2.5);
    finishTemps.push(tMin + (tMax - tMin) * 0.6);

    const rh = hums[i];
    if (typeof rh === "number") humidities.push(rh);

    const w = winds[i];
    if (typeof w === "number") windArr.push(w * 0.65); // morning wind vs daily peak gust

    const p = precips[i];
    if (typeof p === "number" && p >= 2.0) rainDays++;
  }

  const avg = (arr: number[], fallback: number) =>
    arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : fallback;

  const avgStartTempF = avg(startTemps, 50);
  const avgFinishTempF = Math.max(avgStartTempF + 4, avg(finishTemps, avgStartTempF + 10));
  const avgHumidityPct = avg(humidities, 65);
  const avgWindMph = Math.max(3, avg(windArr, 8));
  const precipChancePct =
    totalWindowDays > 0 ? Math.round((rainDays / totalWindowDays) * 100) : 20;

  return {
    sampleYears: totalWindowDays > 0 ? 5 : 0,
    avgStartTempF,
    avgFinishTempF,
    avgHumidityPct,
    precipChancePct,
    avgWindMph,
    heatRisk: classifyHeatRisk(avgStartTempF, avgHumidityPct),
  };
}
