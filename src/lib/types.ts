export type DistanceCategory = "marathon" | "half_marathon" | "10k" | "5k" | "ultra" | "other";
export type SurfaceType = "road" | "trail" | "mixed" | "track";
export type CourseShape = "loop" | "point_to_point" | "out_and_back" | "multi_loop";
export type HeatRisk = "ideal" | "cool" | "moderate" | "warm" | "hot";

export interface ElevationPoint {
  mile: number;
  elevationFt: number;
  gradePct: number;
  lat: number;
  lng: number;
}

export interface CourseGeoJson {
  type: "LineString";
  coordinates: [number, number][]; // [lng, lat]
}

export interface RaceWeatherProfile {
  sampleYears: number;
  avgStartTempF: number;
  avgFinishTempF: number;
  avgHumidityPct: number;
  precipChancePct: number;
  avgWindMph: number;
  heatRisk: HeatRisk;
}

export interface RaceEventSummary {
  id: string;
  name: string;
  distanceCategory: DistanceCategory;
  distanceMiles: number;
  startTimeLocal: string;
  cutoffMinutes: number;
  elevationGainFt: number;
  elevationLossFt: number;
  netElevationFt: number;
  maxGradePct: number;
  avgWatchDistanceMi: number;
  prScore: number;
}

export interface RaceCourseData {
  id: string;
  distanceCategory: DistanceCategory;
  source: "curated" | "user_gpx" | "director";
  hasCourseTrack: boolean;
  geojson: CourseGeoJson;
  elevationProfile: ElevationPoint[];
  totalGainFt: number;
  totalLossFt: number;
  netChangeFt: number;
  maxGradePct: number;
  measuredMiles: number;
  verified: boolean;
}

export interface RaceReview {
  id: string;
  seriesId: string;
  editionYear: number;
  distanceCategory: DistanceCategory;
  runnerName: string;
  runnerLocation?: string;
  finishTimeSec?: number;
  wasPr: boolean;
  wouldRunAgain: boolean;
  likedRace?: boolean;
  isRerun?: boolean;
  likesCount?: number;
  ratingOverall: number; // 0.5 - 5.0 half-star scale
  ratingCourseTruth: number;
  ratingCrowdSupport: number;
  ratingLogistics: number;
  ratingAidStations: number;
  ratingSwagMedal: number;
  watchDistanceMi?: number;
  headline: string;
  pros: string;
  cons: string;
  raceMorningTip: string;
  createdAt: string;
}

export interface DimensionAverages {
  courseTruth: number;
  crowdSupport: number;
  logistics: number;
  aidStations: number;
  swagMedal: number;
  wouldRunAgainPct: number;
}

export interface RatingHistogramBucket {
  stars: number; // 0.5, 1.0, 1.5, ..., 5.0
  count: number;
}

export interface RaceListItem {
  raceSlug: string;
  curatorNote?: string;
}

export interface RaceList {
  id: string;
  slug: string;
  title: string;
  description: string;
  curatorName: string;
  curatorHandle: string;
  isRanked: boolean;
  tags: string[];
  likesCount: number;
  items: RaceListItem[];
  createdAt: string;
  isCustom?: boolean;
}

export interface UserRaceState {
  hasRun: boolean;
  isLiked: boolean;
  isBucketList: boolean;
  starRating: number | null; // 0.5 - 5.0
}

export interface RaceScoutingReport {
  id: string;
  slug: string;
  name: string;
  city: string;
  state: string;
  region: "Northeast" | "Midwest" | "South" | "West";
  latitude: number;
  longitude: number;
  surfaceType: SurfaceType;
  courseShape: CourseShape;
  isBqQualifier: boolean;
  isUsatfCertified: boolean;
  isCuratedTop100: boolean;
  directorVerified?: boolean;
  claimedByDirector?: string;
  externalSource: "curated" | "runsignup" | "community";
  websiteUrl: string;
  officialCourseMapUrl?: string;
  heroTagline: string;
  courseSummary: string;
  parkingNotes: string;
  shuttleNotes: string;
  portaPottyNotes: string;
  aidStationNotes: string;
  medalSwagNotes: string;
  prScore: number;
  overallRating: number;
  reviewCount: number;
  totalLogsCount: number;
  totalLikesCount: number;
  ratingHistogram: RatingHistogramBucket[];
  nextEdition: {
    year: number;
    raceDate: string; // YYYY-MM-DD
    registrationUrl: string;
    affiliateUrl: string;
    priceMinUsd: number;
    priceMaxUsd: number;
    estimatedFinishers: number;
    status: "open" | "sold_out" | "lottery" | "upcoming";
    runsignupRaceId?: number;
  };
  events: RaceEventSummary[];
  weather: RaceWeatherProfile;
  course: RaceCourseData;
  reviews: RaceReview[];
  dimensionAverages: DimensionAverages;
}

export interface RaceFilterParams {
  query?: string;
  distance?: DistanceCategory | "all";
  region?: string;
  state?: string;
  month?: number; // 1-12
  bqOnly?: boolean;
  maxGainFt?: number;
  minPrScore?: number;
  maxStartTempF?: number;
  nearLat?: number;
  nearLng?: number;
  radiusMiles?: number;
  sort?: "pr_score" | "rating" | "date" | "flattest" | "crowds" | "nearest";
}

export interface RunnerSessionUser {
  id: string;
  email: string;
  name: string;
  handle: string;
  homeCity?: string;
  homeState?: string;
  bio?: string;
  stravaConnected: boolean;
}

export interface StravaRaceCandidate {
  stravaActivityId: string;
  name: string;
  startDate: string; // YYYY-MM-DD
  distanceMiles: number;
  movingTimeSec: number;
  elevationGainFt: number;
  city?: string;
  state?: string;
  startLat?: number;
  startLng?: number;
  inferredCategory: DistanceCategory;
  matchedRaceSlug?: string;
  matchedRaceName?: string;
  watchTaxMiles?: number;
  hasGpxStream: boolean;
}

export interface PublicRunnerProfile {
  handle: string;
  name: string;
  location: string;
  bio: string;
  stravaConnected: boolean;
  fourFavorites: string[];
  racesRunSlugs: string[];
  bucketListSlugs: string[];
  diaryLogs: RunnerRaceLogEntry[];
}

export interface RunnerRaceLogEntry {
  id: string;
  seriesSlug?: string;
  raceName: string;
  state: string;
  editionYear: number;
  distanceCategory: DistanceCategory;
  finishTimeSec: number;
  isPr: boolean;
  starRating?: number;
  likedRace?: boolean;
  isRerun?: boolean;
  notes?: string;
}

export function formatDistanceLabel(category: DistanceCategory): string {
  switch (category) {
    case "marathon":
      return "Full Marathon";
    case "half_marathon":
      return "Half Marathon";
    case "10k":
      return "10K";
    case "5k":
      return "5K";
    case "ultra":
      return "Ultra";
    default:
      return "Other";
  }
}

export function formatDurationSec(totalSec?: number): string {
  if (!totalSec || totalSec <= 0) return "—";
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = Math.floor(totalSec % 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function formatPacePerMile(totalSec: number, miles: number): string {
  if (!totalSec || !miles) return "—";
  const paceSec = Math.round(totalSec / miles);
  const mins = Math.floor(paceSec / 60);
  const secs = paceSec % 60;
  return `${mins}:${String(secs).padStart(2, "0")}/mi`;
}
