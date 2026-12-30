import type { DistanceCategory } from "@/lib/types";

export interface RunSignupEventRaw {
  event_id: number;
  name: string;
  distance?: string;
  start_time?: string;
  registration_periods?: Array<{
    race_fee?: string;
  }>;
}

export interface RunSignupRaceRaw {
  race: {
    race_id: number;
    name: string;
    url: string;
    external_race_url?: string;
    next_date?: string;
    last_date?: string;
    description?: string;
    address?: {
      city?: string;
      state?: string;
      country_code?: string;
      zipcode?: string;
    };
    events?: RunSignupEventRaw[];
  };
}

export interface NormalizedRunSignupRace {
  externalSeriesKey: string;
  slug: string;
  runsignupRaceId: number;
  name: string;
  city: string;
  state: string;
  country: string;
  raceDate: string;
  year: number;
  descriptionExcerpt: string;
  registrationUrl: string;
  affiliateUrl: string;
  priceMinUsd: number | null;
  priceMaxUsd: number | null;
  events: Array<{
    name: string;
    distanceCategory: DistanceCategory;
    distanceMiles: number;
    startTimeLocal: string | null;
  }>;
}

const NOISE_RACE_PATTERNS = [
  /\bvirtual\b/i,
  /\bcharity\s+(team|bib|entry|partner|program)\b/i,
  /\bteam\s+(determination|in\s+training|world\s+vision|for\s+kids|rmhc)\b/i,
  /\bsemper\s+fi\b/i,
  /\breservation\s+system\b/i,
  /\bfundraising\s+(team|portal|page)\b/i,
  /\btraining\s+(program|group|clinic|plan)\b/i,
  /\b(volunteer\s+registration|parking\s+pass|bus\s+pass|expo\s+only|membership)\b/i,
  // Cookie-cutter weekly park-loop series mills that flood RunSignup state listings
  /\bus\s+road\s+running\b/i,
  /\bmedal\s+madness\b/i,
  /\b(5k|10k).{0,18}13\.1m?\b.*\([0-9]{2}(\/[0-9]{2})?\)\s*$/i,
  /\b5k,?\s*10k,?\s*&?\s*13\.1m?\s+(at|,)\b/i,
];

/**
 * Filters out charity fundraising sub-portals, virtual challenges, training groups,
 * auxiliary pass pages, and cookie-cutter weekly loop mills (e.g. US Road Running).
 */
