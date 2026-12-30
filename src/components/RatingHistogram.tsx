"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Heart } from "lucide-react";
import type { RatingHistogramBucket } from "@/lib/types";
import { HalfStarDisplay } from "@/components/HalfStarRating";

interface RatingHistogramProps {
  histogram: RatingHistogramBucket[];
  totalLogsCount: number;
  totalLikesCount: number;
  myRating?: number | null;
  myLiked?: boolean;
  myRan?: boolean;
}

/**
 * Signature Letterboxd-style 10-bucket half-star rating distribution chart (0.5★ to 5.0★).
 */
export function RatingHistogram({
  histogram,
  totalLogsCount,
  totalLikesCount,
  myRating = null,
  myLiked = false,
  myRan = false,
}: RatingHistogramProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const { buckets, maxCount, totalRatings, average } = useMemo(() => {
    const adjusted = histogram.map((b) => ({
      ...b,
      count: b.count + (myRating === b.stars ? 1 : 0),
    }));
    const sum = adjusted.reduce((acc, b) => acc + b.count, 0);
    const weighted = adjusted.reduce((acc, b) => acc + b.stars * b.count, 0);
    const maxVal = Math.max(1, ...adjusted.map((b) => b.count));
    return {
      buckets: adjusted,
      maxCount: maxVal,
      totalRatings: sum,
      average: sum > 0 ? weighted / sum : 0,
    };
  }, [histogram, myRating]);

  const hovered = hoverIdx !== null ? buckets[hoverIdx] : null;
  const displayedLogs = totalLogsCount + (myRan ? 1 : 0);
  const displayedLikes = totalLikesCount + (myLiked ? 1 : 0);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
          Ratings Distribution
        </span>
        <span className="text-xs font-semibold text-slate-500">
          {totalRatings.toLocaleString()} ratings
        </span>
      </div>

      <div className="flex items-end gap-4 pt-1">
        {/* 10 vertical bars (0.5 to 5.0) */}
        <div className="flex-1 flex items-end gap-1 h-20" onMouseLeave={() => setHoverIdx(null)}>
          {buckets.map((bucket, idx) => {
            const pctHeight = Math.max(7, Math.round((bucket.count / maxCount) * 100));
            const isMine = myRating === bucket.stars;
            const isHovered = hoverIdx === idx;
            return (
              <button
                key={bucket.stars}
                type="button"
                onMouseEnter={() => setHoverIdx(idx)}
                className="flex-1 h-full flex items-end group cursor-pointer focus:outline-none"
                aria-label={`${bucket.stars} stars: ${bucket.count} ratings`}
              >
                <span
                  className={`w-full rounded-t-[3px] transition-all ${
                    isMine
                      ? "bg-orange-500"
                      : isHovered
                      ? "bg-emerald-500"
                      : "bg-slate-300 group-hover:bg-emerald-400"
                  }`}
                  style={{ height: `${pctHeight}%` }}
                />
              </button>
            );
          })}
        </div>

        {/* Big Average Callout */}
        <div className="text-right shrink-0 space-y-0.5">
          <div className="text-3xl font-black tracking-tight text-slate-950 leading-none">
            {totalRatings > 0 ? average.toFixed(1) : "—"}
          </div>
          <HalfStarDisplay value={totalRatings > 0 ? average : 0} size="xs" color="emerald" />
        </div>
      </div>

      {/* Axis labels / dynamic hover readout */}
      <div className="flex items-center justify-between text-[11px] text-slate-500 min-h-[18px]">
        {hovered ? (
          <span className="font-semibold text-slate-800">
            {hovered.stars.toFixed(1)}★ · {hovered.count.toLocaleString()} runners (
            {Math.round((hovered.count / Math.max(totalRatings, 1)) * 100)}%)
            {myRating === hovered.stars && (
              <span className="ml-1.5 text-orange-600 font-bold">· Your rating</span>
            )}
          </span>
        ) : (
          <>
            <span>½★</span>
            <span>★★★★★</span>
          </>
        )}
      </div>

      {/* Letterboxd-style social proof footer (Logged / Liked) */}
      <div className="flex items-center justify-between pt-2.5 border-t border-slate-100 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          {displayedLogs.toLocaleString()} ran
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <Heart className="w-3.5 h-3.5 text-orange-500 fill-orange-500" />
          {displayedLikes.toLocaleString()} likes
        </span>
      </div>
    </div>
  );
}
