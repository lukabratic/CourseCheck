import { desc, eq } from "drizzle-orm";
import { SEED_RACES, computeDimensionAverages } from "@/data/seed-races";
import { SEED_LISTS } from "@/data/seed-lists";
import { getDb, hasDatabaseUrl } from "@/db";
import {
  raceCourses,
  raceEditions,
  raceEditSuggestions,
  raceEvents,
  raceLists,
  raceListItems,
  raceSeries,
  raceWeatherProfiles,
  reviews,
  userRaceStates,
} from "@/db/schema";
import { distanceMilesBetween } from "@/lib/geo";
import { computePrScore } from "@/lib/pipelines/gpx";
import type {
  CourseGeoJson,
  DistanceCategory,
  ElevationPoint,
  RaceFilterParams,
  RaceList,
  RaceReview,
  RaceScoutingReport,
  RatingHistogramBucket,
} from "@/lib/types";

// Runtime overlays used in zero-config demo mode (when DATABASE_URL is blank)
const runtimeReviewsBySlug = new Map<string, RaceReview[]>();
const runtimeCommunityRaces: RaceScoutingReport[] = [];
const runtimeEdits: Array<{
  id: string;
  slug: string;
  submittedBy: string;
  field: string;
  proposedValue: string;
  rationale: string;
  createdAt: string;
}> = [];

const HALF_STAR_STEPS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

function stateToRegion(state: string): RaceScoutingReport["region"] {
  const s = state.toUpperCase();
  if (["ME", "NH", "VT", "MA", "RI", "CT", "NY", "NJ", "PA"].includes(s)) return "Northeast";
  if (["OH", "MI", "IN", "IL", "WI", "MN", "IA", "MO", "ND", "SD", "NE", "KS"].includes(s))
    return "Midwest";
  if (
    ["DE", "MD", "DC", "VA", "WV", "NC", "SC", "GA", "FL", "KY", "TN", "AL", "MS", "AR", "LA", "OK", "TX"].includes(
      s
    )
  )
    return "South";
  return "West";
}

function hydrateSeedRace(base: RaceScoutingReport): RaceScoutingReport {
  const extraReviews = runtimeReviewsBySlug.get(base.slug) ?? [];
  if (extraReviews.length === 0) return base;

  const allReviews = [...extraReviews, ...base.reviews];
  const dimensionAverages = computeDimensionAverages(allReviews);
  const overallRating = Number(
    (allReviews.reduce((sum, r) => sum + r.ratingOverall, 0) / allReviews.length).toFixed(1)
  );

  return {
    ...base,
    reviews: allReviews,
    reviewCount: allReviews.length,
    overallRating,
    dimensionAverages,
  };
}

function buildHistogramFromReviews(revs: RaceReview[]): RatingHistogramBucket[] {
  const counts = new Map<number, number>();
  for (const step of HALF_STAR_STEPS) counts.set(step, 0);
  for (const r of revs) {
    const rounded = Math.max(0.5, Math.min(5, Math.round(r.ratingOverall * 2) / 2));
    counts.set(rounded, (counts.get(rounded) ?? 0) + 1);
  }
  return HALF_STAR_STEPS.map((stars) => ({ stars, count: counts.get(stars) ?? 0 }));
}

/**
 * Loads full RaceScoutingReport rows from PostgreSQL when DATABASE_URL is configured.
 * Falls back gracefully to curated seed data if DB is empty or unreachable.
 */