export function isNoiseRunSignupRace(name: string, description?: string): boolean {
  if (NOISE_RACE_PATTERNS.some((re) => re.test(name))) {
    return true;
  }
  if (
    description &&
    /\b(this is a virtual (race|run|event)|charity team registration|us road running races are built for runners)\b/i.test(
      description
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Strips HTML cleanly and trims at a complete sentence or word boundary (never mid-word!).
 */
export function stripHtmlToExcerpt(html?: string, maxLen = 460): string {
  if (!html) return "";
  const plain = html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6])>/gi, ". ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/([.!?])\s*\./g, "$1")
    .replace(/\s+/g, " ")
    .trim();

  if (plain.length <= maxLen) return plain;

  const slice = plain.slice(0, maxLen);
  // Prefer ending on a clean sentence boundary if one exists past 55% of maxLen
  const sentenceEnd = Math.max(
    slice.lastIndexOf(". "),
    slice.lastIndexOf("! "),
    slice.lastIndexOf("? ")
  );
  if (sentenceEnd >= Math.floor(maxLen * 0.55)) {
    return slice.slice(0, sentenceEnd + 1).trim();
  }

  // Otherwise break cleanly at the last whole word boundary
  const lastSpace = slice.lastIndexOf(" ");
  const cleanCut = lastSpace > 40 ? slice.slice(0, lastSpace) : slice;
  return `${cleanCut.replace(/[,;:\-]+$/, "").trimEnd()}…`;
}

export interface RunSignupSyncOptions {
  apiKey?: string;
  apiSecret?: string;
  affiliateToken?: string;
  state?: string;
  startDate?: string; // YYYY-MM-DD
  endDate?: string;
  page?: number;
  resultsPerPage?: number;
  onlyHalfAndFull?: boolean;
}

/**
 * Appends RunSignup's `aflt_token` query parameter so CourseCheck earns
 * RunSignup's 15% processing-fee affiliate share on registrations.
 */
export function buildRunSignupAffiliateUrl(raceUrl: string, affiliateToken?: string): string {
  const token = affiliateToken?.trim();
  if (!token) return raceUrl;
  try {
    const parsed = new URL(raceUrl);
    if (!parsed.searchParams.has("aflt_token")) {
      parsed.searchParams.set("aflt_token", token);
    }
    return parsed.toString();
  } catch {
    const separator = raceUrl.includes("?") ? "&" : "?";
    return `${raceUrl}${separator}aflt_token=${encodeURIComponent(token)}`;
  }
}

export function slugifyRaceName(name: string, city: string, state: string): string {
  const base = `${name}-${city}-${state}`
    .toLowerCase()
    .replace(/\b20\d{2}\b/g, "") // strip year so slug stays canonical across editions
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base.slice(0, 80);
}

/**
 * Generates a stable deduplication key so annual RunSignup race IDs map back
 * to the same canonical Race Series.
 */
export function buildCanonicalSeriesKey(name: string, city: string, state: string): string {
  const normalizedName = name
    .toLowerCase()
    .replace(/\b(20\d{2}|\d+(st|nd|rd|th)\s+annual|annual)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return `rsu:${state.toLowerCase()}:${city.toLowerCase().trim()}:${normalizedName}`;
}

export function classifyEventDistance(
  eventName: string,
  distanceStr?: string
): { category: DistanceCategory; miles: number } {
  const combined = `${eventName} ${distanceStr ?? ""}`.toLowerCase();

  if (/\b(50k|50m|100k|100m|ultra|50\s*mile|100\s*mile)\b/.test(combined)) {
    return { category: "ultra", miles: 31.1 };
  }
  if (/\b(half\s*marathon|13\.1|21\.1\s*k|half)\b/.test(combined)) {
    return { category: "half_marathon", miles: 13.1 };
  }
  if (/\b(marathon|26\.2|42\.2\s*k)\b/.test(combined) && !/\bhalf\b/.test(combined)) {
    return { category: "marathon", miles: 26.2 };
  }
  if (/\b(10k|10\s*k|6\.2)\b/.test(combined)) {
    return { category: "10k", miles: 6.21 };
  }
  if (/\b(5k|5\s*k|3\.1)\b/.test(combined)) {
    return { category: "5k", miles: 3.11 };
  }

  // Fallback numeric check on distanceStr (RunSignup often reports e.g. "26.2 M" or "13.1 M")
  if (distanceStr) {
    const num = Number.parseFloat(distanceStr);
    if (Number.isFinite(num)) {
      const isKm = /k/i.test(distanceStr);
      const miles = isKm ? num * 0.621371 : num;
      if (miles >= 25 && miles <= 27) return { category: "marathon", miles: 26.2 };
      if (miles >= 12.5 && miles <= 13.8) return { category: "half_marathon", miles: 13.1 };
      if (miles >= 5.8 && miles <= 6.6) return { category: "10k", miles: 6.21 };
      if (miles >= 2.8 && miles <= 3.5) return { category: "5k", miles: 3.11 };
      if (miles > 27) return { category: "ultra", miles: Number(miles.toFixed(1)) };
    }
  }

  return { category: "other", miles: 0 };
}

function parseFeeUsd(feeStr?: string): number | null {
  if (!feeStr) return null;
  const cleaned = feeStr.replace(/[^0-9.]/g, "");
  const val = Number.parseFloat(cleaned);
  return Number.isFinite(val) ? Math.round(val) : null;
}

export function normalizeRunSignupRace(
  raw: RunSignupRaceRaw,
  affiliateToken?: string
): NormalizedRunSignupRace | null {
  const r = raw.race;
  if (!r || !r.name || !r.next_date) return null;
  if (isNoiseRunSignupRace(r.name, r.description)) return null;

  const city = r.address?.city?.trim() || "Unknown";
  const state = r.address?.state?.trim() || "US";
  const country = r.address?.country_code?.trim() || "US";
  const raceDate = r.next_date.slice(0, 10);
  const year = Number.parseInt(raceDate.slice(0, 4), 10) || new Date().getFullYear();

  const rawEvents = r.events ?? [];
  const normalizedEvents = rawEvents.map((ev) => {
    const { category, miles } = classifyEventDistance(ev.name, ev.distance);
    return {
      name: ev.name,
      distanceCategory: category,
      distanceMiles: miles,
      startTimeLocal: ev.start_time ?? null,
    };
  });

  const fees: number[] = [];
  for (const ev of rawEvents) {
    for (const period of ev.registration_periods ?? []) {
      const fee = parseFeeUsd(period.race_fee);
      if (fee !== null && fee > 0) fees.push(fee);
    }
  }

  const registrationUrl = r.url;
  return {
    externalSeriesKey: buildCanonicalSeriesKey(r.name, city, state),
    slug: slugifyRaceName(r.name, city, state),
    runsignupRaceId: r.race_id,
    name: r.name.replace(/\s*\b20\d{2}\b\s*/g, " ").replace(/\s+/g, " ").trim(),
    city,
    state,
    country,
    raceDate,
    year,
    descriptionExcerpt: stripHtmlToExcerpt(r.description, 460),
    registrationUrl,
    affiliateUrl: buildRunSignupAffiliateUrl(registrationUrl, affiliateToken),
    priceMinUsd: fees.length ? Math.min(...fees) : null,
    priceMaxUsd: fees.length ? Math.max(...fees) : null,
    events: normalizedEvents,
  };
}

/**
 * Fetches active upcoming races from RunSignup's Public REST API.
 * Supports Legacy API keys (`api_key`/`api_secret`), API v2 keys (`rsu_api_key` + `X-RSU-API-SECRET`),
 * and API Caller Registration credentials (`rsu_api_reg` + `X-RSU-API-REG-SECRET`).
 * Docs: https://www.runsignup.com/API
 */
export async function fetchRunSignupRaces(
  options: RunSignupSyncOptions = {}
): Promise<NormalizedRunSignupRace[]> {
  const buildBaseUrl = () => {
    const url = new URL("https://api.runsignup.com/rest/races");
    url.searchParams.set("format", "json");
    url.searchParams.set("events", "T");
    url.searchParams.set("only_partner_races", "F");
    url.searchParams.set("page", String(options.page ?? 1));
    url.searchParams.set("results_per_page", String(Math.min(1000, options.resultsPerPage ?? 100)));
    url.searchParams.set("sort", "date ASC");

    if (options.onlyHalfAndFull) {
      url.searchParams.set("min_distance", "13");
      url.searchParams.set("distance_units", "M");
    }

    if (options.affiliateToken) {
      url.searchParams.set("aflt_token", options.affiliateToken);
    }
    if (options.state) {
      url.searchParams.set("state", options.state);
    }
    if (options.startDate) {
      url.searchParams.set("start_date", options.startDate);
    }
    if (options.endDate) {
      url.searchParams.set("end_date", options.endDate);
    }
    return url;
  };

  const apiKey = options.apiKey?.trim();
  const apiSecret = options.apiSecret?.trim();

  const attempts: Array<{ label: string; url: URL; headers: Record<string, string> }> = [];
  if (apiKey && apiSecret) {
    // 1. Legacy API Key / Secret (query params)
    const legacyUrl = buildBaseUrl();
    legacyUrl.searchParams.set("api_key", apiKey);
    legacyUrl.searchParams.set("api_secret", apiSecret);
    attempts.push({ label: "legacy", url: legacyUrl, headers: { Accept: "application/json" } });

    // 2. RunSignup API Caller Registration (rsu_api_reg + X-RSU-API-REG-SECRET header)
    const callerRegUrl = buildBaseUrl();
    callerRegUrl.searchParams.set("rsu_api_reg", apiKey);
    attempts.push({
      label: "caller_reg",
      url: callerRegUrl,
      headers: { Accept: "application/json", "X-RSU-API-REG-SECRET": apiSecret },
    });

    // 3. RunSignup API v2 Key (rsu_api_key + X-RSU-API-SECRET header)
    const v2Url = buildBaseUrl();
    v2Url.searchParams.set("rsu_api_key", apiKey);
    attempts.push({
      label: "v2_key",
      url: v2Url,
      headers: { Accept: "application/json", "X-RSU-API-SECRET": apiSecret },
    });
  } else {
    attempts.push({ label: "public", url: buildBaseUrl(), headers: { Accept: "application/json" } });
  }

  let response: Response | null = null;
  let lastErrorText = "";

  for (const attempt of attempts) {
    const res = await fetch(attempt.url.toString(), {
      headers: attempt.headers,
      next: { revalidate: 3600 },
    });
    if (res.ok) {
      response = res;
      break;
    }
    lastErrorText = await res.text();
    if (res.status !== 401 && res.status !== 403) {
      throw new Error(`RunSignup API error (${res.status}): ${lastErrorText}`);
    }
  }

  if (!response) {
    throw new Error(
      `RunSignup API authentication failed across legacy, caller_reg, and v2_key modes (401): ${lastErrorText}`
    );
  }

  const payload = (await response.json()) as { races?: RunSignupRaceRaw[] };
  const races = (payload.races ?? [])
    .map((item) => normalizeRunSignupRace(item, options.affiliateToken))
    .filter((item): item is NormalizedRunSignupRace => item !== null);

  if (options.onlyHalfAndFull) {
    return races.filter((race) =>
      race.events.some(
        (ev) => ev.distanceCategory === "marathon" || ev.distanceCategory === "half_marathon"
      )
    );
  }

  return races;
}
