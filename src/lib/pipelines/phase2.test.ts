import test from "node:test";
import assert from "node:assert/strict";
import { SEED_RACES } from "@/data/seed-races";
import { normalizeHandle, signSessionPayload, verifySessionToken } from "@/lib/auth";
import { matchPrRaces } from "@/lib/pr-matcher";
import {
  getDemoStravaRaceCandidates,
  inferDistanceCategoryFromMiles,
  matchStravaActivityToRace,
} from "@/lib/pipelines/strava";

test("HMAC session signing verifies valid tokens and rejects tampered tokens", () => {
  const user = {
    id: "usr-123",
    email: "maya@example.com",
    name: "Maya R.",
    handle: "mayaruns",
    stravaConnected: true,
  };

  const token = signSessionPayload(user);
  const verified = verifySessionToken(token);
  assert.deepEqual(verified, user);

  const tampered = `${token.slice(0, -4)}XXXX`;
  assert.equal(verifySessionToken(tampered), null);
  assert.equal(normalizeHandle("  @Maya_Runs!! "), "maya_runs");
});

test("Strava activity matcher auto-matches GPS coordinates and computes Watch Tax", () => {
  assert.equal(inferDistanceCategoryFromMiles(26.52), "marathon");
  assert.equal(inferDistanceCategoryFromMiles(13.21), "half_marathon");
  assert.equal(inferDistanceCategoryFromMiles(6.25), "10k");

  const matched = matchStravaActivityToRace(
    {
      id: 999001,
      name: "Fall Marathon PR!",
      type: "Run",
      workout_type: 1,
      start_date_local: "2026-10-11T07:30:00Z",
      distance: 42744, // 26.56 mi
      moving_time: 11340,
      total_elevation_gain: 75,
      start_latlng: [41.876, -87.624], // Grant Park, Chicago
    },
    SEED_RACES
  );

  assert.equal(matched.matchedRaceSlug, "chicago-marathon");
  assert.equal(matched.inferredCategory, "marathon");
  assert.ok(typeof matched.watchTaxMiles === "number" && matched.watchTaxMiles > 0.2);

  const demos = getDemoStravaRaceCandidates(SEED_RACES);
  assert.equal(demos.length, 3);
  assert.ok(demos.every((d) => Boolean(d.matchedRaceSlug)));
});

test("PR Race Matcher prioritizes flat cool BQ fall marathons near Chicago", () => {
  const results = matchPrRaces(SEED_RACES, {
    distance: "marathon",
    season: "fall",
    bqRequired: true,
    maxStartTempF: 50,
    crowdVibe: "any",
    preferNetDownhill: false,
    homeHubKey: "chicago",
    maxTravelMiles: 400,
  });

  assert.ok(results.length > 0);
  const topSlugs = results.slice(0, 3).map((r) => r.race.slug);
  assert.ok(
    topSlugs.includes("chicago-marathon") || topSlugs.includes("indianapolis-monumental-marathon"),
    `Expected Chicago or Indy in top 3, got ${topSlugs.join(", ")}`
  );
  // Big Sur is spring + hilly + far away -> should rank below top Midwest fall flats
  const bigSur = results.find((r) => r.race.slug === "big-sur-international-marathon");
  assert.ok(bigSur && bigSur.matchScore < results[0].matchScore);
});
