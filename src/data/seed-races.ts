import type {
  CourseGeoJson,
  ElevationPoint,
  RaceReview,
  RaceScoutingReport,
  RatingHistogramBucket,
  RunnerRaceLogEntry,
} from "@/lib/types";
import { computePrScore } from "@/lib/pipelines/gpx";

interface ProfileSpec {
  startLat: number;
  startLng: number;
  endLat: number;
  endLng: number;
  miles: number;
  baseEleFt: number;
  totalGainFt: number;
  netChangeFt: number;
  shape: "loop" | "point_to_point" | "out_and_back";
  hillPeakMile?: number;
  hillHeightFt?: number;
}

/**
 * Synthesizes a realistic geographic route polyline and mile-by-mile elevation profile
 * anchored to real start/finish coordinates for the curated flagship seed races.
 */
function buildCourseGeometry(spec: ProfileSpec): {
  geojson: CourseGeoJson;
  elevationProfile: ElevationPoint[];
  totalLossFt: number;
  maxGradePct: number;
} {
  const numPts = 44;
  const coordinates: [number, number][] = [];
  const elevationProfile: ElevationPoint[] = [];

  const totalLossFt = Math.max(0, spec.totalGainFt - spec.netChangeFt);
  let maxGradePct = 0;

  for (let i = 0; i <= numPts; i++) {
    const t = i / numPts;
    const mile = Number((t * spec.miles).toFixed(2));

    let lat: number;
    let lng: number;
    if (spec.shape === "loop") {
      const angle = t * Math.PI * 2;
      const radiusLat = 0.045;
      const radiusLng = 0.055;
      lat = spec.startLat + Math.sin(angle) * radiusLat * (0.85 + 0.15 * Math.cos(angle * 2));
      lng = spec.startLng + (1 - Math.cos(angle)) * radiusLng * 0.55;
    } else if (spec.shape === "out_and_back") {
      const leg = t <= 0.5 ? t * 2 : (1 - t) * 2;
      lat = spec.startLat + (spec.endLat - spec.startLat) * leg + Math.sin(t * Math.PI * 2) * 0.004;
      lng = spec.startLng + (spec.endLng - spec.startLng) * leg + Math.cos(t * Math.PI * 2) * 0.004;
    } else {
      // point_to_point
      lat = spec.startLat + (spec.endLat - spec.startLat) * t + Math.sin(t * Math.PI * 3) * 0.008;
      lng = spec.startLng + (spec.endLng - spec.startLng) * t + Math.cos(t * Math.PI * 2) * 0.008;
    }

    const linearTrend = spec.netChangeFt * t;
    const rollerAmp = Math.min(spec.totalGainFt * 0.14, 160);
    const rollers =
      Math.sin(t * Math.PI * 6) * rollerAmp * 0.5 + Math.sin(t * Math.PI * 13) * rollerAmp * 0.25;

    let signatureHill = 0;
    if (spec.hillPeakMile && spec.hillHeightFt) {
      const distFromPeak = (mile - spec.hillPeakMile) / Math.max(1.8, spec.miles * 0.09);
      signatureHill = spec.hillHeightFt * Math.exp(-(distFromPeak * distFromPeak));
    }

    const elevationFt = Math.max(0, Math.round(spec.baseEleFt + linearTrend + rollers + signatureHill));

    let gradePct = 0;
    if (i > 0) {
      const prev = elevationProfile[i - 1];
      const segFeet = (mile - prev.mile) * 5280;
      if (segFeet > 0) {
        gradePct = Number((((elevationFt - prev.elevationFt) / segFeet) * 100).toFixed(1));
        if (Math.abs(gradePct) > maxGradePct) {
          maxGradePct = Math.abs(gradePct);
        }
      }
    }

    coordinates.push([Number(lng.toFixed(5)), Number(lat.toFixed(5))]);
    elevationProfile.push({
      mile,
      elevationFt,
      gradePct,
      lat: Number(lat.toFixed(5)),
      lng: Number(lng.toFixed(5)),
    });
  }

  return {
    geojson: { type: "LineString", coordinates },
    elevationProfile,
    totalLossFt,
    maxGradePct: Number(Math.max(maxGradePct, 0.8).toFixed(1)),
  };
}

export function computeDimensionAverages(reviews: RaceReview[]) {
  if (reviews.length === 0) {
    return {
      courseTruth: 0,
      crowdSupport: 0,
      logistics: 0,
      aidStations: 0,
      swagMedal: 0,
      wouldRunAgainPct: 0,
    };
  }
  const avg = (vals: number[]) =>
    Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1));
  return {
    courseTruth: avg(reviews.map((r) => r.ratingCourseTruth)),
    crowdSupport: avg(reviews.map((r) => r.ratingCrowdSupport)),
    logistics: avg(reviews.map((r) => r.ratingLogistics)),
    aidStations: avg(reviews.map((r) => r.ratingAidStations)),
    swagMedal: avg(reviews.map((r) => r.ratingSwagMedal)),
    wouldRunAgainPct: Math.round(
      (reviews.filter((r) => r.wouldRunAgain).length / reviews.length) * 100
    ),
  };
}

const HALF_STAR_STEPS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

/**
 * Generates a realistic Letterboxd-style 10-bucket half-star rating distribution
 * centered around a race's runner consensus and scaled by field size.
 */
function buildRatingHistogram(
  targetAvg: number,
  estimatedFinishers: number
): {
  histogram: RatingHistogramBucket[];
  totalLogsCount: number;
  totalLikesCount: number;
  weightedAvg: number;
} {
  const totalRatings = Math.max(95, Math.min(1850, Math.round(estimatedFinishers * 0.045)));
  const rawWeights = HALF_STAR_STEPS.map((stars) => {
    const diff = stars - targetAvg;
    // Skew slightly tighter on high-rated races, with a realistic long tail
    const spread = diff < 0 ? 0.95 : 0.62;
    return Math.exp(-(diff * diff) / (2 * spread * spread)) + 0.025;
  });
  const weightSum = rawWeights.reduce((a, b) => a + b, 0);

  const histogram: RatingHistogramBucket[] = HALF_STAR_STEPS.map((stars, idx) => ({
    stars,
    count: Math.max(1, Math.round((rawWeights[idx] / weightSum) * totalRatings)),
  }));

  const countSum = histogram.reduce((acc, b) => acc + b.count, 0);
  const weightedSum = histogram.reduce((acc, b) => acc + b.stars * b.count, 0);
  const weightedAvg = Number((weightedSum / Math.max(countSum, 1)).toFixed(2));
  const totalLogsCount = Math.round(countSum * 1.38);
  const totalLikesCount = Math.round(countSum * (targetAvg >= 4.7 ? 0.68 : 0.52));

  return { histogram, totalLogsCount, totalLikesCount, weightedAvg };
}

function makeRace(
  base: Omit<
    RaceScoutingReport,
    | "course"
    | "dimensionAverages"
    | "prScore"
    | "overallRating"
    | "reviewCount"
    | "totalLogsCount"
    | "totalLikesCount"
    | "ratingHistogram"
  >,
  profileSpec: ProfileSpec
): RaceScoutingReport {
  const geom = buildCourseGeometry(profileSpec);
  const primaryEvent = base.events[0];
  const prScore = computePrScore({
    distanceMiles: primaryEvent.distanceMiles,
    totalGainFt: primaryEvent.elevationGainFt,
    netChangeFt: primaryEvent.netElevationFt,
    avgStartTempF: base.weather.avgStartTempF,
    avgHumidityPct: base.weather.avgHumidityPct,
    isUsatfCertified: base.isUsatfCertified,
  });

  const dimensionAverages = computeDimensionAverages(base.reviews);
  const reviewAvg = base.reviews.length
    ? base.reviews.reduce((sum, r) => sum + r.ratingOverall, 0) / base.reviews.length
    : 4.5;
  const { histogram, totalLogsCount, totalLikesCount, weightedAvg } = buildRatingHistogram(
    Math.min(4.85, reviewAvg),
    base.nextEdition.estimatedFinishers
  );

  const enrichedReviews: RaceReview[] = base.reviews.map((rev, idx) => ({
    ...rev,
    // Round to nearest 0.5 star for Letterboxd consistency
    ratingOverall: Math.round(rev.ratingOverall * 2) / 2,
    likedRace: rev.likedRace ?? rev.wouldRunAgain,
    isRerun: rev.isRerun ?? idx % 2 === 1,
    likesCount: rev.likesCount ?? 14 + idx * 9,
  }));

  return {
    ...base,
    reviews: enrichedReviews,
    prScore,
    overallRating: Number(weightedAvg.toFixed(1)),
    reviewCount: enrichedReviews.length,
    totalLogsCount,
    totalLikesCount,
    ratingHistogram: histogram,
    dimensionAverages,
    events: base.events.map((ev, idx) =>
      idx === 0
        ? {
            ...ev,
            elevationLossFt: geom.totalLossFt,
            maxGradePct: geom.maxGradePct,
            prScore,
          }
        : ev
    ),
    course: {
      id: `course-${base.slug}`,
      distanceCategory: primaryEvent.distanceCategory,
      source: "curated",
      hasCourseTrack: true,
      geojson: geom.geojson,
      elevationProfile: geom.elevationProfile,
      totalGainFt: primaryEvent.elevationGainFt,
      totalLossFt: geom.totalLossFt,
      netChangeFt: primaryEvent.netElevationFt,
      maxGradePct: geom.maxGradePct,
      measuredMiles: primaryEvent.avgWatchDistanceMi,
      verified: true,
    },
  };
}