async function loadRacesFromPostgres(): Promise<RaceScoutingReport[] | null> {
  const db = getDb();
  if (!db) return null;

  try {
    const seriesRows = await db.select().from(raceSeries);
    if (seriesRows.length === 0) return null;

    const [editionRows, eventRows, courseRows, weatherRows, reviewRows, stateRows] =
      await Promise.all([
        db.select().from(raceEditions).orderBy(desc(raceEditions.year)),
        db.select().from(raceEvents),
        db.select().from(raceCourses).orderBy(desc(raceCourses.createdAt)),
        db.select().from(raceWeatherProfiles),
        db.select().from(reviews).orderBy(desc(reviews.createdAt)),
        db.select().from(userRaceStates),
      ]);

    return seriesRows.map((s) => {
      const edition = editionRows.find((e) => e.seriesId === s.id);
      const events = eventRows.filter((e) => e.seriesId === s.id);
      const course = courseRows.find((c) => c.seriesId === s.id);
      const weather = weatherRows.find((w) => w.seriesId === s.id);
      const seriesStates = stateRows.filter((st) => st.seriesId === s.id);
      const revs: RaceReview[] = reviewRows
        .filter((r) => r.seriesId === s.id)
        .map((r) => ({
          id: r.id,
          seriesId: r.seriesId,
          editionYear: r.editionYear,
          distanceCategory: r.distanceCategory,
          runnerName: r.runnerName,
          runnerLocation: r.runnerLocation ?? undefined,
          finishTimeSec: r.finishTimeSec ?? undefined,
          wasPr: r.wasPr,
          wouldRunAgain: r.wouldRunAgain,
          likedRace: r.likedRace,
          isRerun: r.isRerun,
          likesCount: r.likesCount,
          ratingOverall: r.ratingOverall,
          ratingCourseTruth: r.ratingCourseTruth,
          ratingCrowdSupport: r.ratingCrowdSupport,
          ratingLogistics: r.ratingLogistics,
          ratingAidStations: r.ratingAidStations,
          ratingSwagMedal: r.ratingSwagMedal,
          watchDistanceMi: r.watchDistanceMi ?? undefined,
          headline: r.headline,
          pros: r.pros,
          cons: r.cons,
          raceMorningTip: r.raceMorningTip,
          createdAt: r.createdAt.toISOString(),
        }));

      const fallbackSeed = SEED_RACES.find((seed) => seed.slug === s.slug);
      const dimAvg = computeDimensionAverages(revs);

      // Merge live PostgreSQL user_race_states ratings & counts into the histogram
      const baseHist =
        revs.length >= 10
          ? buildHistogramFromReviews(revs)
          : fallbackSeed?.ratingHistogram ?? buildHistogramFromReviews(revs);

      const histCounts = new Map<number, number>(baseHist.map((b) => [b.stars, b.count]));
      let extraRan = 0;
      let extraLikes = 0;
      for (const st of seriesStates) {
        if (st.hasRun) extraRan++;
        if (st.isLiked) extraLikes++;
        if (typeof st.starRating === "number") {
          const rounded = Math.max(0.5, Math.min(5, Math.round(st.starRating * 2) / 2));
          histCounts.set(rounded, (histCounts.get(rounded) ?? 0) + 1);
        }
      }
      const hist = HALF_STAR_STEPS.map((stars) => ({
        stars,
        count: histCounts.get(stars) ?? 0,
      }));
      const histTotal = hist.reduce((acc, b) => acc + b.count, 0);
      const histAvg =
        histTotal > 0
          ? Number(
              (hist.reduce((acc, b) => acc + b.stars * b.count, 0) / histTotal).toFixed(1)
            )
          : 0;

      return {
        id: s.id,
        slug: s.slug,
        name: s.name,
        city: s.city,
        state: s.state,
        region: stateToRegion(s.state),
        latitude: s.latitude,
        longitude: s.longitude,
        surfaceType: s.surfaceType,
        courseShape: s.courseShape,
        isBqQualifier: s.isBqQualifier,
        isUsatfCertified: s.isUsatfCertified,
        isCuratedTop100: s.isCuratedTop100,
        directorVerified: s.directorVerified,
        claimedByDirector: s.claimedByDirector ?? undefined,
        externalSource: (s.externalSource as RaceScoutingReport["externalSource"]) ?? "curated",
        websiteUrl: s.websiteUrl ?? "",
        heroTagline: s.heroTagline,
        courseSummary: s.courseSummary,
        parkingNotes: s.parkingNotes,
        shuttleNotes: s.shuttleNotes,
        portaPottyNotes: s.portaPottyNotes,
        aidStationNotes: s.aidStationNotes,
        medalSwagNotes: s.medalSwagNotes,
        prScore: s.prScore,
        overallRating: histAvg || s.overallRating || fallbackSeed?.overallRating || 0,
        reviewCount: revs.length,
        totalLogsCount: (fallbackSeed?.totalLogsCount ?? revs.length) + extraRan,
        totalLikesCount: (fallbackSeed?.totalLikesCount ?? 0) + extraLikes,
        ratingHistogram: hist,
        nextEdition: {
          year: edition?.year ?? 2027,
          raceDate: edition?.raceDate ?? "2027-10-10",
          registrationUrl: edition?.registrationUrl ?? s.websiteUrl ?? "",
          affiliateUrl: edition?.affiliateUrl ?? edition?.registrationUrl ?? s.websiteUrl ?? "",
          priceMinUsd: edition?.priceMinUsd ?? 100,
          priceMaxUsd: edition?.priceMaxUsd ?? 150,
          estimatedFinishers: edition?.estimatedFinishers ?? 2500,
          status: (edition?.status as RaceScoutingReport["nextEdition"]["status"]) ?? "open",
          runsignupRaceId: edition?.runsignupRaceId ?? undefined,
        },
        events: events.length
          ? events.map((ev) => ({
              id: ev.id,
              name: ev.name,
              distanceCategory: ev.distanceCategory,
              distanceMiles: ev.distanceMiles,
              startTimeLocal: ev.startTimeLocal ?? "07:00",
              cutoffMinutes: ev.cutoffMinutes ?? 360,
              elevationGainFt: ev.elevationGainFt,
              elevationLossFt: ev.elevationLossFt,
              netElevationFt: ev.netElevationFt,
              maxGradePct: ev.maxGradePct,
              avgWatchDistanceMi: ev.avgWatchDistanceMi ?? Number((ev.distanceMiles + 0.14).toFixed(2)),
              prScore: ev.prScore,
            }))
          : fallbackSeed?.events ?? [
              {
                id: `ev-${s.slug}-default`,
                name: "Half Marathon",
                distanceCategory: "half_marathon",
                distanceMiles: 13.1,
                startTimeLocal: "07:30",
                cutoffMinutes: 240,
                elevationGainFt: 225,
                elevationLossFt: 225,
                netElevationFt: 0,
                maxGradePct: 2.0,
                avgWatchDistanceMi: 13.22,
                prScore: s.prScore,
              },
            ],
        weather: weather
          ? {
              sampleYears: weather.sampleYears,
              avgStartTempF: weather.avgStartTempF,
              avgFinishTempF: weather.avgFinishTempF,
              avgHumidityPct: weather.avgHumidityPct,
              precipChancePct: weather.precipChancePct,
              avgWindMph: weather.avgWindMph,
              heatRisk: weather.heatRisk as RaceScoutingReport["weather"]["heatRisk"],
            }
          : fallbackSeed?.weather ?? {
              sampleYears: 5,
              avgStartTempF: 50,
              avgFinishTempF: 60,
              avgHumidityPct: 65,
              precipChancePct: 20,
              avgWindMph: 8,
              heatRisk: "ideal",
            },
        course: course
          ? {
              id: course.id,
              distanceCategory: course.distanceCategory,
              source: course.source,
              geojson: course.geojson,
              elevationProfile: course.elevationProfile,
              totalGainFt: course.totalGainFt,
              totalLossFt: course.totalLossFt,
              netChangeFt: course.netChangeFt,
              maxGradePct: course.maxGradePct,
              measuredMiles: course.measuredMiles,
              verified: course.verified,
            }
          : fallbackSeed?.course ?? {
              id: `course-${s.slug}`,
              distanceCategory: "marathon",
              source: "curated",
              geojson: { type: "LineString", coordinates: [[s.longitude, s.latitude], [s.longitude + 0.02, s.latitude + 0.02]] },
              elevationProfile: [
                { mile: 0, elevationFt: 400, gradePct: 0, lat: s.latitude, lng: s.longitude },
                { mile: 13.1, elevationFt: 420, gradePct: 0.2, lat: s.latitude + 0.02, lng: s.longitude + 0.02 },
              ],
              totalGainFt: 250,
              totalLossFt: 250,
              netChangeFt: 0,
              maxGradePct: 2,
              measuredMiles: 13.2,
              verified: false,
            },
        reviews: revs,
        dimensionAverages: dimAvg,
      };
    });
  } catch {
    return null;
  }
}

