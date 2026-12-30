import {
  pgTable,
  text,
  integer,
  doublePrecision,
  boolean,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
  pgEnum,
} from "drizzle-orm/pg-core";

export const distanceCategoryEnum = pgEnum("distance_category", [
  "marathon",
  "half_marathon",
  "10k",
  "5k",
  "ultra",
  "other",
]);

export const surfaceTypeEnum = pgEnum("surface_type", [
  "road",
  "trail",
  "mixed",
  "track",
]);

export const courseShapeEnum = pgEnum("course_shape", [
  "loop",
  "point_to_point",
  "out_and_back",
  "multi_loop",
]);

export const courseSourceEnum = pgEnum("course_source", [
  "curated",
  "user_gpx",
  "director",
]);

export const editStatusEnum = pgEnum("edit_status", [
  "pending",
  "approved",
  "rejected",
]);

export interface ElevationPoint {
  mile: number;
  elevationFt: number;
  gradePct: number;
  lat: number;
  lng: number;
}

export interface CourseGeoJson {
  type: "LineString";
  coordinates: [number, number][];
}

/**
 * Registered CourseCheck runners (supports email/handle auth + optional Strava OAuth).
 */
export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    handle: text("handle").notNull(),
    homeCity: text("home_city"),
    homeState: text("home_state"),
    bio: text("bio").notNull().default(""),
    stravaAthleteId: text("strava_athlete_id"),
    stravaAccessToken: text("strava_access_token"),
    stravaRefreshToken: text("strava_refresh_token"),
    stravaExpiresAt: integer("strava_expires_at"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("users_email_idx").on(table.email),
    uniqueIndex("users_handle_idx").on(table.handle),
  ]
);

/**
 * Canonical Race Series — persists across annual editions so reviews,
 * GPX routes, historical weather, and PR logs never reset year-to-year.
 */
export const raceSeries = pgTable(
  "race_series",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    city: text("city").notNull(),
    state: text("state").notNull(),
    country: text("country").notNull().default("US"),
    latitude: doublePrecision("latitude").notNull(),
    longitude: doublePrecision("longitude").notNull(),
    surfaceType: surfaceTypeEnum("surface_type").notNull().default("road"),
    courseShape: courseShapeEnum("course_shape").notNull().default("loop"),
    isBqQualifier: boolean("is_bq_qualifier").notNull().default(false),
    isUsatfCertified: boolean("is_usatf_certified").notNull().default(false),
    isCuratedTop100: boolean("is_curated_top_100").notNull().default(false),
    directorVerified: boolean("director_verified").notNull().default(false),
    claimedByDirector: text("claimed_by_director"),
    externalSource: text("external_source").notNull().default("curated"), // runsignup | curated | community
    externalSeriesKey: text("external_series_key"),
    websiteUrl: text("website_url"),
    officialCourseMapUrl: text("official_course_map_url"),
    heroTagline: text("hero_tagline").notNull().default(""),
    courseSummary: text("course_summary").notNull().default(""),
    parkingNotes: text("parking_notes").notNull().default(""),
    shuttleNotes: text("shuttle_notes").notNull().default(""),
    portaPottyNotes: text("porta_potty_notes").notNull().default(""),
    aidStationNotes: text("aid_station_notes").notNull().default(""),
    medalSwagNotes: text("medal_swag_notes").notNull().default(""),
    prScore: integer("pr_score").notNull().default(70),
    overallRating: doublePrecision("overall_rating").notNull().default(0),
    reviewCount: integer("review_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("race_series_slug_idx").on(table.slug),
    index("race_series_state_idx").on(table.state),
    index("race_series_pr_score_idx").on(table.prScore),
    index("race_series_external_key_idx").on(table.externalSeriesKey),
  ]
);

/**
 * Annual Edition of a Race Series (e.g., 2026 Bayshore Marathon).
 */
export const raceEditions = pgTable(
  "race_editions",
  {
    id: text("id").primaryKey(),
    seriesId: text("series_id")
      .notNull()
      .references(() => raceSeries.id, { onDelete: "cascade" }),
    year: integer("year").notNull(),
    raceDate: text("race_date").notNull(), // ISO YYYY-MM-DD
    registrationUrl: text("registration_url"),
    affiliateUrl: text("affiliate_url"),
    priceMinUsd: integer("price_min_usd"),
    priceMaxUsd: integer("price_max_usd"),
    estimatedFinishers: integer("estimated_finishers"),
    runsignupRaceId: integer("runsignup_race_id"),
    status: text("status").notNull().default("open"), // open | sold_out | lottery | upcoming | completed
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("race_editions_series_year_idx").on(table.seriesId, table.year),
    index("race_editions_date_idx").on(table.raceDate),
    index("race_editions_runsignup_idx").on(table.runsignupRaceId),
  ]
);