export const SEED_RACES: RaceScoutingReport[] = [
  makeRace(
    {
      id: "series-chicago-marathon",
      slug: "chicago-marathon",
      name: "Bank of America Chicago Marathon",
      city: "Chicago",
      state: "IL",
      region: "Midwest",
      latitude: 41.8757,
      longitude: -87.6243,
      surfaceType: "road",
      courseShape: "loop",
      isBqQualifier: true,
      isUsatfCertified: true,
      isCuratedTop100: true,
      externalSource: "curated",
      websiteUrl: "https://www.chicagomarathon.com",
      heroTagline: "Pancake-flat World Major through 29 neighborhoods with wall-to-wall crowds.",
      courseSummary:
        "Starts and finishes in Grant Park with virtually zero elevation except short river bridge crossings and the infamous tiny Mount Roosevelt ramp at mile 26. Expect GPS drift downtown in miles 1–4 among skyscrapers—use manual lap splits.",
      parkingNotes:
        "Skip driving downtown. Take the CTA L (Red/Blue/Brown lines) directly to Jackson or Monroe—5-minute walk to Grant Park gates.",
      shuttleNotes: "No shuttles required; Grant Park start/finish sits inside the Loop transit hub.",
      portaPottyNotes:
        "Huge banks inside Grant Park, but lines peak 40 minutes before wave close. Hit the far south corral banks for half the wait.",
      aidStationNotes:
        "20 aid stations (nearly every mile after mile 5) with Gatorade Endurance first, water second, and Maurten gels at miles 13.5 and 18.",
      medalSwagNotes:
        "Heavy architectural medal, Nike Dri-FIT tee, Goose Island finish beer, and fast gear check.",
      nextEdition: {
        year: 2027,
        raceDate: "2027-10-10",
        registrationUrl: "https://www.chicagomarathon.com",
        affiliateUrl: "https://www.chicagomarathon.com",
        priceMinUsd: 240,
        priceMaxUsd: 250,
        estimatedFinishers: 50000,
        status: "lottery",
      },
      events: [
        {
          id: "ev-chicago-full",
          name: "Full Marathon",
          distanceCategory: "marathon",
          distanceMiles: 26.2,
          startTimeLocal: "07:30",
          cutoffMinutes: 390,
          elevationGainFt: 243,
          elevationLossFt: 243,
          netElevationFt: 0,
          maxGradePct: 2.1,
          avgWatchDistanceMi: 26.58,
          prScore: 95,
        },
      ],
      weather: {
        sampleYears: 10,
        avgStartTempF: 48,
        avgFinishTempF: 59,
        avgHumidityPct: 68,
        precipChancePct: 22,
        avgWindMph: 9,
        heatRisk: "ideal",
      },
      reviews: [
        {
          id: "rev-chi-1",
          seriesId: "series-chicago-marathon",
          editionYear: 2025,
          distanceCategory: "marathon",
          runnerName: "Maya R.",
          runnerLocation: "Madison, WI",
          finishTimeSec: 11712,
          wasPr: true,
          wouldRunAgain: true,
          ratingOverall: 4.9,
          ratingCourseTruth: 5,
          ratingCrowdSupport: 5,
          ratingLogistics: 4,
          ratingAidStations: 5,
          ratingSwagMedal: 5,
          watchDistanceMi: 26.62,
          headline: "7-minute PR—just don't trust your GPS in the Loop",
          pros: "Truly flat, electric crowds in Boystown and Pilsen, aid stations are military-grade organized.",
          cons: "GPS went haywire miles 1–3 under Lower Wacker. Corral security lines take 35+ min if you cut it close.",
          raceMorningTip: "Print a pace band and manually lap at every mile marker until mile 5.",
          createdAt: "2026-10-14T15:20:00Z",
        },
        {
          id: "rev-chi-2",
          seriesId: "series-chicago-marathon",
          editionYear: 2026,
          distanceCategory: "marathon",
          runnerName: "Devon K.",
          runnerLocation: "Columbus, OH",
          finishTimeSec: 13440,
          wasPr: true,
          wouldRunAgain: true,
          ratingOverall: 4.8,
          ratingCourseTruth: 5,
          ratingCrowdSupport: 5,
          ratingLogistics: 5,
          ratingAidStations: 5,
          ratingSwagMedal: 4,
          watchDistanceMi: 26.51,
          headline: "Best big-city logistics in the US",
          pros: "Starting and finishing in the same park makes meeting family effortless.",
          cons: "Final 2 miles on Michigan Ave feel exposed if a south wind blows.",
          raceMorningTip: "Walk all the way to the far end of the aid station tables—zero congestion there.",
          createdAt: "2026-10-18T11:05:00Z",
        },
      ],
    },
    {
      startLat: 41.8757,
      startLng: -87.6243,
      endLat: 41.8757,
      endLng: -87.6243,
      miles: 26.2,
      baseEleFt: 595,
      totalGainFt: 243,
      netChangeFt: 0,
      shape: "loop",
    }
  ),

  makeRace(
    {
      id: "series-bayshore-marathon",
      slug: "bayshore-marathon-traverse-city",
      name: "Bayshore Marathon & Half",
      city: "Traverse City",
      state: "MI",
      region: "Midwest",
      latitude: 44.7631,
      longitude: -85.6206,
      surfaceType: "road",
      courseShape: "out_and_back",
      isBqQualifier: true,
      isUsatfCertified: true,
      isCuratedTop100: true,
      externalSource: "runsignup",
      websiteUrl: "https://www.bayshoremarathon.org",
      heroTagline: "Shaded lakeside out-and-back famous for sky-high Boston Qualifier rates.",
      courseSummary:
        "Runs straight up and back along tree-lined East Grand Traverse Bay on Old Mission Peninsula. Minimal turns, virtually flat (320 ft total gain), and cool Northern Michigan late-May air.",
      parkingNotes:
        "Free parking at Northwestern Michigan College (NMC) right near the finish—arrive by 6:00 AM before lots fill.",
      shuttleNotes:
        "Half marathoners take well-oiled school buses to the point-to-point start; zero stress if you board by 5:45 AM.",
      portaPottyNotes:
        "Outstanding ratio for a 5,000-runner field; lines rarely exceed 5–7 minutes even 15 min before gun time.",
      aidStationNotes:
        "Friendly local volunteers every 2 miles with water, Gatorade, and gels around miles 10 and 18.",
      medalSwagNotes:
        "Classic nautical/lighthouse medal, soft long-sleeve tech shirt, plus Traverse City cherry pie slices at the finish.",
      nextEdition: {
        year: 2027,
        raceDate: "2027-05-29",
        registrationUrl: "https://runsignup.com/Race/MI/TraverseCity/BayshoreMarathon",
        affiliateUrl: "https://runsignup.com/Race/MI/TraverseCity/BayshoreMarathon?aflt_token=COURSECHECK",
        priceMinUsd: 95,
        priceMaxUsd: 125,
        estimatedFinishers: 5800,
        status: "open",
        runsignupRaceId: 24188,
      },
      events: [
        {
          id: "ev-bayshore-full",
          name: "Full Marathon",
          distanceCategory: "marathon",
          distanceMiles: 26.2,
          startTimeLocal: "07:15",
          cutoffMinutes: 360,
          elevationGainFt: 318,
          elevationLossFt: 318,
          netElevationFt: 0,
          maxGradePct: 2.3,
          avgWatchDistanceMi: 26.31,
          prScore: 94,
        },
        {
          id: "ev-bayshore-half",
          name: "Half Marathon",
          distanceCategory: "half_marathon",
          distanceMiles: 13.1,
          startTimeLocal: "07:15",
          cutoffMinutes: 210,
          elevationGainFt: 162,
          elevationLossFt: 166,
          netElevationFt: -4,
          maxGradePct: 1.9,
          avgWatchDistanceMi: 13.18,
          prScore: 95,
        },
      ],
      weather: {
        sampleYears: 8,
        avgStartTempF: 47,
        avgFinishTempF: 58,
        avgHumidityPct: 64,
        precipChancePct: 25,
        avgWindMph: 7,
        heatRisk: "ideal",
      },
      reviews: [
        {
          id: "rev-bay-1",
          seriesId: "series-bayshore-marathon",
          editionYear: 2026,
          distanceCategory: "marathon",
          runnerName: "Tanner H.",
          runnerLocation: "Grand Rapids, MI",
          finishTimeSec: 10680,
          wasPr: true,
          wouldRunAgain: true,
          ratingOverall: 4.9,
          ratingCourseTruth: 5,
          ratingCrowdSupport: 3,
          ratingLogistics: 5,
          ratingAidStations: 5,
          ratingSwagMedal: 5,
          watchDistanceMi: 26.29,
          headline: "Locked in my BQ with 6 minutes to spare",
          pros: "Shaded lakeside road, zero tangents to mess up, super honest course measurement, effortless parking.",
          cons: "Quiet stretches between miles 8 and 18—bring your own mental energy if you rely on big crowds.",
          raceMorningTip: "Book your Traverse City hotel in November; Memorial Day weekend sells out fast.",
          createdAt: "2026-05-27T14:10:00Z",
        },
      ],
    },
    {
      startLat: 44.7631,
      startLng: -85.6206,
      endLat: 44.918,
      endLng: -85.512,
      miles: 26.2,
      baseEleFt: 590,
      totalGainFt: 318,
      netChangeFt: 0,
      shape: "out_and_back",
    }
  ),

  makeRace(
    {
      id: "series-cim",
      slug: "california-international-marathon",
      name: "California International Marathon (CIM)",
      city: "Sacramento",
      state: "CA",
      region: "West",
      latitude: 38.678,
      longitude: -121.1761,
      surfaceType: "road",
      courseShape: "point_to_point",
      isBqQualifier: true,
      isUsatfCertified: true,
      isCuratedTop100: true,
      externalSource: "curated",
      websiteUrl: "https://runsra.org/california-international-marathon/",
      heroTagline: "The premier US net-downhill BQ factory from Folsom Dam to the State Capitol.",
      courseSummary:
        "Net drop of ~365 feet over 26.2 miles, but don't get fooled by 'downhill'—the first 16 miles feature constant rolling hills that reward disciplined pacing before a pancake-flat final 10K into Sacramento.",
      parkingNotes:
        "Stay downtown near the Capitol finish and take the official start-line buses; parking at Folsom Dam is severely restricted.",
      shuttleNotes:
        "Well-run 40-minute charter buses from downtown hotels between 4:45–5:30 AM. Warm buses double as waiting rooms!",
      portaPottyNotes:
        "Long rows at Folsom start; lines move briskly if you hop off the bus early.",
      aidStationNotes:
        "17 stations staffed by local running clubs; crisp handoffs and competitive pace groups every 5 minutes.",
      medalSwagNotes:
        "Sleek California bear/Capitol medal and high-quality Rabbit/technical long sleeve.",
      nextEdition: {
        year: 2027,
        raceDate: "2027-12-05",
        registrationUrl: "https://runsra.org/california-international-marathon/",
        affiliateUrl: "https://runsra.org/california-international-marathon/",
        priceMinUsd: 165,
        priceMaxUsd: 195,
        estimatedFinishers: 9500,
        status: "open",
      },
      events: [
        {
          id: "ev-cim-full",
          name: "Full Marathon",
          distanceCategory: "marathon",
          distanceMiles: 26.2,
          startTimeLocal: "07:00",
          cutoffMinutes: 360,
          elevationGainFt: 655,
          elevationLossFt: 1020,
          netElevationFt: -365,
          maxGradePct: 4.1,
          avgWatchDistanceMi: 26.38,
          prScore: 93,
        },
      ],
      weather: {
        sampleYears: 10,
        avgStartTempF: 43,
        avgFinishTempF: 55,
        avgHumidityPct: 74,
        precipChancePct: 28,
        avgWindMph: 6,
        heatRisk: "ideal",
      },
      reviews: [
        {
          id: "rev-cim-1",
          seriesId: "series-cim",
          editionYear: 2025,
          distanceCategory: "marathon",
          runnerName: "Carlos M.",
          runnerLocation: "San Jose, CA",
          finishTimeSec: 10425,
          wasPr: true,
          wouldRunAgain: true,
          ratingOverall: 4.8,
          ratingCourseTruth: 4,
          ratingCrowdSupport: 4,
          ratingLogistics: 5,
          ratingAidStations: 5,
          ratingSwagMedal: 4,
          watchDistanceMi: 26.39,
          headline: "Train your quads for miles 1–16 rollers, then fly home",
          pros: "Best pace groups in America (huge packs running 2:55, 3:00, 3:05). Cold crisp morning air.",
          cons: "People call it 'downhill' and cook their quads by mile 14. The rolling hills are real!",
          raceMorningTip: "Stay on the heated charter bus as long as allowed—Folsom Dam is chilly at 6 AM.",
          createdAt: "2025-12-10T18:30:00Z",
        },
      ],
    },
    {
      startLat: 38.678,
      startLng: -121.1761,
      endLat: 38.5767,
      endLng: -121.4934,
      miles: 26.2,
      baseEleFt: 395,
      totalGainFt: 655,
      netChangeFt: -365,
      shape: "point_to_point",
      hillPeakMile: 12.5,
      hillHeightFt: 65,
    }
  ),

  makeRace(
    {
      id: "series-indy-monumental",
      slug: "indianapolis-monumental-marathon",
      name: "CNO Financial Indianapolis Monumental Marathon & Half",
      city: "Indianapolis",
      state: "IN",
      region: "Midwest",
      latitude: 39.7684,
      longitude: -86.1581,
      surfaceType: "road",
      courseShape: "loop",
      isBqQualifier: true,
      isUsatfCertified: true,
      isCuratedTop100: true,
      externalSource: "runsignup",
      websiteUrl: "https://monumentalmarathon.com",
      heroTagline: "Wide boulevards, crisp November Midwest temps, and one of America's flattest PR courses.",
      courseSummary:
        "Loops cleanly out of downtown Indianapolis through Butler University and Meridian-Kessler on wide, smooth streets. Only ~290 ft of gentle elevation over 26.2 miles and zero major bottlenecks.",
      parkingNotes:
        "Abundant downtown garages within 3 blocks of the Indiana Statehouse start/finish (\$12–\$20).",
      shuttleNotes: "No shuttles needed—walk straight from downtown hotels to the start corrals.",
      portaPottyNotes:
        "Indiana Convention Center indoor restrooms stay open before the start! Huge cold-morning perk.",
      aidStationNotes:
        "Well-spaced every ~1.5 miles with water, Nuun/electrolytes, and multiple gel stops.",
      medalSwagNotes:
        "Chunky Monument Circle spinner medal plus complimentary beanie hat and long-sleeve shirt.",
      nextEdition: {
        year: 2027,
        raceDate: "2027-11-06",
        registrationUrl: "https://runsignup.com/Race/IN/Indianapolis/IndianapolisMonumentalMarathon",
        affiliateUrl:
          "https://runsignup.com/Race/IN/Indianapolis/IndianapolisMonumentalMarathon?aflt_token=COURSECHECK",
        priceMinUsd: 105,
        priceMaxUsd: 145,
        estimatedFinishers: 14500,
        status: "open",
        runsignupRaceId: 58310,
      },
      events: [
        {
          id: "ev-indy-full",
          name: "Full Marathon",
          distanceCategory: "marathon",
          distanceMiles: 26.2,
          startTimeLocal: "08:00",
          cutoffMinutes: 390,
          elevationGainFt: 295,
          elevationLossFt: 295,
          netElevationFt: 0,
          maxGradePct: 2.0,
          avgWatchDistanceMi: 26.35,
          prScore: 95,
        },
        {
          id: "ev-indy-half",
          name: "Half Marathon",
          distanceCategory: "half_marathon",
          distanceMiles: 13.1,
          startTimeLocal: "08:00",
          cutoffMinutes: 240,
          elevationGainFt: 140,
          elevationLossFt: 140,
          netElevationFt: 0,
          maxGradePct: 1.7,
          avgWatchDistanceMi: 13.21,
          prScore: 96,
        },
      ],
      weather: {
        sampleYears: 10,
        avgStartTempF: 43,
        avgFinishTempF: 53,
        avgHumidityPct: 66,
        precipChancePct: 18,
        avgWindMph: 8,
        heatRisk: "ideal",
      },
      reviews: [
        {
          id: "rev-indy-1",
          seriesId: "series-indy-monumental",
          editionYear: 2026,
          distanceCategory: "half_marathon",
          runnerName: "Hannah S.",
          runnerLocation: "Louisville, KY",
          finishTimeSec: 5385,
          wasPr: true,
          wouldRunAgain: true,
          ratingOverall: 4.9,
          ratingCourseTruth: 5,
          ratingCrowdSupport: 4,
          ratingLogistics: 5,
          ratingAidStations: 5,
          ratingSwagMedal: 5,
          watchDistanceMi: 13.19,
          headline: "Indoor warm-up + flattest half PR of my life",
          pros: "Waiting inside the Convention Center with real bathrooms until 15 min before the gun is unbeatable.",
          cons: "Miles 17–22 on the full can feel a little quiet if you run the marathon.",
          raceMorningTip: "Use the Capitol Ave garage and enter the Convention Center via West St.",
          createdAt: "2026-11-09T13:00:00Z",
        },
      ],
    },
    {
      startLat: 39.7684,
      startLng: -86.1581,
      endLat: 39.7684,
      endLng: -86.1581,
      miles: 26.2,
      baseEleFt: 715,
      totalGainFt: 295,
      netChangeFt: 0,
      shape: "loop",
    }
  ),

  makeRace(
    {
      id: "series-houston-marathon",
      slug: "chevron-houston-marathon",
      name: "Chevron Houston Marathon & Aramco Half",
      city: "Houston",
      state: "TX",
      region: "South",
      latitude: 29.7523,
      longitude: -95.3578,
      surfaceType: "road",
      courseShape: "loop",
      isBqQualifier: true,
      isUsatfCertified: true,
      isCuratedTop100: true,
      externalSource: "curated",
      websiteUrl: "https://www.chevronhoustonmarathon.com",
      heroTagline: "America's fastest winter road loop—elite-grade organization and indoor start/finish staging.",
      courseSummary:
        "Sea-level pancake course (~160 ft total climb over 26.2 miles) winding through Montrose, Rice University, Memorial Park, and Allen Parkway. Watch the humidity forecast—cool fronts produce blazing PRs.",
      parkingNotes:
        "Parking garages surround George R. Brown Convention Center; pre-book SpotHero for \$15.",
      shuttleNotes: "No shuttles; George R. Brown Convention Center anchors both start and finish.",
      portaPottyNotes:
        "Indoor convention center restrooms + massive outdoor banks keep wait times short.",
      aidStationNotes:
        "Gold-standard big-city support every ~1.5 miles with cold water, Gatorade, and enthusiastic neighborhood cheer zones.",
      medalSwagNotes:
        "Iconic Texas-styled medal, Brooks technical shirt, and huge indoor breakfast/recovery zone inside GRB.",
      nextEdition: {
        year: 2027,
        raceDate: "2027-01-17",
        registrationUrl: "https://www.chevronhoustonmarathon.com",
        affiliateUrl: "https://www.chevronhoustonmarathon.com",
        priceMinUsd: 145,
        priceMaxUsd: 185,
        estimatedFinishers: 27000,
        status: "open",
      },
      events: [
        {
          id: "ev-hou-full",
          name: "Chevron Houston Marathon",
          distanceCategory: "marathon",
          distanceMiles: 26.2,
          startTimeLocal: "07:00",
          cutoffMinutes: 360,
          elevationGainFt: 164,
          elevationLossFt: 164,
          netElevationFt: 0,
          maxGradePct: 1.5,
          avgWatchDistanceMi: 26.39,
          prScore: 93,
        },
        {
          id: "ev-hou-half",
          name: "Aramco Houston Half Marathon",
          distanceCategory: "half_marathon",
          distanceMiles: 13.1,
          startTimeLocal: "07:00",
          cutoffMinutes: 240,
          elevationGainFt: 82,
          elevationLossFt: 82,
          netElevationFt: 0,
          maxGradePct: 1.3,
          avgWatchDistanceMi: 13.22,
          prScore: 95,
        },
      ],
      weather: {
        sampleYears: 10,
        avgStartTempF: 49,
        avgFinishTempF: 59,
        avgHumidityPct: 76,
        precipChancePct: 24,
        avgWindMph: 8,
        heatRisk: "moderate",
      },
      reviews: [
        {
          id: "rev-hou-1",
          seriesId: "series-houston-marathon",
          editionYear: 2026,
          distanceCategory: "half_marathon",
          runnerName: "Priya N.",
          runnerLocation: "Austin, TX",
          finishTimeSec: 5820,
          wasPr: true,
          wouldRunAgain: true,
          ratingOverall: 4.9,
          ratingCourseTruth: 5,
          ratingCrowdSupport: 5,
          ratingLogistics: 5,
          ratingAidStations: 5,
          ratingSwagMedal: 5,
          watchDistanceMi: 13.21,
          headline: "Flatter than a track and the best indoor staging ever",
          pros: "Zero hills, warm indoor convention center before and after, awesome crowds along Allen Parkway.",
          cons: "Humidity can swing wildly year to year—dress light if dew point is above 55°F.",
          raceMorningTip: "Drop your bag inside GRB Hall B and relax warm until 6:35 AM.",
          createdAt: "2026-01-21T16:45:00Z",
        },
      ],
    },
    {
      startLat: 29.7523,
      startLng: -95.3578,
      endLat: 29.7523,
      endLng: -95.3578,
      miles: 26.2,
      baseEleFt: 45,
      totalGainFt: 164,
      netChangeFt: 0,
      shape: "loop",
    }
  ),

  makeRace(
    {
      id: "series-grandmas-marathon",
      slug: "grandmas-marathon-duluth",
      name: "Grandma's Marathon & Garry Bjorklund Half",
      city: "Duluth",
      state: "MN",
      region: "Midwest",
      latitude: 47.0227,
      longitude: -91.6712,
      surfaceType: "road",
      courseShape: "point_to_point",
      isBqQualifier: true,
      isUsatfCertified: true,
      isCuratedTop100: true,
      externalSource: "curated",
      websiteUrl: "https://grandmasmarathon.com",
      heroTagline: "Cool Lake Superior point-to-point with legendary Midwest hospitality and Lemon Drop Hill.",
      courseSummary:
        "Runs southwest along Scenic Highway 61 hugging Lake Superior from Two Harbors into Duluth's Canal Park. Gentle rolling profile with one short punchy bump at Lemon Drop Hill (mile 22) followed by a crowd-packed finish.",
      parkingNotes:
        "Park in downtown Duluth ramps and ride the official buses or scenic North Shore train to the start.",
      shuttleNotes:
        "Flawless bus & train staging from Canal Park; allow 60 minutes from boarding to start line.",
      portaPottyNotes:
        "Massive lines of porta-potties along the staging road—plenty for everyone if you arrive 35 min early.",
      aidStationNotes:
        "16 official stations plus famous unofficial neighborhood pop-up tables offering ice sponges if the sun pops out.",
      medalSwagNotes:
        "Beloved commemorative medal, great post-race party tent in Canal Park with free beer and Michelina's pasta.",
      nextEdition: {
        year: 2027,
        raceDate: "2027-06-19",
        registrationUrl: "https://grandmasmarathon.com",
        affiliateUrl: "https://grandmasmarathon.com",
        priceMinUsd: 135,
        priceMaxUsd: 155,
        estimatedFinishers: 16500,
        status: "open",
      },
      events: [
        {
          id: "ev-grandmas-full",
          name: "Grandma's Marathon",
          distanceCategory: "marathon",
          distanceMiles: 26.2,
          startTimeLocal: "07:45",
          cutoffMinutes: 420,
          elevationGainFt: 485,
          elevationLossFt: 590,
          netElevationFt: -105,
          maxGradePct: 3.6,
          avgWatchDistanceMi: 26.36,
          prScore: 89,
        },
        {
          id: "ev-grandmas-half",
          name: "Garry Bjorklund Half Marathon",
          distanceCategory: "half_marathon",
          distanceMiles: 13.1,
          startTimeLocal: "06:15",
          cutoffMinutes: 240,
          elevationGainFt: 255,
          elevationLossFt: 300,
          netElevationFt: -45,
          maxGradePct: 3.6,
          avgWatchDistanceMi: 13.18,
          prScore: 91,
        },
      ],
      weather: {
        sampleYears: 10,
        avgStartTempF: 52,
        avgFinishTempF: 63,
        avgHumidityPct: 71,
        precipChancePct: 30,
        avgWindMph: 8,
        heatRisk: "ideal",
      },
      reviews: [
        {
          id: "rev-gma-1",
          seriesId: "series-grandmas-marathon",
          editionYear: 2026,
          distanceCategory: "marathon",
          runnerName: "Eric W.",
          runnerLocation: "Minneapolis, MN",
          finishTimeSec: 11210,
          wasPr: true,
          wouldRunAgain: true,
          ratingOverall: 4.9,
          ratingCourseTruth: 5,
          ratingCrowdSupport: 5,
          ratingLogistics: 5,
          ratingAidStations: 5,
          ratingSwagMedal: 4,
          watchDistanceMi: 26.34,
          headline: "Best summer marathon in the country—Lake Superior air-conditioning",
          pros: "Town completely embraces the race, amazing volunteers, fast road surface, electric last 4 miles in Duluth.",
          cons: "Hotel prices in Duluth skyrocket—look at UMD dorm lodging early!",
          raceMorningTip: "Save a tiny gear for Lemon Drop Hill at mile 22; it's shorter than its reputation.",
          createdAt: "2026-06-23T09:15:00Z",
        },
      ],
    },
    {
      startLat: 47.0227,
      startLng: -91.6712,
      endLat: 46.7833,
      endLng: -92.0965,
      miles: 26.2,
      baseEleFt: 710,
      totalGainFt: 485,
      netChangeFt: -105,
      shape: "point_to_point",
      hillPeakMile: 22.1,
      hillHeightFt: 70,
    }
  ),

  makeRace(
    {
      id: "series-brooklyn-half",
      slug: "rbc-brooklyn-half",
      name: "RBC Brooklyn Half",
      city: "Brooklyn",
      state: "NY",
      region: "Northeast",
      latitude: 40.6712,
      longitude: -73.9636,
      surfaceType: "road",
      courseShape: "point_to_point",
      isBqQualifier: false,
      isUsatfCertified: true,
      isCuratedTop100: true,
      externalSource: "curated",
      websiteUrl: "https://www.nyrr.org/races/rbcbrooklynhalf",
      heroTagline: "America's largest half marathon—rolling Prospect Park miles then a dead-flat 6-mile drag race to Coney Island.",
      courseSummary:
        "Starts near Brooklyn Museum, climbs Battle Pass Hill inside Prospect Park around miles 4–5, then turns onto wide-open Ocean Parkway for 6 pancake-flat, tree-shaded miles straight to the Coney Island Boardwalk.",
      parkingNotes:
        "Never drive. Take the 2/3 subway to Eastern Parkway for the start and Q/F/D/N trains home from Coney Island.",
      shuttleNotes: "Subway-accessible start and finish; baggage trucks transfer gear smoothly to MCU Park.",
      portaPottyNotes:
        "Huge wave staging along Washington Ave; arrive 60 min early for security + porta-potty queues.",
      aidStationNotes:
        "NYRR precision: fluid stations every mile from mile 3 onward with Gatorade and water on both sides.",
      medalSwagNotes:
        "Festive Coney Island boardwalk medal, New Balance tech shirt, and post-race party inside Maimonides Park.",
      nextEdition: {
        year: 2027,
        raceDate: "2027-05-15",
        registrationUrl: "https://www.nyrr.org/races/rbcbrooklynhalf",
        affiliateUrl: "https://www.nyrr.org/races/rbcbrooklynhalf",
        priceMinUsd: 110,
        priceMaxUsd: 135,
        estimatedFinishers: 28000,
        status: "lottery",
      },
      events: [
        {
          id: "ev-bk-half",
          name: "Half Marathon",
          distanceCategory: "half_marathon",
          distanceMiles: 13.1,
          startTimeLocal: "07:00",
          cutoffMinutes: 210,
          elevationGainFt: 285,
          elevationLossFt: 395,
          netElevationFt: -110,
          maxGradePct: 4.4,
          avgWatchDistanceMi: 13.26,
          prScore: 87,
        },
      ],
      weather: {
        sampleYears: 10,
        avgStartTempF: 57,
        avgFinishTempF: 65,
        avgHumidityPct: 72,
        precipChancePct: 26,
        avgWindMph: 9,
        heatRisk: "moderate",
      },
      reviews: [
        {
          id: "rev-bk-1",
          seriesId: "series-brooklyn-half",
          editionYear: 2026,
          distanceCategory: "half_marathon",
          runnerName: "Jordan L.",
          runnerLocation: "Hoboken, NJ",
          finishTimeSec: 5190,
          wasPr: true,
          wouldRunAgain: true,
          ratingOverall: 4.7,
          ratingCourseTruth: 4,
          ratingCrowdSupport: 5,
          ratingLogistics: 4,
          ratingAidStations: 5,
          ratingSwagMedal: 4,
          watchDistanceMi: 13.28,
          headline: "Survive Prospect Park Hill, then rip Ocean Parkway",
          pros: "Finishing on the Coney Island Boardwalk is pure joy. Ocean Parkway is wide and fast.",
          cons: "Can get humid in late May, and the subway ride back from Coney Island takes 50+ min.",
          raceMorningTip: "Don't burn matches climbing Battle Pass at mile 4.5—make all your time back miles 7–13.",
          createdAt: "2026-05-19T20:10:00Z",
        },
      ],
    },
    {
      startLat: 40.6712,
      startLng: -73.9636,
      endLat: 40.5749,
      endLng: -73.9812,
      miles: 13.1,
      baseEleFt: 120,
      totalGainFt: 285,
      netChangeFt: -110,
      shape: "point_to_point",
      hillPeakMile: 4.6,
      hillHeightFt: 85,
    }
  ),

  makeRace(
    {
      id: "series-mesa-marathon",
      slug: "mesa-marathon-arizona",
      name: "Mesa Marathon & Half",
      city: "Mesa",
      state: "AZ",
      region: "West",
      latitude: 33.4795,
      longitude: -111.6134,
      surfaceType: "road",
      courseShape: "point_to_point",
      isBqQualifier: true,
      isUsatfCertified: true,
      isCuratedTop100: true,
      externalSource: "runsignup",
      websiteUrl: "https://mesamarathon.com",
      heroTagline: "Fast winter desert net-downhill course built for February BQs and Half PRs.",
      courseSummary:
        "Starts beneath the iconic Usery Mountain sign at sunrise and drops ~900 ft net over 26.2 miles into Riverview Park. Gentle downhill grade (not overly steep) with one sneaky roller around mile 6.",
      parkingNotes:
        "Massive free parking at Riverview Park finish area right beside the bus loading zone.",
      shuttleNotes:
        "Mandatory yellow school buses from Riverview Park (4:15–5:15 AM). Bring throwaway layers—desert dawn is 42°F!",
      portaPottyNotes:
        "Well-stocked at the Usery start staging area; lines move fast before wave 1.",
      aidStationNotes:
        "14 stations with water, electrolytes, and gels; zero congestion on wide suburban boulevards.",
      medalSwagNotes:
        "Southwest desert-themed heavy medal, soft tri-blend shirt, and sunny grassy park recovery zone.",
      nextEdition: {
        year: 2027,
        raceDate: "2027-02-13",
        registrationUrl: "https://runsignup.com/Race/AZ/Mesa/MesaMarathon",
        affiliateUrl: "https://runsignup.com/Race/AZ/Mesa/MesaMarathon?aflt_token=COURSECHECK",
        priceMinUsd: 110,
        priceMaxUsd: 145,
        estimatedFinishers: 6400,
        status: "open",
        runsignupRaceId: 41209,
      },
      events: [
        {
          id: "ev-mesa-full",
          name: "Full Marathon",
          distanceCategory: "marathon",
          distanceMiles: 26.2,
          startTimeLocal: "06:30",
          cutoffMinutes: 360,
          elevationGainFt: 380,
          elevationLossFt: 1280,
          netElevationFt: -900,
          maxGradePct: 4.5,
          avgWatchDistanceMi: 26.32,
          prScore: 95,
        },
        {
          id: "ev-mesa-half",
          name: "Half Marathon",
          distanceCategory: "half_marathon",
          distanceMiles: 13.1,
          startTimeLocal: "06:30",
          cutoffMinutes: 240,
          elevationGainFt: 145,
          elevationLossFt: 425,
          netElevationFt: -280,
          maxGradePct: 3.1,
          avgWatchDistanceMi: 13.19,
          prScore: 96,
        },
      ],
      weather: {
        sampleYears: 8,
        avgStartTempF: 44,
        avgFinishTempF: 61,
        avgHumidityPct: 48,
        precipChancePct: 10,
        avgWindMph: 5,
        heatRisk: "ideal",
      },
      reviews: [
        {
          id: "rev-mesa-1",
          seriesId: "series-mesa-marathon",
          editionYear: 2026,
          distanceCategory: "marathon",
          runnerName: "Kelsey B.",
          runnerLocation: "Denver, CO",
          finishTimeSec: 11880,
          wasPr: true,
          wouldRunAgain: true,
          ratingOverall: 4.7,
          ratingCourseTruth: 5,
          ratingCrowdSupport: 3,
          ratingLogistics: 5,
          ratingAidStations: 4,
          ratingSwagMedal: 5,
          watchDistanceMi: 26.31,
          headline: "Best winter escape PR—dry air and forgiving downhill",
          pros: "Unlike canyon drops, Mesa's downhill is gentle enough that my quads felt great at mile 22. Sunrise over the desert is gorgeous.",
          cons: "Exposed sun after 9:30 AM and sparse crowds on long straightaways.",
          raceMorningTip: "Wear sunglasses and cheap knit gloves for the chilly start waiting area.",
          createdAt: "2026-02-18T12:00:00Z",
        },
      ],
    },
    {
      startLat: 33.4795,
      startLng: -111.6134,
      endLat: 33.4316,
      endLng: -111.8721,
      miles: 26.2,
      baseEleFt: 2090,
      totalGainFt: 380,
      netChangeFt: -900,
      shape: "point_to_point",
      hillPeakMile: 6.2,
      hillHeightFt: 60,
    }
  ),

  makeRace(
    {
      id: "series-big-sur",
      slug: "big-sur-international-marathon",
      name: "Big Sur International Marathon",
      city: "Big Sur",
      state: "CA",
      region: "West",
      latitude: 36.2704,
      longitude: -121.8081,
      surfaceType: "road",
      courseShape: "point_to_point",
      isBqQualifier: true,
      isUsatfCertified: true,
      isCuratedTop100: true,
      externalSource: "curated",
      websiteUrl: "https://www.bigsurmarathon.org",
      heroTagline: "Bucket-list Highway 1 coastal drama—redwoods, Bixby Bridge, a grand piano, and Hurricane Point.",
      courseSummary:
        "Not a PR course—it's a bucket-list experience. Over 2,180 ft of climbing along closed Pacific Coast Highway, highlighted by the relentless 2-mile climb up Hurricane Point (miles 10–12) and often stiff ocean headwinds.",
      parkingNotes:
        "No runner cars on Highway 1. Park at Crossroads Carmel finish area and board official buses from Carmel/Monterey.",
      shuttleNotes:
        "Early 4:00 AM bus boarding in Monterey/Carmel—smoothly orchestrated with scenic pre-dawn drive into Big Sur.",
      portaPottyNotes:
        "Ample banks at Big Sur Station start plus scenic overlooks along Highway 1.",
      aidStationNotes:
        "Top-notch stations with strawberries at mile 23, live pianist at Bixby Bridge, and taiko drummers.",
      medalSwagNotes:
        "Handcrafted ceramic medallion—widely voted the most unique race medal in North America.",
      nextEdition: {
        year: 2027,
        raceDate: "2027-04-25",
        registrationUrl: "https://www.bigsurmarathon.org",
        affiliateUrl: "https://www.bigsurmarathon.org",
        priceMinUsd: 245,
        priceMaxUsd: 265,
        estimatedFinishers: 4500,
        status: "lottery",
      },
      events: [
        {
          id: "ev-bigsur-full",
          name: "Full Marathon",
          distanceCategory: "marathon",
          distanceMiles: 26.2,
          startTimeLocal: "06:45",
          cutoffMinutes: 360,
          elevationGainFt: 2182,
          elevationLossFt: 2150,
          netElevationFt: 32,
          maxGradePct: 6.4,
          avgWatchDistanceMi: 26.33,
          prScore: 54,
        },
      ],
      weather: {
        sampleYears: 10,
        avgStartTempF: 49,
        avgFinishTempF: 58,
        avgHumidityPct: 79,
        precipChancePct: 16,
        avgWindMph: 14,
        heatRisk: "ideal",
      },
      reviews: [
        {
          id: "rev-bs-1",
          seriesId: "series-big-sur",
          editionYear: 2026,
          distanceCategory: "marathon",
          runnerName: "Samira D.",
          runnerLocation: "Seattle, WA",
          finishTimeSec: 14820,
          wasPr: false,
          wouldRunAgain: true,
          ratingOverall: 5.0,
          ratingCourseTruth: 5,
          ratingCrowdSupport: 4,
          ratingLogistics: 5,
          ratingAidStations: 5,
          ratingSwagMedal: 5,
          watchDistanceMi: 26.31,
          headline: "Leave your PR goal at home and soak in every mile",
          pros: "Tuxedo pianist at Bixby Bridge, zero traffic on Highway 1, ceramic medal is a work of art.",
          cons: "Hurricane Point plus a 15 mph headwind humbled me—and rolling hills keep coming through mile 24!",
          raceMorningTip: "Run by effort, not pace, until you crest Hurricane Point at mile 12.1.",
          createdAt: "2026-04-30T19:00:00Z",
        },
      ],
    },
    {
      startLat: 36.2704,
      startLng: -121.8081,
      endLat: 36.5396,
      endLng: -121.9114,
      miles: 26.2,
      baseEleFt: 240,
      totalGainFt: 2182,
      netChangeFt: 32,
      shape: "point_to_point",
      hillPeakMile: 12.1,
      hillHeightFt: 540,
    }
  ),

  makeRace(
    {
      id: "series-austin-marathon",
      slug: "austin-marathon-texas",
      name: "Ascension Seton Austin Marathon & Half",
      city: "Austin",
      state: "TX",
      region: "South",
      latitude: 30.2672,
      longitude: -97.7431,
      surfaceType: "road",
      courseShape: "loop",
      isBqQualifier: true,
      isUsatfCertified: true,
      isCuratedTop100: true,
      externalSource: "runsignup",
      websiteUrl: "https://youraustinmarathon.com",
      heroTagline: "Honest Texas hills, live bands on every corner, and an electric Congress Ave finish.",
      courseSummary:
        "Starts and finishes downtown on Congress Avenue with views of the Texas State Capitol. Expect relentless rolling hills (~1,120 ft gain for the Full, ~560 ft for the Half), including the famous S. Congress climb right out of the gate and steep ramps around mile 23.",
      parkingNotes:
        "Downtown parking garages near 2nd–6th St fill by 6:15 AM; reserve SpotHero or ride-share to East 6th.",
      shuttleNotes: "No shuttles required; start/finish sits in downtown Austin.",
      portaPottyNotes:
        "Decent setup near Congress Ave, though lines spike 25 min before start—hit the north side banks.",
      aidStationNotes:
        "20+ high-energy stations with BPN electrolytes, water, and live local bands cheering.",
      medalSwagNotes:
        "Giant Texas belt-buckle-style spinner medal and killer post-race beer garden festival.",
      nextEdition: {
        year: 2027,
        raceDate: "2027-02-14",
        registrationUrl: "https://runsignup.com/Race/TX/Austin/AustinMarathon",
        affiliateUrl: "https://runsignup.com/Race/TX/Austin/AustinMarathon?aflt_token=COURSECHECK",
        priceMinUsd: 125,
        priceMaxUsd: 175,
        estimatedFinishers: 18500,
        status: "open",
        runsignupRaceId: 67211,
      },
      events: [
        {
          id: "ev-atx-full",
          name: "Full Marathon",
          distanceCategory: "marathon",
          distanceMiles: 26.2,
          startTimeLocal: "07:00",
          cutoffMinutes: 420,
          elevationGainFt: 1125,
          elevationLossFt: 1125,
          netElevationFt: 0,
          maxGradePct: 5.8,
          avgWatchDistanceMi: 26.44,
          prScore: 71,
        },
        {
          id: "ev-atx-half",
          name: "Half Marathon",
          distanceCategory: "half_marathon",
          distanceMiles: 13.1,
          startTimeLocal: "07:00",
          cutoffMinutes: 240,
          elevationGainFt: 565,
          elevationLossFt: 565,
          netElevationFt: 0,
          maxGradePct: 5.2,
          avgWatchDistanceMi: 13.24,
          prScore: 73,
        },
      ],
      weather: {
        sampleYears: 10,
        avgStartTempF: 48,
        avgFinishTempF: 62,
        avgHumidityPct: 72,
        precipChancePct: 19,
        avgWindMph: 8,
        heatRisk: "moderate",
      },
      reviews: [
        {
          id: "rev-atx-1",
          seriesId: "series-austin-marathon",
          editionYear: 2026,
          distanceCategory: "half_marathon",
          runnerName: "Gabe T.",
          runnerLocation: "Dallas, TX",
          finishTimeSec: 6045,
          wasPr: false,
          wouldRunAgain: true,
          ratingOverall: 4.6,
          ratingCourseTruth: 4,
          ratingCrowdSupport: 5,
          ratingLogistics: 4,
          ratingAidStations: 5,
          ratingSwagMedal: 5,
          watchDistanceMi: 13.25,
          headline: "Best party atmosphere in Texas—respect those hills!",
          pros: "Unreal crowd energy, live music, giant belt-buckle medal, awesome finish on Congress Ave.",
          cons: "Miles 1–3 uphill on South Congress lure you into going out too hard, and mile 12 stings.",
          raceMorningTip: "Bank zero time in the first 3 miles; let gravity pay you back down Enfield.",
          createdAt: "2026-02-20T10:30:00Z",
        },
      ],
    },
    {
      startLat: 30.2672,
      startLng: -97.7431,
      endLat: 30.2672,
      endLng: -97.7431,
      miles: 26.2,
      baseEleFt: 485,
      totalGainFt: 1125,
      netChangeFt: 0,
      shape: "loop",
      hillPeakMile: 19.5,
      hillHeightFt: 155,
    }
  ),

  makeRace(
    {
      id: "series-twin-cities",
      slug: "medtronic-twin-cities-marathon",
      name: "Medtronic Twin Cities Marathon",
      city: "Minneapolis",
      state: "MN",
      region: "Midwest",
      latitude: 44.974,
      longitude: -93.2577,
      surfaceType: "road",
      courseShape: "point_to_point",
      isBqQualifier: true,
      isUsatfCertified: true,
      isCuratedTop100: true,
      externalSource: "curated",
      websiteUrl: "https://www.tcmevents.org",
      heroTagline: "'The Most Beautiful Urban Marathon in America'—chain of lakes, Mississippi River bluffs, and fall foliage.",
      courseSummary:
        "Point-to-point from U.S. Bank Stadium in Minneapolis around Lakes Bde Maka Ska, Harriet, and Nokomis, along the Mississippi River gorge, then up the steady 3-mile Summit Ave climb (miles 20–23) before dropping to the St. Paul Capitol.",
      parkingNotes:
        "Park at St. Paul State Capitol finish ramps and ride the dedicated Green Line light rail straight to the Minneapolis start.",
      shuttleNotes:
        "Metro Transit Green Line connects finish and start cleanly; free ride included with your bib.",
      portaPottyNotes:
        "Huge banks around U.S. Bank Stadium plus nearby skyway shelter if it's brisk.",
      aidStationNotes:
        "Veteran Twin Cities In Motion crew—water, Nuun, gels, and huge local crowd turnout along Summit Ave.",
      medalSwagNotes:
        "Classic fall-leaf/Capitol medal, Brooks long sleeve, and generous finish food bag.",
      nextEdition: {
        year: 2027,
        raceDate: "2027-10-03",
        registrationUrl: "https://www.tcmevents.org",
        affiliateUrl: "https://www.tcmevents.org",
        priceMinUsd: 145,
        priceMaxUsd: 175,
        estimatedFinishers: 10000,
        status: "open",
      },
      events: [
        {
          id: "ev-tcm-full",
          name: "Full Marathon",
          distanceCategory: "marathon",
          distanceMiles: 26.2,
          startTimeLocal: "08:00",
          cutoffMinutes: 360,
          elevationGainFt: 690,
          elevationLossFt: 730,
          netElevationFt: -40,
          maxGradePct: 3.9,
          avgWatchDistanceMi: 26.38,
          prScore: 84,
        },
      ],
      weather: {
        sampleYears: 10,
        avgStartTempF: 47,
        avgFinishTempF: 58,
        avgHumidityPct: 68,
        precipChancePct: 21,
        avgWindMph: 8,
        heatRisk: "ideal",
      },
      reviews: [
        {
          id: "rev-tcm-1",
          seriesId: "series-twin-cities",
          editionYear: 2026,
          distanceCategory: "marathon",
          runnerName: "Natalie P.",
          runnerLocation: "Des Moines, IA",
          finishTimeSec: 12180,
          wasPr: true,
          wouldRunAgain: true,
          ratingOverall: 4.8,
          ratingCourseTruth: 5,
          ratingCrowdSupport: 5,
          ratingLogistics: 5,
          ratingAidStations: 5,
          ratingSwagMedal: 4,
          watchDistanceMi: 26.37,
          headline: "Peak autumn colors + crowds carry you up Summit Ave",
          pros: "Every single mile is scenic, light rail logistics are seamless, and the downhill last 0.4 miles to the Capitol feels heroic.",
          cons: "The steady climb from mile 20 to 23 bites hard if you went out aggressively around the lakes.",
          raceMorningTip: "Ride the Green Line 75 minutes before gun time to beat the peak rush.",
          createdAt: "2026-10-08T15:10:00Z",
        },
      ],
    },
    {
      startLat: 44.974,
      startLng: -93.2577,
      endLat: 44.9551,
      endLng: -93.1022,
      miles: 26.2,
      baseEleFt: 830,
      totalGainFt: 690,
      netChangeFt: -40,
      shape: "point_to_point",
      hillPeakMile: 23.0,
      hillHeightFt: 135,
    }
  ),

  makeRace(
    {
      id: "series-eugene-marathon",
      slug: "eugene-marathon-oregon",
      name: "Eugene Marathon & Half",
      city: "Eugene",
      state: "OR",
      region: "West",
      latitude: 44.0422,
      longitude: -123.0708,
      surfaceType: "road",
      courseShape: "loop",
      isBqQualifier: true,
      isUsatfCertified: true,
      isCuratedTop100: true,
      externalSource: "runsignup",
      websiteUrl: "https://www.eugenemarathon.com",
      heroTagline: "Finish on the legendary Hayward Field track in TrackTown USA on a lush, fast spring course.",
      courseSummary:
        "Starts outside Hayward Field, winds along Pre's Trail and the shaded Willamette River paths with gentle elevation (~340 ft gain for Full, ~175 ft for Half), and finishes with an unforgettable final 200m on Hayward Field's Olympic track.",
      parkingNotes:
        "Free UO campus lots near Autzen Stadium & Agate St; easy 10-minute warm-up jog to Hayward Field.",
      shuttleNotes: "No shuttles required; loop starts and finishes at Hayward Field.",
      portaPottyNotes:
        "Fast-moving banks near Agate St plus stadium concourse access post-race.",
      aidStationNotes:
        "14 stations staffed by TrackTown volunteers; smooth hydration & gels.",
      medalSwagNotes:
        "Track-inspired medal, Nike technical shirt, and local Oregon craft beer garden.",
      nextEdition: {
        year: 2027,
        raceDate: "2027-04-25",
        registrationUrl: "https://runsignup.com/Race/OR/Eugene/EugeneMarathon",
        affiliateUrl: "https://runsignup.com/Race/OR/Eugene/EugeneMarathon?aflt_token=COURSECHECK",
        priceMinUsd: 115,
        priceMaxUsd: 155,
        estimatedFinishers: 8200,
        status: "open",
        runsignupRaceId: 39104,
      },
      events: [
        {
          id: "ev-eug-full",
          name: "Full Marathon",
          distanceCategory: "marathon",
          distanceMiles: 26.2,
          startTimeLocal: "07:00",
          cutoffMinutes: 360,
          elevationGainFt: 340,
          elevationLossFt: 340,
          netElevationFt: 0,
          maxGradePct: 2.5,
          avgWatchDistanceMi: 26.32,
          prScore: 93,
        },
        {
          id: "ev-eug-half",
          name: "Half Marathon",
          distanceCategory: "half_marathon",
          distanceMiles: 13.1,
          startTimeLocal: "07:00",
          cutoffMinutes: 240,
          elevationGainFt: 175,
          elevationLossFt: 175,
          netElevationFt: 0,
          maxGradePct: 2.1,
          avgWatchDistanceMi: 13.17,
          prScore: 95,
        },
      ],
      weather: {
        sampleYears: 10,
        avgStartTempF: 46,
        avgFinishTempF: 56,
        avgHumidityPct: 77,
        precipChancePct: 34,
        avgWindMph: 6,
        heatRisk: "ideal",
      },
      reviews: [
        {
          id: "rev-eug-1",
          seriesId: "series-eugene-marathon",
          editionYear: 2026,
          distanceCategory: "half_marathon",
          runnerName: "Liam O.",
          runnerLocation: "Portland, OR",
          finishTimeSec: 4990,
          wasPr: true,
          wouldRunAgain: true,
          ratingOverall: 4.9,
          ratingCourseTruth: 5,
          ratingCrowdSupport: 4,
          ratingLogistics: 5,
          ratingAidStations: 5,
          ratingSwagMedal: 5,
          watchDistanceMi: 13.16,
          headline: "Sprinting onto Hayward Field gave me goosebumps",
          pros: "Fast shaded river paths, cool mist kept temps in the upper 40s, zero logistical friction.",
          cons: "Brief narrow sections on bike paths if you're in a dense pace pack.",
          raceMorningTip: "Bring a light rain poncho for the start corral—Oregon drizzle is common and makes for fast times.",
          createdAt: "2026-04-29T17:45:00Z",
        },
      ],
    },
    {
      startLat: 44.0422,
      startLng: -123.0708,
      endLat: 44.0422,
      endLng: -123.0708,
      miles: 26.2,
      baseEleFt: 430,
      totalGainFt: 340,
      netChangeFt: 0,
      shape: "loop",
    }
  ),

  makeRace(
    {
      id: "series-wineglass-marathon",
      slug: "wineglass-marathon-corning",
      name: "Wineglass Marathon & Half",
      city: "Corning",
      state: "NY",
      region: "Northeast",
      latitude: 42.337,
      longitude: -77.3178,
      surfaceType: "road",
      courseShape: "point_to_point",
      isBqQualifier: true,
      isUsatfCertified: true,
      isCuratedTop100: true,
      externalSource: "runsignup",
      websiteUrl: "https://www.wineglassmarathon.com",
      heroTagline: "Small-town Finger Lakes gem with gentle net downhill and one of the East Coast's highest BQ rates.",
      courseSummary:
        "Point-to-point from Bath through Finger Lakes countryside straight onto historic brick Market Street in Corning. Smooth country roads with a subtle ~200 ft net drop and brilliant early-October foliage.",
      parkingNotes:
        "Free parking lots around downtown Corning within a 5-minute walk of the shuttle buses and finish.",
      shuttleNotes:
        "Prompt early buses from Corning to Bath/Campbell starts; runners wait inside heated community halls when cold.",
      portaPottyNotes:
        "Super clean and well-proportioned for a capped 4,500-runner field.",
      aidStationNotes:
        "Warm small-town volunteers every 2 miles; Gatorade, water, and gels.",
      medalSwagNotes:
        "Iconic hand-blown glass-accented medal plus a split bottle of Finger Lakes champagne at the finish!",
      nextEdition: {
        year: 2027,
        raceDate: "2027-10-03",
        registrationUrl: "https://runsignup.com/Race/NY/Corning/WineglassMarathon",
        affiliateUrl: "https://runsignup.com/Race/NY/Corning/WineglassMarathon?aflt_token=COURSECHECK",
        priceMinUsd: 105,
        priceMaxUsd: 140,
        estimatedFinishers: 4400,
        status: "open",
        runsignupRaceId: 19450,
      },
      events: [
        {
          id: "ev-wg-full",
          name: "Full Marathon",
          distanceCategory: "marathon",
          distanceMiles: 26.2,
          startTimeLocal: "08:15",
          cutoffMinutes: 390,
          elevationGainFt: 350,
          elevationLossFt: 560,
          netElevationFt: -210,
          maxGradePct: 2.6,
          avgWatchDistanceMi: 26.3,
          prScore: 95,
        },
        {
          id: "ev-wg-half",
          name: "Half Marathon",
          distanceCategory: "half_marathon",
          distanceMiles: 13.1,
          startTimeLocal: "07:45",
          cutoffMinutes: 240,
          elevationGainFt: 160,
          elevationLossFt: 255,
          netElevationFt: -95,
          maxGradePct: 2.2,
          avgWatchDistanceMi: 13.16,
          prScore: 96,
        },
      ],
      weather: {
        sampleYears: 10,
        avgStartTempF: 44,
        avgFinishTempF: 56,
        avgHumidityPct: 75,
        precipChancePct: 25,
        avgWindMph: 6,
        heatRisk: "ideal",
      },
      reviews: [
        {
          id: "rev-wg-1",
          seriesId: "series-wineglass-marathon",
          editionYear: 2026,
          distanceCategory: "marathon",
          runnerName: "Rachel V.",
          runnerLocation: "Philadelphia, PA",
          finishTimeSec: 11430,
          wasPr: true,
          wouldRunAgain: true,
          ratingOverall: 4.9,
          ratingCourseTruth: 5,
          ratingCrowdSupport: 3,
          ratingLogistics: 5,
          ratingAidStations: 5,
          ratingSwagMedal: 5,
          watchDistanceMi: 26.28,
          headline: "Effortless East Coast BQ with champagne at the finish",
          pros: "Gentle net downhill, zero corral stress, gorgeous autumn valley views, glass medal is awesome.",
          cons: "Country road miles 6–16 are peaceful/quiet; hotels in Corning sell out 6+ months early.",
          raceMorningTip: "Stay in Elmira or Horseheads if Corning hotels are booked—easy 15-min morning drive.",
          createdAt: "2026-10-06T14:20:00Z",
        },
      ],
    },
    {
      startLat: 42.337,
      startLng: -77.3178,
      endLat: 42.1429,
      endLng: -77.0547,
      miles: 26.2,
      baseEleFt: 1120,
      totalGainFt: 350,
      netChangeFt: -210,
      shape: "point_to_point",
    }
  ),

  makeRace(
    {
      id: "series-philadelphia-marathon",
      slug: "philadelphia-marathon-weekend",
      name: "AACR Philadelphia Marathon & Half",
      city: "Philadelphia",
      state: "PA",
      region: "Northeast",
      latitude: 39.9656,
      longitude: -75.181,
      surfaceType: "road",
      courseShape: "loop",
      isBqQualifier: true,
      isUsatfCertified: true,
      isCuratedTop100: true,
      externalSource: "curated",
      websiteUrl: "https://www.philadelphiamarathon.com",
      heroTagline: "Big-city crowds without World Major lottery headaches—Rocky Steps start/finish and crisp November weather.",
      courseSummary:
        "Starts and finishes on the Benjamin Franklin Parkway below the Art Museum ('Rocky Steps'). Historic downtown first half with a couple short bridges, followed by a fast, flat out-and-back along the Schuylkill River to loud Manayunk crowds.",
      parkingNotes:
        "Use Center City garages or SEPTA Regional Rail to Suburban Station (15-min walk up the Parkway).",
      shuttleNotes: "No shuttles needed; walkable from all Center City hotels.",
      portaPottyNotes:
        "Security checkpoints can bottleneck around 6:20 AM—enter early and use the far side corral toilets.",
      aidStationNotes:
        "Frequent stations every ~1.5 miles; huge Manayunk cheer tunnel around mile 20 gives a massive boost.",
      medalSwagNotes:
        "Liberty Bell–inspired medal, bright long-sleeve technical tee, and classic Philly soft pretzels at the finish.",
      nextEdition: {
        year: 2027,
        raceDate: "2027-11-21",
        registrationUrl: "https://www.philadelphiamarathon.com",
        affiliateUrl: "https://www.philadelphiamarathon.com",
        priceMinUsd: 135,
        priceMaxUsd: 175,
        estimatedFinishers: 26000,
        status: "open",
      },
      events: [
        {
          id: "ev-phl-full",
          name: "Full Marathon",
          distanceCategory: "marathon",
          distanceMiles: 26.2,
          startTimeLocal: "07:00",
          cutoffMinutes: 420,
          elevationGainFt: 625,
          elevationLossFt: 625,
          netElevationFt: 0,
          maxGradePct: 4.0,
          avgWatchDistanceMi: 26.47,
          prScore: 86,
        },
        {
          id: "ev-phl-half",
          name: "Dietz & Watson Half Marathon",
          distanceCategory: "half_marathon",
          distanceMiles: 13.1,
          startTimeLocal: "07:00",
          cutoffMinutes: 240,
          elevationGainFt: 320,
          elevationLossFt: 320,
          netElevationFt: 0,
          maxGradePct: 3.8,
          avgWatchDistanceMi: 13.25,
          prScore: 88,
        },
      ],
      weather: {
        sampleYears: 10,
        avgStartTempF: 41,
        avgFinishTempF: 50,
        avgHumidityPct: 62,
        precipChancePct: 18,
        avgWindMph: 9,
        heatRisk: "ideal",
      },
      reviews: [
        {
          id: "rev-phl-1",
          seriesId: "series-philadelphia-marathon",
          editionYear: 2026,
          distanceCategory: "marathon",
          runnerName: "Marcus G.",
          runnerLocation: "Washington, DC",
          finishTimeSec: 12050,
          wasPr: true,
          wouldRunAgain: true,
          ratingOverall: 4.7,
          ratingCourseTruth: 4,
          ratingCrowdSupport: 5,
          ratingLogistics: 4,
          ratingAidStations: 5,
          ratingSwagMedal: 4,
          watchDistanceMi: 26.49,
          headline: "Best value big-city marathon on the East Coast",
          pros: "Cold crisp air, Manayunk crowds at mile 20 are unreal, flat final 10K along Kelly Drive.",
          cons: "Security line before the Parkway corrals gets backed up—arrive 20 min earlier than you think.",
          raceMorningTip: "Stay near Logan Square so you can warm up inside your hotel until 6:00 AM.",
          createdAt: "2026-11-25T16:00:00Z",
        },
      ],
    },
    {
      startLat: 39.9656,
      startLng: -75.181,
      endLat: 39.9656,
      endLng: -75.181,
      miles: 26.2,
      baseEleFt: 65,
      totalGainFt: 625,
      netChangeFt: 0,
      shape: "loop",
      hillPeakMile: 10.2,
      hillHeightFt: 110,
    }
  ),
];

