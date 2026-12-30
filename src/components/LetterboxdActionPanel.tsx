"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Bookmark,
  Check,
  CheckCircle2,
  Heart,
  ListPlus,
  Plus,
  Sparkles,
} from "lucide-react";
import { useRunnerStore } from "@/components/RunnerStoreProvider";
import { HalfStarPicker } from "@/components/HalfStarRating";

interface LetterboxdActionPanelProps {
  raceSlug: string;
  raceName: string;
  onOpenReviewForm?: () => void;
}

/**
 * Signature Letterboxd Action Panel:
 * Ran / Like / Bucket List toggles + Half-Star Rating + Pin to 4 Favorites + Add to List.
 */
export function LetterboxdActionPanel({
  raceSlug,
  raceName,
  onOpenReviewForm,
}: LetterboxdActionPanelProps) {
  const {
    getRaceState,
    fourFavorites,
    customLists,
    toggleRan,
    toggleLiked,
    toggleBucketList,
    setStarRating,
    toggleFavorite,
    toggleRaceInCustomList,
    createCustomList,
  } = useRunnerStore();

  const [showListMenu, setShowListMenu] = useState(false);
  const [quickListTitle, setQuickListTitle] = useState("");

  const state = getRaceState(raceSlug);
  const isFavorite = fourFavorites.includes(raceSlug);

  function handleQuickCreateList(e: React.FormEvent) {
    e.preventDefault();
    if (!quickListTitle.trim()) return;
    createCustomList({
      title: quickListTitle.trim(),
      description: `Curated list starting with ${raceName}.`,
      isRanked: false,
      tags: ["Personal"],
      raceSlugs: [raceSlug],
    });
    setQuickListTitle("");
  }

  return (
    <div className="bg-slate-950 text-white rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm">
      {/* 3-Button Letterboxd Primary Row */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => toggleRan(raceSlug)}
          className={`flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
            state.hasRun
              ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/50"
              : "bg-white/5 text-slate-300 border-white/10 hover:bg-white/10"
          }`}
        >
          <CheckCircle2 className={`w-5 h-5 ${state.hasRun ? "text-emerald-400" : "text-slate-400"}`} />
          <span>{state.hasRun ? "Ran" : "Mark Ran"}</span>
        </button>

        <button
          type="button"
          onClick={() => toggleLiked(raceSlug)}
          className={`flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
            state.isLiked
              ? "bg-orange-500/20 text-orange-300 border-orange-500/50"
              : "bg-white/5 text-slate-300 border-white/10 hover:bg-white/10"
          }`}
        >
          <Heart
            className={`w-5 h-5 ${
              state.isLiked ? "text-orange-500 fill-orange-500" : "text-slate-400"
            }`}
          />
          <span>{state.isLiked ? "Liked" : "Like"}</span>
        </button>

        <button
          type="button"
          onClick={() => toggleBucketList(raceSlug)}
          className={`flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
            state.isBucketList
              ? "bg-sky-500/20 text-sky-300 border-sky-500/50"
              : "bg-white/5 text-slate-300 border-white/10 hover:bg-white/10"
          }`}
        >
          <Bookmark
            className={`w-5 h-5 ${
              state.isBucketList ? "text-sky-400 fill-sky-400" : "text-slate-400"
            }`}
          />
          <span>{state.isBucketList ? "Bucket List" : "Want to Run"}</span>
        </button>
      </div>

      {/* Half-Star Rating Strip */}
      <div className="rounded-xl bg-white/5 border border-white/10 px-3.5 py-2.5 flex flex-col items-center gap-1.5">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          {state.starRating ? "Your Rating" : "Rate This Course"}
        </span>
        <HalfStarPicker
          value={state.starRating}
          onChange={(stars) => setStarRating(raceSlug, stars)}
          size="md"
        />
      </div>

      {/* Secondary Letterboxd Actions */}
      <div className="space-y-2 text-xs">
        {onOpenReviewForm && (
          <button
            type="button"
            onClick={onOpenReviewForm}
            className="w-full py-2.5 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold transition-colors cursor-pointer"
          >
            Log & Review This Race
          </button>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setShowListMenu((v) => !v)}
            className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 font-semibold text-slate-200 cursor-pointer"
          >
            <ListPlus className="w-3.5 h-3.5 text-orange-400" /> Add to List
          </button>

          <button
            type="button"
            onClick={() => toggleFavorite(raceSlug)}
            className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl font-semibold cursor-pointer border ${
              isFavorite
                ? "bg-amber-500/20 text-amber-300 border-amber-400/40"
                : "bg-white/10 hover:bg-white/15 text-slate-200 border-transparent"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            {isFavorite ? "In Top 4" : "Top 4 Fav"}
          </button>
        </div>

        {/* Add-to-List Popover */}
        {showListMenu && (
          <div className="rounded-xl bg-slate-900 border border-white/15 p-3 space-y-2.5 mt-1">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-200">Your Custom Lists</span>
              <Link href="/lists" className="text-[11px] text-orange-400 hover:underline">
                Browse all →
              </Link>
            </div>

            {customLists.length === 0 ? (
              <p className="text-[11px] text-slate-400">No custom lists yet—create one below.</p>
            ) : (
              <div className="space-y-1">
                {customLists.map((list) => {
                  const included = list.items.some((i) => i.raceSlug === raceSlug);
                  return (
                    <button
                      key={list.id}
                      type="button"
                      onClick={() => toggleRaceInCustomList(list.id, raceSlug)}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                        included
                          ? "bg-emerald-500/20 text-emerald-200"
                          : "bg-white/5 hover:bg-white/10 text-slate-300"
                      }`}
                    >
                      <span className="truncate font-medium">{list.title}</span>
                      {included && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}

            <form onSubmit={handleQuickCreateList} className="flex items-center gap-1.5 pt-1 border-t border-white/10">
              <input
                value={quickListTitle}
                onChange={(e) => setQuickListTitle(e.target.value)}
                placeholder="New list title..."
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-orange-500"
              />
              <button
                type="submit"
                className="p-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white cursor-pointer"
                aria-label="Create list and add race"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