/**
 * Individual Distance / Event within an Edition (e.g., Full Marathon, Half Marathon).
 */
export const raceEvents = pgTable(
  "race_events",
  {
    id: text("id").primaryKey(),
    editionId: text("edition_id")
      .notNull()
      .references(() => raceEditions.id, { onDelete: "cascade" }),
    seriesId: text("series_id")
      .notNull()
      .references(() => raceSeries.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    distanceCategory: distanceCategoryEnum("distance_category").notNull(),
    distanceMiles: doublePrecision("distance_miles").notNull(),
    startTimeLocal: text("start_time_local"),
    cutoffMinutes: integer("cutoff_minutes"),
    elevationGainFt: integer("elevation_gain_ft").notNull().default(0),
    elevationLossFt: integer("elevation_loss_ft").notNull().default(0),
    netElevationFt: integer("net_elevation_ft").notNull().default(0),
    maxGradePct: doublePrecision("max_grade_pct").notNull().default(0),
    avgWatchDistanceMi: doublePrecision("avg_watch_distance_mi"),
    prScore: integer("pr_score").notNull().default(70),
  },
  (table) => [
    index("race_events_series_idx").on(table.seriesId),
    index("race_events_distance_idx").on(table.distanceCategory),
  ]
);

/**
 * Curated or crowdsourced GPX course route + elevation profile.
 */
export const raceCourses = pgTable(
  "race_courses",
  {
    id: text("id").primaryKey(),
    seriesId: text("series_id")
      .notNull()
      .references(() => raceSeries.id, { onDelete: "cascade" }),
    distanceCategory: distanceCategoryEnum("distance_category").notNull(),
    source: courseSourceEnum("source").notNull().default("curated"),
    geojson: jsonb("geojson").$type<CourseGeoJson>().notNull(),
    elevationProfile: jsonb("elevation_profile").$type<ElevationPoint[]>().notNull(),
    totalGainFt: integer("total_gain_ft").notNull(),
    totalLossFt: integer("total_loss_ft").notNull(),
    netChangeFt: integer("net_change_ft").notNull(),
    maxGradePct: doublePrecision("max_grade_pct").notNull(),
    measuredMiles: doublePrecision("measured_miles").notNull(),
    verified: boolean("verified").notNull().default(false),
    uploadedBy: text("uploaded_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("race_courses_series_idx").on(table.seriesId)]
);

/**
 * Auto-enriched multi-year historical race-day weather (Open-Meteo Archive).
 */
export const raceWeatherProfiles = pgTable("race_weather_profiles", {
  seriesId: text("series_id")
    .primaryKey()
    .references(() => raceSeries.id, { onDelete: "cascade" }),
  sampleYears: integer("sample_years").notNull().default(5),
  avgStartTempF: integer("avg_start_temp_f").notNull(),
  avgFinishTempF: integer("avg_finish_temp_f").notNull(),
  avgHumidityPct: integer("avg_humidity_pct").notNull(),
  precipChancePct: integer("precip_chance_pct").notNull(),
  avgWindMph: integer("avg_wind_mph").notNull(),
  heatRisk: text("heat_risk").notNull().default("ideal"), // ideal | cool | moderate | warm | hot
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Structured 5-Dimension Runner Reviews.
 */
export const reviews = pgTable(
  "reviews",
  {
    id: text("id").primaryKey(),
    seriesId: text("series_id")
      .notNull()
      .references(() => raceSeries.id, { onDelete: "cascade" }),
    editionYear: integer("edition_year").notNull(),
    distanceCategory: distanceCategoryEnum("distance_category").notNull(),
    runnerName: text("runner_name").notNull(),
    runnerLocation: text("runner_location"),
    finishTimeSec: integer("finish_time_sec"),
    wasPr: boolean("was_pr").notNull().default(false),
    wouldRunAgain: boolean("would_run_again").notNull().default(true),
    ratingOverall: doublePrecision("rating_overall").notNull(), // 0.5 - 5.0 half-star scale
    likedRace: boolean("liked_race").notNull().default(false),
    isRerun: boolean("is_rerun").notNull().default(false),
    likesCount: integer("likes_count").notNull().default(0),
    ratingCourseTruth: integer("rating_course_truth").notNull(),
    ratingCrowdSupport: integer("rating_crowd_support").notNull(),
    ratingLogistics: integer("rating_logistics").notNull(),
    ratingAidStations: integer("rating_aid_stations").notNull(),
    ratingSwagMedal: integer("rating_swag_medal").notNull(),
    watchDistanceMi: doublePrecision("watch_distance_mi"),
    headline: text("headline").notNull(),
    pros: text("pros").notNull(),
    cons: text("cons").notNull(),
    raceMorningTip: text("race_morning_tip").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("reviews_series_idx").on(table.seriesId)]
);

/**
 * Amateur Runner PR Hub / Race Passport logs.
 */
export const runnerRaceLogs = pgTable(
  "runner_race_logs",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    seriesId: text("series_id").references(() => raceSeries.id, { onDelete: "set null" }),
    customRaceName: text("custom_race_name"),
    raceState: text("race_state").notNull(),
    editionYear: integer("edition_year").notNull(),
    distanceCategory: distanceCategoryEnum("distance_category").notNull(),
    finishTimeSec: integer("finish_time_sec").notNull(),
    isPr: boolean("is_pr").notNull().default(false),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("runner_race_logs_user_idx").on(table.userId)]
);

/**
 * Wiki-style community edit & new race submission queue.
 */
export const raceEditSuggestions = pgTable("race_edit_suggestions", {
  id: text("id").primaryKey(),
  seriesId: text("series_id").references(() => raceSeries.id, { onDelete: "cascade" }),
  submittedBy: text("submitted_by").notNull(),
  field: text("field").notNull(),
  proposedValue: text("proposed_value").notNull(),
  rationale: text("rationale").notNull(),
  status: editStatusEnum("status").notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Race Director self-serve claim requests verified by CourseCheck admins.
 */
export const raceDirectorClaims = pgTable(
  "race_director_claims",
  {
    id: text("id").primaryKey(),
    seriesId: text("series_id")
      .notNull()
      .references(() => raceSeries.id, { onDelete: "cascade" }),
    directorName: text("director_name").notNull(),
    directorEmail: text("director_email").notNull(),
    organization: text("organization").notNull(),
    proofUrl: text("proof_url"),
    notes: text("notes").notNull().default(""),
    status: editStatusEnum("status").notNull().default("pending"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("race_director_claims_series_idx").on(table.seriesId)]
);

/**
 * Letterboxd-style per-runner interaction state for every Race Series:
 * Ran (logged), Liked (heart), Bucket List (watchlist), Half-Star Rating (0.5-5.0), and Run Count.
 */
export const userRaceStates = pgTable(
  "user_race_states",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    seriesId: text("series_id")
      .notNull()
      .references(() => raceSeries.id, { onDelete: "cascade" }),
    hasRun: boolean("has_run").notNull().default(false),
    isLiked: boolean("is_liked").notNull().default(false),
    isBucketList: boolean("is_bucket_list").notNull().default(false),
    isFavoriteSlot: integer("is_favorite_slot"), // 1..4 for "Four Favorites" profile shelf
    starRating: doublePrecision("star_rating"), // 0.5 to 5.0 in 0.5 steps
    runCount: integer("run_count").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("user_race_states_user_series_idx").on(table.userId, table.seriesId)]
);

/**
 * Letterboxd-style community curated lists (ranked or unranked).
 */
export const raceLists = pgTable(
  "race_lists",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    curatorName: text("curator_name").notNull(),
    curatorHandle: text("curator_handle").notNull(),
    isRanked: boolean("is_ranked").notNull().default(false),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    likesCount: integer("likes_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("race_lists_slug_idx").on(table.slug)]
);

export const raceListItems = pgTable(
  "race_list_items",
  {
    id: text("id").primaryKey(),
    listId: text("list_id")
      .notNull()
      .references(() => raceLists.id, { onDelete: "cascade" }),
    seriesId: text("series_id")
      .notNull()
      .references(() => raceSeries.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    curatorNote: text("curator_note"),
  },
  (table) => [index("race_list_items_list_idx").on(table.listId)]
);