export function getDataSourceMode(): "postgres" | "curated-seed" {
  return hasDatabaseUrl() ? "postgres" : "curated-seed";
}

export async function listRaces(filters: RaceFilterParams = {}): Promise<RaceScoutingReport[]> {
  const pgRaces = await loadRacesFromPostgres();
  let races = pgRaces ?? [...runtimeCommunityRaces, ...SEED_RACES].map(hydrateSeedRace);

  if (filters.query && filters.query.trim()) {
    const q = filters.query.trim().toLowerCase();
    races = races.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.city.toLowerCase().includes(q) ||
        r.state.toLowerCase().includes(q) ||
        r.heroTagline.toLowerCase().includes(q)
    );
  }

  if (filters.distance && filters.distance !== "all") {
    races = races.filter((r) =>
      r.events.some((ev) => ev.distanceCategory === filters.distance)
    );
  }

  if (filters.region && filters.region !== "all") {
    races = races.filter((r) => r.region === filters.region);
  }

  if (filters.state && filters.state !== "all") {
    races = races.filter((r) => r.state.toUpperCase() === filters.state!.toUpperCase());
  }

  if (filters.month && filters.month >= 1 && filters.month <= 12) {
    races = races.filter((r) => {
      const m = Number.parseInt(r.nextEdition.raceDate.slice(5, 7), 10);
      return m === filters.month;
    });
  }

  if (filters.bqOnly) {
    races = races.filter((r) => r.isBqQualifier);
  }

  if (typeof filters.maxGainFt === "number" && Number.isFinite(filters.maxGainFt)) {
    races = races.filter((r) => r.course.totalGainFt <= filters.maxGainFt!);
  }

  if (typeof filters.minPrScore === "number" && Number.isFinite(filters.minPrScore)) {
    races = races.filter((r) => r.prScore >= filters.minPrScore!);
  }

  if (typeof filters.maxStartTempF === "number" && Number.isFinite(filters.maxStartTempF)) {
    races = races.filter((r) => r.weather.avgStartTempF <= filters.maxStartTempF!);
  }

  if (
    typeof filters.nearLat === "number" &&
    typeof filters.nearLng === "number" &&
    typeof filters.radiusMiles === "number" &&
    filters.radiusMiles > 0
  ) {
    races = races.filter(
      (r) =>
        distanceMilesBetween(filters.nearLat!, filters.nearLng!, r.latitude, r.longitude) <=
        filters.radiusMiles!
    );
  }

  switch (filters.sort) {
    case "nearest":
      if (typeof filters.nearLat === "number" && typeof filters.nearLng === "number") {
        races.sort(
          (a, b) =>
            distanceMilesBetween(filters.nearLat!, filters.nearLng!, a.latitude, a.longitude) -
            distanceMilesBetween(filters.nearLat!, filters.nearLng!, b.latitude, b.longitude)
        );
      }
      break;
    case "rating":
      races.sort((a, b) => b.overallRating - a.overallRating);
      break;
    case "date":
      races.sort((a, b) => a.nextEdition.raceDate.localeCompare(b.nextEdition.raceDate));
      break;
    case "flattest":
      races.sort((a, b) => a.course.totalGainFt - b.course.totalGainFt);
      break;
    case "crowds":
      races.sort((a, b) => b.dimensionAverages.crowdSupport - a.dimensionAverages.crowdSupport);
      break;
    case "pr_score":
    default:
      races.sort((a, b) => b.prScore - a.prScore);
      break;
  }

  return races;
}

