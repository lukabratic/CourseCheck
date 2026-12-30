"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import type { CourseGeoJson, ElevationPoint, RaceScoutingReport } from "@/lib/types";

interface RaceMapProps {
  mode: "discovery" | "course";
  races?: RaceScoutingReport[];
  selectedSlug?: string | null;
  onSelectRace?: (slug: string) => void;
  courseGeoJson?: CourseGeoJson;
  hoverPoint?: ElevationPoint | null;
  heightClassName?: string;
}

const CARTO_POSITRON_STYLE =
  "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";

export function RaceMap({
  mode,
  races = [],
  selectedSlug,
  onSelectRace,
  courseGeoJson,
  hoverPoint,
  heightClassName = "h-[460px]",
}: RaceMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const hoverMarkerRef = useRef<maplibregl.Marker | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);

  // Initialize MapLibre instance
  useEffect(() => {
    if (!containerRef.current) return;

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: CARTO_POSITRON_STYLE,
        center: [-96.5, 39.2],
        zoom: 3.3,
        attributionControl: false,
      });
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
      mapRef.current = map;

      map.on("error", () => {
        // Keep interactive map container graceful if tile network is blocked
      });
    } catch {
      setMapError("Interactive WebGL map unavailable in this browser context.");
      return;
    }

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      hoverMarkerRef.current?.remove();
      hoverMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Render Discovery markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mode !== "discovery") return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    if (!races.length) return;

    const bounds = new maplibregl.LngLatBounds();

    for (const race of races) {
      const isSelected = race.slug === selectedSlug;
      const el = document.createElement("button");
      el.type = "button";
      el.className = `flex items-center justify-center rounded-full font-extrabold text-[11px] shadow-md transition-transform cursor-pointer border-2 ${
        isSelected
          ? "w-10 h-10 bg-orange-600 text-white border-white scale-110 z-20"
          : race.prScore >= 90
          ? "w-8 h-8 bg-emerald-600 text-white border-white hover:scale-110"
          : "w-8 h-8 bg-slate-900 text-white border-white hover:scale-110"
      }`;
      el.textContent = String(race.prScore);
      el.title = `${race.name} (${race.city}, ${race.state}) — PR Score ${race.prScore}`;
      el.onclick = () => onSelectRace?.(race.slug);

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([race.longitude, race.latitude])
        .addTo(map);

      markersRef.current.push(marker);
      bounds.extend([race.longitude, race.latitude]);
    }

    if (races.length === 1) {
      map.flyTo({ center: [races[0].longitude, races[0].latitude], zoom: 9, duration: 500 });
    } else if (!selectedSlug) {
      map.fitBounds(bounds, { padding: 48, maxZoom: 7, duration: 500 });
    }
  }, [mode, races, selectedSlug, onSelectRace]);

  // Center on selected race in discovery mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mode !== "discovery" || !selectedSlug) return;
    const target = races.find((r) => r.slug === selectedSlug);
    if (target) {
      map.flyTo({ center: [target.longitude, target.latitude], zoom: 6.5, duration: 550 });
    }
  }, [mode, races, selectedSlug]);

  // Render Course GeoJSON polyline
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mode !== "course" || !courseGeoJson || courseGeoJson.coordinates.length < 2) return;

    const drawCourse = () => {
      if (map.getSource("course-route")) {
        (map.getSource("course-route") as maplibregl.GeoJSONSource).setData({
          type: "Feature",
          properties: {},
          geometry: courseGeoJson,
        });
      } else {
        map.addSource("course-route", {
          type: "geojson",
          data: {
            type: "Feature",
            properties: {},
            geometry: courseGeoJson,
          },
        });

        map.addLayer({
          id: "course-route-casing",
          type: "line",
          source: "course-route",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": "#ffffff", "line-width": 7, "line-opacity": 0.9 },
        });

        map.addLayer({
          id: "course-route-line",
          type: "line",
          source: "course-route",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": "#ea580c", "line-width": 4 },
        });
      }

      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];

      const startCoord = courseGeoJson.coordinates[0];
      const endCoord = courseGeoJson.coordinates[courseGeoJson.coordinates.length - 1];

      const makePin = (label: string, color: string) => {
        const el = document.createElement("div");
        el.className = `px-2 py-0.5 rounded-full text-[10px] font-bold text-white shadow border border-white ${color}`;
        el.textContent = label;
        return el;
      };

      markersRef.current.push(
        new maplibregl.Marker({ element: makePin("START", "bg-emerald-600") })
          .setLngLat(startCoord)
          .addTo(map),
        new maplibregl.Marker({ element: makePin("FINISH", "bg-slate-900") })
          .setLngLat(endCoord)
          .addTo(map)
      );

      const bounds = new maplibregl.LngLatBounds();
      for (const coord of courseGeoJson.coordinates) {
        bounds.extend(coord);
      }
      map.fitBounds(bounds, { padding: 48, maxZoom: 13, duration: 400 });
    };

    if (map.isStyleLoaded()) {
      drawCourse();
    } else {
      map.once("load", drawCourse);
    }
  }, [mode, courseGeoJson]);

  // Sync elevation hover marker onto course map
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mode !== "course") return;

    if (!hoverPoint) {
      hoverMarkerRef.current?.remove();
      hoverMarkerRef.current = null;
      return;
    }

    if (!hoverMarkerRef.current) {
      const dot = document.createElement("div");
      dot.className =
        "w-4 h-4 rounded-full bg-orange-600 border-2 border-white shadow-lg ring-4 ring-orange-500/30";
      hoverMarkerRef.current = new maplibregl.Marker({ element: dot })
        .setLngLat([hoverPoint.lng, hoverPoint.lat])
        .addTo(map);
    } else {
      hoverMarkerRef.current.setLngLat([hoverPoint.lng, hoverPoint.lat]);
    }
  }, [mode, hoverPoint]);

  if (mapError) {
    return (
      <div
        className={`w-full ${heightClassName} rounded-2xl border border-slate-200 bg-slate-100 flex items-center justify-center p-6 text-center text-sm text-slate-500`}
      >
        {mapError}
      </div>
    );
  }

  return (
    <div className={`relative w-full ${heightClassName} rounded-2xl overflow-hidden border border-slate-200 bg-slate-100`}>
      <div ref={containerRef} className="w-full h-full" />
      {mode === "discovery" && (
        <div className="absolute bottom-3 left-3 bg-white/95 backdrop-blur px-3 py-1.5 rounded-xl border border-slate-200 text-[11px] font-medium text-slate-600 flex items-center gap-3 shadow-sm">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" /> PR Score 90+
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-900" /> Standard
          </span>
        </div>
      )}
    </div>
  );
}
