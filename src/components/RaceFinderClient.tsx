"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Award,
  Bookmark,
  Calendar,
  CheckCircle2,
  ChevronRight,
  CloudSun,
  ExternalLink,
  Filter,
  Flame,
  Heart,
  MapPin,
  Mountain,
  Search,
  Sparkles,
  Users,
} from "lucide-react";
import type { DistanceCategory, RaceScoutingReport } from "@/lib/types";
import { formatDistanceLabel } from "@/lib/types";
import { distanceMilesBetween, findMetroHub, US_METRO_HUBS } from "@/lib/geo";
import { HalfStarDisplay } from "@/components/HalfStarRating";
import { HeatRiskPill, PrScoreBadge } from "@/components/PrScoreBadge";
import { RaceMap } from "@/components/RaceMap";
import { useRunnerStore } from "@/components/RunnerStoreProvider";

interface RaceFinderClientProps {
  initialRaces: RaceScoutingReport[];
  dataMode: "postgres" | "curated-seed";
}

type PresetId = "all" | "bq_flat" | "cool_fall" | "fast_half" | "crowd_monsters" | "bucket_list";

const PRESETS: Array<{ id: PresetId; label: string; description: string }> = [
  { id: "all", label: "All Flagship Races", description: "Top US marathons & halfs" },
  { id: "bq_flat", label: "Flat BQ Machines", description: "BQ certified · PR Score 90+" },
  { id: "fast_half", label: "Fast Half Marathons", description: "13.1 mi · PR Score 88+" },
  { id: "cool_fall", label: "Cool Fall Courses", description: "Oct–Nov · Start <= 50°F" },
  { id: "crowd_monsters", label: "Electric Crowds", description: "Crowd rating 4.5+" },
  { id: "bucket_list", label: "My Bucket List", description: "Races you want to run" },
];