export async function getRaceBySlug(slug: string): Promise<RaceScoutingReport | null> {
  const all = await listRaces();
  return all.find((r) => r.slug === slug) ?? null;
}

export async function addReviewToRace(
  slug: string,
  input: Omit<RaceReview, "id" | "seriesId" | "createdAt" | "ratingOverall"> & {
    ratingOverall?: number;
  }
): Promise<RaceReview | null> {
  const race = await getRaceBySlug(slug);
  if (!race) return null;

  const computedFromDims =
    Math.round(
      ((input.ratingCourseTruth +
        input.ratingCrowdSupport +
        input.ratingLogistics +
        input.ratingAidStations +
        input.ratingSwagMedal) /
        5) *
        2
    ) / 2;

  const ratingOverall =
    typeof input.ratingOverall === "number"
      ? Math.max(0.5, Math.min(5, Math.round(input.ratingOverall * 2) / 2))
      : computedFromDims;

  const review: RaceReview = {
    ...input,
    id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    seriesId: race.id,
    ratingOverall,
    likedRace: input.likedRace ?? input.wouldRunAgain,
    isRerun: input.isRerun ?? false,
    likesCount: 0,
    createdAt: new Date().toISOString(),
  };

  const db = getDb();
  if (db) {
    try {
      await db.insert(reviews).values({
        id: review.id,
        seriesId: race.id,
        editionYear: review.editionYear,
        distanceCategory: review.distanceCategory,
        runnerName: review.runnerName,
        runnerLocation: review.runnerLocation ?? null,
        finishTimeSec: review.finishTimeSec ?? null,
        wasPr: review.wasPr,
        wouldRunAgain: review.wouldRunAgain,
        likedRace: review.likedRace ?? true,
        isRerun: review.isRerun ?? false,
        likesCount: 0,
        ratingOverall: review.ratingOverall,
        ratingCourseTruth: review.ratingCourseTruth,
        ratingCrowdSupport: review.ratingCrowdSupport,
        ratingLogistics: review.ratingLogistics,
        ratingAidStations: review.ratingAidStations,
        ratingSwagMedal: review.ratingSwagMedal,
        watchDistanceMi: review.watchDistanceMi ?? null,
        headline: review.headline,
        pros: review.pros,
        cons: review.cons,
        raceMorningTip: review.raceMorningTip,
      });
      await db
        .update(raceSeries)
        .set({ reviewCount: race.reviewCount + 1, updatedAt: new Date() })
        .where(eq(raceSeries.id, race.id));
      return review;
    } catch {
      // fallback to runtime map
    }
  }

  const existing = runtimeReviewsBySlug.get(slug) ?? [];
  runtimeReviewsBySlug.set(slug, [review, ...existing]);
  return review;
}

