import { SEED_RACES, computeDimensionAverages } from "@/data/seed-races";
import { SEED_LISTS } from "@/data/seed-lists";
import { hasDatabaseUrl } from "@/db";
import type { RaceFilterParams, RaceList, RaceReview, RaceScoutingReport } from "@/lib/types";

// In-memory store layered on top of curated seed data for zero-config local/demo runs
// (when DATABASE_URL is configured, Postgres/PostGIS queries can seamlessly replace this layer).
const runtimeReviewsBySlug = new Map<string, RaceReview[]>();
const runtimeEdits: Array<{
  id: string;
  slug: string;
  submittedBy: string;
  field: string;
  proposedValue: string;
  rationale: string;
  createdAt: string;
}> = [];

function hydrateRace(base: RaceScoutingReport): RaceScoutingReport {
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

export function getDataSourceMode(): "postgres" | "curated-seed" {
  return hasDatabaseUrl() ? "postgres" : "curated-seed";
}

export async function listRaces(filters: RaceFilterParams = {}): Promise<RaceScoutingReport[]> {
  let races = SEED_RACES.map(hydrateRace);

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

  switch (filters.sort) {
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
  const found = SEED_RACES.find((r) => r.slug === slug);
  if (!found) return null;
  return hydrateRace(found);
}

export async function addReviewToRace(
  slug: string,
  input: Omit<RaceReview, "id" | "seriesId" | "createdAt" | "ratingOverall"> & {
    ratingOverall?: number;
  }
): Promise<RaceReview | null> {
  const race = SEED_RACES.find((r) => r.slug === slug);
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

  const existing = runtimeReviewsBySlug.get(slug) ?? [];
  runtimeReviewsBySlug.set(slug, [review, ...existing]);
  return review;
}

export async function listCuratedLists(): Promise<RaceList[]> {
  return SEED_LISTS;
}

export async function getCuratedListBySlug(slug: string): Promise<RaceList | null> {
  return SEED_LISTS.find((l) => l.slug === slug) ?? null;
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
  runtimeEdits.unshift(entry);
  return entry;
}

export function getRuntimeEditSuggestions(slug?: string) {
  if (!slug) return runtimeEdits;
  return runtimeEdits.filter((e) => e.slug === slug);
}
