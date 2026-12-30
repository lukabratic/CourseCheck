import { haversineMeters } from "@/lib/pipelines/gpx";

export interface UsMetroHub {
  key: string;
  label: string;
  state: string;
  lat: number;
  lng: number;
}

export const US_METRO_HUBS: UsMetroHub[] = [
  { key: "nyc", label: "New York, NY", state: "NY", lat: 40.7128, lng: -74.006 },
  { key: "chicago", label: "Chicago, IL", state: "IL", lat: 41.8781, lng: -87.6298 },
  { key: "boston", label: "Boston, MA", state: "MA", lat: 42.3601, lng: -71.0589 },
  { key: "dc", label: "Washington, DC", state: "DC", lat: 38.9072, lng: -77.0369 },
  { key: "philly", label: "Philadelphia, PA", state: "PA", lat: 39.9526, lng: -75.1652 },
  { key: "atlanta", label: "Atlanta, GA", state: "GA", lat: 33.749, lng: -84.388 },
  { key: "austin", label: "Austin, TX", state: "TX", lat: 30.2672, lng: -97.7431 },
  { key: "houston", label: "Houston, TX", state: "TX", lat: 29.7604, lng: -95.3698 },
  { key: "dallas", label: "Dallas, TX", state: "TX", lat: 32.7767, lng: -96.797 },
  { key: "minneapolis", label: "Minneapolis, MN", state: "MN", lat: 44.9778, lng: -93.265 },
  { key: "indy", label: "Indianapolis, IN", state: "IN", lat: 39.7684, lng: -86.1581 },
  { key: "detroit", label: "Detroit, MI", state: "MI", lat: 42.3314, lng: -83.0458 },
  { key: "denver", label: "Denver, CO", state: "CO", lat: 39.7392, lng: -104.9903 },
  { key: "phoenix", label: "Phoenix, AZ", state: "AZ", lat: 33.4484, lng: -112.074 },
  { key: "sf", label: "San Francisco, CA", state: "CA", lat: 37.7749, lng: -122.4194 },
  { key: "la", label: "Los Angeles, CA", state: "CA", lat: 34.0522, lng: -118.2437 },
  { key: "seattle", label: "Seattle, WA", state: "WA", lat: 47.6062, lng: -122.3321 },
  { key: "portland", label: "Portland, OR", state: "OR", lat: 45.5152, lng: -122.6784 },
];

export const US_STATE_NAMES: Record<string, string> = {
  AL: "Alabama",
  AK: "Alaska",
  AZ: "Arizona",
  AR: "Arkansas",
  CA: "California",
  CO: "Colorado",
  CT: "Connecticut",
  DE: "Delaware",
  DC: "District of Columbia",
  FL: "Florida",
  GA: "Georgia",
  HI: "Hawaii",
  ID: "Idaho",
  IL: "Illinois",
  IN: "Indiana",
  IA: "Iowa",
  KS: "Kansas",
  KY: "Kentucky",
  LA: "Louisiana",
  ME: "Maine",
  MD: "Maryland",
  MA: "Massachusetts",
  MI: "Michigan",
  MN: "Minnesota",
  MS: "Mississippi",
  MO: "Missouri",
  MT: "Montana",
  NE: "Nebraska",
  NV: "Nevada",
  NH: "New Hampshire",
  NJ: "New Jersey",
  NM: "New Mexico",
  NY: "New York",
  NC: "North Carolina",
  ND: "North Dakota",
  OH: "Ohio",
  OK: "Oklahoma",
  OR: "Oregon",
  PA: "Pennsylvania",
  RI: "Rhode Island",
  SC: "South Carolina",
  SD: "South Dakota",
  TN: "Tennessee",
  TX: "Texas",
  UT: "Utah",
  VT: "Vermont",
  VA: "Virginia",
  WA: "Washington",
  WV: "West Virginia",
  WI: "Wisconsin",
  WY: "Wyoming",
};