export async function addEditSuggestion(params: {
  slug: string;
  submittedBy: string;
  field: string;
  proposedValue: string;
  rationale: string;
}) {
  const entry = {
    id: `edit-${Date.now()}`,
    ...params,
    createdAt: new Date().toISOString(),
  };

  const db = getDb();
  if (db) {
    try {
      const race = await getRaceBySlug(params.slug);
      await db.insert(raceEditSuggestions).values({
        id: entry.id,
        seriesId: race?.id ?? null,
        submittedBy: params.submittedBy,
        field: params.field,
        proposedValue: params.proposedValue,
        rationale: params.rationale,
      });
    } catch {
      // fallback
    }
  }

  runtimeEdits.unshift(entry);
  return entry;
}

export interface SubmitCommunityRaceInput {
  name: string;
  city: string;
  state: string;
  raceDate: string;
  distanceCategory: DistanceCategory;
  websiteUrl: string;
  isBqQualifier: boolean;
  isUsatfCertified: boolean;
  surfaceType: "road" | "trail" | "mixed";
  courseShape: "loop" | "point_to_point" | "out_and_back";
  elevationGainFt: number;
  netElevationFt: number;
  avgStartTempF: number;
  parkingNotes: string;
  courseSummary: string;
  latitude: number;
  longitude: number;
  geojson?: CourseGeoJson;
  elevationProfile?: ElevationPoint[];
  measuredMiles?: number;
}

