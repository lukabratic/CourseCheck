import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeGpxXml,
  computePrScore,
  generateSampleHalfMarathonGpx,
  haversineMeters,
} from "./gpx";
import {
  buildCanonicalSeriesKey,
  buildRunSignupAffiliateUrl,
  classifyEventDistance,
  isNoiseRunSignupRace,
  normalizeRunSignupRace,
  stripHtmlToExcerpt,
} from "./runsignup";
import { classifyHeatRisk } from "./weather";

test("GPX analyzer computes realistic distance, elevation, and sanitizes privacy", () => {
  const sampleXml = generateSampleHalfMarathonGpx();
  const result = analyzeGpxXml(sampleXml, {
    distanceCategory: "half_marathon",
    avgStartTempF: 48,
    avgHumidityPct: 60,
    isUsatfCertified: true,
  });

  assert.equal(result.privacySanitized, true);
  assert.ok(result.measuredMiles > 12.5 && result.measuredMiles < 14.5, `Expected ~13.2 mi, got ${result.measuredMiles}`);
  assert.ok(result.elevationProfile.length >= 20);
  assert.ok(result.geojson.coordinates.length >= 20);
  assert.ok(result.prScore >= 70 && result.prScore <= 99, `Unexpected PR score ${result.prScore}`);
});

test("PR score rewards flat cool certified courses over hilly hot courses", () => {
  const flatCool = computePrScore({
    distanceMiles: 26.2,
    totalGainFt: 240,
    netChangeFt: 0,
    avgStartTempF: 46,
    avgHumidityPct: 62,
    isUsatfCertified: true,
  });

  const hillyHot = computePrScore({
    distanceMiles: 26.2,
    totalGainFt: 2200,
    netChangeFt: 400,
    avgStartTempF: 72,
    avgHumidityPct: 86,
    isUsatfCertified: false,
  });

  assert.ok(flatCool > hillyHot + 30, `Expected flatCool (${flatCool}) >> hillyHot (${hillyHot})`);
});

test("Haversine measures 1 degree of latitude as ~111.19 km", () => {
  const meters = haversineMeters(40, -85, 41, -85);
  assert.ok(Math.abs(meters - 111195) < 300);
});

test("RunSignup affiliate URL builder preserves existing query params and injects aflt_token", () => {
  const clean = buildRunSignupAffiliateUrl(
    "https://runsignup.com/Race/MI/TraverseCity/BayshoreMarathon",
    "COURSECHECK123"
  );
  assert.equal(
    clean,
    "https://runsignup.com/Race/MI/TraverseCity/BayshoreMarathon?aflt_token=COURSECHECK123"
  );

  const withQuery = buildRunSignupAffiliateUrl(
    "https://runsignup.com/Race/MI/TraverseCity/BayshoreMarathon?ref=home",
    "COURSECHECK123"
  );
  assert.equal(
    withQuery,
    "https://runsignup.com/Race/MI/TraverseCity/BayshoreMarathon?ref=home&aflt_token=COURSECHECK123"
  );
});

test("RunSignup canonical key deduplicates annual race titles", () => {
  const k2026 = buildCanonicalSeriesKey("2026 42nd Annual Bayshore Marathon", "Traverse City", "MI");
  const k2027 = buildCanonicalSeriesKey("2027 43rd Annual Bayshore Marathon", "Traverse City", "MI");
  assert.equal(k2026, k2027);
});

test("RunSignup distance classifier and race normalizer map Half and Full Marathons", () => {
  assert.equal(classifyEventDistance("Half Marathon", "13.1 M").category, "half_marathon");
  assert.equal(classifyEventDistance("Full Marathon", "26.2 M").category, "marathon");
  assert.equal(classifyEventDistance("5K Fun Run", "5K").category, "5k");

  const normalized = normalizeRunSignupRace(
    {
      race: {
        race_id: 98765,
        name: "2026 Bayshore Marathon",
        url: "https://runsignup.com/Race/MI/TraverseCity/Bayshore",
        next_date: "2026-05-23",
        address: { city: "Traverse City", state: "MI", country_code: "US" },
        events: [
          {
            event_id: 1,
            name: "Full Marathon",
            distance: "26.2 M",
            start_time: "07:15",
            registration_periods: [{ race_fee: "$115.00" }],
          },
          {
            event_id: 2,
            name: "Half Marathon",
            distance: "13.1 M",
            start_time: "07:15",
            registration_periods: [{ race_fee: "$90.00" }],
          },
        ],
      },
    },
    "CC_AFF_01"
  );

  assert.ok(normalized);
  assert.equal(normalized.name, "Bayshore Marathon");
  assert.equal(normalized.priceMinUsd, 90);
  assert.equal(normalized.priceMaxUsd, 115);
  assert.equal(normalized.events.length, 2);
  assert.match(normalized.affiliateUrl, /aflt_token=CC_AFF_01/);
});

test("RunSignup noise filter drops charity portals and virtual runs while keeping real races", () => {
  assert.equal(
    isNoiseRunSignupRace("Bank of America Chicago Marathon ACS Team DetermiNation Reservation System"),
    true
  );
  assert.equal(
    isNoiseRunSignupRace("Bank of America Chicago Marathon Semper Fi & America's Fund Team"),
    true
  );
  assert.equal(isNoiseRunSignupRace("2026 Virtual Summer Half Marathon"), true);
  assert.equal(isNoiseRunSignupRace("Chicagoland Spring Marathon & Half Marathon"), false);

  const excerpt = stripHtmlToExcerpt("<p>Fast &amp; flat <strong>lakefront</strong> course!</p>");
  assert.equal(excerpt, "Fast & flat lakefront course!");
});

test("Weather heat risk classifier categorizes start conditions accurately", () => {
  assert.equal(classifyHeatRisk(47, 60), "ideal");
  assert.equal(classifyHeatRisk(34, 55), "cool");
  assert.equal(classifyHeatRisk(65, 70), "warm");
  assert.equal(classifyHeatRisk(74, 82), "hot");
});