export const US_STATE_CENTROIDS: Record<string, { lat: number; lng: number }> = {
  AL: { lat: 32.8067, lng: -86.7911 },
  AK: { lat: 61.3707, lng: -152.4044 },
  AZ: { lat: 33.7298, lng: -111.4312 },
  AR: { lat: 34.9697, lng: -92.3731 },
  CA: { lat: 36.1162, lng: -119.6816 },
  CO: { lat: 39.0598, lng: -105.3111 },
  CT: { lat: 41.5978, lng: -72.7554 },
  DE: { lat: 39.3185, lng: -75.5071 },
  DC: { lat: 38.9072, lng: -77.0369 },
  FL: { lat: 27.7663, lng: -81.6868 },
  GA: { lat: 33.0406, lng: -83.6431 },
  HI: { lat: 21.0943, lng: -157.4983 },
  ID: { lat: 44.2405, lng: -114.4788 },
  IL: { lat: 40.3495, lng: -88.9861 },
  IN: { lat: 39.8494, lng: -86.2583 },
  IA: { lat: 42.0115, lng: -93.2105 },
  KS: { lat: 38.5266, lng: -96.7265 },
  KY: { lat: 37.6681, lng: -84.6701 },
  LA: { lat: 31.1695, lng: -91.8678 },
  ME: { lat: 44.6939, lng: -69.3819 },
  MD: { lat: 39.0639, lng: -76.8021 },
  MA: { lat: 42.2302, lng: -71.5301 },
  MI: { lat: 43.3266, lng: -84.5361 },
  MN: { lat: 45.6945, lng: -93.9002 },
  MS: { lat: 32.7416, lng: -89.6787 },
  MO: { lat: 38.4561, lng: -92.2884 },
  MT: { lat: 46.9219, lng: -110.4544 },
  NE: { lat: 41.1254, lng: -98.2681 },
  NV: { lat: 38.3135, lng: -117.0554 },
  NH: { lat: 43.4525, lng: -71.5639 },
  NJ: { lat: 40.2989, lng: -74.521 },
  NM: { lat: 34.8405, lng: -106.2485 },
  NY: { lat: 42.1657, lng: -74.9481 },
  NC: { lat: 35.6301, lng: -79.8064 },
  ND: { lat: 47.5289, lng: -99.784 },
  OH: { lat: 40.3888, lng: -82.7649 },
  OK: { lat: 35.5653, lng: -96.9289 },
  OR: { lat: 44.572, lng: -122.0709 },
  PA: { lat: 40.5908, lng: -77.2098 },
  RI: { lat: 41.6809, lng: -71.5118 },
  SC: { lat: 33.8569, lng: -80.945 },
  SD: { lat: 44.2998, lng: -99.4388 },
  TN: { lat: 35.7478, lng: -86.6923 },
  TX: { lat: 31.0545, lng: -97.5635 },
  UT: { lat: 40.15, lng: -111.8624 },
  VT: { lat: 44.0459, lng: -72.7107 },
  VA: { lat: 37.7693, lng: -78.17 },
  WA: { lat: 47.4009, lng: -121.4905 },
  WV: { lat: 38.4912, lng: -80.9545 },
  WI: { lat: 44.2685, lng: -89.6165 },
  WY: { lat: 42.756, lng: -107.3025 },
};

const geocodeMemoryCache = new Map<string, { lat: number; lng: number }>();

/**
 * State-aware US city geocoder using Open-Meteo's free Geocoding API.
 * Strictly matches full state name (`admin1`) so duplicate city names like
 * Concord, NC or Elizabethtown, NC never land in California or Kentucky.
 */
export async function geocodeUsCity(
  city: string,
  stateCode: string
): Promise<{ lat: number; lng: number }> {
  const st = stateCode.trim().toUpperCase();
  const fullState = US_STATE_NAMES[st] ?? st;
  const cleanCity = city.trim().replace(/\s+/g, " ");
  const cacheKey = `${cleanCity.toLowerCase()},${st}`;

  const cached = geocodeMemoryCache.get(cacheKey);
  if (cached) return cached;

  try {
    const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
    url.searchParams.set("name", cleanCity);
    url.searchParams.set("count", "25");
    url.searchParams.set("language", "en");
    url.searchParams.set("format", "json");
    url.searchParams.set("countryCode", "US");

    const res = await fetch(url.toString());
    if (res.ok) {
      const data = (await res.json()) as {
        results?: Array<{
          name?: string;
          latitude: number;
          longitude: number;
          admin1?: string;
        }>;
      };

      const exactStateMatch = data.results?.find(
        (r) => r.admin1?.trim().toLowerCase() === fullState.toLowerCase()
      );

      if (exactStateMatch) {
        const coords = {
          lat: Number(exactStateMatch.latitude.toFixed(5)),
          lng: Number(exactStateMatch.longitude.toFixed(5)),
        };
        geocodeMemoryCache.set(cacheKey, coords);
        return coords;
      }
    }
  } catch {
    // fall back to state centroid below
  }

  const centroid = US_STATE_CENTROIDS[st] ?? { lat: 39.8283, lng: -98.5795 };
  geocodeMemoryCache.set(cacheKey, centroid);
  return centroid;
}

export function distanceMilesBetween(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  return Math.round(haversineMeters(lat1, lng1, lat2, lng2) * 0.000621371);
}

export function findMetroHub(key?: string): UsMetroHub | undefined {
  if (!key) return undefined;
  return US_METRO_HUBS.find((h) => h.key === key);
}