export async function submitCommunityRace(
  input: SubmitCommunityRaceInput
): Promise<RaceScoutingReport> {
  const slug = `${input.name}-${input.city}-${input.state}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);

  const distMiles = input.distanceCategory === "marathon" ? 26.2 : input.distanceCategory === "half_marathon" ? 13.1 : 6.21;
  const prScore = computePrScore({
    distanceMiles: distMiles,
    totalGainFt: input.elevationGainFt,
    netChangeFt: input.netElevationFt,
    avgStartTempF: input.avgStartTempF,
    avgHumidityPct: 62,
    isUsatfCertified: input.isUsatfCertified,
  });

  const geojson: CourseGeoJson = input.geojson ?? {
    type: "LineString",
    coordinates: [
      [input.longitude, input.latitude],
      [input.longitude + 0.03, input.latitude + 0.02],
      [input.longitude + 0.01, input.latitude + 0.04],
      [input.longitude, input.latitude],
    ],
  };

  const elevationProfile: ElevationPoint[] = input.elevationProfile ?? [
    { mile: 0, elevationFt: 500, gradePct: 0, lat: input.latitude, lng: input.longitude },
    {
      mile: Number((distMiles * 0.5).toFixed(1)),
      elevationFt: Math.round(500 + input.elevationGainFt * 0.45),
      gradePct: 1.4,
      lat: input.latitude + 0.02,
      lng: input.longitude + 0.03,
    },
    {
      mile: distMiles,
      elevationFt: Math.round(500 + input.netElevationFt),
      gradePct: -0.8,
      lat: input.latitude,
      lng: input.longitude,
    },
  ];

  const report: RaceScoutingReport = {
    id: `series-community-${Date.now()}`,
    slug,
    name: input.name.trim(),
    city: input.city.trim(),
    state: input.state.trim().toUpperCase(),
    region: stateToRegion(input.state),
    latitude: input.latitude,
    longitude: input.longitude,
    surfaceType: input.surfaceType,
    courseShape: input.courseShape,
    isBqQualifier: input.isBqQualifier,
    isUsatfCertified: input.isUsatfCertified,
    isCuratedTop100: false,
    externalSource: "community",
    websiteUrl: input.websiteUrl,
    heroTagline: `Community-submitted ${input.city}, ${input.state.toUpperCase()} course scouting report.`,
    courseSummary: input.courseSummary,
    parkingNotes: input.parkingNotes,
    shuttleNotes: "Community verified — suggest edits if shuttle staging changes.",
    portaPottyNotes: "Add your first review to help rate race-morning staging!",
    aidStationNotes: "Standard hydration & aid support along course.",
    medalSwagNotes: "Finisher medal & race shirt included with registration.",
    prScore,
    overallRating: 4.5,
    reviewCount: 0,
    totalLogsCount: 1,
    totalLikesCount: 1,
    ratingHistogram: HALF_STAR_STEPS.map((stars) => ({ stars, count: stars === 4.5 ? 1 : 0 })),
    nextEdition: {
      year: Number.parseInt(input.raceDate.slice(0, 4), 10) || 2027,
      raceDate: input.raceDate,
      registrationUrl: input.websiteUrl,
      affiliateUrl: input.websiteUrl,
      priceMinUsd: 85,
      priceMaxUsd: 125,
      estimatedFinishers: 1200,
      status: "open",
    },
    events: [
      {
        id: `ev-${slug}-primary`,
        name: input.distanceCategory === "marathon" ? "Full Marathon" : "Half Marathon",
        distanceCategory: input.distanceCategory,
        distanceMiles: distMiles,
        startTimeLocal: "07:00",
        cutoffMinutes: input.distanceCategory === "marathon" ? 390 : 240,
        elevationGainFt: input.elevationGainFt,
        elevationLossFt: Math.max(0, input.elevationGainFt - input.netElevationFt),
        netElevationFt: input.netElevationFt,
        maxGradePct: 3.0,
        avgWatchDistanceMi: input.measuredMiles ?? Number((distMiles + 0.14).toFixed(2)),
        prScore,
      },
    ],
    weather: {
      sampleYears: 5,
      avgStartTempF: input.avgStartTempF,
      avgFinishTempF: input.avgStartTempF + 10,
      avgHumidityPct: 62,
      precipChancePct: 20,
      avgWindMph: 7,
      heatRisk: input.avgStartTempF <= 53 ? "ideal" : input.avgStartTempF <= 61 ? "moderate" : "warm",
    },
    course: {
      id: `course-${slug}`,
      distanceCategory: input.distanceCategory,
      source: input.geojson ? "user_gpx" : "curated",
      geojson,
      elevationProfile,
      totalGainFt: input.elevationGainFt,
      totalLossFt: Math.max(0, input.elevationGainFt - input.netElevationFt),
      netChangeFt: input.netElevationFt,
      maxGradePct: 3.0,
      measuredMiles: input.measuredMiles ?? Number((distMiles + 0.14).toFixed(2)),
      verified: Boolean(input.geojson),
    },
    reviews: [],
    dimensionAverages: {
      courseTruth: 4.5,
      crowdSupport: 4.0,
      logistics: 4.5,
      aidStations: 4.5,
      swagMedal: 4.0,
      wouldRunAgainPct: 100,
    },
  };

  const db = getDb();
  if (db) {
    try {
      await db
        .insert(raceSeries)
        .values({
          id: report.id,
          slug: report.slug,
          name: report.name,
          city: report.city,
          state: report.state,
          country: "US",
          latitude: report.latitude,
          longitude: report.longitude,
          surfaceType: report.surfaceType,
          courseShape: report.courseShape,
          isBqQualifier: report.isBqQualifier,
          isUsatfCertified: report.isUsatfCertified,
          isCuratedTop100: false,
          externalSource: "community",
          websiteUrl: report.websiteUrl,
          heroTagline: report.heroTagline,
          courseSummary: report.courseSummary,
          parkingNotes: report.parkingNotes,
          shuttleNotes: report.shuttleNotes,
          portaPottyNotes: report.portaPottyNotes,
          aidStationNotes: report.aidStationNotes,
          medalSwagNotes: report.medalSwagNotes,
          prScore: report.prScore,
          overallRating: 0,
          reviewCount: 0,
        })
        .onConflictDoNothing();

      const editionId = `ed-${report.slug}-${report.nextEdition.year}`;
      await db
        .insert(raceEditions)
        .values({
          id: editionId,
          seriesId: report.id,
          year: report.nextEdition.year,
          raceDate: report.nextEdition.raceDate,
          registrationUrl: report.nextEdition.registrationUrl,
          affiliateUrl: report.nextEdition.affiliateUrl,
          priceMinUsd: report.nextEdition.priceMinUsd,
          priceMaxUsd: report.nextEdition.priceMaxUsd,
          estimatedFinishers: report.nextEdition.estimatedFinishers,
          status: "open",
        })
        .onConflictDoNothing();

      const primaryEv = report.events[0];
      await db
        .insert(raceEvents)
        .values({
          id: primaryEv.id,
          editionId,
          seriesId: report.id,
          name: primaryEv.name,
          distanceCategory: primaryEv.distanceCategory,
          distanceMiles: primaryEv.distanceMiles,
          startTimeLocal: primaryEv.startTimeLocal,
          cutoffMinutes: primaryEv.cutoffMinutes,
          elevationGainFt: primaryEv.elevationGainFt,
          elevationLossFt: primaryEv.elevationLossFt,
          netElevationFt: primaryEv.netElevationFt,
          maxGradePct: primaryEv.maxGradePct,
          avgWatchDistanceMi: primaryEv.avgWatchDistanceMi,
          prScore: primaryEv.prScore,
        })
        .onConflictDoNothing();

      await db
        .insert(raceWeatherProfiles)
        .values({
          seriesId: report.id,
          sampleYears: report.weather.sampleYears,
          avgStartTempF: report.weather.avgStartTempF,
          avgFinishTempF: report.weather.avgFinishTempF,
          avgHumidityPct: report.weather.avgHumidityPct,
          precipChancePct: report.weather.precipChancePct,
          avgWindMph: report.weather.avgWindMph,
          heatRisk: report.weather.heatRisk,
        })
        .onConflictDoNothing();

      await db
        .insert(raceCourses)
        .values({
          id: report.course.id,
          seriesId: report.id,
          distanceCategory: report.course.distanceCategory,
          source: report.course.source,
          geojson: report.course.geojson,
          elevationProfile: report.course.elevationProfile,
          totalGainFt: report.course.totalGainFt,
          totalLossFt: report.course.totalLossFt,
          netChangeFt: report.course.netChangeFt,
          maxGradePct: report.course.maxGradePct,
          measuredMiles: report.course.measuredMiles,
          verified: report.course.verified,
        })
        .onConflictDoNothing();
    } catch {
      // fall through to runtime list
    }
  }

  runtimeCommunityRaces.unshift(report);
  return report;
}

export async function listCuratedLists(): Promise<RaceList[]> {
  const db = getDb();
  if (db) {
    try {
      const lists = await db.select().from(raceLists);
      if (lists.length > 0) {
        const items = await db.select().from(raceListItems);
        const series = await db.select({ id: raceSeries.id, slug: raceSeries.slug }).from(raceSeries);
        const slugById = new Map(series.map((s) => [s.id, s.slug]));
        return lists.map((l) => ({
          id: l.id,
          slug: l.slug,
          title: l.title,
          description: l.description,
          curatorName: l.curatorName,
          curatorHandle: l.curatorHandle,
          isRanked: l.isRanked,
          tags: l.tags,
          likesCount: l.likesCount,
          createdAt: l.createdAt.toISOString(),
          items: items
            .filter((i) => i.listId === l.id)
            .sort((a, b) => a.position - b.position)
            .map((i) => ({
              raceSlug: slugById.get(i.seriesId) ?? i.seriesId,
              curatorNote: i.curatorNote ?? undefined,
            })),
        }));
      }
    } catch {
      // fall back to SEED_LISTS
    }
  }
  return SEED_LISTS;
}

export async function getCuratedListBySlug(slug: string): Promise<RaceList | null> {
  const lists = await listCuratedLists();
  return lists.find((l) => l.slug === slug) ?? null;
}

export function getRuntimeEditSuggestions(slug?: string) {
  if (!slug) return runtimeEdits;
  return runtimeEdits.filter((e) => e.slug === slug);
}
