"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, PlusCircle, Upload } from "lucide-react";
import { US_METRO_HUBS } from "@/lib/geo";
import { computePrScore } from "@/lib/pipelines/gpx";
import type { DistanceCategory } from "@/lib/types";
import { PrScoreBadge } from "@/components/PrScoreBadge";

export function SubmitRaceClient() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("CO");
  const [raceDate, setRaceDate] = useState("2027-09-19");
  const [distanceCategory, setDistanceCategory] = useState<DistanceCategory>("half_marathon");
  const [websiteUrl, setWebsiteUrl] = useState("https://");
  const [surfaceType, setSurfaceType] = useState<"road" | "trail" | "mixed">("road");
  const [courseShape, setCourseShape] = useState<"loop" | "point_to_point" | "out_and_back">("loop");
  const [isBqQualifier, setIsBqQualifier] = useState(false);
  const [isUsatfCertified, setIsUsatfCertified] = useState(true);
  const [elevationGainFt, setElevationGainFt] = useState(280);
  const [netElevationFt, setNetElevationFt] = useState(0);
  const [avgStartTempF, setAvgStartTempF] = useState(49);
  const [parkingNotes, setParkingNotes] = useState("");
  const [courseSummary, setCourseSummary] = useState("");
  const [gpxXml, setGpxXml] = useState<string>("");
  const [gpxFileName, setGpxFileName] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previewPrScore = computePrScore({
    distanceMiles: distanceCategory === "marathon" ? 26.2 : distanceCategory === "half_marathon" ? 13.1 : 6.21,
    totalGainFt: elevationGainFt,
    netChangeFt: netElevationFt,
    avgStartTempF,
    avgHumidityPct: 62,
    isUsatfCertified,
  });

  async function handleGpxUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setGpxXml(text);
    setGpxFileName(file.name);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    // Anchor coordinates to nearest state metro hub if no GPX coords supplied
    const hubMatch = US_METRO_HUBS.find((h) => h.state === state.toUpperCase()) ?? US_METRO_HUBS[1];

    try {
      const res = await fetch("/api/races/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          city,
          state: state.toUpperCase(),
          raceDate,
          distanceCategory,
          websiteUrl,
          surfaceType,
          courseShape,
          isBqQualifier,
          isUsatfCertified,
          elevationGainFt,
          netElevationFt,
          avgStartTempF,
          parkingNotes,
          courseSummary,
          latitude: hubMatch.lat,
          longitude: hubMatch.lng,
          gpxXml: gpxXml || undefined,
        }),
      });

      const data = (await res.json()) as { race?: { slug: string }; error?: string };
      if (!res.ok || !data.race) {
        setError(data.error ?? "Please check all required fields.");
        return;
      }

      router.push(`/races/${data.race.slug}`);
    } catch {
      setError("Network error submitting race.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <section className="bg-slate-950 text-white rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-orange-400">
            <PlusCircle className="w-4 h-4" /> Community Race Wiki
          </div>
          <h1 className="text-3xl font-black tracking-tight">Add a Missing Race</h1>
          <p className="text-sm text-slate-300 max-w-xl">
            Not every great race is on RunSignup. Submit a local club marathon, UltraSignup trail race,
            or regional half—and optionally drop in your GPX to auto-generate its elevation profile.
          </p>
        </div>
        <PrScoreBadge score={previewPrScore} size="lg" />
      </section>

      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 space-y-5 shadow-xs"
      >
        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm font-semibold text-rose-700">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="sm:col-span-2 text-xs font-bold text-slate-700 space-y-1">
            <span>Race Series Name *</span>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Boulderthon Half & Full Marathon"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-normal"
            />
          </label>
          <label className="text-xs font-bold text-slate-700 space-y-1">
            <span>Next Race Date *</span>
            <input
              required
              type="date"
              value={raceDate}
              onChange={(e) => setRaceDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-normal"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <label className="sm:col-span-2 text-xs font-bold text-slate-700 space-y-1">
            <span>City *</span>
            <input
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g. Boulder"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-normal"
            />
          </label>
          <label className="text-xs font-bold text-slate-700 space-y-1">
            <span>State (2-letter) *</span>
            <input
              required
              maxLength={2}
              value={state}
              onChange={(e) => setState(e.target.value.toUpperCase())}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-normal uppercase"
            />
          </label>
          <label className="text-xs font-bold text-slate-700 space-y-1">
            <span>Primary Distance</span>
            <select
              value={distanceCategory}
              onChange={(e) => setDistanceCategory(e.target.value as DistanceCategory)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-normal bg-white"
            >
              <option value="marathon">Full Marathon</option>
              <option value="half_marathon">Half Marathon</option>
              <option value="10k">10K</option>
              <option value="5k">5K</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="text-xs font-bold text-slate-700 space-y-1">
            <span>Official Website URL *</span>
            <input
              required
              type="url"
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-normal"
            />
          </label>
          <label className="text-xs font-bold text-slate-700 space-y-1">
            <span>Surface</span>
            <select
              value={surfaceType}
              onChange={(e) => setSurfaceType(e.target.value as typeof surfaceType)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-normal bg-white"
            >
              <option value="road">Road</option>
              <option value="trail">Trail</option>
              <option value="mixed">Mixed</option>
            </select>
          </label>
          <label className="text-xs font-bold text-slate-700 space-y-1">
            <span>Course Shape</span>
            <select
              value={courseShape}
              onChange={(e) => setCourseShape(e.target.value as typeof courseShape)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-normal bg-white"
            >
              <option value="loop">Loop</option>
              <option value="point_to_point">Point-to-Point</option>
              <option value="out_and_back">Out & Back</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="text-xs font-bold text-slate-700 space-y-1">
            <span>Est. Elevation Gain (ft)</span>
            <input
              type="number"
              min={0}
              max={15000}
              value={elevationGainFt}
              onChange={(e) => setElevationGainFt(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-normal"
            />
          </label>
          <label className="text-xs font-bold text-slate-700 space-y-1">
            <span>Net Elevation Change (ft)</span>
            <input
              type="number"
              min={-5000}
              max={5000}
              value={netElevationFt}
              onChange={(e) => setNetElevationFt(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-normal"
            />
          </label>
          <label className="text-xs font-bold text-slate-700 space-y-1">
            <span>Typical Start Temp (°F)</span>
            <input
              type="number"
              min={15}
              max={90}
              value={avgStartTempF}
              onChange={(e) => setAvgStartTempF(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-normal"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs font-semibold text-slate-700">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={isUsatfCertified}
              onChange={(e) => setIsUsatfCertified(e.target.checked)}
              className="accent-orange-600 w-4 h-4"
            />
            USATF Certified Course
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={isBqQualifier}
              onChange={(e) => setIsBqQualifier(e.target.checked)}
              className="accent-orange-600 w-4 h-4"
            />
            Boston Qualifier (BQ)
          </label>
        </div>

        {/* Optional GPX upload */}
        <div className="rounded-2xl bg-slate-50 border border-dashed border-slate-300 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            <div className="font-bold text-slate-900">Optional: Attach Course .GPX File</div>
            <div>Auto-extracts real route map, smoothed elevation profile, and Watch Tax.</div>
          </div>
          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-800 hover:bg-slate-100 cursor-pointer">
            {gpxFileName ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" /> {gpxFileName}
              </>
            ) : (
              <>
                <Upload className="w-4 h-4 text-orange-600" /> Choose .GPX
              </>
            )}
            <input type="file" accept=".gpx,application/gpx+xml,text/xml" onChange={handleGpxUpload} className="hidden" />
          </label>
        </div>

        <label className="block text-xs font-bold text-slate-700 space-y-1">
          <span>Course Overview & Pacing Notes *</span>
          <textarea
            required
            rows={3}
            value={courseSummary}
            onChange={(e) => setCourseSummary(e.target.value)}
            placeholder="Describe terrain, key climbs, turns, wind exposure, and surface..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-normal"
          />
        </label>

        <label className="block text-xs font-bold text-slate-700 space-y-1">
          <span>Parking & Race-Morning Logistics *</span>
          <textarea
            required
            rows={2}
            value={parkingNotes}
            onChange={(e) => setParkingNotes(e.target.value)}
            placeholder="Where to park, shuttle arrival times, porta-potty tips..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-normal"
          />
        </label>

        <button
          type="submit"
          disabled={submitting}
          className="px-6 py-3 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 disabled:opacity-50 cursor-pointer"
        >
          {submitting ? "Publishing Scouting Report..." : "Publish Race to CourseCheck"}
        </button>
      </form>
    </div>
  );
}
