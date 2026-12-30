"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Database, FileCode2, ShieldCheck, Sparkles, Upload, Watch } from "lucide-react";
import type { ElevationPoint } from "@/lib/types";
import type { GpxAnalysisResult } from "@/lib/pipelines/gpx";
import { generateSampleHalfMarathonGpx } from "@/lib/pipelines/gpx";
import { ElevationChart } from "@/components/ElevationChart";
import { PrScoreBadge } from "@/components/PrScoreBadge";
import { RaceMap } from "@/components/RaceMap";

interface RaceOption {
  slug: string;
  name: string;
  city: string;
  state: string;
  hasVerifiedGpx: boolean;
}

export function GpxLabClient({ raceOptions = [] }: { raceOptions?: RaceOption[] }) {
  const router = useRouter();
  const [rawXml, setRawXml] = useState<string>("");
  const [analysis, setAnalysis] = useState<GpxAnalysisResult | null>(null);
  const [hoverPoint, setHoverPoint] = useState<ElevationPoint | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);

  const [targetSlug, setTargetSlug] = useState<string>(
    raceOptions.find((r) => !r.hasVerifiedGpx)?.slug ?? raceOptions[0]?.slug ?? ""
  );
  const [publishing, setPublishing] = useState(false);
  const [publishMessage, setPublishMessage] = useState<string | null>(null);

  async function runAnalysis(xml: string, label: string) {
    setLoading(true);
    setError(null);
    setPublishMessage(null);
    setFileName(label);
    setRawXml(xml);
    try {
      const res = await fetch("/api/gpx/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gpxXml: xml, isUsatfCertified: true }),
      });
      const data = (await res.json()) as { analysis?: GpxAnalysisResult; error?: string };
      if (!res.ok || !data.analysis) {
        setError(data.error ?? "Unable to parse GPX file.");
        return;
      }
      setAnalysis(data.analysis);
    } catch {
      setError("Failed to contact GPX analyzer.");
    } finally {
      setLoading(false);
    }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    await runAnalysis(text, file.name);
  }

  async function handleLoadSample() {
    const sample = generateSampleHalfMarathonGpx();
    await runAnalysis(sample, "bayshore-half-sample.gpx");
  }

  async function handlePublishToRace() {
    if (!targetSlug || !rawXml) return;
    setPublishing(true);
    setError(null);
    try {
      const res = await fetch(`/api/races/${targetSlug}/gpx`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gpxXml: rawXml }),
      });
      const data = (await res.json()) as { persisted?: boolean; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to attach GPX to race.");
        return;
      }
      setPublishMessage("Saved GPX route & elevation profile to PostgreSQL! Redirecting...");
      router.push(`/races/${targetSlug}`);
    } catch {
      setError("Network error saving GPX to race.");
    } finally {
      setPublishing(false);
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <section className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 text-orange-700 border border-orange-200 text-xs font-bold">
            <Sparkles className="w-3.5 h-3.5" /> Crowdsourced GPX Flywheel
          </div>
          <h1 className="text-3xl font-black tracking-tight text-slate-950">
            GPX Course Analyzer & Privacy Scrubber
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Drop any <code className="px-1.5 py-0.5 bg-slate-100 rounded text-xs">.gpx</code> export
            from Garmin, Strava, Coros, or Apple Watch. CourseCheck strips timestamps and heart-rate
            metadata, smooths barometric jitter, calculates Watch Tax, and lets you publish the
            verified route straight to any race in PostgreSQL.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-950 text-white text-sm font-bold hover:bg-orange-600 transition-colors cursor-pointer">
            <Upload className="w-4 h-4" />
            <span>{loading ? "Analyzing..." : "Upload .GPX File"}</span>
            <input
              type="file"
              accept=".gpx,application/gpx+xml,text/xml"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={handleLoadSample}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-bold hover:bg-slate-50 cursor-pointer"
          >
            <FileCode2 className="w-4 h-4 text-orange-600" />
            Try Sample Half Marathon GPX
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm font-semibold text-rose-800">
          {error}
        </div>
      )}

      {publishMessage && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm font-semibold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {publishMessage}
        </div>
      )}

      {!analysis ? (
        <div className="rounded-3xl border-2 border-dashed border-slate-300 bg-white/60 p-12 text-center space-y-3">
          <Upload className="w-10 h-10 text-slate-400 mx-auto" />
          <p className="font-bold text-slate-800">
            Upload a race GPX or load the sample to see live route & elevation extraction
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Once analyzed, attach it to any synced RunSignup race to permanently unlock its course
            map, elevation profile, Watch Tax, and updated PR Score.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Publish to Race Bar */}
          {raceOptions.length > 0 && (
            <div className="bg-slate-950 text-white rounded-3xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-0.5">
                <div className="text-xs font-bold uppercase tracking-wider text-orange-400 flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5" /> Crowdsourced Course Upgrade
                </div>
                <div className="text-sm font-bold">
                  Attach this sanitized GPX course to a race in CourseCheck
                </div>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <select
                  value={targetSlug}
                  onChange={(e) => setTargetSlug(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/20 text-xs font-semibold text-white min-w-[260px]"
                >
                  {raceOptions.map((opt) => (
                    <option key={opt.slug} value={opt.slug}>
                      {!opt.hasVerifiedGpx ? "★ Needs GPX · " : ""}
                      {opt.name} ({opt.city}, {opt.state})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handlePublishToRace}
                  disabled={publishing || !targetSlug}
                  className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {publishing ? "Saving to Postgres..." : "Publish GPX to Race →"}
                </button>
              </div>
            </div>
          )}

          {/* Metrics Strip */}
          <div className="bg-white rounded-3xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-slate-950">{fileName}</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                  <ShieldCheck className="w-3 h-3" /> Timestamps & HR Stripped
                </span>
              </div>
              <div className="text-xs text-slate-500">
                {analysis.pointCount.toLocaleString()} GPS points smoothed · Classified as{" "}
                <strong className="text-slate-800">{analysis.difficultyLabel}</strong> (
                {analysis.gainPerMileFt} ft climb/mi)
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="px-4 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
                <div className="text-slate-500 flex items-center gap-1">
                  <Watch className="w-3.5 h-3.5 text-orange-600" /> Watch Distance
                </div>
                <div className="text-base font-black text-slate-900">
                  {analysis.measuredMiles} mi{" "}
                  <span className="text-xs font-semibold text-slate-500">
                    ({analysis.watchTaxMiles >= 0 ? `+${analysis.watchTaxMiles}` : analysis.watchTaxMiles} vs{" "}
                    {analysis.advertisedMiles})
                  </span>
                </div>
              </div>
              <PrScoreBadge score={analysis.prScore} size="lg" />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7">
              <ElevationChart
                profile={analysis.elevationProfile}
                totalGainFt={analysis.totalGainFt}
                totalLossFt={analysis.totalLossFt}
                netChangeFt={analysis.netChangeFt}
                maxGradePct={analysis.maxGradePct}
                onHoverPoint={setHoverPoint}
              />
            </div>
            <div className="lg:col-span-5">
              <RaceMap
                mode="course"
                courseGeoJson={analysis.geojson}
                hoverPoint={hoverPoint}
                heightClassName="h-[340px]"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