export function RaceFinderClient({ initialRaces, dataMode }: RaceFinderClientProps) {
  const { getRaceState, toggleRan, toggleLiked, toggleBucketList } = useRunnerStore();
  const [query, setQuery] = useState("");
  const [distance, setDistance] = useState<DistanceCategory | "all">("all");
  const [region, setRegion] = useState<string>("all");
  const [bqOnly, setBqOnly] = useState(false);
  const [maxGain, setMaxGain] = useState<number>(3000);
  const [nearHubKey, setNearHubKey] = useState<string>("");
  const [radiusMiles, setRadiusMiles] = useState<number>(0);
  const [sort, setSort] = useState<"pr_score" | "rating" | "date" | "flattest" | "crowds" | "nearest">("pr_score");
  const [activePreset, setActivePreset] = useState<PresetId>("all");
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);

  function applyPreset(preset: PresetId) {
    setActivePreset(preset);
    setQuery("");
    setRegion("all");
    if (preset === "all") {
      setDistance("all");
      setBqOnly(false);
      setMaxGain(3000);
      setSort("pr_score");
    } else if (preset === "bq_flat") {
      setDistance("marathon");
      setBqOnly(true);
      setMaxGain(700);
      setSort("pr_score");
    } else if (preset === "fast_half") {
      setDistance("half_marathon");
      setBqOnly(false);
      setMaxGain(400);
      setSort("pr_score");
    } else if (preset === "cool_fall") {
      setDistance("all");
      setBqOnly(false);
      setMaxGain(1000);
      setSort("pr_score");
    } else if (preset === "crowd_monsters") {
      setDistance("all");
      setBqOnly(false);
      setMaxGain(3000);
      setSort("crowds");
    } else if (preset === "bucket_list") {
      setDistance("all");
      setBqOnly(false);
      setMaxGain(3000);
      setSort("pr_score");
    }
  }

  const nearHub = useMemo(() => findMetroHub(nearHubKey), [nearHubKey]);

  const filteredRaces = useMemo(() => {
    let list = [...initialRaces];

    if (query.trim()) {
      const q = query.trim().toLowerCase();
      list = list.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          r.city.toLowerCase().includes(q) ||
          r.state.toLowerCase().includes(q) ||
          r.heroTagline.toLowerCase().includes(q)
      );
    }

    if (distance !== "all") {
      list = list.filter((r) => r.events.some((ev) => ev.distanceCategory === distance));
    }

    if (region !== "all") {
      list = list.filter((r) => r.region === region);
    }

    if (bqOnly) {
      list = list.filter((r) => r.isBqQualifier);
    }

    list = list.filter((r) => r.course.totalGainFt <= maxGain);

    if (nearHub && radiusMiles > 0) {
      list = list.filter(
        (r) => distanceMilesBetween(nearHub.lat, nearHub.lng, r.latitude, r.longitude) <= radiusMiles
      );
    }

    if (activePreset === "cool_fall") {
      list = list.filter((r) => {
        const month = Number.parseInt(r.nextEdition.raceDate.slice(5, 7), 10);
        return (month === 10 || month === 11) && r.weather.avgStartTempF <= 50;
      });
    } else if (activePreset === "crowd_monsters") {
      list = list.filter((r) => r.dimensionAverages.crowdSupport >= 4.5);
    } else if (activePreset === "bucket_list") {
      list = list.filter((r) => getRaceState(r.slug).isBucketList);
    }

    list.sort((a, b) => {
      if (sort === "nearest" && nearHub) {
        return (
          distanceMilesBetween(nearHub.lat, nearHub.lng, a.latitude, a.longitude) -
          distanceMilesBetween(nearHub.lat, nearHub.lng, b.latitude, b.longitude)
        );
      }
      if (sort === "rating") return b.overallRating - a.overallRating;
      if (sort === "date") return a.nextEdition.raceDate.localeCompare(b.nextEdition.raceDate);
      if (sort === "flattest") return a.course.totalGainFt - b.course.totalGainFt;
      if (sort === "crowds") return b.dimensionAverages.crowdSupport - a.dimensionAverages.crowdSupport;
      return b.prScore - a.prScore;
    });

    return list;
  }, [initialRaces, query, distance, region, bqOnly, maxGain, sort, activePreset, getRaceState, nearHub, radiusMiles]);

  const selectedRace = filteredRaces.find((r) => r.slug === selectedSlug) ?? null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Hero Banner */}
      <section className="rounded-3xl bg-slate-950 text-white p-6 sm:p-8 lg:p-10 relative overflow-hidden">
        <div className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-orange-600/20 blur-3xl pointer-events-none" />
        <div className="relative z-10 max-w-3xl space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-semibold text-orange-300">
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              Pre-Race Scouting Reports · {dataMode === "postgres" ? "Live PostGIS DB" : "Top US Curated + RunSignup Ready"}
            </span>
          </div>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight leading-[1.08]">
            Scout elevation, weather & logistics{" "}
            <span className="text-orange-400">before you pay the entry fee.</span>
          </h1>
          <p className="text-slate-300 text-sm sm:text-base max-w-2xl leading-relaxed">
            Every race page pairs objective GPX elevation profiles, 10-year historical start-line weather,
            and "Watch Tax" distance checks with structured amateur reviews on parking, porta-potties, crowds, and medals.
          </p>

          {/* Preset PR Finder Pills */}
          <div className="flex flex-wrap gap-2 pt-2">
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                  activePreset === preset.id
                    ? "bg-orange-600 text-white border-orange-500 shadow-sm"
                    : "bg-white/5 text-slate-200 border-white/15 hover:bg-white/10"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Faceted Filter Bar */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="md:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActivePreset("all");
              }}
              placeholder="Search race, city, or state (e.g. Chicago, MI)..."
              className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
            />
          </div>

          <div className="md:col-span-2">
            <select
              value={distance}
              onChange={(e) => {
                setDistance(e.target.value as DistanceCategory | "all");
                setActivePreset("all");
              }}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-medium bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/30"
              aria-label="Filter by distance"
            >
              <option value="all">All Distances</option>
              <option value="marathon">Full Marathon (26.2)</option>
              <option value="half_marathon">Half Marathon (13.1)</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-medium bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/30"
              aria-label="Filter by region"
            >
              <option value="all">All US Regions</option>
              <option value="Midwest">Midwest</option>
              <option value="Northeast">Northeast</option>
              <option value="South">South</option>
              <option value="West">West</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as typeof sort)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-medium bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/30"
              aria-label="Sort races"
            >
              <option value="pr_score">Sort: Highest PR Score</option>
              <option value="flattest">Sort: Flattest Elevation</option>
              <option value="rating">Sort: Runner Rating</option>
              <option value="crowds">Sort: Crowd Support</option>
              <option value="date">Sort: Soonest Date</option>
              {nearHub && <option value="nearest">Sort: Nearest to {nearHub.label}</option>}
            </select>
          </div>

          <div className="md:col-span-2 flex items-center justify-between md:justify-end gap-2">
            <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 cursor-pointer select-none px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 w-full justify-center">
              <input
                type="checkbox"
                checked={bqOnly}
                onChange={(e) => setBqOnly(e.target.checked)}
                className="accent-orange-600 w-4 h-4 rounded"
              />
              <span>BQ Only</span>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                <Filter className="w-3.5 h-3.5 text-orange-600" />
                Max Climb:
              </span>
              <input
                type="range"
                min={200}
                max={2500}
                step={100}
                value={maxGain}
                onChange={(e) => setMaxGain(Number(e.target.value))}
                className="w-28 sm:w-36 accent-orange-600"
              />
              <span className="font-bold text-slate-900">
                {maxGain >= 2500 ? "Any" : `<= ${maxGain.toLocaleString()} ft`}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-700">Near:</span>
              <select
                value={nearHubKey}
                onChange={(e) => {
                  setNearHubKey(e.target.value);
                  if (e.target.value && radiusMiles === 0) setRadiusMiles(500);
                  if (!e.target.value) setRadiusMiles(0);
                }}
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-medium"
                aria-label="Filter near metro city"
              >
                <option value="">Any US City</option>
                {US_METRO_HUBS.map((h) => (
                  <option key={h.key} value={h.key}>
                    {h.label}
                  </option>
                ))}
              </select>
              {nearHub && (
                <select
                  value={radiusMiles}
                  onChange={(e) => setRadiusMiles(Number(e.target.value))}
                  className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-orange-700"
                  aria-label="Radius in miles"
                >
                  <option value={0}>Any distance</option>
                  <option value={250}>Within 250 mi</option>
                  <option value={500}>Within 500 mi</option>
                  <option value={1000}>Within 1,000 mi</option>
                </select>
              )}
            </div>
          </div>
          <div className="font-semibold text-slate-700">
            Showing <span className="text-orange-600">{filteredRaces.length}</span> scouting reports
          </div>
        </div>
      </section>

      {/* Split Layout: Race Cards + Sticky MapLibre Map */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-4">
          {filteredRaces.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
              <p className="text-slate-700 font-semibold">No races matched your exact filters.</p>
              <button
                type="button"
                onClick={() => applyPreset("all")}
                className="px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            filteredRaces.map((race) => {
              const isSelected = race.slug === selectedSlug;
              const primaryEv = race.events[0];
              const watchDelta = Number((primaryEv.avgWatchDistanceMi - primaryEv.distanceMiles).toFixed(2));
              const myState = getRaceState(race.slug);

              return (
                <article
                  key={race.id}
                  onMouseEnter={() => setSelectedSlug(race.slug)}
                  className={`bg-white rounded-2xl border p-5 transition-all ${
                    isSelected
                      ? "border-orange-400 ring-2 ring-orange-500/15 shadow-md"
                      : "border-slate-200 hover:border-slate-300 shadow-xs"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 flex-1 min-w-[220px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <PrScoreBadge score={race.prScore} />
                        {race.isBqQualifier && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-900 text-white text-[11px] font-bold">
                            <Award className="w-3 h-3 text-orange-400" /> BQ
                          </span>
                        )}
                        {race.externalSource === "runsignup" && (
                          <span className="px-2 py-0.5 rounded-full bg-orange-50 text-orange-700 border border-orange-200 text-[11px] font-semibold">
                            RunSignup Sync
                          </span>
                        )}
                      </div>

                      <Link
                        href={`/races/${race.slug}`}
                        className="block text-lg sm:text-xl font-extrabold text-slate-950 hover:text-orange-600 transition-colors pt-0.5"
                      >
                        {race.name}
                      </Link>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 font-medium">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          {race.city}, {race.state}
                          {nearHub && (
                            <span className="text-orange-600 font-bold">
                              · {distanceMilesBetween(nearHub.lat, nearHub.lng, race.latitude, race.longitude)} mi
                            </span>
                          )}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          {new Date(race.nextEdition.raceDate + "T12:00:00").toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })}
                        </span>
                        <span>
                          {race.events.map((e) => formatDistanceLabel(e.distanceCategory)).join(" · ")}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5">
                      <div className="inline-flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                        <HalfStarDisplay value={race.overallRating} size="xs" />
                        <span>{race.overallRating.toFixed(1)}</span>
                      </div>
                      <HeatRiskPill risk={race.weather.heatRisk} tempF={race.weather.avgStartTempF} />
                    </div>
                  </div>

                  <p className="mt-3 text-sm text-slate-600 leading-relaxed">{race.heroTagline}</p>

                  {/* Key Scouting Metrics Strip */}
                  <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-slate-100 text-xs">
                    <div className="rounded-xl bg-slate-50 px-3 py-2">
                      <div className="text-slate-500 flex items-center gap-1">
                        <Mountain className="w-3.5 h-3.5 text-orange-600" /> Climb / Net
                      </div>
                      <div className="font-bold text-slate-900 mt-0.5">
                        +{race.course.totalGainFt} ft{" "}
                        <span className="text-slate-500 font-medium">
                          ({race.course.netChangeFt > 0 ? `+${race.course.netChangeFt}` : race.course.netChangeFt})
                        </span>
                      </div>
                    </div>

                    <div className="rounded-xl bg-slate-50 px-3 py-2">
                      <div className="text-slate-500 flex items-center gap-1">
                        <CloudSun className="w-3.5 h-3.5 text-sky-600" /> Race Weather
                      </div>
                      <div className="font-bold text-slate-900 mt-0.5">
                        {race.weather.avgStartTempF}°–{race.weather.avgFinishTempF}°F · {race.weather.avgHumidityPct}% RH
                      </div>
                    </div>

                    <div className="rounded-xl bg-slate-50 px-3 py-2">
                      <div className="text-slate-500 flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-violet-600" /> Crowds / Logistics
                      </div>
                      <div className="font-bold text-slate-900 mt-0.5">
                        {race.dimensionAverages.crowdSupport}/5 · {race.dimensionAverages.logistics}/5
                      </div>
                    </div>

                    <div className="rounded-xl bg-slate-50 px-3 py-2">
                      <div className="text-slate-500 flex items-center gap-1">
                        <Flame className="w-3.5 h-3.5 text-emerald-600" /> Watch Tax
                      </div>
                      <div className="font-bold text-slate-900 mt-0.5">
                        {primaryEv.avgWatchDistanceMi} mi{" "}
                        <span className="text-slate-500 font-medium">(+{watchDelta})</span>
                      </div>
                    </div>
                  </div>

                  {/* Card Actions */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleRan(race.slug)}
                        title={myState.hasRun ? "Marked as Ran" : "Mark as Ran"}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                          myState.hasRun
                            ? "bg-emerald-50 border-emerald-300 text-emerald-700"
                            : "bg-white border-slate-200 text-slate-500 hover:text-emerald-700"
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {myState.hasRun ? "Ran" : "Ran?"}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleLiked(race.slug)}
                        title={myState.isLiked ? "Liked" : "Like course"}
                        className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                          myState.isLiked
                            ? "bg-orange-50 border-orange-300 text-orange-600"
                            : "bg-white border-slate-200 text-slate-400 hover:text-orange-600"
                        }`}
                      >
                        <Heart className={`w-3.5 h-3.5 ${myState.isLiked ? "fill-orange-500" : ""}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleBucketList(race.slug)}
                        title={myState.isBucketList ? "On Bucket List" : "Add to Bucket List"}
                        className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                          myState.isBucketList
                            ? "bg-sky-50 border-sky-300 text-sky-700"
                            : "bg-white border-slate-200 text-slate-400 hover:text-sky-700"
                        }`}
                      >
                        <Bookmark className={`w-3.5 h-3.5 ${myState.isBucketList ? "fill-sky-500" : ""}`} />
                      </button>
                      {myState.starRating && (
                        <span className="text-[11px] font-extrabold text-emerald-700 px-1.5">
                          Your {myState.starRating.toFixed(1)}★
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href={race.nextEdition.affiliateUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Register <ExternalLink className="w-3 h-3" />
                      </a>
                      <Link
                        href={`/races/${race.slug}`}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-slate-950 text-white text-xs font-bold hover:bg-orange-600 transition-colors"
                      >
                        Scouting Report <ChevronRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* Sticky Interactive Map */}
        <aside className="lg:col-span-5 lg:sticky lg:top-20 space-y-3">
          <RaceMap
            mode="discovery"
            races={filteredRaces}
            selectedSlug={selectedSlug}
            onSelectRace={(slug) => setSelectedSlug(slug)}
            heightClassName="h-[440px] lg:h-[580px]"
          />

          {selectedRace && (
            <div className="bg-white rounded-2xl border border-orange-200 p-4 shadow-sm flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-bold uppercase tracking-wider text-orange-600">
                  Selected on Map
                </div>
                <div className="font-extrabold text-slate-950 truncate">{selectedRace.name}</div>
                <div className="text-xs text-slate-500">
                  {selectedRace.city}, {selectedRace.state} · +{selectedRace.course.totalGainFt} ft climb ·{" "}
                  {selectedRace.weather.avgStartTempF}°F typical start
                </div>
              </div>
              <Link
                href={`/races/${selectedRace.slug}`}
                className="shrink-0 px-3.5 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700"
              >
                Open Report
              </Link>
            </div>
          )}
        </aside>
      </section>
    </div>
  );
}
