"use client";

import Link from "next/link";
import { Award, Bookmark, Heart, Layers, MapPin, Repeat2, Sparkles, Trophy } from "lucide-react";
import type { PublicRunnerProfile, RaceList, RaceScoutingReport } from "@/lib/types";
import { formatDistanceLabel, formatDurationSec } from "@/lib/types";
import { HalfStarDisplay } from "@/components/HalfStarRating";
import { ListCard, RacePosterTile } from "@/components/ListCard";

export function PublicRunnerClient({
  profile,
  races,
  curatedLists,
}: {
  profile: PublicRunnerProfile;
  races: RaceScoutingReport[];
  curatedLists: RaceList[];
}) {
  const racesBySlug: Record<string, RaceScoutingReport> = {};
  for (const r of races) racesBySlug[r.slug] = r;

  const favorites = profile.fourFavorites
    .map((s) => racesBySlug[s])
    .filter((r): r is RaceScoutingReport => Boolean(r));
  const bucketList = profile.bucketListSlugs
    .map((s) => racesBySlug[s])
    .filter((r): r is RaceScoutingReport => Boolean(r));

  const bestMarathon = profile.diaryLogs
    .filter((l) => l.distanceCategory === "marathon")
    .sort((a, b) => a.finishTimeSec - b.finishTimeSec)[0];
  const bestHalf = profile.diaryLogs
    .filter((l) => l.distanceCategory === "half_marathon")
    .sort((a, b) => a.finishTimeSec - b.finishTimeSec)[0];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Profile Header */}
      <section className="bg-slate-950 text-white rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="flex items-start gap-4">
          <div className="w-16 h-16 rounded-2xl bg-orange-600 text-white text-2xl font-black flex items-center justify-center shrink-0">
            {profile.name.slice(0, 1).toUpperCase()}
          </div>
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-black">{profile.name}</h1>
              <span className="text-sm font-mono text-orange-300">@{profile.handle}</span>
              {profile.stravaConnected && (
                <span className="px-2 py-0.5 rounded-full bg-orange-500/20 border border-orange-500/40 text-[11px] font-bold text-orange-300">
                  Strava Verified
                </span>
              )}
            </div>
            <div className="text-xs text-slate-400 inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" /> {profile.location}
            </div>
            <p className="text-sm text-slate-300 max-w-xl leading-relaxed">{profile.bio}</p>
          </div>
        </div>

        <div className="flex items-center gap-5 text-center shrink-0">
          <div>
            <div className="text-2xl font-black">{profile.racesRunSlugs.length}</div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Races</div>
          </div>
          <div>
            <div className="text-2xl font-black">{curatedLists.length}</div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Lists</div>
          </div>
          <div>
            <div className="text-2xl font-black">{bucketList.length}</div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Bucket List</div>
          </div>
        </div>
      </section>

      {/* Four Favorites */}
      <section className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-amber-500" /> {profile.name}'s Four Favorite Courses
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {favorites.map((race) => (
            <Link
              key={race.slug}
              href={`/races/${race.slug}`}
              className="block hover:scale-[1.02] transition-transform"
            >
              <RacePosterTile race={race} />
            </Link>
          ))}
        </div>
      </section>

      {/* PRs + Bucket List */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-500" /> Official PR Highlights
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-slate-50 p-4">
              <div className="text-xs font-bold text-slate-500">Marathon PR</div>
              <div className="text-2xl font-black font-mono text-slate-950 mt-1">
                {bestMarathon ? formatDurationSec(bestMarathon.finishTimeSec) : "—"}
              </div>
              {bestMarathon && (
                <div className="text-[11px] text-slate-500 truncate mt-0.5">{bestMarathon.raceName}</div>
              )}
            </div>
            <div className="rounded-2xl bg-slate-50 p-4">
              <div className="text-xs font-bold text-slate-500">Half Marathon PR</div>
              <div className="text-2xl font-black font-mono text-slate-950 mt-1">
                {bestHalf ? formatDurationSec(bestHalf.finishTimeSec) : "—"}
              </div>
              {bestHalf && (
                <div className="text-[11px] text-slate-500 truncate mt-0.5">{bestHalf.raceName}</div>
              )}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-3">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-2">
            <Bookmark className="w-4 h-4 text-sky-600" /> Bucket List ({bucketList.length})
          </h2>
          <div className="flex flex-wrap gap-2">
            {bucketList.map((race) => (
              <Link
                key={race.slug}
                href={`/races/${race.slug}`}
                className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-orange-300 text-xs font-bold text-slate-800"
              >
                {race.name} ({race.state})
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Race Diary */}
      <section className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="font-extrabold text-slate-950">Recent Race Diary</h2>
        </div>
        <div className="divide-y divide-slate-100">
          {profile.diaryLogs.map((log) => (
            <div key={log.id} className="px-6 py-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-slate-900 text-white">
                    {log.editionYear}
                  </span>
                  {log.seriesSlug ? (
                    <Link
                      href={`/races/${log.seriesSlug}`}
                      className="font-bold text-slate-950 hover:text-orange-600"
                    >
                      {log.raceName}
                    </Link>
                  ) : (
                    <span className="font-bold text-slate-950">{log.raceName}</span>
                  )}
                  <span className="text-xs text-slate-500">
                    {formatDistanceLabel(log.distanceCategory)}
                  </span>
                  {log.isPr && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                      <Award className="w-3 h-3" /> PR
                    </span>
                  )}
                  {log.isRerun && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                      <Repeat2 className="w-3 h-3" /> Re-run
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {log.starRating && <HalfStarDisplay value={log.starRating} size="xs" />}
                  {log.likedRace && <Heart className="w-3.5 h-3.5 text-orange-500 fill-orange-500" />}
                  {log.notes && <span className="text-xs text-slate-500">{log.notes}</span>}
                </div>
              </div>
              <div className="font-mono font-black text-slate-950">
                {formatDurationSec(log.finishTimeSec)}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Curated Lists */}
      {curatedLists.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-lg font-extrabold text-slate-950 flex items-center gap-2">
            <Layers className="w-5 h-5 text-orange-600" /> Lists Curated by @{profile.handle}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {curatedLists.map((list) => (
              <ListCard key={list.id} list={list} racesBySlug={racesBySlug} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
