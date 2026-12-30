"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import type { CourseGeoJson, ElevationPoint, RaceScoutingReport } from "@/lib/types";

interface RaceMapProps {
  mode: "discovery" | "course" | "location";
  races?: RaceScoutingReport[];
  focusTarget?: { slug: string; nonce: number } | null;
  viewportTarget?: { lat: number; lng: number; zoom: number; nonce: number } | null;
  onSelectRace?: (slug: string | null) => void;
  courseGeoJson?: CourseGeoJson;
  locationCenter?: { lat: number; lng: number; label: string };
  hoverPoint?: ElevationPoint | null;
  heightClassName?: string;
}

const CARTO_POSITRON_STYLE =
  "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildRacePopupHtml(race: RaceScoutingReport): string {
  const distances = race.events
    .map((e) => (e.distanceCategory === "marathon" ? "Full" : e.distanceCategory === "half_marathon" ? "Half" : e.name))
    .join(" · ");

  const gpxBadge = race.course.hasCourseTrack
    ? `<span style="color:#047857;font-weight:700;">+${race.course.totalGainFt} ft climb</span>`
    : `<span style="color:#64748b;font-weight:600;">GPX needed</span>`;

  const ratingText =
    race.overallRating > 0 ? `★ ${race.overallRating.toFixed(1)}` : "Unrated";

  const dateText = new Date(race.nextEdition.raceDate + "T12:00:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return `
    <div style="font-family:system-ui,-apple-system,sans-serif;min-width:220px;max-width:260px;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;">
        <span style="font-size:11px;font-weight:800;padding:2px 8px;border-radius:999px;background:${
          race.prScore >= 90 ? "#ecfdf5;color:#065f46" : "#f1f5f9;color:#0f172a"
        };">PR ${race.prScore}</span>
        <span style="font-size:11px;font-weight:700;color:#059669;">${ratingText}</span>
      </div>
      <div style="font-size:14px;font-weight:800;color:#0f172a;line-height:1.25;margin-bottom:4px;">
        ${escapeHtml(race.name)}
      </div>
      <div style="font-size:11px;color:#475569;margin-bottom:6px;">
        ${escapeHtml(race.city)}, ${escapeHtml(race.state)} · ${escapeHtml(dateText)}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;font-size:11px;color:#334155;padding:6px 0;border-top:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0;margin-bottom:8px;">
        <span>${escapeHtml(distances)}</span>
        <span>·</span>
        ${gpxBadge}
        <span>·</span>
        <span>${race.weather.avgStartTempF}°F start</span>
      </div>
      <a
        href="/races/${encodeURIComponent(race.slug)}"
        style="display:block;text-align:center;background:#0f172a;color:#ffffff;font-size:12px;font-weight:700;padding:7px 10px;border-radius:10px;text-decoration:none;"
      >
        Open Scouting Report →
      </a>
    </div>
  `;
}

function buildMultiRacePopupHtml(racesAtPoint: RaceScoutingReport[]): string {
  const first = racesAtPoint[0];
  const itemsHtml = racesAtPoint
    .slice(0, 6)
    .map(
      (r) => `
      <a
        href="/races/${encodeURIComponent(r.slug)}"
        style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:8px;background:#f8fafc;text-decoration:none;color:#0f172a;margin-bottom:4px;border:1px solid #e2e8f0;"
      >
        <div style="min-width:0;">
          <div style="font-size:12px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:175px;">${escapeHtml(
            r.name
          )}</div>
          <div style="font-size:10px;color:#64748b;">${escapeHtml(r.nextEdition.raceDate)} · ${r.weather.avgStartTempF}°F</div>
        </div>
        <span style="font-size:10px;font-weight:800;padding:2px 6px;border-radius:999px;background:#ea580c;color:#fff;flex-shrink:0;">PR ${
          r.prScore
        }</span>
      </a>`
    )
    .join("");

  return `
    <div style="font-family:system-ui,-apple-system,sans-serif;min-width:240px;max-width:270px;">
      <div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.04em;color:#ea580c;margin-bottom:6px;">
        ${racesAtPoint.length} races near ${escapeHtml(first.city)}, ${escapeHtml(first.state)}
      </div>
      ${itemsHtml}
    </div>
  `;
}

export function RaceMap({
  mode,
  races = [],
  focusTarget,
  viewportTarget,
  onSelectRace,
  courseGeoJson,
  locationCenter,
  hoverPoint,
  heightClassName = "h-[460px]",
}: RaceMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const styleLoadedRef = useRef(false);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const racesMapRef = useRef<Map<string, RaceScoutingReport>>(new Map());
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const hoverMarkerRef = useRef<maplibregl.Marker | null>(null);
  const onSelectRef = useRef(onSelectRace);
  const [mapError, setMapError] = useState<string | null>(null);

  onSelectRef.current = onSelectRace;

  // Keep a lookup map of races for popup rendering without recreating map layers
  useEffect(() => {
    const m = new Map<string, RaceScoutingReport>();
    for (const r of races) m.set(r.slug, r);
    racesMapRef.current = m;
  }, [races]);

  // Initialize MapLibre once — starts zoomed out on the continental US in discovery mode!
  useEffect(() => {
    if (!containerRef.current) return;

    let map: maplibregl.Map;
    try {
      const initialCenter: [number, number] =
        mode === "location" && locationCenter
          ? [locationCenter.lng, locationCenter.lat]
          : [-96.5, 38.8];
      const initialZoom = mode === "location" ? 11 : 3.4;

      map = new maplibregl.Map({
        container: containerRef.current,
        style: CARTO_POSITRON_STYLE,
        center: initialCenter,
        zoom: initialZoom,
        attributionControl: false,
      });
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
      mapRef.current = map;

      map.on("load", () => {
        styleLoadedRef.current = true;
      });
      map.on("error", () => {
        // Keep interactive map container graceful if tile network is blocked
      });
    } catch {
      setMapError("Interactive WebGL map unavailable in this browser context.");
      return;
    }

    return () => {
      styleLoadedRef.current = false;
      popupRef.current?.remove();
      popupRef.current = null;
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      hoverMarkerRef.current?.remove();
      hoverMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // Discovery Mode: Native MapLibre GeoJSON + Clustering + Preview Popups
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mode !== "discovery") return;

    const geojsonData: GeoJSON.FeatureCollection<GeoJSON.Point> = {
      type: "FeatureCollection",
      features: races.map((r) => ({
        type: "Feature",
        geometry: {
          type: "Point",
          coordinates: [r.longitude, r.latitude],
        },
        properties: {
          slug: r.slug,
          name: r.name,
          prScore: r.prScore,
          isCurated: r.isCuratedTop100 ? 1 : 0,
          hasGpx: r.course.hasCourseTrack ? 1 : 0,
        },
      })),
    };

    const setupOrUpdateSource = () => {
      const existingSource = map.getSource("races-discovery") as maplibregl.GeoJSONSource | undefined;
      if (existingSource) {
        existingSource.setData(geojsonData);
        return;
      }

      map.addSource("races-discovery", {
        type: "geojson",
        data: geojsonData,
        cluster: true,
        clusterMaxZoom: 10,
        clusterRadius: 42,
      });

      // Cluster bubbles
      map.addLayer({
        id: "race-clusters",
        type: "circle",
        source: "races-discovery",
        filter: ["has", "point_count"],
        paint: {
          "circle-color": [
            "step",
            ["get", "point_count"],
            "#0f172a",
            8,
            "#ea580c",
            20,
            "#c2410c",
          ],
          "circle-radius": ["step", ["get", "point_count"], 16, 8, 20, 20, 24],
          "circle-stroke-width": 2.5,
          "circle-stroke-color": "#ffffff",
        },
      });

      map.addLayer({
        id: "race-cluster-count",
        type: "symbol",
        source: "races-discovery",
        filter: ["has", "point_count"],
        layout: {
          "text-field": "{point_count_abbreviated}",
          "text-size": 12,
          "text-allow-overlap": true,
        },
        paint: {
          "text-color": "#ffffff",
        },
      });

      // Individual race pins
      map.addLayer({
        id: "race-points",
        type: "circle",
        source: "races-discovery",
        filter: ["!", ["has", "point_count"]],
        paint: {
          "circle-color": [
            "case",
            [">=", ["get", "prScore"], 90],
            "#059669",
            ["==", ["get", "hasGpx"], 1],
            "#ea580c",
            "#1e293b",
          ],
          "circle-radius": 8.5,
          "circle-stroke-width": 2.5,
          "circle-stroke-color": "#ffffff",
        },
      });

      // Click on a cluster -> zoom in OR show multi-race preview popup if already zoomed close!
      map.on("click", "race-clusters", async (e) => {
        const features = map.queryRenderedFeatures(e.point, { layers: ["race-clusters"] });
        const clusterFeat = features[0];
        if (!clusterFeat || clusterFeat.geometry.type !== "Point") return;

        const clusterId = clusterFeat.properties?.cluster_id as number;
        const pointCount = (clusterFeat.properties?.point_count as number) ?? 2;
        const source = map.getSource("races-discovery") as maplibregl.GeoJSONSource;
        const coords = clusterFeat.geometry.coordinates as [number, number];

        try {
          const zoom = await source.getClusterExpansionZoom(clusterId);
          // If already zoomed in or races share identical city coordinates, show multi-race popup!
          if (zoom > 11 || map.getZoom() >= 9.5) {
            const leaves = await source.getClusterLeaves(clusterId, Math.min(10, pointCount), 0);
            const matched = leaves
              .map((l) => racesMapRef.current.get(String(l.properties?.slug ?? "")))
              .filter((r): r is RaceScoutingReport => Boolean(r));
            if (matched.length > 0) {
              popupRef.current?.remove();
              popupRef.current = new maplibregl.Popup({ offset: 14, maxWidth: "290px" })
                .setLngLat(coords)
                .setHTML(buildMultiRacePopupHtml(matched))
                .addTo(map);
              return;
            }
          }
          map.easeTo({ center: coords, zoom: Math.min(zoom + 0.5, 11), duration: 450 });
        } catch {
          map.easeTo({ center: coords, zoom: Math.min(map.getZoom() + 2, 10), duration: 450 });
        }
      });

      // Click on an individual race pin -> open rich preview popup (without jarring zoom jump!)
      map.on("click", "race-points", (e) => {
        const feat = e.features?.[0];
        if (!feat || feat.geometry.type !== "Point") return;
        const slug = String(feat.properties?.slug ?? "");
        const race = racesMapRef.current.get(slug);
        if (!race) return;

        const coords = feat.geometry.coordinates as [number, number];
        // Check if multiple races sit at the exact same coordinates
        const coLocated = Array.from(racesMapRef.current.values()).filter(
          (r) =>
            Math.abs(r.latitude - race.latitude) < 0.002 &&
            Math.abs(r.longitude - race.longitude) < 0.002
        );

        onSelectRef.current?.(slug);
        popupRef.current?.remove();
        popupRef.current = new maplibregl.Popup({ offset: 12, maxWidth: "290px" })
          .setLngLat(coords)
          .setHTML(
            coLocated.length > 1
              ? buildMultiRacePopupHtml(coLocated)
              : buildRacePopupHtml(race)
          )
          .addTo(map);
      });

      for (const layerId of ["race-clusters", "race-points"]) {
        map.on("mouseenter", layerId, () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", layerId, () => {
          map.getCanvas().style.cursor = "";
        });
      }
    };

    if (styleLoadedRef.current || map.isStyleLoaded()) {
      setupOrUpdateSource();
    } else {
      map.once("load", setupOrUpdateSource);
    }
  }, [mode, races]);

  // Gently pan once when the user chooses a State filter (never fights manual zoom afterwards)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mode !== "discovery" || !viewportTarget) return;
    map.easeTo({
      center: [viewportTarget.lng, viewportTarget.lat],
      zoom: viewportTarget.zoom,
      duration: 500,
    });
  }, [mode, viewportTarget]);

  // Only pan & open popup when the user explicitly clicks the "Map" button on a race card
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mode !== "discovery" || !focusTarget) return;
    const target = racesMapRef.current.get(focusTarget.slug);
    if (!target) return;

    const coords: [number, number] = [target.longitude, target.latitude];
    map.easeTo({
      center: coords,
      zoom: Math.max(map.getZoom(), 6),
      duration: 500,
    });

    popupRef.current?.remove();
    popupRef.current = new maplibregl.Popup({ offset: 12, maxWidth: "290px" })
      .setLngLat(coords)
      .setHTML(buildRacePopupHtml(target))
      .addTo(map);
  }, [mode, focusTarget]);

  // Location-only mode (for synced RunSignup races without a verified GPX track yet)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mode !== "location" || !locationCenter) return;

    const placePin = () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];

      const el = document.createElement("div");
      el.className =
        "px-3 py-1 rounded-full bg-slate-950 text-white text-xs font-extrabold border-2 border-white shadow-lg";
      el.textContent = locationCenter.label;

      markersRef.current.push(
        new maplibregl.Marker({ element: el })
          .setLngLat([locationCenter.lng, locationCenter.lat])
          .addTo(map)
      );
      map.setCenter([locationCenter.lng, locationCenter.lat]);
      map.setZoom(11);
    };

    if (styleLoadedRef.current || map.isStyleLoaded()) {
      placePin();
    } else {
      map.once("load", placePin);
    }
  }, [mode, locationCenter]);

  // Course GeoJSON mode (for verified curated or uploaded GPX tracks)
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

    if (styleLoadedRef.current || map.isStyleLoaded()) {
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
    <div
      className={`relative w-full ${heightClassName} rounded-2xl overflow-hidden border border-slate-200 bg-slate-100`}
    >
      <div ref={containerRef} className="w-full h-full" />

      {mode === "discovery" && (
        <div className="absolute bottom-3 left-3 bg-white/95 backdrop-blur px-3 py-1.5 rounded-xl border border-slate-200 text-[11px] font-medium text-slate-600 flex flex-wrap items-center gap-3 shadow-sm">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" /> PR 90+
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-orange-600" /> Verified GPX
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-800" /> RunSignup
          </span>
        </div>
      )}

      {mode === "discovery" && (
        <button
          type="button"
          onClick={() => {
            popupRef.current?.remove();
            onSelectRef.current?.(null);
            mapRef.current?.easeTo({ center: [-96.5, 38.8], zoom: 3.4, duration: 500 });
          }}
          className="absolute top-3 left-3 px-2.5 py-1.5 rounded-xl bg-white/95 hover:bg-white border border-slate-200 text-[11px] font-bold text-slate-700 shadow-sm cursor-pointer"
        >
          Reset US View
        </button>
      )}
    </div>
  );
}
