import type { HeatRisk } from "@/lib/types";

export function PrScoreBadge({
  score,
  size = "md",
}: {
  score: number;
  size?: "sm" | "md" | "lg";
}) {
  const tier =
    score >= 90
      ? {
          bg: "bg-emerald-50 border-emerald-200 text-emerald-800",
          dot: "bg-emerald-500",
          label: "Elite PR",
        }
      : score >= 80
      ? {
          bg: "bg-teal-50 border-teal-200 text-teal-800",
          dot: "bg-teal-500",
          label: "Fast",
        }
      : score >= 68
      ? {
          bg: "bg-amber-50 border-amber-200 text-amber-800",
          dot: "bg-amber-500",
          label: "Honest",
        }
      : {
          bg: "bg-rose-50 border-rose-200 text-rose-800",
          dot: "bg-rose-500",
          label: "Tough",
        };

  if (size === "lg") {
    return (
      <div className={`inline-flex items-center gap-3 px-4 py-2.5 rounded-2xl border ${tier.bg}`}>
        <div className="text-3xl font-black tracking-tight leading-none">{score}</div>
        <div className="leading-tight">
          <div className="text-[11px] uppercase tracking-wider font-bold opacity-80">
            PR Score
          </div>
          <div className="text-xs font-semibold flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${tier.dot}`} />
            {tier.label}
          </div>
        </div>
      </div>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-bold ${tier.bg} ${
        size === "sm" ? "px-2 py-0.5 text-xs" : "px-2.5 py-1 text-xs"
      }`}
      title="CourseCheck PR-Friendliness Score (0-100) based on elevation, weather, and USATF certification"
    >
      <span className={`w-1.5 h-1.5 rounded-full ${tier.dot}`} />
      PR {score}
    </span>
  );
}

export function HeatRiskPill({ risk, tempF }: { risk: HeatRisk; tempF: number }) {
  const styles: Record<HeatRisk, string> = {
    ideal: "bg-sky-50 text-sky-800 border-sky-200",
    cool: "bg-indigo-50 text-indigo-800 border-indigo-200",
    moderate: "bg-amber-50 text-amber-800 border-amber-200",
    warm: "bg-orange-50 text-orange-800 border-orange-200",
    hot: "bg-rose-50 text-rose-800 border-rose-200",
  };

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-semibold ${styles[risk]}`}
    >
      {tempF}°F start · {risk}
    </span>
  );
}
