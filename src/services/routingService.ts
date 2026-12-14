import { config } from "@/lib/config";
import { MATCHING } from "@/lib/matchingConfig";
import { validCoordinates } from "@/lib/coordinates";

export type LngLat = [number, number];
export interface RoadRoute {
  /** GeoJSON LineString coordinates returned by the routing provider. */
  geometry: LngLat[];
  distanceKm: number;
  durationMin: number;
}

export class RoutingError extends Error {
  constructor(public code: "not_configured" | "no_route" | "timeout" | "provider", message: string) {
    super(message);
  }
}

export const routingProvider = (): "ors" | "osrm" | "none" =>
  config.orsApiKey ? "ors" : config.osrmBaseUrl ? "osrm" : "none";
export const routingAvailable = () => routingProvider() !== "none";

/** Official HeiGIT base (api.openrouteservice.org is deprecated). Directions path/auth unchanged otherwise. */
export const HEIGIT_ORS_DIRECTIONS_URL = "https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson";

function providerMessage(status: number, fallback?: string) {
  if (status === 401 || status === 403) return "Routing key rejected — check VITE_ORS_API_KEY (copy it from account.heigit.org)";
  if (status === 429) return "Routing quota reached — try again later";
  if (status >= 500) return "Routing service unavailable — try again later";
  return fallback ?? `Routing failed (${status})`;
}

const cache = new Map<string, Promise<RoadRoute>>();
const keyOf = (pts: LngLat[]) => pts.map((p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`).join(";");

async function fetchJson(url: string, init?: RequestInit) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), MATCHING.timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new RoutingError(res.status === 404 ? "no_route" : "provider", providerMessage(res.status, body?.error?.message ?? body?.message));
    return body;
  } catch (e) {
    if (e instanceof RoutingError) throw e;
    if ((e as Error).name === "AbortError") throw new RoutingError("timeout", "Routing provider timed out");
    throw new RoutingError("provider", "Routing provider unreachable");
  } finally {
    clearTimeout(t);
  }
}

async function ors(points: LngLat[]): Promise<RoadRoute> {
  const body = await fetchJson(HEIGIT_ORS_DIRECTIONS_URL, {
    method: "POST",
    headers: { Authorization: config.orsApiKey, "Content-Type": "application/json", Accept: "application/geo+json" },
    body: JSON.stringify({ coordinates: points }),
  });
  const f = body?.features?.[0];
  return parseRoadRoute(f?.geometry, f?.properties?.summary?.distance, f?.properties?.summary?.duration);
}

function parseRoadRoute(geometry: { type?: string; coordinates?: unknown } | undefined, distance: unknown, duration: unknown): RoadRoute {
  if (geometry?.type !== "LineString" || !Array.isArray(geometry.coordinates) || geometry.coordinates.length < 2 || !geometry.coordinates.every(validCoordinates) || typeof distance !== "number" || !Number.isFinite(distance) || distance <= 0 || typeof duration !== "number" || !Number.isFinite(duration) || duration <= 0) throw new RoutingError("no_route", "No valid driving route returned by the routing service");
  return { geometry: geometry.coordinates, distanceKm: distance / 1000, durationMin: duration / 60 };
}

async function osrm(points: LngLat[]): Promise<RoadRoute> {
  const base = config.osrmBaseUrl.replace(/\/$/, "");
  const body = await fetchJson(`${base}/route/v1/driving/${points.map((p) => `${p[0]},${p[1]}`).join(";")}?overview=full&geometries=geojson`);
  const r = body?.routes?.[0];
  if (body?.code !== "Ok" || !r?.geometry?.coordinates?.length) throw new RoutingError("no_route", "No road route found");
  return parseRoadRoute(r.geometry, r.distance, r.duration);
}

/** Real road route through the given points, in order. Never falls back to invented geometry. */
export function roadRoute(points: LngLat[]): Promise<RoadRoute> {
  const provider = routingProvider();
  if (provider === "none") return Promise.reject(new RoutingError("not_configured", "No routing provider configured"));
  if (points.length < 2 || !points.every(validCoordinates) || points.every((p) => p[0] === points[0][0] && p[1] === points[0][1])) return Promise.reject(new RoutingError("no_route", "Choose two different valid locations"));
  const key = `${provider}:${keyOf(points)}`;
  let hit = cache.get(key);
  if (!hit) {
    hit = (provider === "ors" ? ors : osrm)(points);
    cache.set(key, hit);
    hit.catch(() => cache.delete(key));
  }
  return hit;
}
