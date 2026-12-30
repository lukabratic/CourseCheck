"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Award,
  Bookmark,
  CheckCircle2,
  Heart,
  Layers,
  Map as MapIcon,
  Medal,
  Plus,
  Repeat2,
  Sparkles,
  Trash2,
  Trophy,
} from "lucide-react";
import type { DistanceCategory, RaceScoutingReport, RunnerRaceLogEntry } from "@/lib/types";
import { formatDistanceLabel, formatDurationSec, formatPacePerMile } from "@/lib/types";
import { HalfStarDisplay, HalfStarPicker } from "@/components/HalfStarRating";
import { ListCard, RacePosterTile } from "@/components/ListCard";
import { useRunnerStore } from "@/components/RunnerStoreProvider";
import { StravaImportPanel } from "@/components/StravaImportPanel";

const DISTANCES_FOR_PR: Array<{ cat: DistanceCategory; miles: number; label: string }> = [
  { cat: "marathon", miles: 26.2, label: "Marathon (26.2)" },
  { cat: "half_marathon", miles: 13.1, label: "Half Marathon (13.1)" },
  { cat: "10k", miles: 6.21, label: "10K (6.2)" },
  { cat: "5k", miles: 3.11, label: "5K (3.1)" },
];

const HALF_STAR_BUCKETS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

