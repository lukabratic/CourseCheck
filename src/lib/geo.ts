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
