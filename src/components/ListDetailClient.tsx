"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  ChevronRight,
  CloudSun,
  Heart,
  ListOrdered,
  MapPin,
  Mountain,
  Plus,
  Trash2,
} from "lucide-react";
import type { RaceScoutingReport } from "@/lib/types";
import { useRunnerStore } from "@/components/RunnerStoreProvider";
import { HalfStarDisplay } from "@/components/HalfStarRating";
import { PrScoreBadge } from "@/components/PrScoreBadge";

export function ListDetailClient({
  slug,
  races,
}: {
  slug: string;
  races: RaceScoutingReport[];
}) {
  const router = useRouter();
  const {
    allLists,
    getRaceState,
    likedListIds,
    toggleLikeList,
    toggleRan,
    toggleLiked,
    toggleBucketList,
    toggleRaceInCustomList,
    deleteCustomList,
  } = useRunnerStore();

  const [addRaceSlug, setAddRaceSlug] = useState("");
  const [addNote, setAddNote] = useState("");

  const list = allLists.find((l) => l.slug === slug);

  const racesBySlug = useMemo(() => {
    const rec: Record<string, RaceScoutingReport> = {};
    for (const r of races) rec[r.slug] = r;
    return rec;
  }, [races]);

  if (!list) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-black text-slate-900">List not found</h1>
        <p className="text-sm text-slate-500">
          This custom list may have been removed from your local browser storage.
        </p>
        <Link
          href="/lists"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-bold"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Community Lists
        </Link>
      </div>
    );
  }

  const entries = list.items
    .map((item) => ({
      item,
      race: racesBySlug[item.raceSlug],
    }))
    .filter((e): e is { item: (typeof list.items)[number]; race: RaceScoutingReport } =>
      Boolean(e.race)
    );

  const runCount = entries.filter((e) => getRaceState(e.race.slug).hasRun).length;
  const pctDone = entries.length ? Math.round((runCount / entries.length) * 100) : 0;
  const isLiked = likedListIds.includes(list.id);
  const displayedLikes = list.likesCount + (isLiked && !list.isCustom ? 1 : 0);

  const availableToAdd = races.filter(
    (r) => !list.items.some((item) => item.raceSlug === r.slug)
  );

  function handleAddRace(e: React.FormEvent) {
    e.preventDefault();
    if (!addRaceSlug || !list) return;
    toggleRaceInCustomList(list.id, addRaceSlug, addNote.trim() || undefined);
    setAddRaceSlug("");
    setAddNote("");
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Link
          href="/lists"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-orange-600"
        >
          <ArrowLeft className="w-4 h-4" /> All Community Lists
        </Link>

        {list.isCustom && (
          <button
            type="button"
            onClick={() => {
              deleteCustomList(list.id);
              router.push("/lists");
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold hover:bg-rose-100 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete List
          </button>
        )}
      </div>

      {/* List Header + Letterboxd Completion Progress */}
      <section className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-8 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {list.isRanked && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-50 text-orange-700 border border-orange-200 text-xs font-bold">
                <ListOrdered className="w-3.5 h-3.5" /> Ranked List
              </span>
            )}
            {list.tags.map((tag) => (
              <span
                key={tag}
                className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold"
              >
                {tag}
              </span>
            ))}
          </div>

          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-slate-950">
            {list.title}
          </h1>

          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">{list.description}</p>

          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-500">
            <span>
              Curated by <strong className="text-slate-900">{list.curatorName}</strong>{" "}
              {!list.isCustom ? (
                <Link
                  href={`/runners/${list.curatorHandle.replace(/^@/, "")}`}
                  className="text-orange-600 hover:underline font-semibold"
                >
                  {list.curatorHandle}
                </Link>
              ) : (
                <span>{list.curatorHandle}</span>
              )}
            </span>
            <button
              type="button"
              onClick={() => toggleLikeList(list.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-bold transition-colors cursor-pointer border ${
                isLiked
                  ? "bg-orange-50 text-orange-700 border-orange-200"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${isLiked ? "fill-orange-500 text-orange-500" : ""}`} />
              {displayedLikes} likes
            </button>
          </div>
        </div>

        {/* Letterboxd Progress Box */}
        <div className="lg:col-span-4 rounded-2xl bg-slate-950 text-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Your List Progress
            </span>
            <span className="text-2xl font-black text-emerald-400">{pctDone}%</span>
          </div>
          <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${pctDone}%` }}
            />
          </div>
          <p className="text-xs text-slate-300">
            You've completed <strong>{runCount}</strong> of <strong>{entries.length}</strong>{" "}
            races on this list. Click the checkmark on any course below to update your passport.
          </p>
        </div>
      </section>

      {/* Add Race Bar (Custom Lists Only) */}
      {list.isCustom && availableToAdd.length > 0 && (
        <form
          onSubmit={handleAddRace}
          className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center"
        >
          <select
            value={addRaceSlug}
            onChange={(e) => setAddRaceSlug(e.target.value)}
            className="sm:w-64 px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
          >
            <option value="">Add a race to this list...</option>
            {availableToAdd.map((r) => (
              <option key={r.slug} value={r.slug}>
                {r.name} ({r.state})
              </option>
            ))}
          </select>
          <input
            value={addNote}
            onChange={(e) => setAddNote(e.target.value)}
            placeholder="Optional curator note (e.g. 'Backup BQ option')"
            className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
          <button
            type="submit"
            disabled={!addRaceSlug}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 disabled:opacity-40 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add Race
          </button>
        </form>
      )}

      {/* Race Entries */}
      <section className="space-y-3">
        {entries.map(({ item, race }, idx) => {
          const state = getRaceState(race.slug);

          return (
            <article
              key={race.slug}
              className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-slate-300 transition-colors"
            >
              <div className="flex items-start gap-4 min-w-0 flex-1">
                {list.isRanked && (
                  <div className="w-10 h-10 rounded-xl bg-slate-950 text-white font-black text-base flex items-center justify-center shrink-0">
                    {idx + 1}
                  </div>
                )}

                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/races/${race.slug}`}
                      className="text-lg font-extrabold text-slate-950 hover:text-orange-600 transition-colors"
                    >
                      {race.name}
                    </Link>
                    <PrScoreBadge score={race.prScore} size="sm" />
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-400" />
                      {race.city}, {race.state}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Mountain className="w-3.5 h-3.5 text-orange-600" />+{race.course.totalGainFt} ft
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <CloudSun className="w-3.5 h-3.5 text-sky-600" />
                      {race.weather.avgStartTempF}°F start
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <HalfStarDisplay value={race.overallRating} size="xs" />
                      <strong className="text-slate-800">{race.overallRating.toFixed(1)}</strong>
                    </span>
                  </div>

                  {item.curatorNote && (
                    <p className="text-xs text-slate-700 bg-slate-50 border-l-2 border-orange-500 pl-3 py-1.5 rounded-r-lg">
                      “{item.curatorNote}”
                    </p>
                  )}
                </div>
              </div>

              {/* Inline Letterboxd Quick Toggles */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleRan(race.slug)}
                  title={state.hasRun ? "Marked as Ran" : "Mark as Ran"}
                  className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                    state.hasRun
                      ? "bg-emerald-50 border-emerald-300 text-emerald-700"
                      : "bg-white border-slate-200 text-slate-400 hover:text-emerald-600"
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => toggleLiked(race.slug)}
                  title={state.isLiked ? "Liked" : "Like race"}
                  className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                    state.isLiked
                      ? "bg-orange-50 border-orange-300 text-orange-600"
                      : "bg-white border-slate-200 text-slate-400 hover:text-orange-500"
                  }`}
                >
                  <Heart className={`w-4 h-4 ${state.isLiked ? "fill-orange-500" : ""}`} />
                </button>

                <button
                  type="button"
                  onClick={() => toggleBucketList(race.slug)}
                  title={state.isBucketList ? "On Bucket List" : "Add to Bucket List"}
                  className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                    state.isBucketList
                      ? "bg-sky-50 border-sky-300 text-sky-700"
                      : "bg-white border-slate-200 text-slate-400 hover:text-sky-600"
                  }`}
                >
                  <Bookmark className={`w-4 h-4 ${state.isBucketList ? "fill-sky-500" : ""}`} />
                </button>

                {list.isCustom && (
                  <button
                    type="button"
                    onClick={() => toggleRaceInCustomList(list.id, race.slug)}
                    title="Remove from list"
                    className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}

                <Link
                  href={`/races/${race.slug}`}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-950 text-white text-xs font-bold hover:bg-orange-600 transition-colors"
                >
                  Scout <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
