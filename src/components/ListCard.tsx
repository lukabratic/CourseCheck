"use client";

import Link from "next/link";
import { CheckCircle2, Heart, ListOrdered } from "lucide-react";
import type { RaceList, RaceScoutingReport } from "@/lib/types";
import { useRunnerStore } from "@/components/RunnerStoreProvider";

const REGION_GRADIENT: Record<RaceScoutingReport["region"], string> = {
  Midwest: "from-slate-900 via-slate-800 to-emerald-950",
  West: "from-orange-950 via-slate-900 to-amber-950",
  Northeast: "from-indigo-950 via-slate-900 to-slate-800",
  South: "from-rose-950 via-slate-900 to-orange-950",
};

/**
 * Mini Letterboxd-style "race poster" tile used in List collages and Four Favorites shelves.
 */
export function RacePosterTile({
  race,
  rank,
  compact = false,
}: {
  race: RaceScoutingReport;
  rank?: number;
  compact?: boolean;
}) {
  const { getRaceState } = useRunnerStore();
  const state = getRaceState(race.slug);

  return (
    <div
      className={`relative rounded-xl overflow-hidden bg-gradient-to-br ${
        REGION_GRADIENT[race.region]
      } text-white border border-white/15 flex flex-col justify-between shadow-sm ${
        compact ? "p-2.5 h-28" : "p-3.5 h-44"
      }`}
    >
      <div className="flex items-start justify-between gap-1">
        {typeof rank === "number" ? (
          <span className="px-1.5 py-0.5 rounded bg-orange-600 text-[10px] font-black">
            #{rank}
          </span>
        ) : (
          <span className="text-[10px] font-black tracking-widest uppercase text-white/60">
            {race.state}
          </span>
        )}
        <span className="px-1.5 py-0.5 rounded bg-black/40 text-[10px] font-extrabold text-emerald-300">
          PR {race.prScore}
        </span>
      </div>

      <div className="space-y-0.5">
        <div
          className={`font-extrabold leading-tight line-clamp-2 ${
            compact ? "text-[11px]" : "text-sm"
          }`}
        >
          {race.name.replace(/^(Bank of America|CNO Financial|Ascension Seton|Medtronic|AACR|Chevron|RBC)\s+/i, "")}
        </div>
        <div className="text-[10px] text-white/70 truncate">
          {race.city} · +{race.course.totalGainFt}ft
        </div>
      </div>

      {(state.hasRun || state.isLiked) && (
        <div className="flex items-center gap-1 pt-1">
          {state.hasRun && <CheckCircle2 className="w-3 h-3 text-emerald-400" />}
          {state.isLiked && <Heart className="w-3 h-3 text-orange-400 fill-orange-400" />}
          {state.starRating && (
            <span className="text-[10px] font-bold text-emerald-300">
              {state.starRating.toFixed(1)}★
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export function ListCard({
  list,
  racesBySlug,
}: {
  list: RaceList;
  racesBySlug: Record<string, RaceScoutingReport>;
}) {
  const { getRaceState, likedListIds, toggleLikeList } = useRunnerStore();

  const resolvedRaces = list.items
    .map((item) => racesBySlug[item.raceSlug])
    .filter((r): r is RaceScoutingReport => Boolean(r));

  const runCount = resolvedRaces.filter((r) => getRaceState(r.slug).hasRun).length;
  const pctDone =
    resolvedRaces.length > 0 ? Math.round((runCount / resolvedRaces.length) * 100) : 0;

  const isLiked = likedListIds.includes(list.id);
  const displayedLikes = list.likesCount + (isLiked && !list.isCustom ? 1 : 0);

  return (
    <article className="bg-white rounded-3xl border border-slate-200 p-5 flex flex-col justify-between gap-4 hover:border-slate-300 hover:shadow-md transition-all">
      <div className="space-y-3.5">
        {/* Letterboxd 4-Poster Collage Strip */}
        <Link href={`/lists/${list.slug}`} className="block group">
          <div className="grid grid-cols-4 gap-1.5 rounded-2xl bg-slate-950 p-1.5 group-hover:ring-2 group-hover:ring-orange-500/40 transition-all">
            {resolvedRaces.slice(0, 4).map((race, idx) => (
              <RacePosterTile
                key={race.slug}
                race={race}
                rank={list.isRanked ? idx + 1 : undefined}
                compact
              />
            ))}
            {Array.from({ length: Math.max(0, 4 - resolvedRaces.length) }).map((_, i) => (
              <div
                key={`empty-${i}`}
                className="h-28 rounded-xl bg-slate-900 border border-dashed border-slate-700"
              />
            ))}
          </div>
        </Link>

        {/* Title & Meta */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {list.isRanked && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-50 text-orange-700 border border-orange-200 text-[10px] font-bold uppercase tracking-wider">
                <ListOrdered className="w-3 h-3" /> Ranked
              </span>
            )}
            {list.isCustom && (
              <span className="px-2 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-bold uppercase tracking-wider">
                Your List
              </span>
            )}
            <span className="text-xs text-slate-500 font-medium">
              {resolvedRaces.length} {resolvedRaces.length === 1 ? "race" : "races"}
            </span>
          </div>

          <Link
            href={`/lists/${list.slug}`}
            className="block text-lg font-extrabold text-slate-950 hover:text-orange-600 transition-colors leading-snug"
          >
            {list.title}
          </Link>

          <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">{list.description}</p>
        </div>
      </div>

      {/* Footer: Progress + Curator + Like */}
      <div className="space-y-3 pt-3 border-t border-slate-100">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] font-semibold">
            <span className="text-slate-600">
              You've run <strong className="text-slate-900">{runCount}</strong> of{" "}
              {resolvedRaces.length}
            </span>
            <span className="text-emerald-700 font-bold">{pctDone}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${pctDone}%` }}
            />
          </div>
        </div>

        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-500">
            by <strong className="text-slate-800">{list.curatorName}</strong>{" "}
            {!list.isCustom ? (
              <Link
                href={`/runners/${list.curatorHandle.replace(/^@/, "")}`}
                className="text-orange-600 hover:underline font-medium"
              >
                {list.curatorHandle}
              </Link>
            ) : (
              <span className="text-slate-400">{list.curatorHandle}</span>
            )}
          </span>

          <button
            type="button"
            onClick={() => toggleLikeList(list.id)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold transition-colors cursor-pointer ${
              isLiked
                ? "bg-orange-50 text-orange-700"
                : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            }`}
          >
            <Heart className={`w-3.5 h-3.5 ${isLiked ? "fill-orange-500 text-orange-500" : ""}`} />
            {displayedLikes}
          </button>
        </div>
      </div>
    </article>
  );
}