export function PassportClient({ races }: { races: RaceScoutingReport[] }) {
  const {
    syncMode,
    sessionUser,
    raceStates,
    fourFavorites,
    customLists,
    diaryLogs,
    addDiaryLog,
    deleteDiaryLog,
    toggleRan,
    toggleBucketList,
  } = useRunnerStore();

  const [showAdd, setShowAdd] = useState(false);

  const [selectedSeriesSlug, setSelectedSeriesSlug] = useState("");
  const [raceName, setRaceName] = useState("");
  const [stateCode, setStateCode] = useState("IL");
  const [year, setYear] = useState(2026);
  const [distanceCategory, setDistanceCategory] = useState<DistanceCategory>("half_marathon");
  const [hours, setHours] = useState(1);
  const [minutes, setMinutes] = useState(35);
  const [seconds, setSeconds] = useState(0);
  const [starRating, setStarRating] = useState<number | null>(4.5);
  const [likedRace, setLikedRace] = useState(true);
  const [isRerun, setIsRerun] = useState(false);
  const [notes, setNotes] = useState("");

  const racesBySlug = useMemo(() => {
    const rec: Record<string, RaceScoutingReport> = {};
    for (const r of races) rec[r.slug] = r;
    return rec;
  }, [races]);

  const favoriteRaces = useMemo(
    () =>
      fourFavorites
        .map((slug) => racesBySlug[slug])
        .filter((r): r is RaceScoutingReport => Boolean(r)),
    [fourFavorites, racesBySlug]
  );

  const bucketListRaces = useMemo(
    () => races.filter((r) => raceStates[r.slug]?.isBucketList),
    [races, raceStates]
  );

  const totalRacesRun = useMemo(() => {
    const slugSet = new Set<string>();
    for (const [slug, st] of Object.entries(raceStates)) {
      if (st.hasRun) slugSet.add(slug);
    }
    for (const log of diaryLogs) {
      slugSet.add(log.seriesSlug ?? log.raceName);
    }
    return slugSet.size;
  }, [raceStates, diaryLogs]);

  // Personal Letterboxd rating histogram across all rated races & diary entries
  const myHistogram = useMemo(() => {
    const counts = new Map<number, number>();
    for (const s of HALF_STAR_BUCKETS) counts.set(s, 0);

    for (const st of Object.values(raceStates)) {
      if (st.starRating) {
        counts.set(st.starRating, (counts.get(st.starRating) ?? 0) + 1);
      }
    }
    for (const log of diaryLogs) {
      if (log.starRating && !log.seriesSlug) {
        counts.set(log.starRating, (counts.get(log.starRating) ?? 0) + 1);
      }
    }

    const buckets = HALF_STAR_BUCKETS.map((stars) => ({
      stars,
      count: counts.get(stars) ?? 0,
    }));
    const maxCount = Math.max(1, ...buckets.map((b) => b.count));
    const totalRated = buckets.reduce((acc, b) => acc + b.count, 0);
    return { buckets, maxCount, totalRated };
  }, [raceStates, diaryLogs]);

  const prsByDistance = useMemo(() => {
    const map = new Map<DistanceCategory, RunnerRaceLogEntry>();
    for (const log of diaryLogs) {
      const existing = map.get(log.distanceCategory);
      if (!existing || log.finishTimeSec < existing.finishTimeSec) {
        map.set(log.distanceCategory, log);
      }
    }
    return map;
  }, [diaryLogs]);

  const uniqueStates = useMemo(() => {
    const set = new Set<string>();
    for (const log of diaryLogs) set.add(log.state.toUpperCase());
    for (const [slug, st] of Object.entries(raceStates)) {
      if (st.hasRun && racesBySlug[slug]) set.add(racesBySlug[slug].state.toUpperCase());
    }
    return Array.from(set).sort();
  }, [diaryLogs, raceStates, racesBySlug]);

  function handleSelectPresetRace(slug: string) {
    setSelectedSeriesSlug(slug);
    const found = racesBySlug[slug];
    if (found) {
      setRaceName(found.name);
      setStateCode(found.state);
      setDistanceCategory(found.events[0]?.distanceCategory ?? "marathon");
    }
  }

  function handleAddRace(e: React.FormEvent) {
    e.preventDefault();
    const totalSec = hours * 3600 + minutes * 60 + seconds;
    if (totalSec <= 0 || !raceName.trim()) return;

    const currentBest = prsByDistance.get(distanceCategory);
    const isPr = !currentBest || totalSec < currentBest.finishTimeSec;

    addDiaryLog({
      id: `log-${Date.now()}`,
      seriesSlug: selectedSeriesSlug || undefined,
      raceName: raceName.trim(),
      state: stateCode.trim().toUpperCase().slice(0, 2),
      editionYear: year,
      distanceCategory,
      finishTimeSec: totalSec,
      isPr,
      starRating: starRating ?? undefined,
      likedRace,
      isRerun,
      notes: notes.trim() || undefined,
    });

    setSelectedSeriesSlug("");
    setRaceName("");
    setNotes("");
    setShowAdd(false);
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Letterboxd-Inspired Runner Profile Header */}
      <section className="bg-slate-950 text-white rounded-3xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-orange-400">
              <Medal className="w-4 h-4" /> Runner Profile · Race Diary & PR Hub
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                syncMode === "postgres"
                  ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                  : "bg-white/10 text-slate-300 border-white/15"
              }`}
            >
              {syncMode === "postgres" && sessionUser
                ? `Synced to Postgres (@${sessionUser.handle})`
                : "Local Guest Mode · Sign in to sync to Postgres"}
            </span>
          </div>
          <h1 className="text-3xl font-black tracking-tight">Your CourseCheck Passport</h1>
          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs sm:text-sm text-slate-300">
            <span>
              <strong className="text-white text-base">{totalRacesRun}</strong> Races Run
            </span>
            <span className="text-slate-600">|</span>
            <span>
              <strong className="text-white text-base">{uniqueStates.length}</strong> / 50 States
            </span>
            <span className="text-slate-600">|</span>
            <span>
              <strong className="text-white text-base">{bucketListRaces.length}</strong> Bucket List
            </span>
            <span className="text-slate-600">|</span>
            <span>
              <strong className="text-white text-base">{customLists.length}</strong> Custom Lists
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" /> Log to Diary & PRs
        </button>
      </section>

      {/* Log Finished Race Drawer */}
      {showAdd && (
        <form
          onSubmit={handleAddRace}
          className="bg-white rounded-3xl border-2 border-orange-300 p-6 space-y-4 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-extrabold text-slate-950">Log a Completed Race to Your Diary</h2>
            <HalfStarPicker value={starRating} onChange={setStarRating} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <select
              value={selectedSeriesSlug}
              onChange={(e) => handleSelectPresetRace(e.target.value)}
              className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
            >
              <option value="">Pick a CourseCheck race (or type custom below)...</option>
              {races.map((r) => (
                <option key={r.slug} value={r.slug}>
                  {r.name} ({r.city}, {r.state})
                </option>
              ))}
            </select>
            <input
              required
              value={raceName}
              onChange={(e) => setRaceName(e.target.value)}
              placeholder="Race Name"
              className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                maxLength={2}
                value={stateCode}
                onChange={(e) => setStateCode(e.target.value)}
                placeholder="State"
                className="px-3 py-2 rounded-xl border border-slate-200 text-sm uppercase"
              />
              <input
                type="number"
                min={2000}
                max={2027}
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <label className="text-xs font-semibold text-slate-600 space-y-1">
              <span>Distance</span>
              <select
                value={distanceCategory}
                onChange={(e) => setDistanceCategory(e.target.value as DistanceCategory)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white text-slate-900"
              >
                <option value="marathon">Full Marathon</option>
                <option value="half_marathon">Half Marathon</option>
                <option value="10k">10K</option>
                <option value="5k">5K</option>
              </select>
            </label>

            <label className="text-xs font-semibold text-slate-600 space-y-1">
              <span>Hours</span>
              <input
                type="number"
                min={0}
                max={12}
                value={hours}
                onChange={(e) => setHours(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900"
              />
            </label>

            <label className="text-xs font-semibold text-slate-600 space-y-1">
              <span>Minutes</span>
              <input
                type="number"
                min={0}
                max={59}
                value={minutes}
                onChange={(e) => setMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900"
              />
            </label>

            <label className="text-xs font-semibold text-slate-600 space-y-1">
              <span>Seconds</span>
              <input
                type="number"
                min={0}
                max={59}
                value={seconds}
                onChange={(e) => setSeconds(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-700">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={likedRace}
                onChange={(e) => setLikedRace(e.target.checked)}
                className="accent-orange-600"
              />
              <Heart className="w-3.5 h-3.5 text-orange-500 fill-orange-500" /> Liked course
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={isRerun}
                onChange={(e) => setIsRerun(e.target.checked)}
                className="accent-orange-600"
              />
              <Repeat2 className="w-3.5 h-3.5 text-indigo-500" /> Repeat run (Re-run)
            </label>
          </div>

          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Quick diary notes (weather, splits, crowd vibe)..."
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
          />

          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 cursor-pointer"
            >
              Save to Diary
            </button>
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Letterboxd Row: Four Favorites Shelf + Your Rating Curve */}
      <StravaImportPanel />

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 bg-white rounded-3xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500" /> Four Favorite Races
            </h2>
            <span className="text-xs text-slate-400">
              Pin favorites from any Race Scouting Report
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {favoriteRaces.map((race) => (
              <Link
                key={race.slug}
                href={`/races/${race.slug}`}
                className="block hover:scale-[1.02] transition-transform"
              >
                <RacePosterTile race={race} />
              </Link>
            ))}
            {Array.from({ length: Math.max(0, 4 - favoriteRaces.length) }).map((_, i) => (
              <Link
                key={`empty-fav-${i}`}
                href="/"
                className="h-44 rounded-xl border-2 border-dashed border-slate-200 flex items-center justify-center text-xs font-semibold text-slate-400 hover:border-orange-300 hover:text-orange-600"
              >
                + Pick Favorite
              </Link>
            ))}
          </div>
        </div>

        {/* Personal Rating Distribution */}
        <div className="lg:col-span-4 bg-white rounded-3xl border border-slate-200 p-6 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-500">
                Your Ratings
              </h2>
              <span className="text-xs font-bold text-slate-700">
                {myHistogram.totalRated} rated
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Distribution of your half-star scores across courses.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-end gap-1.5 h-24">
              {myHistogram.buckets.map((b) => {
                const hPct =
                  b.count > 0 ? Math.max(18, Math.round((b.count / myHistogram.maxCount) * 100)) : 6;
                return (
                  <div
                    key={b.stars}
                    className="flex-1 h-full flex items-end"
                    title={`${b.stars}★: ${b.count}`}
                  >
                    <div
                      className={`w-full rounded-t ${
                        b.count > 0 ? "bg-emerald-500" : "bg-slate-200"
                      }`}
                      style={{ height: `${hPct}%` }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 font-semibold">
              <span>½★</span>
              <span>★★★★★</span>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 text-slate-600 font-semibold">
              <MapIcon className="w-4 h-4 text-orange-600" />
              {uniqueStates.length} / 50 States
            </span>
            <span className="font-bold text-slate-800">{uniqueStates.join(", ")}</span>
          </div>
        </div>
      </section>

      {/* Personal Best Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {DISTANCES_FOR_PR.map((d) => {
          const pr = prsByDistance.get(d.cat);
          return (
            <div
              key={d.cat}
              className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2 shadow-xs"
            >
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
                <span>{d.label}</span>
                <Trophy className={`w-4 h-4 ${pr ? "text-amber-500" : "text-slate-300"}`} />
              </div>
              {pr ? (
                <>
                  <div className="text-3xl font-black font-mono text-slate-950">
                    {formatDurationSec(pr.finishTimeSec)}
                  </div>
                  <div className="text-xs font-semibold text-emerald-700">
                    {formatPacePerMile(pr.finishTimeSec, d.miles)} avg pace
                  </div>
                  <div className="text-xs text-slate-500 truncate pt-1 border-t border-slate-100">
                    {pr.raceName} ({pr.editionYear})
                  </div>
                </>
              ) : (
                <div className="text-sm text-slate-400 py-3">No race logged yet</div>
              )}
            </div>
          );
        })}
      </section>

      {/* Bucket List ("Want to Run" Watchlist) */}
      <section className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bookmark className="w-5 h-5 text-sky-600 fill-sky-600" />
            <h2 className="text-lg font-extrabold text-slate-950">
              Bucket List — Want to Run ({bucketListRaces.length})
            </h2>
          </div>
          <Link href="/" className="text-xs font-bold text-orange-600 hover:underline">
            + Discover more races
          </Link>
        </div>

        {bucketListRaces.length === 0 ? (
          <p className="text-sm text-slate-500">
            Bookmark any race from the Finder or Community Lists to build your race bucket list.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {bucketListRaces.map((race) => (
              <div
                key={race.slug}
                className="rounded-2xl bg-slate-50 border border-slate-200 p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <Link
                    href={`/races/${race.slug}`}
                    className="font-extrabold text-slate-950 hover:text-orange-600 text-sm"
                  >
                    {race.name}
                  </Link>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {race.city}, {race.state} · PR Score {race.prScore} · {race.weather.avgStartTempF}°F start
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleRan(race.slug)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Mark Ran
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleBucketList(race.slug)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Race Diary Table */}
      <section className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="font-extrabold text-slate-950">Race Diary ({diaryLogs.length})</h2>
          <span className="text-xs text-slate-500">Chronological log with half-star ratings & PRs</span>
        </div>

        <div className="divide-y divide-slate-100">
          {diaryLogs.map((entry) => {
            const distMeta = DISTANCES_FOR_PR.find((d) => d.cat === entry.distanceCategory);
            const isAllTimePr = prsByDistance.get(entry.distanceCategory)?.id === entry.id;

            return (
              <div
                key={entry.id}
                className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-slate-900 text-white">
                      {entry.editionYear}
                    </span>
                    {entry.seriesSlug ? (
                      <Link
                        href={`/races/${entry.seriesSlug}`}
                        className="font-bold text-slate-950 hover:text-orange-600"
                      >
                        {entry.raceName}
                      </Link>
                    ) : (
                      <span className="font-bold text-slate-950">{entry.raceName}</span>
                    )}
                    <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold">
                      {entry.state} · {formatDistanceLabel(entry.distanceCategory)}
                    </span>
                    {isAllTimePr && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <Award className="w-3 h-3" /> ALL-TIME PR
                      </span>
                    )}
                    {entry.isRerun && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                        <Repeat2 className="w-3 h-3" /> Re-run
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {entry.starRating && <HalfStarDisplay value={entry.starRating} size="xs" />}
                    {entry.likedRace && (
                      <Heart className="w-3.5 h-3.5 text-orange-500 fill-orange-500" />
                    )}
                    {entry.notes && <span className="text-xs text-slate-500">{entry.notes}</span>}
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right">
                    <div className="font-mono font-black text-slate-950">
                      {formatDurationSec(entry.finishTimeSec)}
                    </div>
                    {distMeta && (
                      <div className="text-[11px] text-slate-500">
                        {formatPacePerMile(entry.finishTimeSec, distMeta.miles)}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteDiaryLog(entry.id)}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    aria-label="Delete diary entry"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Your Custom Lists */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-orange-600" />
            <h2 className="text-lg font-extrabold text-slate-950">
              Your Curated Lists ({customLists.length})
            </h2>
          </div>
          <Link href="/lists" className="text-xs font-bold text-orange-600 hover:underline">
            Browse & create lists →
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {customLists.map((list) => (
            <ListCard key={list.id} list={list} racesBySlug={racesBySlug} />
          ))}
        </div>
      </section>
    </div>
  );
}
