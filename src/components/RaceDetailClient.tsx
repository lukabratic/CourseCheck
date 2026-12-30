"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Award,
  BadgeCheck,
  Bus,
  Calendar,
  Car,
  CheckCircle2,
  CloudRain,
  CloudSun,
  Droplets,
  Edit3,
  ExternalLink,
  Heart,
  Layers,
  MapPin,
  Medal,
  MessageSquarePlus,
  Repeat2,
  ShieldCheck,
  Thermometer,
  ThumbsUp,
  Upload,
  Watch,
  Wind,
} from "lucide-react";
import type { DistanceCategory, ElevationPoint, RaceReview, RaceScoutingReport } from "@/lib/types";
import { formatDistanceLabel, formatDurationSec } from "@/lib/types";
import { ElevationChart } from "@/components/ElevationChart";
import { HalfStarDisplay, HalfStarPicker } from "@/components/HalfStarRating";
import { LetterboxdActionPanel } from "@/components/LetterboxdActionPanel";
import { PrScoreBadge } from "@/components/PrScoreBadge";
import { RaceMap } from "@/components/RaceMap";
import { RatingHistogram } from "@/components/RatingHistogram";
import { useRunnerStore } from "@/components/RunnerStoreProvider";

export function RaceDetailClient({ initialRace }: { initialRace: RaceScoutingReport }) {
  const {
    getRaceState,
    allLists,
    likedReviewIds,
    toggleLikeReview,
    setStarRating,
  } = useRunnerStore();

  const [race, setRace] = useState<RaceScoutingReport>(initialRace);
  const [hoverPoint, setHoverPoint] = useState<ElevationPoint | null>(null);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [showEditForm, setShowEditForm] = useState(false);
  const [showClaimForm, setShowClaimForm] = useState(false);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [editSubmittedMsg, setEditSubmittedMsg] = useState<string | null>(null);
  const [uploadingGpx, setUploadingGpx] = useState(false);
  const [gpxUploadMsg, setGpxUploadMsg] = useState<string | null>(null);
  const [courseUrlInput, setCourseUrlInput] = useState("");
  const [discoveringCourse, setDiscoveringCourse] = useState(false);

  // Race Director Claim state
  const [directorName, setDirectorName] = useState("");
  const [directorEmail, setDirectorEmail] = useState("");
  const [directorOrg, setDirectorOrg] = useState("");
  const [directorProofUrl, setDirectorProofUrl] = useState("");
  const [directorNotes, setDirectorNotes] = useState("");

  const userState = getRaceState(race.slug);

  // Review form state (Letterboxd half-star + heart + re-run + CourseCheck 5 dimensions)
  const [runnerName, setRunnerName] = useState("");
  const [runnerLocation, setRunnerLocation] = useState("");
  const [editionYear, setEditionYear] = useState(2026);
  const [distanceCategory, setDistanceCategory] = useState<DistanceCategory>(
    initialRace.events[0]?.distanceCategory ?? "marathon"
  );
  const [starRating, setFormStarRating] = useState<number | null>(4.5);
  const [likedRace, setLikedRace] = useState(true);
  const [isRerun, setIsRerun] = useState(false);
  const [wasPr, setWasPr] = useState(true);
  const [wouldRunAgain, setWouldRunAgain] = useState(true);
  const [watchDistanceMi, setWatchDistanceMi] = useState("");
  const [ratingCourseTruth, setRatingCourseTruth] = useState(5);
  const [ratingCrowdSupport, setRatingCrowdSupport] = useState(4);
  const [ratingLogistics, setRatingLogistics] = useState(5);
  const [ratingAidStations, setRatingAidStations] = useState(5);
  const [ratingSwagMedal, setRatingSwagMedal] = useState(4);
  const [headline, setHeadline] = useState("");
  const [pros, setPros] = useState("");
  const [cons, setCons] = useState("");
  const [raceMorningTip, setRaceMorningTip] = useState("");

  // Wiki edit form state
  const [editBy, setEditBy] = useState("");
  const [editField, setEditField] = useState("parkingNotes");
  const [editProposed, setEditProposed] = useState("");
  const [editRationale, setEditRationale] = useState("");

  const primaryEvent = race.events[0];
  const watchTaxDelta = Number((primaryEvent.avgWatchDistanceMi - primaryEvent.distanceMiles).toFixed(2));

  const featuredInLists = allLists.filter((list) =>
    list.items.some((item) => item.raceSlug === race.slug)
  );

  const ratingDimensions = [
    { label: "Course & Elevation Truth", score: race.dimensionAverages.courseTruth },
    { label: "Crowd Energy", score: race.dimensionAverages.crowdSupport },
    { label: "Parking, Shuttles & Porta-Potties", score: race.dimensionAverages.logistics },
    { label: "Aid Stations & Hydration", score: race.dimensionAverages.aidStations },
    { label: "Medal & Finish Swag", score: race.dimensionAverages.swagMedal },
  ];

  async function handleReviewSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmittingReview(true);
    setReviewError(null);

    try {
      const res = await fetch(`/api/races/${race.slug}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          editionYear,
          distanceCategory,
          runnerName,
          runnerLocation: runnerLocation || undefined,
          wasPr,
          wouldRunAgain,
          likedRace,
          isRerun,
          ratingOverall: starRating ?? 4.5,
          ratingCourseTruth,
          ratingCrowdSupport,
          ratingLogistics,
          ratingAidStations,
          ratingSwagMedal,
          watchDistanceMi: watchDistanceMi ? Number.parseFloat(watchDistanceMi) : undefined,
          headline,
          pros,
          cons,
          raceMorningTip,
        }),
      });

      const data = (await res.json()) as { review?: RaceReview; error?: string };
      if (!res.ok || !data.review) {
        setReviewError(data.error ?? "Please complete all required review fields.");
        return;
      }

      if (starRating) {
        setStarRating(race.slug, starRating);
      }

      const updatedRes = await fetch(`/api/races/${race.slug}`);
      if (updatedRes.ok) {
        const updatedPayload = (await updatedRes.json()) as { race: RaceScoutingReport };
        setRace(updatedPayload.race);
      }

      setShowReviewForm(false);
      setHeadline("");
      setPros("");
      setCons("");
      setRaceMorningTip("");
      setWatchDistanceMi("");
    } catch {
      setReviewError("Network error submitting review.");
    } finally {
      setSubmittingReview(false);
    }
  }

  async function handleAutoDiscoverCourse() {
    setDiscoveringCourse(true);
    setGpxUploadMsg(null);
    try {
      const res = await fetch(`/api/races/${race.slug}/gpx`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ autoDiscover: true }),
      });
      const data = (await res.json()) as {
        race?: RaceScoutingReport;
        discoveryStatus?: string;
        officialCourseMapUrl?: string;
        error?: string;
      };
      if (res.ok && data.race) {
        setRace(data.race);
        if (data.discoveryStatus?.startsWith("auto_imported")) {
          setGpxUploadMsg(
            "Auto-discovered and imported official course map & elevation profile into PostgreSQL!"
          );
        } else if (data.officialCourseMapUrl) {
          setGpxUploadMsg(
            "Found the race's official course map page (PDF/interactive embed) — saved link below!"
          );
        } else {
          setGpxUploadMsg(
            "No downloadable GPX/KML/Google My Maps link was published on the race page. You can paste a RideWithGPS/Google My Maps URL or upload a watch .GPX below!"
          );
        }
      } else {
        setGpxUploadMsg(data.error ?? "Auto-discovery failed.");
      }
    } catch {
      setGpxUploadMsg("Network error scanning official race website.");
    } finally {
      setDiscoveringCourse(false);
    }
  }

  async function handleImportCourseUrl(e: React.FormEvent) {
    e.preventDefault();
    if (!courseUrlInput.trim()) return;
    setUploadingGpx(true);
    setGpxUploadMsg(null);
    try {
      const res = await fetch(`/api/races/${race.slug}/gpx`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseUrl: courseUrlInput.trim() }),
      });
      const data = (await res.json()) as {
        race?: RaceScoutingReport;
        discoveryStatus?: string;
        error?: string;
      };
      if (res.ok && data.race) {
        setRace(data.race);
        setCourseUrlInput("");
        setGpxUploadMsg(
          data.discoveryStatus?.startsWith("url_imported")
            ? "Imported full route & elevation profile from URL into PostgreSQL!"
            : "Saved link as Official Course Map (no raw GPX/KML track found at that URL)."
        );
      } else {
        setGpxUploadMsg(data.error ?? "Unable to import from that URL.");
      }
    } catch {
      setGpxUploadMsg("Network error importing course URL.");
    } finally {
      setUploadingGpx(false);
    }
  }

  async function handleInlineGpxUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingGpx(true);
    setGpxUploadMsg(null);
    try {
      const gpxXml = await file.text();
      const res = await fetch(`/api/races/${race.slug}/gpx`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gpxXml }),
      });
      const data = (await res.json()) as {
        race?: RaceScoutingReport;
        persisted?: boolean;
        error?: string;
      };
      if (res.ok && data.race) {
        setRace(data.race);
        setGpxUploadMsg(
          data.persisted
            ? `Uploaded ${file.name} to PostgreSQL! Route map, elevation profile, and PR Score updated.`
            : `Analyzed ${file.name} and updated course preview.`
        );
      } else {
        setGpxUploadMsg(data.error ?? "Failed to parse GPX file.");
      }
    } catch {
      setGpxUploadMsg("Network error uploading GPX.");
    } finally {
      setUploadingGpx(false);
    }
  }

  async function handleClaimSubmit(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(`/api/races/${race.slug}/claim`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        directorName,
        directorEmail,
        organization: directorOrg,
        proofUrl: directorProofUrl,
        notes: directorNotes,
      }),
    });
    if (res.ok) {
      setEditSubmittedMsg(
        "Race Director claim submitted! Admins can verify it immediately in /admin."
      );
      setDirectorName("");
      setDirectorEmail("");
      setDirectorOrg("");
      setDirectorProofUrl("");
      setDirectorNotes("");
      setShowClaimForm(false);
    }
  }

  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(`/api/races/${race.slug}/edits`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        submittedBy: editBy,
        field: editField,
        proposedValue: editProposed,
        rationale: editRationale,
      }),
    });
    if (res.ok) {
      setEditSubmittedMsg("Thanks! Your wiki edit was queued for moderation.");
      setEditProposed("");
      setEditRationale("");
      setShowEditForm(false);
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-orange-600"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Race Finder
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowClaimForm((v) => !v);
              setShowEditForm(false);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 cursor-pointer"
          >
            <BadgeCheck className="w-3.5 h-3.5" /> Claim Race (Director)
          </button>
          <button
            type="button"
            onClick={() => {
              setShowEditForm((v) => !v);
              setShowClaimForm(false);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" /> Suggest Wiki Edit
          </button>
        </div>
      </div>

      {editSubmittedMsg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800 font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {editSubmittedMsg}
        </div>
      )}

      {/* Race Director Claim Drawer */}
      {showClaimForm && (
        <form
          onSubmit={handleClaimSubmit}
          className="bg-white rounded-2xl border border-indigo-200 p-5 shadow-sm space-y-3"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-slate-900">Claim This Race as Official Race Director</h3>
              <p className="text-xs text-slate-500">
                Verified Race Directors get an official badge and can post course changes & GPX updates.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowClaimForm(false)}
              className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              required
              value={directorName}
              onChange={(e) => setDirectorName(e.target.value)}
              placeholder="Your Full Name"
              className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
            <input
              required
              type="email"
              value={directorEmail}
              onChange={(e) => setDirectorEmail(e.target.value)}
              placeholder="Official Race Email"
              className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
            <input
              required
              value={directorOrg}
              onChange={(e) => setDirectorOrg(e.target.value)}
              placeholder="Running Club / Organization"
              className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="url"
              value={directorProofUrl}
              onChange={(e) => setDirectorProofUrl(e.target.value)}
              placeholder="Official website or RunSignup link (optional)"
              className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
            <input
              value={directorNotes}
              onChange={(e) => setDirectorNotes(e.target.value)}
              placeholder="Any notes for verification (e.g. '2027 course updates coming soon')"
              className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 cursor-pointer"
          >
            Submit Director Claim
          </button>
        </form>
      )}

      {/* Wiki Edit Drawer */}
      {showEditForm && (
        <form
          onSubmit={handleEditSubmit}
          className="bg-white rounded-2xl border border-orange-200 p-5 shadow-sm space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900">Suggest a Community Wiki Correction</h3>
            <button
              type="button"
              onClick={() => setShowEditForm(false)}
              className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              required
              value={editBy}
              onChange={(e) => setEditBy(e.target.value)}
              placeholder="Your name or handle"
              className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
            <select
              value={editField}
              onChange={(e) => setEditField(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
            >
              <option value="parkingNotes">Parking Logistics</option>
              <option value="shuttleNotes">Shuttle Info</option>
              <option value="portaPottyNotes">Porta-Potty Ratio / Staging</option>
              <option value="aidStationNotes">Aid Stations & Gels</option>
              <option value="medalSwagNotes">Medal & Swag</option>
              <option value="courseSummary">Course Update</option>
            </select>
          </div>
          <textarea
            required
            rows={2}
            value={editProposed}
            onChange={(e) => setEditProposed(e.target.value)}
            placeholder="Updated logistics or course details..."
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
          <input
            required
            value={editRationale}
            onChange={(e) => setEditRationale(e.target.value)}
            placeholder="Source or reason (e.g. 'Ran 2026 edition, bus pickup moved to 5th St')"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-orange-600 cursor-pointer"
          >
            Submit to Moderation Queue
          </button>
        </form>
      )}

      {/* Header + Letterboxd Sidebar Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Race Overview Card */}
        <div className="lg:col-span-8 bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-xs space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-3 flex-1 min-w-[240px]">
              <div className="flex flex-wrap items-center gap-2">
                {race.isBqQualifier && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-950 text-white text-xs font-bold">
                    <Award className="w-3.5 h-3.5 text-orange-400" /> Boston Qualifier
                  </span>
                )}
                {race.directorVerified && (
                  <span
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-bold"
                    title={race.claimedByDirector ? `Claimed by ${race.claimedByDirector}` : "Verified Race Director"}
                  >
                    <BadgeCheck className="w-3.5 h-3.5 text-indigo-600" /> Verified Director
                  </span>
                )}
                {race.isUsatfCertified && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold">
                    <ShieldCheck className="w-3.5 h-3.5" /> USATF Certified
                  </span>
                )}
                <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold capitalize">
                  {race.surfaceType} · {race.courseShape.replace(/_/g, " ")}
                </span>
              </div>

              <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-slate-950">
                {race.name}
              </h1>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-slate-600 font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-orange-600" /> {race.city}, {race.state}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-orange-600" />{" "}
                  <strong className="text-slate-900">
                    {new Date(race.nextEdition.raceDate + "T12:00:00").toLocaleDateString("en-US", {
                      month: "long",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <HalfStarDisplay value={race.overallRating} size="sm" />
                  <strong className="text-slate-900">{race.overallRating.toFixed(1)}</strong>
                </span>
              </div>
            </div>

            <div className="flex flex-row sm:flex-col items-end gap-3 shrink-0">
              <PrScoreBadge score={race.prScore} size="lg" />
              <a
                href={race.nextEdition.affiliateUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-950 text-white text-xs font-bold hover:bg-orange-600 transition-colors"
              >
                Register (${race.nextEdition.priceMinUsd}–${race.nextEdition.priceMaxUsd})
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          <p className="text-slate-600 leading-relaxed">{race.courseSummary}</p>

          {/* Distances Strip */}
          <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {race.events.map((ev) => (
              <div
                key={ev.id}
                className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="font-bold text-slate-900">{ev.name}</div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    Start {ev.startTimeLocal} · Cutoff {(ev.cutoffMinutes / 60).toFixed(1)} hrs · +
                    {ev.elevationGainFt} ft climb
                  </div>
                </div>
                <PrScoreBadge score={ev.prScore} size="sm" />
              </div>
            ))}
          </div>
        </div>

        {/* Letterboxd Right Column: Action Panel + Rating Histogram */}
        <div className="lg:col-span-4 space-y-4">
          <LetterboxdActionPanel
            raceSlug={race.slug}
            raceName={race.name}
            onOpenReviewForm={() => {
              setShowReviewForm(true);
              document.getElementById("reviews-section")?.scrollIntoView({ behavior: "smooth" });
            }}
          />

          <RatingHistogram
            histogram={race.ratingHistogram}
            totalLogsCount={race.totalLogsCount}
            totalLikesCount={race.totalLikesCount}
            myRating={userState.starRating}
            myLiked={userState.isLiked}
            myRan={userState.hasRun}
          />
        </div>
      </section>

      {/* Course Map + Synchronized Elevation Profile (Honest fallback when GPX not uploaded yet) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-4">
          {race.course.hasCourseTrack ? (
            <ElevationChart
              profile={race.course.elevationProfile}
              totalGainFt={race.course.totalGainFt}
              totalLossFt={race.course.totalLossFt}
              netChangeFt={race.course.netChangeFt}
              maxGradePct={race.course.maxGradePct}
              onHoverPoint={setHoverPoint}
            />
          ) : (
            <div className="bg-white rounded-2xl border-2 border-dashed border-slate-300 p-6 sm:p-7 space-y-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold uppercase tracking-wider">
                  Course Route Map Needed
                </div>
                <h3 className="text-lg font-extrabold text-slate-950">
                  No verified elevation profile or route track yet
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Auto-scan the race's RunSignup / official website for a GPX, KML, Google My Maps,
                  or RideWithGPS route—or paste a link / upload a watch file below.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleAutoDiscoverCourse()}
                  disabled={discoveringCourse}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                >
                  {discoveringCourse ? "Scanning Race Website..." : "Auto-Scan Official Website for Map"}
                </button>

                {race.officialCourseMapUrl && (
                  <a
                    href={race.officialCourseMapUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 text-white text-xs font-bold"
                  >
                    View Official Course Map <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}

                <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-orange-600" />
                  <span>{uploadingGpx ? "Processing..." : "Upload .GPX / .KML"}</span>
                  <input
                    type="file"
                    accept=".gpx,.kml,application/gpx+xml,application/vnd.google-earth.kml+xml,text/xml"
                    onChange={handleInlineGpxUpload}
                    className="hidden"
                  />
                </label>
              </div>

              <form onSubmit={handleImportCourseUrl} className="flex flex-col sm:flex-row gap-2 pt-1">
                <input
                  type="url"
                  value={courseUrlInput}
                  onChange={(e) => setCourseUrlInput(e.target.value)}
                  placeholder="Paste Google My Maps, RideWithGPS, .GPX, or .KML URL..."
                  className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 text-xs"
                />
                <button
                  type="submit"
                  disabled={uploadingGpx || !courseUrlInput.trim()}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-orange-600 text-white text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0"
                >
                  Import URL
                </button>
              </form>
            </div>
          )}

          {/* Watch Tax & Inline GPX Upload Callout */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
                  <Watch className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    {race.course.hasCourseTrack
                      ? `Crowdsourced "Watch Tax": ${primaryEvent.avgWatchDistanceMi} mi avg GPS`
                      : "Start-Area Location Only (Upload GPX to Map Course)"}
                  </div>
                  <p className="text-xs text-slate-600">
                    {race.course.hasCourseTrack
                      ? `Runners' watches average +${watchTaxDelta} miles over the certified ${primaryEvent.distanceMiles} mi course due to tangents & urban GPS drift.`
                      : "Timestamps and heart-rate metadata are automatically stripped before saving your route."}
                  </p>
                </div>
              </div>
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-orange-600 text-xs font-bold text-white transition-colors cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingGpx ? "Processing..." : "Upload Course .GPX"}</span>
                <input
                  type="file"
                  accept=".gpx,application/gpx+xml,text/xml"
                  onChange={handleInlineGpxUpload}
                  className="hidden"
                />
              </label>
            </div>
            {gpxUploadMsg && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800">
                {gpxUploadMsg}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-4">
          {race.course.hasCourseTrack ? (
            <RaceMap
              mode="course"
              courseGeoJson={race.course.geojson}
              hoverPoint={hoverPoint}
              heightClassName="h-[340px]"
            />
          ) : (
            <div className="space-y-2">
              <RaceMap
                mode="location"
                locationCenter={{
                  lat: race.latitude,
                  lng: race.longitude,
                  label: `${race.city}, ${race.state}`,
                }}
                heightClassName="h-[340px]"
              />
              <p className="text-[11px] text-slate-500 text-center">
                Showing race city pin ({race.city}, {race.state}) until a verified GPX course is uploaded.
              </p>
            </div>
          )}

          {/* Historical Weather Card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CloudSun className="w-5 h-5 text-sky-600" />
                <h3 className="font-bold text-slate-900 text-sm">
                  {race.weather.sampleYears}-Year Historical Race-Day Weather
                </h3>
              </div>
              <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-sky-50 text-sky-800">
                {race.weather.heatRisk}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
              <div className="rounded-xl bg-slate-50 p-2.5">
                <Thermometer className="w-4 h-4 mx-auto text-orange-500 mb-1" />
                <div className="text-base font-black text-slate-900">
                  {race.weather.avgStartTempF}°→{race.weather.avgFinishTempF}°F
                </div>
                <div className="text-[11px] text-slate-500">Start → Finish</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-2.5">
                <Droplets className="w-4 h-4 mx-auto text-sky-500 mb-1" />
                <div className="text-base font-black text-slate-900">
                  {race.weather.avgHumidityPct}%
                </div>
                <div className="text-[11px] text-slate-500">Humidity</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-2.5">
                <CloudRain className="w-4 h-4 mx-auto text-indigo-500 mb-1" />
                <div className="text-base font-black text-slate-900">
                  {race.weather.precipChancePct}%
                </div>
                <div className="text-[11px] text-slate-500">Rain Chance</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-2.5">
                <Wind className="w-4 h-4 mx-auto text-slate-500 mb-1" />
                <div className="text-base font-black text-slate-900">
                  {race.weather.avgWindMph} mph
                </div>
                <div className="text-[11px] text-slate-500">Avg Wind</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Race Morning Logistics Breakdown */}
      <section className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 space-y-5">
        <div>
          <h2 className="text-xl font-extrabold text-slate-950">
            Race-Morning Logistics & Course Intel
          </h2>
          <p className="text-sm text-slate-500">
            The practical details buried on official race websites.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-slate-50 p-4 space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
              <Car className="w-4 h-4 text-orange-600" /> Parking & Arrival
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">{race.parkingNotes}</p>
          </div>

          <div className="rounded-2xl bg-slate-50 p-4 space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
              <Bus className="w-4 h-4 text-orange-600" /> Shuttles & Transit
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">{race.shuttleNotes}</p>
          </div>

          <div className="rounded-2xl bg-slate-50 p-4 space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
              <CheckCircle2 className="w-4 h-4 text-orange-600" /> Porta-Potties & Staging
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">{race.portaPottyNotes}</p>
          </div>

          <div className="rounded-2xl bg-slate-50 p-4 space-y-1.5 md:col-span-1">
            <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
              <Droplets className="w-4 h-4 text-sky-600" /> Aid Stations & Fuel
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">{race.aidStationNotes}</p>
          </div>

          <div className="rounded-2xl bg-slate-50 p-4 space-y-1.5 md:col-span-2">
            <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
              <Medal className="w-4 h-4 text-amber-600" /> Medal, Shirt & Finish Festival
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">{race.medalSwagNotes}</p>
          </div>
        </div>
      </section>

      {/* Featured In Community Lists (Letterboxd "Popular Lists") */}
      {featuredInLists.length > 0 && (
        <section className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-orange-600" />
              <h2 className="text-lg font-extrabold text-slate-950">
                Featured in {featuredInLists.length} Community Lists
              </h2>
            </div>
            <Link href="/lists" className="text-xs font-bold text-orange-600 hover:underline">
              Explore all lists →
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {featuredInLists.slice(0, 3).map((list) => {
              const idx = list.items.findIndex((i) => i.raceSlug === race.slug);
              return (
                <Link
                  key={list.id}
                  href={`/lists/${list.slug}`}
                  className="rounded-2xl bg-slate-50 hover:bg-orange-50/60 border border-slate-200 hover:border-orange-200 p-4 transition-colors space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-500">
                      {list.curatorHandle} · {list.items.length} races
                    </span>
                    {list.isRanked && idx !== -1 && (
                      <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-black">
                        Ranked #{idx + 1}
                      </span>
                    )}
                  </div>
                  <div className="font-extrabold text-slate-950 text-sm">{list.title}</div>
                  {list.items[idx]?.curatorNote && (
                    <p className="text-xs text-slate-600 line-clamp-2">
                      “{list.items[idx].curatorNote}”
                    </p>
                  )}
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Structured 5-Dimension Ratings + Letterboxd Reviews */}
      <section id="reviews-section" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 bg-white rounded-3xl border border-slate-200 p-6 space-y-5">
          <div>
            <h2 className="text-lg font-extrabold text-slate-950">Runner Scorecard</h2>
            <p className="text-xs text-slate-500">
              {race.dimensionAverages.wouldRunAgainPct}% of reviewers would run this course again
            </p>
          </div>

          <div className="space-y-3.5">
            {ratingDimensions.map((dim) => (
              <div key={dim.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-slate-700">{dim.label}</span>
                  <span className="text-slate-950 font-extrabold">{dim.score.toFixed(1)} / 5</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-orange-600"
                    style={{ width: `${(dim.score / 5) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowReviewForm((v) => !v)}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-950 text-white text-sm font-bold hover:bg-orange-600 transition-colors cursor-pointer"
          >
            <MessageSquarePlus className="w-4 h-4" />
            {showReviewForm ? "Cancel Review" : "Write a Review"}
          </button>
        </div>

        <div className="lg:col-span-8 space-y-4">
          {showReviewForm && (
            <form
              onSubmit={handleReviewSubmit}
              className="bg-white rounded-3xl border-2 border-orange-300 p-6 space-y-4 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-lg font-extrabold text-slate-950">
                  Log & Review {race.name}
                </h3>
                <HalfStarPicker value={starRating} onChange={setFormStarRating} allowClear={false} />
              </div>

              {reviewError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">
                  {reviewError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  required
                  value={runnerName}
                  onChange={(e) => setRunnerName(e.target.value)}
                  placeholder="Your name (e.g. Alex K.)"
                  className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
                <input
                  value={runnerLocation}
                  onChange={(e) => setRunnerLocation(e.target.value)}
                  placeholder="Home city (optional)"
                  className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={2015}
                    max={2027}
                    value={editionYear}
                    onChange={(e) => setEditionYear(Number(e.target.value))}
                    className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                  <select
                    value={distanceCategory}
                    onChange={(e) => setDistanceCategory(e.target.value as DistanceCategory)}
                    className="px-2 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="marathon">Full</option>
                    <option value="half_marathon">Half</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                {[
                  { label: "Course Truth", val: ratingCourseTruth, set: setRatingCourseTruth },
                  { label: "Crowds", val: ratingCrowdSupport, set: setRatingCrowdSupport },
                  { label: "Logistics", val: ratingLogistics, set: setRatingLogistics },
                  { label: "Aid Stations", val: ratingAidStations, set: setRatingAidStations },
                  { label: "Swag/Medal", val: ratingSwagMedal, set: setRatingSwagMedal },
                ].map((item) => (
                  <label key={item.label} className="bg-slate-50 rounded-xl p-2.5 space-y-1">
                    <span className="font-semibold text-slate-600 block">{item.label}</span>
                    <select
                      value={item.val}
                      onChange={(e) => item.set(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 font-bold text-slate-900"
                    >
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>
                          {n} / 5
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-700">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={likedRace}
                    onChange={(e) => setLikedRace(e.target.checked)}
                    className="accent-orange-600"
                  />
                  <Heart className="w-3.5 h-3.5 text-orange-500 fill-orange-500" /> Loved this race
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isRerun}
                    onChange={(e) => setIsRerun(e.target.checked)}
                    className="accent-orange-600"
                  />
                  <Repeat2 className="w-3.5 h-3.5 text-slate-500" /> Ran this race before (Re-run)
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wasPr}
                    onChange={(e) => setWasPr(e.target.checked)}
                    className="accent-orange-600"
                  />
                  New PR!
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wouldRunAgain}
                    onChange={(e) => setWouldRunAgain(e.target.checked)}
                    className="accent-orange-600"
                  />
                  Would run again
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={watchDistanceMi}
                  onChange={(e) => setWatchDistanceMi(e.target.value)}
                  placeholder="Watch GPS mi (e.g. 26.38)"
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs w-44"
                />
              </div>

              <input
                required
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="One-line verdict (e.g. 'Fastest autumn half in the Midwest')"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <textarea
                  required
                  rows={2}
                  value={pros}
                  onChange={(e) => setPros(e.target.value)}
                  placeholder="What nailed it (course, crowds, volunteers)..."
                  className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
                <textarea
                  required
                  rows={2}
                  value={cons}
                  onChange={(e) => setCons(e.target.value)}
                  placeholder="Honest drawbacks (hills, parking bottlenecks, wind)..."
                  className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <input
                required
                value={raceMorningTip}
                onChange={(e) => setRaceMorningTip(e.target.value)}
                placeholder="Best race-morning tip for first-timers..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />

              <button
                type="submit"
                disabled={submittingReview}
                className="px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 disabled:opacity-50 cursor-pointer"
              >
                {submittingReview ? "Publishing..." : "Publish Review"}
              </button>
            </form>
          )}

          {race.reviews.map((rev) => {
            const likedByMe = likedReviewIds.includes(rev.id);
            const likeCount = (rev.likesCount ?? 0) + (likedByMe ? 1 : 0);

            return (
              <article
                key={rev.id}
                className="bg-white rounded-3xl border border-slate-200 p-6 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-slate-950">{rev.runnerName}</span>
                      {rev.runnerLocation && (
                        <span className="text-xs text-slate-500">{rev.runnerLocation}</span>
                      )}
                      <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold">
                        {rev.editionYear} · {formatDistanceLabel(rev.distanceCategory)}
                      </span>
                      {rev.finishTimeSec && (
                        <span className="text-xs font-mono font-bold text-slate-700">
                          {formatDurationSec(rev.finishTimeSec)}
                        </span>
                      )}
                      {rev.wasPr && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                          NEW PR
                        </span>
                      )}
                      {rev.isRerun && (
                        <span
                          className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200"
                          title="Runner has completed this race more than once"
                        >
                          <Repeat2 className="w-3 h-3" /> Re-run
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-bold text-slate-900 mt-1">{rev.headline}</h3>
                  </div>

                  {/* Letterboxd Half-Star + Heart Cluster */}
                  <div className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200">
                    <HalfStarDisplay value={rev.ratingOverall} size="sm" />
                    {rev.likedRace && (
                      <Heart
                        className="w-4 h-4 text-orange-500 fill-orange-500"
                        aria-label="Runner loved this race"
                      />
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div className="rounded-xl bg-emerald-50/60 border border-emerald-100 p-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 mb-1">
                      Highlights
                    </div>
                    <p className="text-slate-700 text-xs leading-relaxed">{rev.pros}</p>
                  </div>
                  <div className="rounded-xl bg-rose-50/60 border border-rose-100 p-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-rose-800 mb-1">
                      Watch Out For
                    </div>
                    <p className="text-slate-700 text-xs leading-relaxed">{rev.cons}</p>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-950 text-slate-100 px-4 py-2.5 text-xs flex items-start gap-2">
                  <ThumbsUp className="w-3.5 h-3.5 text-orange-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-orange-300">Race-Morning Tip:</strong> {rev.raceMorningTip}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-[11px] text-slate-500">
                  <div className="flex flex-wrap items-center gap-3">
                    <span>Course Truth: {rev.ratingCourseTruth}/5</span>
                    <span>Crowds: {rev.ratingCrowdSupport}/5</span>
                    <span>Logistics: {rev.ratingLogistics}/5</span>
                    <span>Aid: {rev.ratingAidStations}/5</span>
                    <span>Medal/Swag: {rev.ratingSwagMedal}/5</span>
                    {rev.watchDistanceMi && (
                      <span className="font-semibold text-slate-700">
                        GPS Read: {rev.watchDistanceMi} mi
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleLikeReview(rev.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold transition-colors cursor-pointer ${
                      likedByMe
                        ? "bg-orange-50 text-orange-700"
                        : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    <Heart className={`w-3.5 h-3.5 ${likedByMe ? "fill-orange-500 text-orange-500" : ""}`} />
                    {likeCount} {likeCount === 1 ? "like" : "likes"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
