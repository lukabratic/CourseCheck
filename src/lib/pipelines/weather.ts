import type { HeatRisk, RaceWeatherProfile } from "@/lib/types";

export function classifyHeatRisk(avgStartTempF: number, avgHumidityPct: number): HeatRisk {
  if (avgStartTempF < 38) return "cool";
  if (avgStartTempF <= 53 && avgHumidityPct <= 75) return "ideal";
  if (avgStartTempF <= 61) return "moderate";
  if (avgStartTempF <= 70) return "warm";
  return "hot";
}

/**
 * Fetches multi-year historical race-day weather from Open-Meteo's free Archive API
 * for any (lat, lng, YYYY-MM-DD) so race pages immediately show typical start/finish temps,
 * humidity, wind, and rain probability before any runner leaves a review.
 */
export async function fetchHistoricalRaceWeather(params: {
  latitude: number;
  longitude: number;
  raceDate: string; // YYYY-MM-DD
  yearsBack?: number;
}): Promise<RaceWeatherProfile> {
  const yearsBack = params.yearsBack ?? 5;
  const [, monthStr, dayStr] = params.raceDate.split("-");
  const currentYear = new Date().getFullYear();

  const startTemps: number[] = [];
  const finishTemps: number[] = [];
  const humidities: number[] = [];
  const winds: number[] = [];
  let rainDays = 0;

  for (let offset = 1; offset <= yearsBack; offset++) {
    const year = currentYear - offset;
    const targetDate = `${year}-${monthStr}-${dayStr}`;

    const url = new URL("https://archive-api.open-meteo.com/v1/archive");
    url.searchParams.set("latitude", params.latitude.toFixed(4));
    url.searchParams.set("longitude", params.longitude.toFixed(4));
    url.searchParams.set("start_date", targetDate);
    url.searchParams.set("end_date", targetDate);
    url.searchParams.set(
      "hourly",
      "temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m"
    );
    url.searchParams.set("temperature_unit", "fahrenheit");
    url.searchParams.set("wind_speed_unit", "mph");
    url.searchParams.set("timezone", "auto");

    const res = await fetch(url.toString());
    if (!res.ok) continue;

    const data = (await res.json()) as {
      hourly?: {
        temperature_2m?: number[];
        relative_humidity_2m?: number[];
        precipitation?: number[];
        wind_speed_10m?: number[];
      };
    };

    const temps = data.hourly?.temperature_2m;
    const hums = data.hourly?.relative_humidity_2m;
    const precips = data.hourly?.precipitation;
    const windArr = data.hourly?.wind_speed_10m;
    if (!temps || temps.length < 13) continue;

    // Approximate 7 AM start (index 7) and 11 AM finish (index 11)
    startTemps.push(temps[7]);
    finishTemps.push(temps[11]);
    if (hums?.[7] !== undefined) humidities.push(hums[7]);
    if (windArr?.[9] !== undefined) winds.push(windArr[9]);
    const raceWindowPrecip = (precips ?? []).slice(7, 13).reduce((acc, v) => acc + (v || 0), 0);
    if (raceWindowPrecip >= 0.5) rainDays++;
  }

  const avg = (arr: number[], fallback: number) =>
    arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : fallback;

  const avgStartTempF = avg(startTemps, 50);
  const avgFinishTempF = avg(finishTemps, 60);
  const avgHumidityPct = avg(humidities, 62);
  const avgWindMph = avg(winds, 8);
  const sampleCount = Math.max(startTemps.length, 1);
  const precipChancePct = Math.round((rainDays / sampleCount) * 100);

  return {
    sampleYears: startTemps.length,
    avgStartTempF,
    avgFinishTempF,
    avgHumidityPct,
    precipChancePct,
    avgWindMph,
    heatRisk: classifyHeatRisk(avgStartTempF, avgHumidityPct),
  };
}
