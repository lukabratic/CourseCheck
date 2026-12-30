"use client";

import { useState } from "react";
import Link from "next/link";
import { Activity, Check, Download, ExternalLink, Sparkles, Watch } from "lucide-react";
import type { StravaRaceCandidate } from "@/lib/types";
import { formatDistanceLabel, formatDurationSec, formatPacePerMile } from "@/lib/types";
import { useRunnerStore } from "@/components/RunnerStoreProvider";

export function StravaImportPanel() {
  const { addDiaryLog, diaryLogs } = useRunnerStore();
  const [candidates, setCandidates] = useState<StravaRaceCandidate[] | null>(null);
  const [mode, setMode] = useState<"live" | "demo">("demo");
  const [loading, setLoading] = useState(false);
  const [importedIds, setImportedIds] = useState<string[]>([]);

  async function handleScanStrava() {
    setLoading(true);
    try {
      const res = await fetch("/api/strava/activities");
      if (res.ok) {
        const data = (await res.json()) as {
          mode: "live" | "demo";
          activities: StravaRaceCandidate[];
        };
        setMode(data.mode);
        setCandidates(data.activities);
      }
    } finally {
      setLoading(false);
    }
  }

  function handleImport(act: StravaRaceCandidate) {
    const year = Number.parseInt(act.startDate.slice(0, 4), 10) || 2026;
    const existingBest = diaryLogs
      .filter((l) => l.distanceCategory === act.inferredCategory)
      .sort((a, b) => a.finishTimeSec - b.finishTimeSec)[0];
    const isPr = !existingBest || act.movingTimeSec < existingBest.finishTimeSec;

    addDiaryLog({
      id: `strava-${act.stravaActivityId}`,
      seriesSlug: act.matchedRaceSlug,
      raceName: act.matchedRaceName ?? act.name,
      state: act.state ?? "US",
      editionYear: year,
      distanceCategory: act.inferredCategory,
      finishTimeSec: act.movingTimeSec,
      isPr,
      starRating: 4.5,
      likedRace: true,
      notes: `Imported from Strava (${act.distanceMiles} mi · +${act.elevationGainFt} ft climb).`,
    });

    setImportedIds((prev) => [...prev, act.stravaActivityId]);
  }

  return (
    <section className="bg-white rounded-3xl border border-orange-200/80 p-6 space-y-4 shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-orange-600">
            <Activity className="w-4 h-4" /> Strava OAuth & 1-Click Race Import
          </div>
          <h2 className="text-lg font-extrabold text-slate-950">
            Auto-import finished races, PRs & Watch Tax from Strava
          </h2>
          <p className="text-xs text-slate-600 max-w-2xl">
            CourseCheck scans Strava activities tagged as races, matches them to canonical courses by
            GPS coordinates, computes Watch Tax, and imports them straight to your Diary & PR board.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="/api/strava/connect"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#FC4C02] hover:bg-[#e34402] text-white text-xs font-extrabold transition-colors"
          >
            Connect Strava <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            type="button"
            onClick={handleScanStrava}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            {loading ? "Scanning..." : "Scan Race Activities"}
          </button>
        </div>
      </div>

      {candidates && (
        <div className="space-y-3 pt-2 border-t border-slate-100">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-700 inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-orange-600" />
              Found {candidates.length} Strava race activities ({mode === "live" ? "Live Strava API" : "Interactive Demo Sync"})
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {candidates.map((act) => {
              const alreadyImported =
                importedIds.includes(act.stravaActivityId) ||
                diaryLogs.some((l) => l.id === `strava-${act.stravaActivityId}`);

              return (
                <div
                  key={act.stravaActivityId}
                  className="rounded-2xl bg-slate-50 border border-slate-200 p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono font-bold text-slate-500">{act.startDate}</span>
                      <span className="px-2 py-0.5 rounded-full bg-orange-50 text-orange-700 font-bold">
                        {formatDistanceLabel(act.inferredCategory)}
                      </span>
                    </div>

                    <div className="font-extrabold text-slate-950 text-sm leading-snug">
                      {act.name}
                    </div>

                    {act.matchedRaceSlug && (
                      <Link
                        href={`/races/${act.matchedRaceSlug}`}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline"
                      >
                        <Check className="w-3 h-3" /> Matched: {act.matchedRaceName}
                      </Link>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 pt-1">
                      <span className="font-mono font-black text-slate-950">
                        {formatDurationSec(act.movingTimeSec)}
                      </span>
                      <span>{formatPacePerMile(act.movingTimeSec, act.distanceMiles)}</span>
                      <span className="inline-flex items-center gap-1">
                        <Watch className="w-3 h-3 text-orange-600" />
                        {act.distanceMiles} mi
                        {typeof act.watchTaxMiles === "number" && (
                          <span className="text-slate-400">
                            ({act.watchTaxMiles >= 0 ? `+${act.watchTaxMiles}` : act.watchTaxMiles})
                          </span>
                        )}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={alreadyImported}
                    onClick={() => handleImport(act)}
                    className={`w-full py-2 px-3 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      alreadyImported
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default"
                        : "bg-slate-950 text-white hover:bg-orange-600"
                    }`}
                  >
                    {alreadyImported ? "Imported to Diary & PRs" : "1-Click Import to Passport"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
