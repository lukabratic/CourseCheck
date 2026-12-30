"use client";

import { useMemo, useState } from "react";
import type { ElevationPoint } from "@/lib/types";

interface ElevationChartProps {
  profile: ElevationPoint[];
  totalGainFt: number;
  totalLossFt: number;
  netChangeFt: number;
  maxGradePct: number;
  onHoverPoint?: (point: ElevationPoint | null) => void;
}

export function ElevationChart({
  profile,
  totalGainFt,
  totalLossFt,
  netChangeFt,
  maxGradePct,
  onHoverPoint,
}: ElevationChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 760;
  const height = 220;
  const padLeft = 48;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 30;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const { minEle, maxEle, maxMile, linePath, areaPath, coords } = useMemo(() => {
    if (!profile.length) {
      return {
        minEle: 0,
        maxEle: 100,
        maxMile: 1,
        linePath: "",
        areaPath: "",
        coords: [] as Array<{ x: number; y: number; pt: ElevationPoint }>,
      };
    }

    const eles = profile.map((p) => p.elevationFt);
    const rawMin = Math.min(...eles);
    const rawMax = Math.max(...eles);
    // Keep at least a 120 ft vertical window so flat courses look genuinely flat instead of jagged
    const range = Math.max(120, rawMax - rawMin);
    const padding = range * 0.14;
    const minVal = Math.max(0, Math.floor((rawMin - padding) / 10) * 10);
    const maxVal = Math.ceil((rawMax + padding) / 10) * 10;
    const totalMiles = Math.max(profile[profile.length - 1].mile, 0.1);

    const mapped = profile.map((pt) => {
      const x = padLeft + (pt.mile / totalMiles) * chartW;
      const y = padTop + chartH - ((pt.elevationFt - minVal) / Math.max(1, maxVal - minVal)) * chartH;
      return { x, y, pt };
    });

    const dLine = mapped
      .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(" ");

    const baselineY = padTop + chartH;
    const dArea = `${dLine} L ${mapped[mapped.length - 1].x.toFixed(1)} ${baselineY} L ${mapped[0].x.toFixed(
      1
    )} ${baselineY} Z`;

    return {
      minEle: minVal,
      maxEle: maxVal,
      maxMile: totalMiles,
      linePath: dLine,
      areaPath: dArea,
      coords: mapped,
    };
  }, [profile, chartH, chartW]);

  const active = hoverIdx !== null ? coords[hoverIdx] : null;

  const yTicks = [minEle, Math.round((minEle + maxEle) / 2), maxEle];
  const xTickCount = 5;
  const xTicks = Array.from({ length: xTickCount + 1 }, (_, i) =>
    Number(((maxMile * i) / xTickCount).toFixed(1))
  );

  function handleMouseMove(e: React.MouseEvent<SVGSVGElement>) {
    if (!coords.length) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    let closest = 0;
    let bestDist = Infinity;
    for (let i = 0; i < coords.length; i++) {
      const d = Math.abs(coords[i].x - relX);
      if (d < bestDist) {
        bestDist = d;
        closest = i;
      }
    }
    setHoverIdx(closest);
    onHoverPoint?.(coords[closest].pt);
  }

  function handleMouseLeave() {
    setHoverIdx(null);
    onHoverPoint?.(null);
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500">
            Elevation Profile
          </h3>
          <p className="text-xs text-slate-500">
            Hover across miles to inspect elevation, grade %, and sync with the route map.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="px-2.5 py-1 rounded-lg bg-slate-100 font-semibold text-slate-800">
            +{totalGainFt.toLocaleString()} ft gain
          </div>
          <div className="px-2.5 py-1 rounded-lg bg-slate-100 font-semibold text-slate-700">
            -{totalLossFt.toLocaleString()} ft loss
          </div>
          <div
            className={`px-2.5 py-1 rounded-lg font-semibold ${
              netChangeFt < -40
                ? "bg-emerald-50 text-emerald-800"
                : netChangeFt > 40
                ? "bg-rose-50 text-rose-800"
                : "bg-slate-100 text-slate-700"
            }`}
          >
            Net {netChangeFt > 0 ? `+${netChangeFt}` : netChangeFt} ft
          </div>
          <div className="px-2.5 py-1 rounded-lg bg-orange-50 text-orange-800 font-semibold">
            Max {maxGradePct}% grade
          </div>
        </div>
      </div>

      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto select-none cursor-crosshair overflow-visible"
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          role="img"
          aria-label="Course elevation profile chart"
        >
          <defs>
            <linearGradient id="eleFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ea580c" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#ea580c" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Horizontal Grid Lines */}
          {yTicks.map((val, i) => {
            const y = padTop + chartH - ((val - minEle) / Math.max(1, maxEle - minEle)) * chartH;
            return (
              <g key={i}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={padLeft + chartW}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[11px] font-medium"
                >
                  {val}ft
                </text>
              </g>
            );
          })}

          {/* X-axis mile labels */}
          {xTicks.map((mi, i) => {
            const x = padLeft + (mi / maxMile) * chartW;
            return (
              <text
                key={i}
                x={x}
                y={height - 8}
                textAnchor="middle"
                className="fill-slate-400 text-[11px] font-medium"
              >
                Mi {mi}
              </text>
            );
          })}

          {/* Area & Line */}
          <path d={areaPath} fill="url(#eleFill)" />
          <path
            d={linePath}
            fill="none"
            stroke="#ea580c"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {/* Interactive Hover Marker */}
          {active && (
            <g>
              <line
                x1={active.x}
                y1={padTop}
                x2={active.x}
                y2={padTop + chartH}
                stroke="#0f172a"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <circle
                cx={active.x}
                cy={active.y}
                r="5.5"
                fill="#ea580c"
                stroke="#ffffff"
                strokeWidth="2.5"
              />
            </g>
          )}
        </svg>

        {active && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-900 text-white px-3.5 py-2 text-xs">
            <span className="font-bold text-orange-400">Mile {active.pt.mile.toFixed(2)}</span>
            <span>
              Elevation: <strong>{active.pt.elevationFt.toLocaleString()} ft</strong>
            </span>
            <span>
              Local Grade:{" "}
              <strong
                className={
                  active.pt.gradePct > 2
                    ? "text-rose-400"
                    : active.pt.gradePct < -2
                    ? "text-emerald-400"
                    : "text-slate-200"
                }
              >
                {active.pt.gradePct > 0 ? `+${active.pt.gradePct}%` : `${active.pt.gradePct}%`}
              </strong>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
