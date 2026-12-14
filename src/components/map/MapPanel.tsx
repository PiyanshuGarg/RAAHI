import { useEffect, useRef, useState } from "react";
import type { Map as MLMap, Marker, GeoJSONSource } from "maplibre-gl";
import { config } from "@/lib/config";
import type { Ride } from "@/types";
import type { GPSLocation } from "@/services/trackingService";
import type { RouteMatch } from "@/lib/routeMatch";

export interface MatchOverlay { rideId: string; match: RouteMatch; pickup: [number, number]; drop: [number, number] }
import { cn } from "@/lib/utils";

const FOREST = "#174D3A";
const CORAL = "#FF8066";
const LIME = "#B8E986";

/**
 * MapLibre map. maplibre-gl is imported dynamically inside useEffect so it never runs during SSR.
 * Stored provider geometry is rendered as-is; historical samples remain labelled.
 */
export function MapPanel({ rides, selectedId, className, interactive = true, overlay, liveLocation }: { rides: Ride[]; selectedId?: string; className?: string; interactive?: boolean; overlay?: MatchOverlay; liveLocation?: GPSLocation | null }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const matchMarkers = useRef<Marker[]>([]);
  const matchAdded = useRef(false);
  const liveMarker = useRef<Marker | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  const noStyle = !config.mapStyleUrl;

  useEffect(() => {
    if (noStyle) return;
    let cancelled = false;
    let initializing = false;
    let instance: MLMap | null = null;
    let frame = 0;
    setLoaded(false);
    setFailed(false);

    const diagnose = (event: string, error?: unknown) => {
      if (!import.meta.env.DEV || cancelled) return;
      const canvas = instance?.getCanvas();
      const style = instance?.getStyle();
      console.debug("[RAAHI map]", event, {
        // Do not put the configured key or request URLs into diagnostic logs.
        styleUrl: config.mapStyleUrl.split("?")[0],
        styleLoaded: instance?.isStyleLoaded(),
        tilesLoaded: instance?.areTilesLoaded(),
        container: { width: el.current?.clientWidth, height: el.current?.clientHeight },
        canvas: { width: canvas?.width, height: canvas?.height },
        sources: Object.keys(style?.sources ?? {}),
        layerCount: style?.layers?.length ?? 0,
        ...(error ? { error: String(error).replace(/https?:\/\/[^\s]+/g, "[resource URL]") } : {}),
      });
    };

    const initialize = () => {
      if (cancelled || initializing || !el.current || !el.current.clientWidth || !el.current.clientHeight) return;
      initializing = true;
      Promise.all([import("maplibre-gl"), import("maplibre-gl/dist/maplibre-gl-worker.mjs?url")]).then(([mod, w]) => {
      const maplibregl = ((mod as unknown as { default?: typeof mod }).default ?? mod);
      try { maplibregl.setWorkerUrl((w as { default: string }).default); } catch { /* older API */ }
      if (cancelled || !el.current) return;
      try {
        const m = new maplibregl.Map({ container: el.current, style: config.mapStyleUrl, center: [77, 30], zoom: 5.5, attributionControl: { compact: true }, interactive, cooperativeGestures: false });
        instance = m;
        map.current = m;
        diagnose("initialize");
        if (interactive) {
          m.addControl(new maplibregl.NavigationControl({ showCompass: true }), "top-right");
          m.addControl(new maplibregl.FullscreenControl(), "top-right");
          m.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: false }), "top-right");
          m.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-right");
        }
        m.on("style.load", () => diagnose("style.load"));
        m.on("load", () => {
          if (cancelled) return;
          m.resize();
          diagnose("load");
          setLoaded(true);
        });
        m.once("idle", () => diagnose("idle"));
        m.on("error", (e: unknown) => {
          const error = (e as { error?: Error }).error;
          diagnose("error", error);
          if (!cancelled && !m.isStyleLoaded() && String(error?.message ?? "").includes("style")) setFailed(true);
        });
      } catch (error) {
        diagnose("initialization error", error);
        setFailed(true);
      }
      }).catch((error: unknown) => {
        if (cancelled) return;
        diagnose("module error", error);
        setFailed(true);
      });
    };

    // Explore mounts desktop and compact maps, one of which is display:none.
    // Wait for a real size; observe breakpoint changes, not just window resizes.
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (cancelled || !el.current?.clientWidth || !el.current.clientHeight) return;
        if (instance) { instance.resize(); diagnose("resize"); }
        else initialize();
      });
    });
    if (el.current) observer.observe(el.current);
    initialize();
    return () => {
      cancelled = true;
      observer.disconnect();
      cancelAnimationFrame(frame);
      markers.current.forEach((marker) => marker.remove());
      markers.current = [];
      matchMarkers.current.forEach((marker) => marker.remove());
      matchMarkers.current = [];
      liveMarker.current?.remove(); liveMarker.current = null;
      instance?.remove();
      if (map.current === instance) map.current = null;
    };
  }, [interactive, noStyle, config.mapStyleUrl]);

  useEffect(() => {
    const m = map.current;
    if (!m || !loaded) return;
    let off = false;
    import("maplibre-gl").then((mod) => {
      const maplibregl = ((mod as unknown as { default?: typeof mod }).default ?? mod);
      if (off || map.current !== m) return;
      markers.current.forEach((mk) => mk.remove());
      markers.current = [];
      const features = rides.map((r) => ({ type: "Feature" as const, properties: { id: r.id, sel: r.id === selectedId ? 1 : 0 }, geometry: { type: "LineString" as const, coordinates: overlay?.rideId === r.id ? overlay.match.driverGeometry : r.route.geometry } }));
      const data = { type: "FeatureCollection" as const, features };
      const src = m.getSource("routes") as GeoJSONSource | undefined;
      if (src) src.setData(data);
      else {
        m.addSource("routes", { type: "geojson", data });
        m.addLayer({ id: "routes-base", type: "line", source: "routes", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": FOREST, "line-opacity": ["case", ["==", ["get", "sel"], 1], 0, 0.25], "line-width": 2.5 } });
        m.addLayer({ id: "routes-casing", type: "line", source: "routes", filter: ["==", ["get", "sel"], 1], layout: { "line-cap": "round" }, paint: { "line-color": LIME, "line-width": 9, "line-opacity": 0.6 } });
        m.addLayer({ id: "routes-sel", type: "line", source: "routes", filter: ["==", ["get", "sel"], 1], layout: { "line-cap": "round" }, paint: { "line-color": FOREST, "line-width": 4 } });
      }

      const sel = rides.find((r) => r.id === selectedId) ?? rides[0];
      const seen = new Set<string>();
      rides.forEach((r) => {
        [r.origin, r.destination].forEach((loc, i) => {
          const key = `${loc.id}-${i}`;
          if (seen.has(key)) return;
          seen.add(key);
          const active = sel && (sel.origin.id === loc.id || sel.destination.id === loc.id);
          const dot = document.createElement("div");
          dot.style.cssText = `width:${active ? 18 : 12}px;height:${active ? 18 : 12}px;border-radius:999px;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.25);background:${i === 0 ? FOREST : CORAL};transition:all .25s`;
          dot.setAttribute("aria-label", loc.name);
          markers.current.push(new maplibregl.Marker({ element: dot }).setLngLat(loc.coords).setPopup(new maplibregl.Popup({ offset: 12, closeButton: false }).setText(loc.name)).addTo(m));
        });
      });

      if (sel) {
        const b = new maplibregl.LngLatBounds();
        (overlay?.rideId === sel.id ? overlay.match.driverGeometry : sel.route.geometry).forEach((c) => b.extend(c));
        m.fitBounds(b, { padding: 60, duration: 700, maxZoom: 10 });
      }
    });
    return () => { off = true; };
  }, [rides, selectedId, loaded, overlay]);

  // Smart-match overlay: shared segment + passenger pickup/drop-off. One source, removed when absent.
  useEffect(() => {
    const m = map.current;
    if (!m || !loaded) return;
    let off = false;
    const clear = () => {
      matchMarkers.current.forEach((mk) => mk.remove());
      matchMarkers.current = [];
      if (!matchAdded.current || map.current !== m || !m.getStyle()) return;
      matchAdded.current = false;
      if (m.getLayer("match-segment")) m.removeLayer("match-segment");
      if (m.getSource("match")) m.removeSource("match");
    };
    clear();
    if (!overlay) return;
    import("maplibre-gl").then((mod) => {
      const maplibregl = ((mod as unknown as { default?: typeof mod }).default ?? mod);
      if (off || map.current !== m) return;
      matchAdded.current = true;
      m.addSource("match", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: overlay.match.segment } } });
      m.addLayer({ id: "match-segment", type: "line", source: "match", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": CORAL, "line-width": 5, "line-dasharray": [1.5, 1] } });
      ([[overlay.pickup, "Your pickup", FOREST], [overlay.drop, "Your drop-off", CORAL]] as const).forEach(([pt, label, color]) => {
        const pin = document.createElement("div");
        pin.style.cssText = `width:16px;height:16px;transform:rotate(45deg);border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3);background:${color}`;
        pin.setAttribute("aria-label", label);
        matchMarkers.current.push(new maplibregl.Marker({ element: pin }).setLngLat(pt).setPopup(new maplibregl.Popup({ offset: 12, closeButton: false }).setText(`${label}${overlay.match.detourKm > 0 ? ` · detour +${overlay.match.detourKm.toFixed(1)} km` : ""}`)).addTo(m));
      });
    });
    return () => { off = true; clear(); };
  }, [overlay, loaded]);

  useEffect(() => {
    const m = map.current;
    if (!m || !loaded) return;
    if (!liveLocation) { liveMarker.current?.remove(); liveMarker.current = null; return; }
    let cancelled = false;
    void import("maplibre-gl").then((mod) => {
      if (cancelled || map.current !== m) return;
      const ml = ((mod as unknown as { default?: typeof mod }).default ?? mod);
      if (!liveMarker.current) {
        const dot = document.createElement("div");
        dot.className = "size-6 rounded-full border-4 border-card bg-primary shadow-soft";
        dot.setAttribute("aria-label", "Live driver location");
        liveMarker.current = new ml.Marker({ element: dot }).setLngLat([liveLocation.longitude, liveLocation.latitude]).addTo(m);
      }
      liveMarker.current.setLngLat([liveLocation.longitude, liveLocation.latitude]);
    });
    return () => { cancelled = true; };
  }, [liveLocation, loaded]);

  const sample = rides.some((r) => r.route.isSample && overlay?.rideId !== r.id);

  return (
    <div className={cn("relative overflow-hidden rounded-3xl border border-border bg-secondary", className)}>
      <div ref={el} className="ryvan-map absolute inset-0" aria-label="Route map" role="region" />
      {!loaded && !failed && !noStyle && <div className="skeleton-shimmer absolute inset-0" />}
      {noStyle && (
        <div className="absolute inset-0 grid place-items-center p-6 text-center">
          <div className="max-w-xs">
            <p className="font-display text-lg text-foreground">Map not configured yet</p>
            <p className="mt-1 text-sm text-muted-foreground">Add <code className="rounded bg-card px-1">VITE_MAPTILER_API_KEY</code> to your <code className="rounded bg-card px-1">.env</code> file to show the live map.</p>
          </div>
        </div>
      )}
      {failed && (
        <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-muted-foreground">
          Map couldn't load. Check that your MapTiler key is valid and allowed for this domain.
        </div>
      )}
      {overlay && loaded && <span className="pointer-events-none absolute bottom-3 right-3 rounded-md bg-card/90 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground shadow-soft">Road route · your segment dashed</span>}
      {sample && loaded && <span className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-card/90 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground shadow-soft">Sample route · not live</span>}
      {!sample && rides.length > 0 && !overlay && loaded && <span className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-card/90 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground shadow-soft">Calculated driving route</span>}
    </div>
  );
}
