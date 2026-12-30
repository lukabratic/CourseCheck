"use client";

import { useState } from "react";
import { X } from "lucide-react";

function StarSvg({
  fill,
  sizeClass,
  activeColor = "text-emerald-500",
}: {
  fill: "full" | "half" | "empty";
  sizeClass: string;
  activeColor?: string;
}) {
  return (
    <span className={`relative inline-block ${sizeClass}`} aria-hidden="true">
      {/* Base empty star */}
      <svg viewBox="0 0 24 24" className="w-full h-full text-slate-200 fill-current">
        <path d="M12 2.2l2.92 5.92 6.53.95-4.72 4.6 1.11 6.51L12 17.1l-5.84 3.08 1.11-6.51-4.72-4.6 6.53-.95L12 2.2z" />
      </svg>

      {fill !== "empty" && (
        <svg
          viewBox="0 0 24 24"
          className={`w-full h-full ${activeColor} fill-current absolute inset-0`}
          style={fill === "half" ? { clipPath: "inset(0 50% 0 0)" } : undefined}
        >
          <path d="M12 2.2l2.92 5.92 6.53.95-4.72 4.6 1.11 6.51L12 17.1l-5.84 3.08 1.11-6.51-4.72-4.6 6.53-.95L12 2.2z" />
        </svg>
      )}
    </span>
  );
}

/**
 * Read-only Letterboxd-style half-star rating display (0.5 - 5.0).
 */
export function HalfStarDisplay({
  value,
  size = "sm",
  color = "emerald",
}: {
  value: number;
  size?: "xs" | "sm" | "md";
  color?: "emerald" | "amber";
}) {
  const rounded = Math.round(value * 2) / 2;
  const sizeClass =
    size === "xs" ? "w-3.5 h-3.5" : size === "md" ? "w-5 h-5" : "w-4 h-4";
  const activeColor = color === "amber" ? "text-amber-400" : "text-emerald-500";

  return (
    <span
      className="inline-flex items-center gap-0.5"
      aria-label={`${rounded.toFixed(1)} out of 5 stars`}
      title={`${rounded.toFixed(1)} / 5`}
    >
      {[1, 2, 3, 4, 5].map((starIndex) => {
        const fill =
          rounded >= starIndex ? "full" : rounded >= starIndex - 0.5 ? "half" : "empty";
        return (
          <StarSvg key={starIndex} fill={fill} sizeClass={sizeClass} activeColor={activeColor} />
        );
      })}
    </span>
  );
}

/**
 * Interactive Letterboxd-style 0.5 to 5.0 half-star picker.
 * Click or hover left half of a star for .5, right half for full star.
 */
export function HalfStarPicker({
  value,
  onChange,
  size = "md",
  allowClear = true,
}: {
  value: number | null;
  onChange: (next: number | null) => void;
  size?: "sm" | "md" | "lg";
  allowClear?: boolean;
}) {
  const [hoverVal, setHoverVal] = useState<number | null>(null);
  const displayed = hoverVal ?? value ?? 0;

  const sizeClass =
    size === "sm" ? "w-5 h-5" : size === "lg" ? "w-8 h-8" : "w-7 h-7";

  return (
    <div
      className="inline-flex items-center gap-1"
      onMouseLeave={() => setHoverVal(null)}
      role="radiogroup"
      aria-label="Rate this race from 0.5 to 5 stars"
    >
      {[1, 2, 3, 4, 5].map((starIndex) => {
        const halfVal = starIndex - 0.5;
        const fullVal = starIndex;
        const fill =
          displayed >= fullVal ? "full" : displayed >= halfVal ? "half" : "empty";

        return (
          <div key={starIndex} className={`relative ${sizeClass} select-none`}>
            <StarSvg fill={fill} sizeClass={sizeClass} activeColor="text-emerald-500" />
            {/* Left half hitbox */}
            <button
              type="button"
              onMouseEnter={() => setHoverVal(halfVal)}
              onClick={() => onChange(value === halfVal && allowClear ? null : halfVal)}
              className="absolute inset-y-0 left-0 w-1/2 cursor-pointer focus:outline-none"
              aria-label={`Rate ${halfVal} stars`}
            />
            {/* Right half hitbox */}
            <button
              type="button"
              onMouseEnter={() => setHoverVal(fullVal)}
              onClick={() => onChange(value === fullVal && allowClear ? null : fullVal)}
              className="absolute inset-y-0 right-0 w-1/2 cursor-pointer focus:outline-none"
              aria-label={`Rate ${fullVal} stars`}
            />
          </div>
        );
      })}

      <span className="ml-1.5 text-xs font-bold text-slate-600 min-w-[36px]">
        {displayed > 0 ? `${displayed.toFixed(1)}★` : "Rate"}
      </span>

      {allowClear && value !== null && (
        <button
          type="button"
          onClick={() => onChange(null)}
          className="p-0.5 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
          title="Clear rating"
          aria-label="Clear rating"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
