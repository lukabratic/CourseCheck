"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ChevronRight,
  Compass,
  MapPin,
  Sparkles,
  Target,
} from "lucide-react";
import { US_METRO_HUBS } from "@/lib/geo";
import { matchPrRaces, type PrMatcherPreferences } from "@/lib/pr-matcher";
import type { DistanceCategory, RaceScoutingReport } from "@/lib/types";
import { HalfStarDisplay } from "@/components/HalfStarRating";
import { PrScoreBadge } from "@/components/PrScoreBadge";
import { useRunnerStore } from "@/components/RunnerStoreProvider";

export function PrMatcherClient({ races }: { races: RaceScoutingReport[] }) {
  const { getRaceState, toggleBucketList } = useRunnerStore();

  const [prefs, setPrefs] = useState<PrMatcherPreferences>({
    distance: "marathon",
    season: "fall",
    bqRequired: true,
    maxStartTempF: 52,
    crowdVibe: "any",
    preferNetDownhill: false,
    homeHubKey: "chicago",
    maxTravelMiles: 0,
  });

  const matches = useMemo(() => matchPrRaces(races, prefs), [races, prefs]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <section className="rounded-3xl bg-slate-950 text-white p-6 sm:p-8 space-y-3">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-bold text-orange-300">
          <Target className="w-3.5 h-3.5" /> Smart PR Race Matcher
        </div>
        <h1 className="text-3xl sm:text-4xl font-black tracking-tight">
          Find the exact course built for your next PR.
        </h1>
        <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">
          Dial in your distance, season, start-line temperature tolerance, travel radius, and crowd
          preference. We rank courses by objective elevation, 10-year historical weather, and runner logistics.
        </p>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Controls Panel */}
        <aside className="lg:col-span-4 bg-white rounded-3xl border border-slate-200 p-6 space-y-5 lg:sticky lg:top-20">
          <h2 className="font-extrabold text-slate-950 text-base flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-orange-600" /> Your PR Goal Criteria
          </h2>

          <div className="space-y-4 text-sm">
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Target Distance
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { val: "marathon", label: "Full (26.2)" },
                    { val: "half_marathon", label: "Half (13.1)" },
                  ] as Array<{ val: DistanceCategory; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() =>
                      setPrefs((p) => ({
                        ...p,
                        distance: opt.val,
                        bqRequired: opt.val === "marathon" ? p.bqRequired : false,
                      }))
                    }
                    className={`py-2.5 px-3 rounded-xl font-bold text-xs border cursor-pointer ${
                      prefs.distance === opt.val
                        ? "bg-slate-950 text-white border-slate-950"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Target Season
              </label>
              <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-3 gap-1.5">
                {(["any", "spring", "summer", "fall", "winter"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setPrefs((p) => ({ ...p, season: s }))}
                    className={`py-2 px-2.5 rounded-xl font-bold text-xs capitalize border cursor-pointer ${
                      prefs.season === s
                        ? "bg-orange-600 text-white border-orange-600"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                <span className="uppercase tracking-wider text-slate-500">Max Start Temp</span>
                <span className="text-orange-600">&lt;= {prefs.maxStartTempF}°F</span>
              </div>
              <input
                type="range"
                min={40}
                max={68}
                step={2}
                value={prefs.maxStartTempF}
                onChange={(e) =>
                  setPrefs((p) => ({ ...p, maxStartTempF: Number(e.target.value) }))
                }
                className="w-full accent-orange-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Home Metro Hub
              </label>
              <select
                value={prefs.homeHubKey ?? ""}
                onChange={(e) => setPrefs((p) => ({ ...p, homeHubKey: e.target.value || undefined }))}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm"
              >
                <option value="">Anywhere in US</option>
                {US_METRO_HUBS.map((hub) => (
                  <option key={hub.key} value={hub.key}>
                    {hub.label}
                  </option>
                ))}
              </select>
            </div>

            {prefs.homeHubKey && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Max Travel Radius
                </label>
                <select
                  value={prefs.maxTravelMiles ?? 0}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, maxTravelMiles: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm"
                >
                  <option value={0}>Any distance (Willing to fly)</option>
                  <option value={250}>Within 250 mi (Easy drive)</option>
                  <option value={500}>Within 500 mi (Weekend road trip)</option>
                  <option value={1000}>Within 1,000 mi (Short flight)</option>
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Atmosphere & Logistics Vibe
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { val: "any", label: "Any" },
                    { val: "electric", label: "Big Crowds" },
                    { val: "quiet", label: "Low Stress" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => setPrefs((p) => ({ ...p, crowdVibe: opt.val }))}
                    className={`py-2 px-2 rounded-xl font-bold text-xs border cursor-pointer ${
                      prefs.crowdVibe === opt.val
                        ? "bg-slate-950 text-white border-slate-950"
                        : "bg-slate-50 text-slate-700 border-slate-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100 text-xs font-semibold text-slate-700">
              {prefs.distance === "marathon" && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefs.bqRequired}
                    onChange={(e) => setPrefs((p) => ({ ...p, bqRequired: e.target.checked }))}
                    className="accent-orange-600 w-4 h-4"
                  />
                  Must be Boston Qualifier (BQ) certified
                </label>
              )}
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.preferNetDownhill}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, preferNetDownhill: e.target.checked }))
                  }
                  className="accent-orange-600 w-4 h-4"
                />
                Boost net-downhill courses
              </label>
            </div>
          </div>
        </aside>

        {/* Ranked Recommendations */}
        <section className="lg:col-span-8 space-y-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>
              Ranked <strong>{matches.length}</strong> matching courses
            </span>
            <Link href="/" className="text-orange-600 hover:underline inline-flex items-center gap-1">
              <Compass className="w-3.5 h-3.5" /> Open full map finder
            </Link>
          </div>

          {matches.map((m, idx) => {
            const state = getRaceState(m.race.slug);
            return (
              <article
                key={m.race.id}
                className={`bg-white rounded-3xl border p-6 space-y-4 transition-all ${
                  idx === 0
                    ? "border-orange-400 ring-2 ring-orange-500/15 shadow-md"
                    : "border-slate-200 shadow-xs"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1 flex-1 min-w-[240px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-950 text-white text-xs font-black">
                        #{idx + 1} Match · {m.matchScore}%
                      </span>
                      <PrScoreBadge score={m.race.prScore} size="sm" />
                      {typeof m.travelMiles === "number" && (
                        <span className="text-xs font-semibold text-slate-500 inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-orange-500" />
                          {m.travelMiles.toLocaleString()} mi away
                        </span>
                      )}
                    </div>

                    <Link
                      href={`/races/${m.race.slug}`}
                      className="block text-xl font-extrabold text-slate-950 hover:text-orange-600 pt-1"
                    >
                      {m.race.name}
                    </Link>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                      <span>
                        {m.race.city}, {m.race.state}
                      </span>
                      <span>·</span>
                      <span>{m.race.nextEdition.raceDate}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <HalfStarDisplay value={m.race.overallRating} size="xs" />
                        <strong>{m.race.overallRating.toFixed(1)}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleBucketList(m.race.slug)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                        state.isBucketList
                          ? "bg-sky-50 border-sky-300 text-sky-800"
                          : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <Bookmark
                        className={`w-3.5 h-3.5 ${state.isBucketList ? "fill-sky-500 text-sky-500" : ""}`}
                      />
                      {state.isBucketList ? "On Bucket List" : "Save"}
                    </button>
                    <Link
                      href={`/races/${m.race.slug}`}
                      className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-slate-950 text-white text-xs font-bold hover:bg-orange-600"
                    >
                      Scout Course <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>

                {/* Transparent Reasons & Caveats */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-100 text-xs">
                  <div className="space-y-1.5">
                    {m.reasons.map((reason) => (
                      <div key={reason} className="flex items-start gap-2 text-slate-700">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{reason}</span>
                      </div>
                    ))}
                  </div>
                  {m.caveats.length > 0 && (
                    <div className="space-y-1.5">
                      {m.caveats.map((cav) => (
                        <div key={cav} className="flex items-start gap-2 text-amber-800">
                          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                          <span>{cav}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      </div>
    </div>
  );
}