export const INITIAL_DEMO_PASSPORT_LOGS: RunnerRaceLogEntry[] = [
  {
    id: "log-1",
    seriesSlug: "indianapolis-monumental-marathon",
    raceName: "CNO Financial Indianapolis Monumental Half",
    state: "IN",
    editionYear: 2026,
    distanceCategory: "half_marathon",
    finishTimeSec: 5475, // 1:31:15
    isPr: true,
    starRating: 5,
    likedRace: true,
    isRerun: false,
    notes: "Negative split by 45 seconds; crisp 44°F start and indoor convention center warm-up.",
  },
  {
    id: "log-2",
    seriesSlug: "bayshore-marathon-traverse-city",
    raceName: "Bayshore Marathon",
    state: "MI",
    editionYear: 2026,
    distanceCategory: "marathon",
    finishTimeSec: 11590, // 3:13:10
    isPr: true,
    starRating: 4.5,
    likedRace: true,
    isRerun: true,
    notes: "Flat lakeside cruise—locked in my first BQ! Came back a second time for the cherry pie.",
  },
  {
    id: "log-3",
    seriesSlug: "austin-marathon-texas",
    raceName: "Austin Half Marathon",
    state: "TX",
    editionYear: 2025,
    distanceCategory: "half_marathon",
    finishTimeSec: 5910, // 1:38:30
    isPr: false,
    starRating: 4,
    likedRace: true,
    isRerun: false,
    notes: "Survived South Congress hills; awesome live bands and killer belt-buckle medal.",
  },
  {
    id: "log-4",
    raceName: "Peachtree Road Race 10K",
    state: "GA",
    editionYear: 2025,
    distanceCategory: "10k",
    finishTimeSec: 2540, // 42:20
    isPr: true,
    starRating: 4.5,
    likedRace: true,
    isRerun: false,
    notes: "Humid July 4th morning, Cardiac Hill lived up to the hype.",
  },
];
